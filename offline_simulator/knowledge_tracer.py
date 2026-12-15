from collections.abc import Sequence
from pathlib import Path
from typing import NamedTuple

import torch
import torch.nn as nn
import torch.nn.functional as F


class ForgettingAwareDKT(nn.Module):
    """
    Lightweight DKT-Forget model that outputs the K-dimensional 
    mastery vector k_t for an RL Belief-State MDP.
    """
    def __init__(self, num_concepts: int, emb_dim: int = 64, hidden_dim: int = 128, *,
                 include_difficulty: bool = False, hidden_layers: Sequence[int] = (), gru_layers: int = 1):
        super().__init__()
        if type(gru_layers) is not int or gru_layers not in (1, 2):
            raise ValueError('Use one or two DKT GRU layers.')
        self.K = num_concepts
        self.include_difficulty = include_difficulty
        self.hidden_layers = tuple(hidden_layers)
        if any(type(units) is not int or units < 1 for units in self.hidden_layers):
            raise ValueError('DKT hidden layers must have positive integer widths.')
        # 2*K interaction tokens: [0..K-1] = incorrect, [K..2K-1] = correct
        # +1 index (2*K) reserved for padding
        self.interaction_emb = nn.Embedding(2 * num_concepts + 1, emb_dim, padding_idx=2 * num_concepts)
        
        # Continuous time-gap projection (log elapsed time since last attempt & concept repeat gap)
        self.time_proj = nn.Linear(2, 16)
        
        self.gru = nn.GRU(emb_dim + 16 + int(include_difficulty), hidden_dim, num_layers=gru_layers, batch_first=True)
        self.dropout = nn.Dropout(0.2)
        widths = (hidden_dim, *self.hidden_layers)
        layers = []
        for inputs, outputs in zip(widths, widths[1:]):
            layers.extend((nn.Linear(inputs, outputs), nn.ReLU()))
        self.hidden_head = nn.Sequential(*layers)
        self.out_head = nn.Linear(widths[-1], num_concepts)

    def forward(self, x_tokens: torch.Tensor, time_gaps: torch.Tensor, h_prev: torch.Tensor | None = None,
                *, question_difficulties: torch.Tensor | None = None):
        """
        x_tokens: (B, T) integer tensor in [0, 2K]
        time_gaps: (B, T, 2) float tensor of [log(delta_t_total + 1), log(delta_t_concept + 1)]
        question_difficulties: (B, T) IRT beta for each answered item, required when enabled
        Returns:
          mastery_probs: (B, T, K) in [0, 1] -> This is your RL belief state k_t!
          logits: (B, T, K) raw unnormalized logits
          h_next: (gru_layers, B, hidden_dim) recurrent state for step-by-step RL rollouts
        """
        e_x = self.interaction_emb(x_tokens)          # (B, T, emb_dim)
        e_t = F.relu(self.time_proj(time_gaps))       # (B, T, 16)
        features = [e_x, e_t]
        if self.include_difficulty:
            if question_difficulties is None or question_difficulties.shape != x_tokens.shape:
                raise ValueError('Provide one question difficulty per input interaction.')
            difficulty = question_difficulties.to(e_x).masked_fill(x_tokens == self.interaction_emb.padding_idx, 0)
            if not torch.isfinite(difficulty).all():
                raise ValueError('Question difficulties must be finite for answered items.')
            features.append(difficulty.unsqueeze(-1))
        rnn_in = torch.cat(features, dim=-1)
        
        out, h_next = self.gru(rnn_in, h_prev)        # out: (B, T, hidden_dim)
        logits = self.out_head(self.hidden_head(self.dropout(out)))  # (B, T, K)
        mastery_probs = torch.sigmoid(logits)         # (B, T, K)
        return mastery_probs, logits, h_next


def next_response_logits(model, x_seq, time_gaps, next_concepts, question_difficulties=None):
    features = {} if question_difficulties is None else {'question_difficulties': question_difficulties}
    _, logits, _ = model(x_seq, time_gaps, **features)
    return logits.gather(-1, next_concepts.unsqueeze(-1)).squeeze(-1)


def train_kt_step(model, optimizer, x_seq, time_gaps, next_concepts, next_responses, pad_mask, question_difficulties=None):
    """
    Single batch update on historical logs:
      x_seq:          (B, T-1) interactions at steps 1..T-1
      time_gaps:      (B, T-1, 2) elapsed time features
      next_concepts:  (B, T-1) concept IDs c_{t+1} in [0, K-1] attempted at steps 2..T
      next_responses: (B, T-1) binary outcomes y_{t+1} in {0.0, 1.0} at steps 2..T
      pad_mask:       (B, T-1) boolean mask (True for valid steps, False for padded steps)
      question_difficulties: (B, T-1) IRT beta for interactions at steps 1..T-1
    """
    model.train()
    
    if optimizer is None:
        optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    optimizer.zero_grad()
    
    pred_logits = next_response_logits(model, x_seq, time_gaps, next_concepts, question_difficulties)
    
    # Compute Binary Cross-Entropy only on valid (non-padded) sequence steps
    loss = F.binary_cross_entropy_with_logits(
        pred_logits[pad_mask], 
        next_responses[pad_mask]
    )
    loss.backward()
    optimizer.step()
    return loss.item()


@torch.no_grad()
def update_rl_belief_state(frozen_kt_model, h_t, chosen_concept: int, outcome: int, delta_t_features: torch.Tensor,
                           *, question_difficulty: float | None = None):
    """
    Called inside your Gymnasium env.step(action) to update the student belief state k_{t+1}.
    """
    frozen_kt_model.eval()
    x_token = delta_t_features.new_tensor([[chosen_concept + frozen_kt_model.K * outcome]], dtype=torch.long)
    features = {} if question_difficulty is None else {
        'question_difficulties': delta_t_features.new_tensor([[question_difficulty]]),
    }
    # delta_t_features shape: (1, 1, 2)
    mastery_probs, _, h_next = frozen_kt_model(x_token, delta_t_features, h_t, **features)
    k_next = mastery_probs.squeeze(0).squeeze(0)  # Shape: (K,) vector in [0, 1]
    return k_next, h_next


class KTEpochMetrics(NamedTuple):
    log_loss: float
    interactions: int
    last_batch_loss: float


def train_kt_epoch(model, optimizer, dataloader, *, check_cancelled=None) -> KTEpochMetrics:
    """Train one epoch and weight each batch loss by its scored interactions."""
    if optimizer is None:
        optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    total_loss = 0.0
    interactions = 0
    last_batch_loss = None
    for batch in dataloader:
        if check_cancelled is not None:
            check_cancelled()
        valid = int(batch[4].sum().item())
        if valid == 0:
            continue
        last_batch_loss = train_kt_step(model, optimizer, *batch)
        total_loss += last_batch_loss * valid
        interactions += valid

    if last_batch_loss is None:
        raise ValueError("At least one valid training interaction is required.")
    return KTEpochMetrics(total_loss / interactions, interactions, last_batch_loss)


def train_kt(model, optimizer, dataloader, *, concept_index=None, checkpoint_path=None):
    """Train for one pass over batches with optional IRT difficulties as a sixth tensor."""
    if checkpoint_path is not None and concept_index is None:
        raise ValueError("concept_index is required to save a checkpoint.")

    metrics = train_kt_epoch(model, optimizer, dataloader)
    if checkpoint_path is not None:
        save_kt_checkpoint(model, concept_index, Path(checkpoint_path))
    return metrics.last_batch_loss


def save_kt_checkpoint(model, concept_index, destination):
    if isinstance(destination, Path):
        destination.parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "model_state_dict": model.state_dict(),
        "model_config": {
            "num_concepts": model.K,
            "emb_dim": model.interaction_emb.embedding_dim,
            "hidden_dim": model.gru.hidden_size,
            "include_difficulty": model.include_difficulty,
            "hidden_layers": model.hidden_layers,
            "gru_layers": model.gru.num_layers,
        },
        "concept_index": concept_index,
    }, destination)

import torch
import torch.nn as nn
import torch.nn.functional as F
from pathlib import Path


class ForgettingAwareDKT(nn.Module):
    """
    Lightweight DKT-Forget model that outputs the K-dimensional 
    mastery vector k_t for an RL Belief-State MDP.
    """
    def __init__(self, num_concepts: int, emb_dim: int = 64, hidden_dim: int = 128):
        super().__init__()
        self.K = num_concepts
        # 2*K interaction tokens: [0..K-1] = incorrect, [K..2K-1] = correct
        # +1 index (2*K) reserved for padding
        self.interaction_emb = nn.Embedding(2 * num_concepts + 1, emb_dim, padding_idx=2 * num_concepts)
        
        # Continuous time-gap projection (log elapsed time since last attempt & concept repeat gap)
        self.time_proj = nn.Linear(2, 16)
        
        self.gru = nn.GRU(emb_dim + 16, hidden_dim, batch_first=True)
        self.dropout = nn.Dropout(0.2)
        self.out_head = nn.Linear(hidden_dim, num_concepts)

    def forward(self, x_tokens: torch.Tensor, time_gaps: torch.Tensor, h_prev: torch.Tensor = None):
        """
        x_tokens: (B, T) integer tensor in [0, 2K]
        time_gaps: (B, T, 2) float tensor of [log(delta_t_total + 1), log(delta_t_concept + 1)]
        Returns:
          mastery_probs: (B, T, K) in [0, 1] -> This is your RL belief state k_t!
          logits: (B, T, K) raw unnormalized logits
          h_next: (1, B, hidden_dim) recurrent hidden state for step-by-step RL rollouts
        """
        e_x = self.interaction_emb(x_tokens)          # (B, T, emb_dim)
        e_t = F.relu(self.time_proj(time_gaps))       # (B, T, 16)
        rnn_in = torch.cat([e_x, e_t], dim=-1)        # (B, T, emb_dim + 16)
        
        out, h_next = self.gru(rnn_in, h_prev)        # out: (B, T, hidden_dim)
        logits = self.out_head(self.dropout(out))     # (B, T, K)
        mastery_probs = torch.sigmoid(logits)         # (B, T, K)
        return mastery_probs, logits, h_next


def train_kt_step(model, optimizer, x_seq, time_gaps, next_concepts, next_responses, pad_mask):
    """
    Single batch update on historical logs:
      x_seq:          (B, T-1) interactions at steps 1..T-1
      time_gaps:      (B, T-1, 2) elapsed time features
      next_concepts:  (B, T-1) concept IDs c_{t+1} in [0, K-1] attempted at steps 2..T
      next_responses: (B, T-1) binary outcomes y_{t+1} in {0.0, 1.0} at steps 2..T
      pad_mask:       (B, T-1) boolean mask (True for valid steps, False for padded steps)
    """
    model.train()
    
    if optimizer is None:
        optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    optimizer.zero_grad()
    
    _, logits, _ = model(x_seq, time_gaps)            # logits: (B, T-1, K)
    
    # Gather the predicted logit specifically for the concept attempted at t+1
    pred_logits = torch.gather(logits, dim=-1, index=next_concepts.unsqueeze(-1)).squeeze(-1)
    
    # Compute Binary Cross-Entropy only on valid (non-padded) sequence steps
    loss = F.binary_cross_entropy_with_logits(
        pred_logits[pad_mask], 
        next_responses[pad_mask]
    )
    loss.backward()
    optimizer.step()
    return loss.item()


@torch.no_grad()
def update_rl_belief_state(frozen_kt_model, h_t, chosen_concept: int, outcome: int, delta_t_features: torch.Tensor):
    """
    Called inside your Gymnasium env.step(action) to update the student belief state k_{t+1}.
    """
    frozen_kt_model.eval()
    x_token = torch.tensor([[chosen_concept + frozen_kt_model.K * outcome]], dtype=torch.long)
    # delta_t_features shape: (1, 1, 2)
    mastery_probs, _, h_next = frozen_kt_model(x_token, delta_t_features, h_t)
    k_next = mastery_probs.squeeze(0).squeeze(0)  # Shape: (K,) vector in [0, 1]
    return k_next, h_next


def train_kt(model, optimizer, dataloader, *, concept_index=None, checkpoint_path=None):
    if checkpoint_path is not None and concept_index is None:
        raise ValueError("concept_index is required to save a checkpoint.")

    if optimizer is None:
        optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)

    loss = None
    for batch in dataloader:
        x_seq, time_gaps, next_concepts, next_responses, pad_mask = batch
        loss = train_kt_step(
            model, optimizer, x_seq, time_gaps,
            next_concepts, next_responses, pad_mask,
        )

    if loss is None:
        raise ValueError("At least one training batch is required.")

    if checkpoint_path is not None:
        path = Path(checkpoint_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.save({
            "model_state_dict": model.state_dict(),
            "model_config": {
                "num_concepts": model.K,
                "emb_dim": model.interaction_emb.embedding_dim,
                "hidden_dim": model.gru.hidden_size,
            },
            "concept_index": concept_index,
        }, path)
    return loss

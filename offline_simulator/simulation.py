"""Shared learner simulation, DKT training, and policy reports."""

from collections import Counter, defaultdict, deque
from contextlib import contextmanager
from contextvars import ContextVar
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import UTC, datetime
from hashlib import sha256
import json
from math import exp, isfinite, log, log1p
from pathlib import Path
from random import Random
import re
from statistics import mean, pstdev
from tempfile import NamedTemporaryFile
from threading import Event
from typing import Annotated, Literal, NamedTuple, Sequence, get_args
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator
import torch
from torch import nn
from torch.nn.utils.rnn import pad_sequence

if __package__:
    from .knowledge_tracer import (
        ForgettingAwareDKT, next_response_logits, save_kt_checkpoint, train_kt_epoch, update_rl_belief_state,
    )
else:
    from knowledge_tracer import (
        ForgettingAwareDKT, next_response_logits, save_kt_checkpoint, train_kt_epoch, update_rl_belief_state,
    )


CONCEPTS = (2, 9, 11)
CURRICULUM_ID = 1
ASSESSMENT_TIERS = (1, 2)
MASTERY_HALF_LIFE_HOURS = 72
GAMMA = 0.95
LEARNING_RATE = 0.001
BATCH_SIZE = 32
REPLAY_CAPACITY = 10_000
TARGET_UPDATE_STEPS = 100
MIN_EPSILON = 0.05
PPO_LEARNING_RATE = 0.0003
PPO_ROLLOUT_EPISODES = 16
PPO_BATCH_SIZE = 64
PPO_UPDATE_EPOCHS = 4
PPO_GAE_LAMBDA = 0.95
PPO_CLIP = 0.2
PPO_VALUE_WEIGHT = 0.5
PPO_ENTROPY_WEIGHT = 0.01
PPO_MAX_GRAD_NORM = 0.5
KT_EPOCHS = 5
KT_BATCH_SIZE = 32
KT_LEARNING_RATE = 0.001
KT_EARLY_STOPPING_PATIENCE = 5
DKT_MAX_HIDDEN_LAYERS = 8
DKT_MAX_HIDDEN_UNITS = 1024


class TrainingCancelled(Exception):
    pass


training_cancel_event: ContextVar[Event | None] = ContextVar('training_cancel_event', default=None)


def check_training_cancelled():
    event = training_cancel_event.get()
    if event is not None and event.is_set():
        raise TrainingCancelled


TrainingAlgorithm = Literal['dqn', 'double-dqn', 'ppo']
NetworkArchitecture = Literal['standard', 'dueling']
KTTraining = Literal['standard', 'difficulty']
RewardMode = Literal['mastery-change', 'terminal-assessment']
RewardSelection = RewardMode | Literal['compare-both']
REWARD_LABELS = {
    'mastery-change': 'Mastery change',
    'terminal-assessment': 'Terminal assessment gain',
}
ESTIMATOR_LABELS = {
    'smoothed': 'Smoothed correctness',
    'standard': 'DKT without difficulty',
    'difficulty': 'DKT with IRT difficulty',
}


def build_action_mask(actions, prerequisites, estimated_mastery, available_pairs):
    return [(concept_id, tier) in available_pairs and all(estimated_mastery.get(parent_id, 0.0) >= 0.55 for parent_id in prerequisites.get(concept_id, ()))
        for concept_id, tier in actions]


def choose_uniform_action(action_mask, rng):
    valid_ids = [action_id for action_id, allowed in enumerate(action_mask) if allowed]

    return rng.choice(valid_ids) if valid_ids else None


def simulate_correct(question, retained_mastery, student_rng):
    mastery = min(0.98, max(0.02, retained_mastery))
    theta = min(3.0, max(-3.0, log(mastery / (1.0 - mastery))))

    alpha = question["irt_discrimination_alpha"]
    beta = question["irt_difficulty_beta"]
    guess = question["guessing_prob_c"]
    slip = 0.05

    logistic = 1.0 / (1.0 + exp(-alpha * (theta - beta)))
    p_correct = guess + (1.0 - guess - slip) * logistic
    return student_rng.random() < p_correct


def retained_mastery(mastery: float, hours: float) -> float:
    return mastery * 2 ** (-hours / MASTERY_HALF_LIFE_HOURS)


def mastery_decay(starting_mastery: float) -> dict:
    return {
        'half_life_hours': MASTERY_HALF_LIFE_HOURS,
        'points': [
            {'hours': hours, 'mastery': retained_mastery(starting_mastery, hours)}
            for hours in range(0, 25, 4)
        ],
    }


def smoothed_correctness(correct: int, attempts: int) -> float:
    return (1 + correct) / (2 + attempts)


@dataclass
class QuestionBank:
    prelearn: list[dict]
    practice: dict[tuple[int, int], list[dict]]
    assessment: list[dict]
    prerequisites: dict[int, list[int]]
    concept_names: dict[int, str] = field(default_factory=dict)
    training_assessment: list[dict] = field(default_factory=list)

    @property
    def concepts(self) -> tuple[int, ...]:
        return tuple(dict.fromkeys(question['concept_id'] for question in self.prelearn))

    @property
    def difficulty_tiers(self) -> set[int]:
        return {tier for _, tier in self.practice}


QUESTION_FIELDS = (
    'question_id', 'concept_id', 'difficulty_tier', 'irt_difficulty_beta',
    'irt_discrimination_alpha', 'guessing_prob_c', 'expected_time_sec', 'is_assessment',
)


def assemble_question_bank(scope: Sequence[int], concept_names: dict[int, str],
                           questions: list[dict], edges: list[dict]) -> QuestionBank:
    practice = defaultdict(list)
    assessment_by_action = defaultdict(list)
    training_by_action = defaultdict(list)
    for row in sorted(questions, key=lambda row: (row['concept_id'], row['difficulty_tier'], row['question_id'])):
        question = {key: row[key] for key in QUESTION_FIELDS}
        action = (question['concept_id'], question['difficulty_tier'])
        if row.get('is_training_assessment', False):
            pool = training_by_action
        else:
            pool = assessment_by_action if question['is_assessment'] else practice
        pool[action].append(question)

    prelearn, assessment, training_assessment = [], [], []
    for concept in scope:
        for tier in ASSESSMENT_TIERS:
            action = (concept, tier)
            if not practice[action] or not assessment_by_action[action]:
                raise ValueError(f'Concept {concept} needs matched prelearn and assessment questions for tier {tier}.')
            prelearn.append(practice[action].pop(0))
            assessment.append(assessment_by_action[action][0])
            if training_by_action[action]:
                training_assessment.append(training_by_action[action][0])

    # Prerequisites outside the selected concepts are treated as already met.
    prerequisites = defaultdict(list)
    for edge in edges:
        prerequisites[edge['concept_id']].append(edge['prerequisite_concept_id'])
    practice = {action: items for action, items in practice.items() if items}
    missing_practice = set(scope) - {concept for concept, _ in practice}
    if missing_practice:
        raise ValueError(f'Concepts {", ".join(map(str, sorted(missing_practice)))} need additional practice questions.')
    return QuestionBank(prelearn, practice, assessment, dict(prerequisites), concept_names, training_assessment)


def require_training_assessment(bank: QuestionBank):
    covered = {(question['concept_id'], question['difficulty_tier']) for question in bank.training_assessment}
    missing = [(concept, tier) for concept in bank.concepts for tier in ASSESSMENT_TIERS if (concept, tier) not in covered]
    if missing:
        raise ValueError('Terminal assessment reward requires separate easy and medium training assessments for each selected concept. Apply the curriculum question seed.')


def selected_reward_modes(selection: RewardSelection) -> tuple[RewardMode, ...]:
    return ('mastery-change', 'terminal-assessment') if selection == 'compare-both' else (selection,)


def load_knowledge_tracer(source, concepts: Sequence[int] | None = None):
    checkpoint = torch.load(source, map_location='cpu', weights_only=True)
    concept_index = checkpoint['concept_index']
    missing = set(CONCEPTS if concepts is None else concepts) - concept_index.keys()
    if missing:
        raise ValueError(f'Choose a DKT checkpoint that includes concept IDs {", ".join(map(str, sorted(missing)))}.')
    model = ForgettingAwareDKT(**checkpoint['model_config'])
    model.load_state_dict(checkpoint['model_state_dict'])
    return model.eval(), concept_index


class KTInteraction(NamedTuple):
    concept_id: int
    correct: bool
    time_gaps: tuple[float, float]
    difficulty: float


class SimulatedLearner:
    def __init__(self, bank: QuestionBank, seed: int, budget: int, tracer=None, *,
                 history: list[KTInteraction] | None = None, collect_metrics: bool = False):
        check_training_cancelled()
        profile_rng = Random(f'{seed}:profile')
        prelearn_rng = Random(f'{seed}:prelearn')
        practice_rng = Random(f'{seed}:items')
        self.response_rng = Random(f'{seed}:responses')
        self.assessment_rng = Random(f'{seed}:assessment')
        self.concepts = bank.concepts
        self.mastery = {concept: profile_rng.betavariate(2, 2) for concept in self.concepts}
        self.learning_rate = profile_rng.uniform(0.12, 0.32)
        self.bank = bank
        self.budget = budget
        self.steps = 0
        self.elapsed_hours = 0.0
        self.last_answer = {}
        self.totals = dict.fromkeys(self.concepts, 0)
        self.correct = dict.fromkeys(self.concepts, 0)
        self.estimates = dict.fromkeys(self.concepts, 0.5)
        self.mastery_history = {concept: deque(maxlen=6) for concept in self.concepts} if collect_metrics else None
        self.tracer = tracer
        self.history = history
        self.hidden = None
        self.actions = tuple(sorted(bank.practice))
        self.available = {action: practice_rng.sample(items, len(items)) for action, items in bank.practice.items()}
        for question in bank.prelearn:
            correct = simulate_correct(question, self.mastery[question['concept_id']], prelearn_rng)
            self.observe_answer(question, correct)
        self.prelearn_pct = 100 * sum(self.correct.values()) / len(bank.prelearn)

    def observe_answer(self, question: dict, correct: bool):
        concept = question['concept_id']
        duration = question['expected_time_sec'] / 3600
        self.elapsed_hours += duration
        self.totals[concept] += 1
        self.correct[concept] += int(correct)
        if self.history is not None or self.tracer is not None:
            concept_gap = self.elapsed_hours - self.last_answer.get(concept, self.elapsed_hours)
            answer_gap = duration if self.last_answer else 0.0
            time_features = (log1p(answer_gap), log1p(concept_gap))
            if self.history is not None:
                self.history.append(KTInteraction(concept, correct, time_features, question['irt_difficulty_beta']))

        if self.tracer is None:
            self.estimates[concept] = smoothed_correctness(self.correct[concept], self.totals[concept])
        else:
            model, concept_index = self.tracer
            gaps = torch.tensor([[time_features]], dtype=torch.float32)
            mastery, self.hidden = update_rl_belief_state(
                model, self.hidden, concept_index[concept], int(correct), gaps,
                question_difficulty=question['irt_difficulty_beta'] if model.include_difficulty else None,
            )
            self.estimates = {concept: mastery[concept_index[concept]].item() for concept in self.concepts}
        self.last_answer[concept] = self.elapsed_hours
        if self.mastery_history is not None:
            for concept_id, estimate in self.estimates.items():
                self.mastery_history[concept_id].append(estimate)

    def state(self):
        estimates = tuple(self.estimates[concept] for concept in self.concepts)
        max_attempts = self.budget + len(self.bank.prelearn)
        attempts = tuple(self.totals[concept] / max_attempts for concept in self.concepts)
        return (*estimates, *attempts, (self.budget - self.steps) / self.budget)

    def action_mask(self):
        if self.steps >= self.budget:
            return [False] * len(self.actions)
        available_pairs = {action for action in self.actions if self.available[action]}
        return build_action_mask(self.actions, self.bank.prerequisites, self.estimates, available_pairs)

    def step(self, action_id: int):
        check_training_cancelled()
        action = self.actions[action_id]
        concept, _ = action
        question = self.available[action].pop()
        old_estimate = mean(self.estimates.values())
        mastery = self.mastery[concept]
        correct = simulate_correct(question, mastery, self.response_rng)
        feedback = 1.0 if correct else 0.55
        self.mastery[concept] += self.learning_rate * (1 - mastery) * feedback
        self.observe_answer(question, correct)
        self.steps += 1
        return mean(self.estimates.values()) - old_estimate

    def delayed_assessment(self, delay_hours: float, *, questions: list[dict] | None = None, rng: Random | None = None):
        questions = self.bank.assessment if questions is None else questions
        rng = self.assessment_rng if rng is None else rng
        outcomes = defaultdict(list)
        for question in questions:
            concept = question['concept_id']
            mastery_at_assessment = retained_mastery(self.mastery[concept], delay_hours)
            correct = simulate_correct(question, mastery_at_assessment, rng)
            outcomes[concept].append(correct)
        overall = 100 * sum(sum(answers) for answers in outcomes.values()) / len(questions)
        return {
            'prelearn_pct': self.prelearn_pct,
            'delayed_pct': overall,
            'gain_pp': overall - self.prelearn_pct,
            'q_learning_delayed_pct': 100 * mean(outcomes[11]) if 11 in outcomes else None,
            'practice_steps': self.steps,
        }


def kt_batches(bank, seeds, budget, concept_index):
    padding = 2 * len(concept_index)
    for offset in range(0, len(seeds), KT_BATCH_SIZE):
        tokens, gaps, concepts, responses, difficulties = [], [], [], [], []
        for seed in seeds[offset:offset + KT_BATCH_SIZE]:
            history: list[KTInteraction] = []
            learner = SimulatedLearner(bank, seed, budget, history=history)
            actions = Random(f'{seed}:uniform-policy')
            mask = learner.action_mask()
            while any(mask):
                learner.step(choose_uniform_action(mask, actions))
                mask = learner.action_mask()

            concept_ids = torch.tensor([concept_index[step.concept_id] for step in history])
            outcomes = torch.tensor([int(step.correct) for step in history])
            tokens.append(concept_ids[:-1] + len(concept_index) * outcomes[:-1])
            gaps.append(torch.tensor([step.time_gaps for step in history[:-1]], dtype=torch.float32))
            difficulties.append(torch.tensor([step.difficulty for step in history[:-1]], dtype=torch.float32))
            concepts.append(concept_ids[1:])
            responses.append(outcomes[1:].float())

        x_seq = pad_sequence(tokens, batch_first=True, padding_value=padding)
        yield (x_seq, pad_sequence(gaps, batch_first=True), pad_sequence(concepts, batch_first=True),
               pad_sequence(responses, batch_first=True), x_seq != padding, pad_sequence(difficulties, batch_first=True))


@torch.no_grad()
def score_kt(model, batches):
    log_loss = 0.0
    interactions = 0
    for x_seq, time_gaps, next_concepts, next_responses, mask, difficulties in batches:
        check_training_cancelled()
        logits = next_response_logits(model, x_seq, time_gaps, next_concepts, difficulties)
        log_loss += nn.functional.binary_cross_entropy_with_logits(logits[mask], next_responses[mask], reduction='sum').item()
        interactions += int(mask.sum())
    return {'next_answer_log_loss': log_loss / interactions, 'evaluated_interactions': interactions}


def score_smoothed_kt(batches, concept_count: int):
    losses = []
    for tokens, _, next_concepts, next_responses, mask, _ in batches:
        check_training_cancelled()
        for history, concepts, responses, present in zip(
            tokens.tolist(), next_concepts.tolist(), next_responses.tolist(), mask.tolist(), strict=True,
        ):
            correct = [0] * concept_count
            totals = [0] * concept_count
            for token, concept, response, valid in zip(history, concepts, responses, present, strict=True):
                if valid:
                    outcome, observed = divmod(token, concept_count)
                    correct[observed] += outcome
                    totals[observed] += 1
                    prediction = smoothed_correctness(correct[concept], totals[concept])
                    losses.append(-log(prediction) if response else -log1p(-prediction))
    return mean(losses)


def fit_dkt(training, validation, concept_index, mode: KTTraining, initialization_seed: int, *,
            epochs: int = KT_EPOCHS, hidden_layers: Sequence[int] = (), gru_layers: int = 1,
            early_stopping: bool = False, patience: int = KT_EARLY_STOPPING_PATIENCE):
    if epochs < 1:
        raise ValueError('DKT epochs must be positive.')
    if type(patience) is not int or patience < 1:
        raise ValueError('DKT early stopping patience must be a positive integer.')
    torch.manual_seed(initialization_seed)
    model = ForgettingAwareDKT(
        len(concept_index), include_difficulty=mode == 'difficulty', hidden_layers=hidden_layers, gru_layers=gru_layers,
    )
    optimizer = torch.optim.Adam(model.parameters(), lr=KT_LEARNING_RATE)
    history = []
    best_loss = float('inf')
    best_epoch = 0
    best_weights = None
    for epoch in range(1, epochs + 1):
        training_metrics = train_kt_epoch(model, optimizer, training, check_cancelled=check_training_cancelled)
        validation_metrics = score_kt(model.eval(), validation)
        validation_loss = validation_metrics['next_answer_log_loss']
        if not isfinite(training_metrics.log_loss) or not isfinite(validation_loss):
            raise ValueError(f'DKT log loss became non-finite at epoch {epoch}.')
        history.append({
            'epoch': epoch,
            'training_log_loss': training_metrics.log_loss,
            'training_interactions': training_metrics.interactions,
            'validation_log_loss': validation_loss,
            'validation_interactions': validation_metrics['evaluated_interactions'],
        })
        if early_stopping:
            if validation_loss < best_loss:
                best_loss = validation_loss
                best_epoch = epoch
                best_weights = deepcopy(model.state_dict())
            elif epoch - best_epoch >= patience:
                break

    if best_weights is not None:
        model.load_state_dict(best_weights)
    fit = {
        'early_stopping': early_stopping,
        'patience': patience if early_stopping else None,
        'max_epochs': epochs,
        'epochs_trained': len(history),
        'selected_epoch': best_epoch if early_stopping else len(history),
        'stopped_early': len(history) < epochs,
    }
    return model, history, fit


def train_simulated_kt(bank, mode: KTTraining, episodes, eval_learners, budget, seed, eval_seed, *,
                       epochs: int = KT_EPOCHS, hidden_layers: Sequence[int] = (), gru_layers: int = 1,
                       early_stopping: bool = False, patience: int = KT_EARLY_STOPPING_PATIENCE):
    # Use disjoint learner populations for DKT fitting, DKT validation, and policy runs.
    training_seeds = Random(f'{seed}:kt-train').sample(range(2**33, 2**34), episodes)
    validation_seeds = Random(f'{eval_seed}:kt-eval').sample(range(2**34, 2**35), eval_learners)
    concept_index = {concept: index for index, concept in enumerate(bank.concepts)}
    training = list(kt_batches(bank, training_seeds, budget, concept_index))
    validation_batches = list(kt_batches(bank, validation_seeds, budget, concept_index))
    model, history, fit = fit_dkt(
        training, validation_batches, concept_index, mode, seed,
        epochs=epochs, hidden_layers=hidden_layers, gru_layers=gru_layers,
        early_stopping=early_stopping, patience=patience,
    )
    selected = history[fit['selected_epoch'] - 1]
    validation = {
        'training_learners': episodes,
        'validation_learners': eval_learners,
        'epochs': epochs,
        'batch_size': KT_BATCH_SIZE,
        'learning_rate': KT_LEARNING_RATE,
        'next_answer_log_loss': selected['validation_log_loss'],
        'evaluated_interactions': selected['validation_interactions'],
        'epoch_log_loss': history,
        'fit': fit,
    }
    return (model, concept_index), validation


class Transition(NamedTuple):
    state: tuple[float, ...]
    action: int
    reward: float
    next_state: tuple[float, ...]
    next_mask: list[bool]


class DuelingDQN(nn.Module):
    def __init__(self, state_size: int, action_count: int):
        super().__init__()
        self.features = nn.Sequential(nn.Linear(state_size, 64), nn.ReLU())
        self.value = nn.Sequential(nn.Linear(64, 64), nn.ReLU(), nn.Linear(64, 1))
        self.advantage = nn.Sequential(nn.Linear(64, 64), nn.ReLU(), nn.Linear(64, action_count))

    def forward(self, state: torch.Tensor) -> torch.Tensor:
        features = self.features(state)
        advantage = self.advantage(features)
        return self.value(features) + (advantage - advantage.mean(dim=-1, keepdim=True))


def make_dqn(action_count: int, *, architecture: NetworkArchitecture = 'standard', concept_count: int | None = None):
    state_size = 2 * (len(CONCEPTS) if concept_count is None else concept_count) + 1
    if architecture == 'dueling':
        return DuelingDQN(state_size, action_count)
    return nn.Sequential(
        nn.Linear(state_size, 64), nn.ReLU(), nn.Linear(64, 64),
        nn.ReLU(), nn.Linear(64, action_count),
    )


@torch.no_grad()
def greedy_action(model, state, mask):
    values = model(torch.tensor(state, dtype=torch.float32))
    return values.masked_fill(~torch.tensor(mask, dtype=torch.bool), -torch.inf).argmax().item()


def update_dqn(model, target, optimizer, batch, *, double_dqn=False):
    states, actions, rewards, next_states, next_masks = zip(*batch)
    q_values = model(torch.tensor(states, dtype=torch.float32))
    chosen_q = q_values.gather(1, torch.tensor(actions).unsqueeze(1)).squeeze(1)
    with torch.no_grad():
        mask = torch.tensor(next_masks, dtype=torch.bool)
        next_state_batch = torch.tensor(next_states, dtype=torch.float32)
        target_q = target(next_state_batch)
        if double_dqn:
            online_q = model(next_state_batch).masked_fill(~mask, -torch.inf)
            next_actions = online_q.argmax(dim=1, keepdim=True)
            next_value = target_q.gather(1, next_actions).squeeze(1)
        else:
            next_value = target_q.masked_fill(~mask, -torch.inf).max(dim=1).values
        next_value = next_value.masked_fill(~mask.any(dim=1), 0.0)
        targets = torch.tensor(rewards, dtype=torch.float32) + GAMMA * next_value
    loss = nn.functional.smooth_l1_loss(chosen_q, targets)
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()


def training_reward(learner, mastery_change, next_mask, reward_mode, delay_hours, seed):
    if reward_mode == 'mastery-change':
        return mastery_change
    if any(next_mask):
        return 0.0
    assessment = learner.delayed_assessment(
        delay_hours, questions=learner.bank.training_assessment, rng=Random(f'{seed}:training-assessment'),
    )
    return assessment['gain_pp'] / 100


def train_dqn(bank, seeds, budget, policy_seed, tracer, *, double_dqn=False,
              architecture: NetworkArchitecture = 'standard', reward_mode: RewardMode = 'mastery-change',
              delay_hours: float = 24.0):
    if reward_mode == 'terminal-assessment':
        require_training_assessment(bank)
    torch.manual_seed(policy_seed)
    rng = Random(policy_seed)
    model = make_dqn(len(bank.practice), architecture=architecture, concept_count=len(bank.concepts))
    target = make_dqn(len(bank.practice), architecture=architecture, concept_count=len(bank.concepts)).eval()
    target.load_state_dict(model.state_dict())
    optimizer = torch.optim.Adam(model.parameters(), lr=LEARNING_RATE)
    replay = deque(maxlen=REPLAY_CAPACITY)
    updates = 0
    returns = []
    for episode, seed in enumerate(seeds):
        learner = SimulatedLearner(bank, seed, budget, tracer)
        epsilon = max(MIN_EPSILON, 1 - episode / max(1, len(seeds) - 1))
        total = 0.0
        mask = learner.action_mask()
        while any(mask):
            state = learner.state()
            if rng.random() < epsilon:
                action = choose_uniform_action(mask, rng)
            else:
                action = greedy_action(model, state, mask)
            mastery_change = learner.step(action)
            mask = learner.action_mask()
            reward = training_reward(learner, mastery_change, mask, reward_mode, delay_hours, seed)
            replay.append(Transition(state, action, reward, learner.state(), mask))
            total += reward
            if len(replay) >= BATCH_SIZE:
                update_dqn(model, target, optimizer, rng.sample(replay, BATCH_SIZE), double_dqn=double_dqn)
                updates += 1
                if updates % TARGET_UPDATE_STEPS == 0:
                    target.load_state_dict(model.state_dict())
        returns.append(total)
    return model.eval(), returns, updates


class PPOActorCritic(nn.Module):
    def __init__(self, state_size: int, action_count: int):
        super().__init__()
        self.features = nn.Sequential(nn.Linear(state_size, 64), nn.ReLU(), nn.Linear(64, 64), nn.ReLU())
        self.actor = nn.Linear(64, action_count)
        self.critic = nn.Linear(64, 1)

    def forward(self, states):
        return self.actor(self.features(states))

    def distribution_and_value(self, states, masks):
        features = self.features(states)
        logits = self.actor(features).masked_fill(~masks, -torch.inf)
        return torch.distributions.Categorical(logits=logits), self.critic(features).squeeze(-1)


class PPOStep(NamedTuple):
    state: tuple[float, ...]
    mask: list[bool]
    action: int
    reward: float
    value: float
    log_probability: float


def ppo_advantages(trajectory: list[PPOStep]) -> list[float]:
    # Each trajectory is a complete learner episode, so its terminal value is zero.
    advantage = 0.0
    next_value = 0.0
    advantages = []
    for step in reversed(trajectory):
        residual = step.reward + GAMMA * next_value - step.value
        advantage = residual + GAMMA * PPO_GAE_LAMBDA * advantage
        advantages.append(advantage)
        next_value = step.value
    return list(reversed(advantages))


def update_ppo(model, optimizer, steps: list[PPOStep], advantages: list[float]) -> int:
    if not steps:
        return 0

    states, masks, actions, _, values, old_log_probs = zip(*steps)
    states = torch.tensor(states, dtype=torch.float32)
    masks = torch.tensor(masks, dtype=torch.bool)
    actions = torch.tensor(actions)
    old_log_probs = torch.tensor(old_log_probs, dtype=torch.float32)
    advantages = torch.tensor(advantages, dtype=torch.float32)
    targets = advantages + torch.tensor(values, dtype=torch.float32)
    if len(steps) > 1:
        advantages = (advantages - advantages.mean()) / (advantages.std(unbiased=False) + 1e-8)

    updates = 0
    for _ in range(PPO_UPDATE_EPOCHS):
        for indices in torch.randperm(len(steps)).split(PPO_BATCH_SIZE):
            check_training_cancelled()
            policy, values = model.distribution_and_value(states[indices], masks[indices])
            ratio = (policy.log_prob(actions[indices]) - old_log_probs[indices]).exp()
            weighted_advantages = advantages[indices]
            policy_loss = -torch.minimum(
                ratio * weighted_advantages, ratio.clamp(1 - PPO_CLIP, 1 + PPO_CLIP) * weighted_advantages,
            ).mean()
            value_loss = nn.functional.mse_loss(values, targets[indices])
            loss = policy_loss + PPO_VALUE_WEIGHT * value_loss - PPO_ENTROPY_WEIGHT * policy.entropy().mean()
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), PPO_MAX_GRAD_NORM)
            optimizer.step()
            updates += 1
    return updates


def train_ppo(bank, seeds, budget, policy_seed, tracer, *, reward_mode: RewardMode = 'mastery-change',
              delay_hours: float = 24.0):
    if reward_mode == 'terminal-assessment':
        require_training_assessment(bank)
    torch.manual_seed(policy_seed)
    model = PPOActorCritic(2 * len(bank.concepts) + 1, len(bank.practice))
    optimizer = torch.optim.Adam(model.parameters(), lr=PPO_LEARNING_RATE)
    rollout, advantages, returns = [], [], []
    updates = 0
    for episode, seed in enumerate(seeds, start=1):
        learner = SimulatedLearner(bank, seed, budget, tracer)
        mask = learner.action_mask()
        trajectory = []
        while any(mask):
            state = learner.state()
            with torch.no_grad():
                distribution, value = model.distribution_and_value(
                    torch.tensor(state, dtype=torch.float32), torch.tensor(mask, dtype=torch.bool),
                )
                sampled = distribution.sample()
                action = sampled.item()
                log_probability = distribution.log_prob(sampled).item()
            mastery_change = learner.step(action)
            next_mask = learner.action_mask()
            reward = training_reward(learner, mastery_change, next_mask, reward_mode, delay_hours, seed)
            trajectory.append(PPOStep(state, mask, action, reward, value.item(), log_probability))
            mask = next_mask
        rollout.extend(trajectory)
        advantages.extend(ppo_advantages(trajectory))
        returns.append(sum(step.reward for step in trajectory))
        if episode % PPO_ROLLOUT_EPISODES == 0 or episode == len(seeds):
            updates += update_ppo(model, optimizer, rollout, advantages)
            rollout.clear()
            advantages.clear()
    return model.eval(), returns, updates


def evaluate_policy(bank, seeds, budget, delay_hours, tracer, model=None, *, collect_metrics: bool = False):
    results = []
    for seed in seeds:
        learner = SimulatedLearner(bank, seed, budget, tracer, collect_metrics=collect_metrics)
        prelearn_mastery = learner.estimates.copy()
        prelearn_counts = learner.totals.copy() if collect_metrics else None
        rng = Random(f'{seed}:uniform-policy')
        total = 0.0
        practice_counts = Counter()
        mask = learner.action_mask()
        while any(mask):
            if model is None:
                action = choose_uniform_action(mask, rng)
            else:
                action = greedy_action(model, learner.state(), mask)
            total += learner.step(action)
            practice_counts[learner.actions[action][1]] += 1
            mask = learner.action_mask()
        result = {
            'learner_seed': seed, 'episode_return': total,
            'estimated_mastery_by_concept': {
                'after_prelearn': prelearn_mastery,
                'after_practice': learner.estimates.copy(),
            },
            'practice_difficulty_counts': dict(practice_counts), **learner.delayed_assessment(delay_hours),
        }
        if prelearn_counts is not None and learner.mastery_history is not None:
            recorded_at = datetime.now(UTC).isoformat()
            result['concept_metrics'] = {
                concept: {
                    'recorded_responses': learner.totals[concept],
                    'practice_responses': learner.totals[concept] - prelearn_counts[concept],
                    'mastery_estimates': list(learner.mastery_history[concept]),
                    'latest_estimated_retention': retained_mastery(learner.estimates[concept], delay_hours),
                    'latest_estimated_at': recorded_at,
                    'difficulty_tiers': [tier for concept_id, tier in learner.actions if concept_id == concept],
                }
                for concept in learner.concepts
            }
        results.append(result)
    return results


def practice_difficulty_breakdown(counts: Counter, tiers=()):
    total = counts.total()
    return [
        {'difficulty_tier': tier, 'count': counts[tier], 'percentage': 100 * counts[tier] / total if total else None}
        for tier in sorted(set(tiers) | counts.keys())
    ]


def mean_concept_mastery(snapshots):
    values = {stage: defaultdict(list) for stage in ('after_prelearn', 'after_practice')}
    for snapshot in snapshots:
        for stage, by_concept in values.items():
            for concept, mastery in snapshot[stage].items():
                by_concept[int(concept)].append(mastery)
    return {stage: {concept: mean(scores) for concept, scores in items.items()} for stage, items in values.items()}


def summarize(results, difficulty_tiers=()):
    q_learning_scores = [row['q_learning_delayed_pct'] for row in results if row['q_learning_delayed_pct'] is not None]
    summary = {
        'learners': len(results),
        'mean_prelearn_pct': mean(row['prelearn_pct'] for row in results),
        'mean_delayed_pct': mean(row['delayed_pct'] for row in results),
        'mean_gain_pp': mean(row['gain_pp'] for row in results),
        'gain_sd_pp': pstdev(row['gain_pp'] for row in results),
        'mean_q_learning_delayed_pct': mean(q_learning_scores) if q_learning_scores else None,
        'mean_practice_steps': mean(row['practice_steps'] for row in results),
    }
    if all('practice_difficulty_counts' in row for row in results):
        counts = Counter()
        for row in results:
            counts.update({int(tier): count for tier, count in row['practice_difficulty_counts'].items()})
        summary['practice_difficulty'] = practice_difficulty_breakdown(counts, difficulty_tiers)
    if all('estimated_mastery_by_concept' in row for row in results):
        summary['estimated_mastery_by_concept'] = mean_concept_mastery(row['estimated_mastery_by_concept'] for row in results)
    return summary


def paired_gain_interval(differences, seed):
    if len(differences) < 2:
        return None
    rng = Random(f'{seed}:bootstrap')
    resample_count = 2_000
    means = sorted(mean(rng.choices(differences, k=len(differences))) for _ in range(resample_count))
    tail = int(resample_count * 0.025)
    return [means[tail], means[-tail - 1]]


def policy_evaluation_seeds(eval_seed: int, eval_learners: int) -> list[int]:
    return Random(f'{eval_seed}:eval').sample(range(2**32, 2**33), eval_learners)


def run_single_experiment(bank: QuestionBank, *, algorithm, episodes, eval_learners, practice_steps, delay_hours,
                          seed, eval_seed, kt_checkpoint=None, architecture: NetworkArchitecture = 'standard',
                          kt_training: KTTraining | None = None, dkt_epochs: int = KT_EPOCHS,
                          dkt_hidden_layers: Sequence[int] = (), dkt_gru_layers: int = 1,
                          dkt_early_stopping: bool = False,
                          dkt_early_stopping_patience: int = KT_EARLY_STOPPING_PATIENCE,
                          reward_mode: RewardMode = 'mastery-change', collect_metrics: bool = False):
    if kt_checkpoint is not None and kt_training is not None:
        raise ValueError('Choose a DKT checkpoint or train a new DKT model.')
    if (dkt_hidden_layers or dkt_gru_layers != 1) and kt_training is None:
        raise ValueError('Train a new DKT model to customize its layers.')
    if dkt_early_stopping and kt_training is None:
        raise ValueError('Train a new DKT model to use early stopping.')
    torch.set_num_threads(1)
    if reward_mode == 'terminal-assessment':
        require_training_assessment(bank)
    validation = None
    if kt_training is not None:
        tracer, validation = train_simulated_kt(
            bank, kt_training, episodes, eval_learners, practice_steps, seed, eval_seed,
            epochs=dkt_epochs, hidden_layers=dkt_hidden_layers, gru_layers=dkt_gru_layers,
            early_stopping=dkt_early_stopping, patience=dkt_early_stopping_patience,
        )
        belief_estimator = ESTIMATOR_LABELS[kt_training]
    elif kt_checkpoint is not None:
        tracer = load_knowledge_tracer(kt_checkpoint, bank.concepts)
        belief_estimator = f'Frozen DKT ({kt_checkpoint.name})'
    else:
        tracer = None
        belief_estimator = 'Beta(1, 1) smoothed correctness'
    return run_policy_experiment(
        bank, algorithm=algorithm, architecture=architecture, episodes=episodes,
        practice_steps=practice_steps, delay_hours=delay_hours, seed=seed, eval_seed=eval_seed,
        eval_seeds=policy_evaluation_seeds(eval_seed, eval_learners), tracer=tracer,
        belief_estimator=belief_estimator, kt_training=kt_training, validation=validation, reward_mode=reward_mode,
        collect_metrics=collect_metrics,
    )


def policy_result_key(algorithm: TrainingAlgorithm) -> str:
    return 'policy' if algorithm == 'ppo' else 'dqn'


def run_policy_experiment(bank, *, algorithm, architecture, episodes, practice_steps, delay_hours,
                          seed, eval_seed, eval_seeds, tracer, belief_estimator, kt_training=None,
                          validation=None, uniform=None, reward_mode: RewardMode = 'mastery-change',
                          collect_metrics: bool = False):
    train_seeds = Random(f'{seed}:train').sample(range(2**32), episodes)
    key = policy_result_key(algorithm)
    if algorithm == 'ppo':
        if architecture != 'standard':
            raise ValueError('PPO uses the standard actor-critic architecture.')
        model, returns, updates = train_ppo(
            bank, train_seeds, practice_steps, seed, tracer, reward_mode=reward_mode, delay_hours=delay_hours,
        )
        training_config = {
            'learning_rate': PPO_LEARNING_RATE, 'batch_size': PPO_BATCH_SIZE,
            'ppo': {
                'rollout_episodes': PPO_ROLLOUT_EPISODES, 'update_epochs': PPO_UPDATE_EPOCHS,
                'gae_lambda': PPO_GAE_LAMBDA, 'clip_range': PPO_CLIP, 'value_weight': PPO_VALUE_WEIGHT,
                'entropy_weight': PPO_ENTROPY_WEIGHT, 'max_grad_norm': PPO_MAX_GRAD_NORM,
                'evaluation_action': 'highest logit among valid actions',
            },
        }
    else:
        model, returns, updates = train_dqn(
            bank, train_seeds, practice_steps, seed, tracer, double_dqn=algorithm == 'double-dqn',
            architecture=architecture, reward_mode=reward_mode, delay_hours=delay_hours,
        )
        training_config = {
            'learning_rate': LEARNING_RATE, 'batch_size': BATCH_SIZE,
            'replay_capacity': REPLAY_CAPACITY, 'target_update_steps': TARGET_UPDATE_STEPS,
            'epsilon': {'start': 1.0, 'minimum': MIN_EPSILON, 'schedule': 'linear by episode'},
        }
    if uniform is None:
        uniform = evaluate_policy(bank, eval_seeds, practice_steps, delay_hours, tracer, collect_metrics=collect_metrics)
    policy = evaluate_policy(bank, eval_seeds, practice_steps, delay_hours, tracer, model, collect_metrics=collect_metrics)
    if reward_mode == 'terminal-assessment':
        # These are copies so one evaluation of uniform can serve both reward settings.
        uniform = [{**row, 'episode_return': row['gain_pp'] / 100} for row in uniform]
        policy = [{**row, 'episode_return': row['gain_pp'] / 100} for row in policy]
    paired_gains = [p['gain_pp'] - u['gain_pp'] for p, u in zip(policy, uniform, strict=True)]
    return {
        'config': {
            'algorithm': algorithm,
            'architecture': architecture,
            'seed': seed,
            'eval_seed': eval_seed,
            'training_episodes': episodes,
            'eval_learners': len(eval_seeds),
            'practice_budget': practice_steps,
            'assessment_delay_hours': delay_hours,
            'mastery_half_life_hours': MASTERY_HALF_LIFE_HOURS,
            'belief_estimator': belief_estimator,
            'kt_include_difficulty': tracer[0].include_difficulty if tracer else None,
            'dkt_gru_layers': tracer[0].gru.num_layers if tracer else None,
            'dkt_hidden_layers': tracer[0].hidden_layers if tracer else None,
            'kt_training': kt_training,
            'reward_mode': reward_mode,
            'reward': 'delayed assessment gain' if reward_mode == 'terminal-assessment' else 'change in mean estimated mastery',
            'concept_order': bank.concepts,
            'concept_names': bank.concept_names,
            'action_pairs': sorted(bank.practice),
            'in_scope_prerequisites': bank.prerequisites,
            'gamma': GAMMA,
            **training_config,
            'prelearn_question_ids': [item['question_id'] for item in bank.prelearn],
            'assessment_question_ids': [item['question_id'] for item in bank.assessment],
            'training_assessment_question_ids': [item['question_id'] for item in bank.training_assessment] if reward_mode == 'terminal-assessment' else [],
            'practice_question_ids': [item['question_id'] for pool in bank.practice.values() for item in pool],
        },
        'training': {'optimizer_updates': updates, 'episode_returns': returns},
        'knowledge_tracer': validation,
        'uniform': {'summary': summarize(uniform, bank.difficulty_tiers), 'learners': uniform},
        key: {'summary': summarize(policy, bank.difficulty_tiers), 'learners': policy},
        f'{key}_minus_uniform_gain_pp': mean(paired_gains),
        'paired_gain_bootstrap_95pct_interval_pp': paired_gain_interval(paired_gains, eval_seed),
    }


def create_run_directories(runs_dir: Path):
    for algorithm in get_args(TrainingAlgorithm):
        architectures = ('standard',) if algorithm == 'ppo' else get_args(NetworkArchitecture)
        for architecture in architectures:
            (runs_dir / algorithm / architecture).mkdir(parents=True, exist_ok=True)


def filename_component(value, max_length):
    text = str(value)
    safe = re.sub(r'[^a-zA-Z0-9.+-]+', '-', text).strip('.') or 'default'
    if len(safe) <= max_length:
        return safe
    suffix = sha256(text.encode()).hexdigest()[:8]
    return safe[:max_length - len(suffix) - 1] + '-' + suffix


def archive_run(report, completed_at: datetime, checkpoint: Path | None = None, *,
                runs_dir: Path, run_id: str | None = None, write=None):
    config = report['config']
    algorithm, architecture = config['algorithm'], config['architecture']
    concepts = filename_component('-'.join(map(str, config['concept_order'])), 28)
    estimator = 'smoothed'
    if config.get('kt_training'):
        estimator = f'dkt-{config["kt_training"]}'
    elif checkpoint is not None:
        model_name = filename_component(checkpoint.stem, 20)
        estimator = f'dkt-difficulty-{model_name}' if config.get('kt_include_difficulty') else f'dkt-{model_name}'
    delay = filename_component(str(config['assessment_delay_hours']).removesuffix('.0'), 16)
    run_id = run_id or completed_at.strftime('%Y%m%dT%H%M%S%fZ') + '-' + uuid4().hex[:8]
    if config.get('reward_mode') == 'terminal-assessment':
        run_id = 'terminal-' + sha256(run_id.encode()).hexdigest()[:24]
    filename = '__'.join((
        f'{architecture}-{algorithm}',
        f'ep{config["training_episodes"]}',
        f'eval{config["eval_learners"]}',
        f'steps{filename_component(config["practice_budget"], 16)}',
        f'delay{delay}h',
        f'seed{config["seed"]}',
        f'eval-seed{filename_component(config["eval_seed"], 16)}',
        f'c{concepts}',
        f'kt-{estimator}',
        run_id,
    )) + '.json'
    relative_path = Path(algorithm) / architecture / filename
    archived_report = {
        **report,
        'archive': {
            'path': (Path(runs_dir.name) / relative_path).as_posix(),
            'completed_at': completed_at.isoformat(),
        },
    }
    if write is None:
        create_run_directories(runs_dir)
        write = write_report
    write(runs_dir / relative_path, archived_report)
    return archived_report


@contextmanager
def atomic_output(destination: Path, **options):
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None
    try:
        with NamedTemporaryFile(dir=destination.parent, prefix='.run-', delete=False, **options) as file:
            temporary_path = Path(file.name)
            yield file
        temporary_path.replace(destination)
    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)


def write_report(destination: Path, report):
    with atomic_output(destination, mode='w', encoding='utf-8') as file:
        json.dump(report, file, indent=2, allow_nan=False)
        file.write('\n')


class PolicySettings(BaseModel):
    algorithm: TrainingAlgorithm = 'dqn'
    architecture: NetworkArchitecture = 'standard'
    episodes: int = Field(default=300, ge=1, le=5000)
    practice_steps: int = Field(default=12, ge=1)
    delay_hours: float = Field(default=24.0, ge=0, allow_inf_nan=False)
    seed: int = Field(default=42, ge=-(2**53 - 1), le=2**53 - 1)
    eval_seed: int = Field(default=42, ge=-(2**53 - 1), le=2**53 - 1)
    dkt_epochs: int = Field(default=KT_EPOCHS, ge=1)
    dkt_early_stopping: bool = Field(default=False, strict=True)
    dkt_early_stopping_patience: int = Field(default=KT_EARLY_STOPPING_PATIENCE, ge=1, strict=True)
    dkt_gru_layers: int = Field(default=1, ge=1, le=2, strict=True)
    dkt_hidden_layers: Annotated[
        tuple[Annotated[int, Field(strict=True, ge=1, le=DKT_MAX_HIDDEN_UNITS)], ...],
        Field(max_length=DKT_MAX_HIDDEN_LAYERS),
    ] = ()
    concept_ids: Annotated[list[Annotated[int, Field(strict=True, ge=0, le=2**31 - 1)]], Field(min_length=1)] | None = None

    @field_validator('concept_ids')
    @classmethod
    def unique_concepts(cls, concept_ids):
        if concept_ids is not None and len(concept_ids) != len(set(concept_ids)):
            raise ValueError('Include each concept once.')
        return concept_ids

    @model_validator(mode='after')
    def compatible_architecture(self):
        if self.algorithm == 'ppo' and self.architecture != 'standard':
            raise ValueError('PPO uses the standard actor-critic architecture.')
        return self


class SingleRunSettings(PolicySettings):
    eval_learners: int = Field(default=60, ge=1, le=1000)
    kt_training: KTTraining | None = None
    reward_mode: RewardMode = 'mastery-change'


class SimulationRequest(SingleRunSettings):
    learner_id: int | None = Field(default=None, gt=0, le=2**63 - 1)
    use_kt_checkpoint: bool = False


class ExperimentRequest(PolicySettings):
    eval_learners: int = Field(default=500, ge=1, le=1000)
    dkt_seed_count: int = Field(default=5, ge=1, le=30)
    dqn_seed_count: int = Field(default=10, ge=0, le=50)
    dkt_training_learners: int = Field(default=300, ge=1, le=5000)
    dkt_validation_learners: int = Field(default=100, ge=1, le=1000)
    dataset_seed: int = Field(default=42, ge=-(2**53 - 1), le=2**53 - 1)
    include_difficulty: bool = False
    compare_difficulty: bool = False
    precision_target_pp: float = Field(default=1.0, gt=0, allow_inf_nan=False)
    reward_mode: RewardSelection = 'mastery-change'


def experiment_file(experiment_id: str, runs_dir: Path) -> Path:
    if re.fullmatch(r'[0-9a-f]{32}', experiment_id) is None:
        raise ValueError('Experiment not found.')
    path = runs_dir / 'experiments' / experiment_id / 'experiment.json'
    if path.resolve() != path:
        raise ValueError('Experiment not found.')
    return path


def experiment_elapsed_seconds(experiment, as_of: datetime | None = None) -> float:
    updated_at = datetime.fromisoformat(experiment['updated_at'])
    recorded = experiment.get('elapsed_seconds')
    anchor = updated_at if recorded is not None else datetime.fromisoformat(experiment['created_at'])
    return (recorded or 0.0) + max(0.0, ((as_of or updated_at) - anchor).total_seconds())


def update_experiment_time(experiment):
    now = datetime.now(UTC)
    experiment['elapsed_seconds'] = experiment_elapsed_seconds(experiment, now)
    experiment['updated_at'] = now.isoformat()


def save_experiment(experiment, runs_dir: Path):
    update_experiment_time(experiment)
    write_report(experiment_file(experiment['id'], runs_dir), experiment)


def make_experiment(request: ExperimentRequest):
    def learner_seeds(split, size, start):
        return Random(f'{request.dataset_seed}:experiment:{split}').sample(range(start, start + 2**32), size)

    started_at = datetime.now(UTC).isoformat()
    return {
        'id': uuid4().hex,
        'created_at': started_at,
        'updated_at': started_at,
        'elapsed_seconds': 0.0,
        'status': 'running',
        'progress': {'stage': 'Preparing experiment', 'completed': 0, 'total': 0},
        'config': request.model_dump(),
        'concept_order': list(CONCEPTS if request.concept_ids is None else request.concept_ids),
        'seeds': {
            'dkt_initializations': Random(f'{request.seed}:dkt-init').sample(range(2**32), request.dkt_seed_count),
            'dqn_training': Random(f'{request.seed}:dqn-training').sample(range(2**32), request.dqn_seed_count),
            'dkt_training_learners': learner_seeds('train', request.dkt_training_learners, 2**33),
            'dkt_validation_learners': learner_seeds('validation', request.dkt_validation_learners, 3 * 2**32),
            'dkt_test_learners': learner_seeds('test', request.eval_learners, 2**34),
            'policy_evaluation_learners': policy_evaluation_seeds(request.eval_seed, request.eval_learners) if request.dqn_seed_count else [],
        },
        'dkt': {
            'epochs': request.dkt_epochs, 'batch_size': KT_BATCH_SIZE, 'learning_rate': KT_LEARNING_RATE,
            'trials': [], 'selected': {}, 'smoothed_test_log_loss': None,
        },
        'uniform': {},
        'policy_runs': [],
        'comparisons': [],
        'error': None,
    }


@dataclass
class BatchArchive:
    runs_dir: Path

    def save_progress(self, experiment):
        save_experiment(experiment, self.runs_dir)

    def save_checkpoint(self, model, concept_index, path):
        save_kt_checkpoint(model, concept_index, path)

    def load_checkpoint(self, path, concepts):
        return load_knowledge_tracer(path, concepts)

    def write_report(self, path, report):
        write_report(path, report)


def report_experiment_progress(experiment, stage, completed, total, archive: BatchArchive):
    check_training_cancelled()
    experiment['progress'] = {'stage': stage, 'completed': completed, 'total': total}
    archive.save_progress(experiment)


def fit_experiment_tracers(experiment, bank, request, modes, archive: BatchArchive):
    runs_dir = archive.runs_dir
    seeds = experiment['seeds']
    dkt = experiment['dkt']
    concept_index = {concept: index for index, concept in enumerate(bank.concepts)}
    trials = dkt['trials']
    completed = {(trial['mode'], trial['seed']) for trial in trials}
    jobs = [(mode, seed) for mode in modes for seed in seeds['dkt_initializations']]
    directory = experiment_file(experiment['id'], runs_dir).parent
    pending = [job for job in jobs if job not in completed]
    if pending:
        report_experiment_progress(experiment, 'DKT fits', len(trials), len(jobs), archive)
        training = list(kt_batches(bank, seeds['dkt_training_learners'], request.practice_steps, concept_index))
        validation = list(kt_batches(bank, seeds['dkt_validation_learners'], request.practice_steps, concept_index))
        for mode, seed in pending:
            model, history, fit = fit_dkt(
                training, validation, concept_index, mode, seed,
                epochs=request.dkt_epochs, hidden_layers=request.dkt_hidden_layers,
                gru_layers=request.dkt_gru_layers, early_stopping=request.dkt_early_stopping,
                patience=request.dkt_early_stopping_patience,
            )
            checkpoint = directory / f'dkt-{mode}-{seed}.pt'
            archive.save_checkpoint(model, concept_index, checkpoint)
            trials.append({
                'mode': mode, 'seed': seed,
                'validation_log_loss': history[fit['selected_epoch'] - 1]['validation_log_loss'], 'fit': fit,
                'test_log_loss': None, 'epoch_log_loss': history, 'checkpoint': checkpoint.relative_to(runs_dir).as_posix(),
            })
            report_experiment_progress(experiment, 'DKT fits', len(trials), len(jobs), archive)

    for mode in modes:
        winner = min((trial for trial in trials if trial['mode'] == mode), key=lambda trial: trial['validation_log_loss'])
        dkt['selected'][mode] = {'seed': winner['seed'], 'checkpoint': winner['checkpoint']}

    awaiting_test = [trial for trial in trials if trial['test_log_loss'] is None]
    if awaiting_test or dkt['smoothed_test_log_loss'] is None:
        tested = len(trials) - len(awaiting_test)
        report_experiment_progress(experiment, 'DKT test scoring', tested, len(trials), archive)
        test = list(kt_batches(bank, seeds['dkt_test_learners'], request.practice_steps, concept_index))
        dkt['smoothed_test_log_loss'] = score_smoothed_kt(test, len(concept_index))
        dkt['test_interactions'] = sum(int(batch[4].sum()) for batch in test)
        for trial in awaiting_test:
            model, _ = archive.load_checkpoint(runs_dir / trial['checkpoint'], bank.concepts)
            trial['test_log_loss'] = score_kt(model, test)['next_answer_log_loss']
            tested += 1
            report_experiment_progress(experiment, 'DKT test scoring', tested, len(trials), archive)


def run_experiment_policies(experiment, bank, request, modes, archive: BatchArchive, *, collect_metrics: bool):
    runs_dir = archive.runs_dir
    seeds = experiment['seeds']
    reports = experiment['policy_runs']
    rewards = selected_reward_modes(request.reward_mode)
    key = policy_result_key(request.algorithm)
    stage = 'PPO runs' if request.algorithm == 'ppo' else 'DQN runs'
    completed = {(report['mode'], report.get('reward_mode', 'mastery-change'), report['seed']) for report in reports}
    total = len(modes) * len(rewards) * len(seeds['dqn_training'])
    report_experiment_progress(experiment, stage, len(reports), total, archive)
    eval_seeds = seeds['policy_evaluation_learners']
    for mode in modes:
        pending = [(reward, seed) for reward in rewards for seed in seeds['dqn_training']
                   if (mode, reward, seed) not in completed]
        if not pending:
            continue
        selected = experiment['dkt']['selected'].get(mode)
        checkpoint = runs_dir / selected['checkpoint'] if selected else None
        tracer = archive.load_checkpoint(checkpoint, bank.concepts) if checkpoint else None
        validation = None
        if selected:
            trial = next(trial for trial in experiment['dkt']['trials'] if trial['mode'] == mode and trial['seed'] == selected['seed'])
            validation = {
                'next_answer_log_loss': trial['validation_log_loss'],
                'test_next_answer_log_loss': trial['test_log_loss'],
                'epoch_log_loss': trial.get('epoch_log_loss', []),
                'fit': trial.get('fit'),
            }
        uniform = evaluate_policy(bank, eval_seeds, request.practice_steps, request.delay_hours, tracer,
                                  collect_metrics=collect_metrics)
        experiment['uniform'][mode] = summarize(uniform, bank.difficulty_tiers)
        for reward, seed in pending:
            report = run_policy_experiment(
                bank, algorithm=request.algorithm, architecture=request.architecture, episodes=request.episodes,
                practice_steps=request.practice_steps, delay_hours=request.delay_hours, seed=seed,
                eval_seed=request.eval_seed, eval_seeds=eval_seeds, tracer=tracer,
                belief_estimator=ESTIMATOR_LABELS[mode], validation=validation, uniform=uniform, reward_mode=reward,
                collect_metrics=collect_metrics,
            )
            report['config']['experiment_id'] = experiment['id']
            report['config']['frozen_dkt_checkpoint'] = selected['checkpoint'] if selected else None
            check_training_cancelled()
            archived = archive_run(
                report, datetime.now(UTC), checkpoint, runs_dir=runs_dir,
                run_id=f'exp-{experiment["id"]}-{seed}', write=archive.write_report,
            )
            summary = report[key]['summary']
            reports.append({
                'mode': mode, 'reward_mode': reward, 'seed': seed,
                'path': archived['archive']['path'].split('/', 1)[1],
                f'{key}_mean_gain_pp': summary['mean_gain_pp'],
                f'{key}_mean_delayed_pct': summary['mean_delayed_pct'],
                f'{key}_minus_uniform_gain_pp': report[f'{key}_minus_uniform_gain_pp'],
                'practice_difficulty': summary['practice_difficulty'],
                'estimated_mastery_by_concept': summary['estimated_mastery_by_concept'],
            })
            report_experiment_progress(experiment, stage, len(reports), total, archive)


def summarize_experiment(experiment, request, modes):
    seeds = experiment['seeds']['dqn_training']
    rewards = selected_reward_modes(request.reward_mode)
    key = policy_result_key(request.algorithm)
    name = 'PPO' if request.algorithm == 'ppo' else 'DQN'
    by_mode_reward_seed = {
        (report['mode'], report.get('reward_mode', 'mastery-change'), report['seed']): report
        for report in experiment['policy_runs']
    }

    def comparison(label, values):
        average = mean(values)
        interval = paired_gain_interval(values, request.dataset_seed)
        margin = max(average - interval[0], interval[1] - average) if interval else None
        return {
            'label': label,
            'differences': [{'seed': seed, 'difference_pp': value} for seed, value in zip(seeds, values, strict=True)],
            'mean_pp': average, 'interval_pp': interval, 'margin_pp': margin,
            'precision_target_met': margin <= request.precision_target_pp if margin is not None else None,
        }

    def policy_gain(mode, reward, seed):
        return by_mode_reward_seed[mode, reward, seed][f'{key}_mean_gain_pp']

    summaries = []
    pairs = [(mode, 'smoothed') for mode in modes if mode != 'smoothed']
    if request.compare_difficulty:
        pairs.append(('difficulty', 'standard'))

    if request.reward_mode == 'compare-both':
        summaries.extend(comparison(f'Terminal assessment gain minus Mastery change · {ESTIMATOR_LABELS[mode]}', [
            policy_gain(mode, 'terminal-assessment', seed) - policy_gain(mode, 'mastery-change', seed) for seed in seeds
        ]) for mode in modes)
    for reward in rewards:
        suffix = f' · {REWARD_LABELS[reward]}' if request.reward_mode != 'mastery-change' else ''
        summaries.extend(comparison(f'{name} minus uniform · {ESTIMATOR_LABELS[mode]}{suffix}', [
            by_mode_reward_seed[mode, reward, seed][f'{key}_minus_uniform_gain_pp'] for seed in seeds
        ]) for mode in modes)
        summaries.extend(comparison(f'{ESTIMATOR_LABELS[mode]} minus {ESTIMATOR_LABELS[baseline]}{suffix}', [
            policy_gain(mode, reward, seed) - policy_gain(baseline, reward, seed) for seed in seeds
        ]) for mode, baseline in pairs)
    return summaries


def summarize_experiment_policy_metric(experiment, modes, reward, metric, pool, policy_key='dqn'):
    summaries = {}
    for mode in modes:
        uniform = experiment['uniform'][mode].get(metric)
        runs = [report.get(metric) for report in experiment['policy_runs']
                if report['mode'] == mode and report.get('reward_mode', 'mastery-change') == reward]
        if not uniform or not runs or any(not run for run in runs):
            continue
        summaries[mode] = {'uniform': uniform, policy_key: pool(runs)}
    return summaries


def pool_practice_difficulty(runs):
    counts = Counter()
    for run in runs:
        counts.update({entry['difficulty_tier']: entry['count'] for entry in run})
    return practice_difficulty_breakdown(counts)


def execute_batch(bank: QuestionBank, request: ExperimentRequest, experiment: dict, runs_dir: Path, *,
                  collect_metrics: bool = False, archive: BatchArchive | None = None):
    archive = archive if archive is not None else BatchArchive(runs_dir)
    check_training_cancelled()
    torch.set_num_threads(1)
    experiment.setdefault('concept_names', bank.concept_names)
    bank_data = (bank.prelearn, sorted(bank.practice.items()), bank.assessment, bank.prerequisites)
    rewards = selected_reward_modes(request.reward_mode)
    if request.dqn_seed_count and 'terminal-assessment' in rewards:
        require_training_assessment(bank)
        bank_data += (bank.training_assessment,)
    fingerprint = sha256(json.dumps(bank_data, sort_keys=True, allow_nan=False).encode()).hexdigest()
    if experiment.setdefault('question_bank_sha256', fingerprint) != fingerprint:
        raise ValueError('The question bank changed after this experiment started.')
    modes = ['standard', 'difficulty'] if request.compare_difficulty else ['difficulty' if request.include_difficulty else 'standard']
    fit_experiment_tracers(experiment, bank, request, modes, archive)
    if request.dqn_seed_count:
        policy_modes = ['smoothed', *modes]
        run_experiment_policies(experiment, bank, request, policy_modes, archive, collect_metrics=collect_metrics)
        experiment['comparisons'] = summarize_experiment(experiment, request, policy_modes)
        key = policy_result_key(request.algorithm)
        metrics = {
            reward: {
                'practice_difficulty': summarize_experiment_policy_metric(
                    experiment, policy_modes, reward, 'practice_difficulty', pool_practice_difficulty, key,
                ),
                'estimated_mastery_by_concept': summarize_experiment_policy_metric(
                    experiment, policy_modes, reward, 'estimated_mastery_by_concept', mean_concept_mastery, key,
                ),
            }
            for reward in rewards
        }
        if request.reward_mode == 'compare-both':
            experiment['policy_metrics_by_reward'] = metrics
        else:
            experiment.update(metrics[rewards[0]])
    experiment['status'] = 'completed'

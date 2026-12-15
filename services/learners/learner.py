import asyncio
import json

import torch
from httpx import AsyncClient

from services.learners.knowledge_tracer import ForgettingAwareDKT, update_rl_belief_state

test_concept_index = {2: 0, 9: 1, 11: 2}
test_dkt_model = ForgettingAwareDKT(num_concepts=len(test_concept_index))
test_outcomes = {2: 1, 9: 0, 11: 1}


async def initialize_student():
    async with AsyncClient() as client:
        response = await client.get("http://127.0.0.1:9710/prelearn_test")
        response.raise_for_status()
        return response.json()


def estimate_prelearn_mastery(model, concept_index, questions, scored_answers):
    """Replay scored answers in chronological order for one learner and curriculum."""
    questions_by_id = {question["question_id"]: question for question in questions}
    hidden_state = None
    mastery = None
    for answer in scored_answers:
        question = questions_by_id[answer["question_id"]]
        concept_id = question["concept_id"]
        gaps = torch.tensor([[[
            answer.get("hours_since_last_answer", 0.0),
            answer.get("hours_since_same_concept", 0.0),
        ]]], dtype=torch.float32).log1p()
        mastery, hidden_state = update_rl_belief_state(
            model, hidden_state, concept_index[concept_id], answer["outcome"], gaps,
            question_difficulty=question.get("irt_difficulty_beta") if model.include_difficulty else None,
        )

    if mastery is None:
        return {}

    return {concept_id: mastery[index].item() for concept_id, index in concept_index.items()}

def build_action_mask(actions, prerequisites, estimated_mastery, available_pairs):
    return [(concept_id, tier) in available_pairs and all(estimated_mastery.get(parent_id, 0.0) >= 0.55 for parent_id in prerequisites.get(concept_id, ()))
        for concept_id, tier in actions]


def choose_uniform_action(action_mask, rng):
    valid_ids = [action_id for action_id, allowed in enumerate(action_mask) if allowed]

    return rng.choice(valid_ids) if valid_ids else None

async def main():
    prelearn = await initialize_student()
    questions = prelearn["questions"]
    example_answers = [
        {"question_id": question["question_id"], "outcome": test_outcomes[question["concept_id"]]}
        for question in questions
        if question["concept_id"] in test_outcomes
    ]
    scores = estimate_prelearn_mastery(
        test_dkt_model, test_concept_index, questions, example_answers,
    )
    print(json.dumps({"questions": questions, "untrained_demo_scores": scores}, indent=2))

if __name__ == "__main__":
    asyncio.run(main())


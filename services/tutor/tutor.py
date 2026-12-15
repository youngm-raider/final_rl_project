from math import exp, log
from os import getenv

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from httpx import AsyncClient, HTTPError, TimeoutException
from pydantic import BaseModel, Field

QUESTION_SERVICE_URL = getenv("QUESTION_SERVICE_URL", "http://127.0.0.1:9700")
LIVE_QUESTION_SERVICE_URL = getenv("LIVE_QUESTION_SERVICE_URL", "http://127.0.0.1:9730")

app = FastAPI()

test_concepts = {
  "curriculum_id": 1,
  "concept_ids": [2, 9, 11],
  "difficulty_tiers": [1, 2],
  "limit_per_concept": 2
}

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


async def get_questions_with_options(question_path, filters):
    try:
        async with AsyncClient(base_url=QUESTION_SERVICE_URL) as client:
            response = await client.post(question_path, json=filters)
            response.raise_for_status()
            questions = response.json()["questions"]

            if not questions:
                return {"questions": []}

            response = await client.post(
                "/get_question_options",
                json={"question_ids": [question["question_id"] for question in questions]},
            )
            response.raise_for_status()
            options = response.json()["options"]
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail="Question service request failed") from exc

    options_by_question = {}
    for option in options:
        key = (option["curriculum_id"], option["question_id"])
        options_by_question.setdefault(key, []).append({
            "option_idx": option["option_idx"],
            "option_text": option["option_text"],
        })

    for question in questions:
        key = (question["curriculum_id"], question["question_id"])
        question["options"] = sorted(
            options_by_question.get(key, []),
            key=lambda option: option["option_idx"],
        )

    return {"questions": questions}


@app.get("/prelearn_test")
async def prelearn(learner_view: bool = False):
    question_path = "/questions" if learner_view else "/test_questions"
    return await get_questions_with_options(question_path, test_concepts)


class PracticeQuestionsRequest(BaseModel):
    curriculum_id: int = Field(ge=1)
    concept_id: int = Field(ge=0)
    difficulty_tiers: list[int] = Field(min_length=1)


@app.post("/practice_questions")
async def practice_questions(request: PracticeQuestionsRequest):
    return await get_questions_with_options("/questions", {
        "curriculum_id": request.curriculum_id,
        "concept_ids": [request.concept_id],
        "difficulty_tiers": request.difficulty_tiers,
        "limit_per_concept": 6,
    })


async def request_live_question_service(path: str, body: dict):
    try:
        async with AsyncClient(base_url=LIVE_QUESTION_SERVICE_URL, timeout=65) as client:
            response = await client.post(path, json=body)
            return JSONResponse(response.json(), status_code=response.status_code)
    except TimeoutException as exc:
        raise HTTPException(status_code=504, detail='The live question service timed out.') from exc
    except (HTTPError, ValueError) as exc:
        raise HTTPException(status_code=502, detail='The live question service is unavailable.') from exc


@app.post('/live_questions', status_code=201)
async def live_questions(request: dict):
    return await request_live_question_service('/questions', request)


@app.post('/live_attempts')
async def live_attempts(request: dict):
    return await request_live_question_service('/attempts', request)


def main():
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=9710)


if __name__ == "__main__":
    main()

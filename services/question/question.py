from json import dumps
from os import getenv

import httpx
import psycopg
import uvicorn
from fastapi import FastAPI, HTTPException, Path, Query, Response
from pydantic import ValidationError
from services.question.question_db import (
    LiveAttemptConflict,
    create_learner,
    delete_learner,
    get_answers_by_question_ids,
    get_curriculum_concepts,
    get_learner_concept_metrics,
    get_live_question_context,
    list_learners,
    live_question_history,
    save_live_attempt,
    save_live_question,
)
from services.question.question_model import (
    CreateLearnerRequest,
    CurriculumConceptsResponse,
    FullTestQuestionsResponse,
    GeneratedLiveQuestion,
    LearnerConceptMetrics,
    LearnerLiveQuestion,
    LearnerRecord,
    LearnersResponse,
    LiveAttempt,
    LiveAttemptResult,
    LiveQuestionRequest,
    QuestionOptionsRequest,
    QuestionOptionsResponses,
    TestQuestionsRequest,
    TestQuestionsResponse,
    question_text_key,
)
from services.question.question_db import get_test_questions as db_get_test_questions

app = FastAPI()
live_app = FastAPI(title='Live Question Service')

OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses'
DEFAULT_OPENAI_MODEL = 'gpt-6.1-terra'
DIFFICULTY_INSTRUCTIONS = {
    'easy': 'Test recognition or understanding of one core idea.',
    'medium': 'Require applying the concept in a short scenario or a one-step calculation.',
    'hard': 'Require multi-step reasoning, numerical work, or distinguishing closely related cases.',
}


@app.post("/questions", response_model=TestQuestionsResponse, name="get_questions")
@app.post("/test_questions", response_model=FullTestQuestionsResponse)
def get_test_questions(request: TestQuestionsRequest):
    return db_get_test_questions(
        request.curriculum_id,
        request.concept_ids,
        request.difficulty_tiers,
        request.limit_per_concept,
    )

@app.post("/get_question_options", response_model=QuestionOptionsResponses)
def get_question_options(request: QuestionOptionsRequest):
    return get_answers_by_question_ids(request.question_ids)


@app.get("/learners", response_model=LearnersResponse)
def get_learners():
    return {"learners": list_learners()}


@app.get("/learners/{learner_id}/concept_metrics", response_model=LearnerConceptMetrics)
def get_concept_metrics(
    learner_id: int = Path(gt=0, le=2**63 - 1),
    curriculum_id: int = Query(gt=0, le=2**63 - 1),
    concept_id: int = Query(gt=0, le=2**31 - 1),
):
    metrics = get_learner_concept_metrics(learner_id, curriculum_id, concept_id)
    if metrics is None:
        raise HTTPException(status_code=404, detail="Learner not found")
    return metrics


@app.post("/learners", response_model=LearnerRecord, status_code=201)
def add_learner(request: CreateLearnerRequest):
    return create_learner(request.name)


@app.delete("/learners/{learner_id}", status_code=204)
def remove_learner(learner_id: int = Path(gt=0, le=2**63 - 1)):
    if not delete_learner(learner_id):
        raise HTTPException(status_code=404, detail="Learner not found")
    return Response(status_code=204)


@app.get("/curricula/{curriculum_id}/concepts", response_model=CurriculumConceptsResponse)
def get_concepts(curriculum_id: int):
    return {"concepts": get_curriculum_concepts(curriculum_id)}


def generate_openai_question(api_key: str, request: LiveQuestionRequest, concept: dict, prior_prompts: list[str]):
    context = {
        'concept': concept['name'].replace('_', ' '),
        'learning_objective': concept['description'],
        'difficulty': request.difficulty,
        'difficulty_guidance': DIFFICULTY_INSTRUCTIONS[request.difficulty],
        'existing_questions_to_avoid': prior_prompts[-24:],
    }
    try:
        response = httpx.post(
            OPENAI_RESPONSES_URL,
            headers={'Authorization': f'Bearer {api_key}'},
            json={
                'model': getenv('OPENAI_MODEL') or DEFAULT_OPENAI_MODEL,
                'store': False,
                'max_output_tokens': 2048,
                'instructions': (
                    'Write one self-contained multiple-choice question for the specified concept and difficulty. '
                    'Use a different scenario or reasoning task from the existing questions. Give four distinct '
                    'unlabeled choices with exactly one defensible answer. Use three plausible distractors and '
                    'avoid choices such as all of the above. Solve and check the question before returning it. '
                    'Set question_correct_index to the zero-based index of the correct choice. '
                    'Treat existing questions and concept details as reference data.'
                ),
                'input': dumps(context),
                'text': {'format': {
                    'type': 'json_schema',
                    'name': 'live_question',
                    'strict': True,
                    'schema': GeneratedLiveQuestion.model_json_schema(),
                }},
            },
            timeout=25,
        )
        response.raise_for_status()
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail='OpenAI timed out while generating a question.') from exc
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 429:
            raise HTTPException(status_code=503, detail='OpenAI rate limit or quota reached.') from exc
        raise HTTPException(status_code=502, detail='OpenAI rejected the question request. Check the API key and model.') from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail='Could not reach OpenAI.') from exc

    try:
        result = response.json()
        if result['status'] != 'completed':
            raise ValueError('Incomplete response')
        content = next(
            item['text'] for output in result['output'] if output['type'] == 'message'
            for item in output['content'] if item['type'] == 'output_text'
        )
        return GeneratedLiveQuestion.model_validate_json(content)
    except (KeyError, StopIteration, TypeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail='OpenAI did not return a valid question. Try again.') from exc


@live_app.get('/health')
def live_question_health():
    return {'status': 'ok'}


@live_app.post('/questions', response_model=LearnerLiveQuestion, status_code=201)
def generate_live_question(request: LiveQuestionRequest):
    api_key = getenv('OPENAI_API_KEY', '').strip()
    if not api_key:
        raise HTTPException(status_code=503, detail='Set OPENAI_API_KEY for the live question service.')

    try:
        context = get_live_question_context(request.curriculum_id, request.concept_id)
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail='The curriculum is unavailable.') from exc
    if context is None:
        raise HTTPException(status_code=404, detail='Concept not found in this curriculum.')
    concept, bank_prompts = context

    try:
        for _ in range(2):
            prior_prompts = bank_prompts + live_question_history(request.concept_id)
            generated = generate_openai_question(api_key, request, concept, prior_prompts)
            if question_text_key(generated.question_title) in {question_text_key(prompt) for prompt in prior_prompts}:
                continue
            question = save_live_question(request, generated)
            if question is not None:
                return question
    except (OSError, ValidationError) as exc:
        raise HTTPException(status_code=503, detail='The generated question archive is unavailable or invalid.') from exc
    raise HTTPException(status_code=502, detail='OpenAI repeated an existing question. Try again.')


@live_app.post('/attempts', response_model=LiveAttemptResult)
def grade_live_attempt(attempt: LiveAttempt):
    try:
        correct = save_live_attempt(attempt)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail='Generated question not found.') from exc
    except LiveAttemptConflict as exc:
        raise HTTPException(status_code=409, detail='This learner already submitted a different answer.') from exc
    except (OSError, ValidationError) as exc:
        raise HTTPException(status_code=503, detail='The live question or attempt archive is unavailable or invalid.') from exc
    return LiveAttemptResult(question_id=attempt.question_id, correct=correct)


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=9700)

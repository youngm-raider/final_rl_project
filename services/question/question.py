import uvicorn
from fastapi import FastAPI, HTTPException, Path, Query, Response
from services.question.question_db import (
    create_learner,
    delete_learner,
    get_answers_by_question_ids,
    get_curriculum_concepts,
    get_learner_concept_metrics,
    list_learners,
)
from services.question.question_model import (
    CreateLearnerRequest,
    CurriculumConceptsResponse,
    FullTestQuestionsResponse,
    LearnerConceptMetrics,
    LearnerRecord,
    LearnersResponse,
    QuestionOptionsRequest,
    QuestionOptionsResponses,
    TestQuestionsRequest,
    TestQuestionsResponse,
)
from services.question.question_db import get_test_questions as db_get_test_questions

app = FastAPI()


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


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=9700)

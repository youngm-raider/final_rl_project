from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

class TestQuestionsRequest(BaseModel):
    curriculum_id: int
    concept_ids: list[int] = Field(min_length=1)
    difficulty_tiers: list[int] = Field(min_length=1)
    limit_per_concept: int = Field(default=2, ge=1)


class TestQuestion(BaseModel):
    curriculum_id: int
    question_id: int
    concept_id: int
    prompt_text: str
    difficulty_tier: int

class QuestionResponse(TestQuestion):
    common_misconception: str | None
    irt_difficulty_beta: float
    irt_discrimination_alpha: float
    guessing_prob_c: float
    expected_time_sec: float
    correct_option_idx: int
    created_at: datetime
    is_assessment: bool


class TestQuestionsResponse(BaseModel):
    questions: list[TestQuestion]


class FullTestQuestionsResponse(BaseModel):
    questions: list[QuestionResponse]


class QuestionOptionsRequest(BaseModel):
    curriculum_id: int
    question_id: int
    option_idx: int
    option_text: str
class QuestionOptionsResponse(BaseModel):
    curriculum_id: int
    question_id: int
    option_idx: int
    option_text: str

class QuestionOptionsRequest(BaseModel):
    question_ids: list[int] = Field(min_length=1)
    
class QuestionOptionsResponses(BaseModel):
    options: list[QuestionOptionsResponse] = []


class CreateLearnerRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class LearnerRecord(BaseModel):
    learner_id: int
    learner_type: str
    name: str | None


class LearnersResponse(BaseModel):
    learners: list[LearnerRecord]


class LearnerConceptMetrics(BaseModel):
    recorded_responses: int
    mastery_estimates: list[float]


class CurriculumConcept(BaseModel):
    concept_id: int
    name: str
    description: str | None
    prerequisite_ids: list[int]
    difficulty_tiers: list[int]


class CurriculumConceptsResponse(BaseModel):
    concepts: list[CurriculumConcept]

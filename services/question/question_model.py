from datetime import datetime
from typing import Annotated, Literal
from unicodedata import normalize

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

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
    latest_estimated_retention: float | None
    latest_estimated_at: datetime | None


class CurriculumConcept(BaseModel):
    concept_id: int
    name: str
    description: str | None
    prerequisite_ids: list[int]
    difficulty_tiers: list[int]


class CurriculumConceptsResponse(BaseModel):
    concepts: list[CurriculumConcept]


Difficulty = Literal['easy', 'medium', 'hard']
ChoiceIndex = Annotated[int, Field(strict=True, ge=0, le=3)]
QuestionId = Annotated[int, Field(strict=True, gt=0)]
ConceptId = Annotated[int, Field(strict=True, ge=0, le=2**31 - 1)]
ChoiceText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


def question_text_key(value: str) -> str:
    return ' '.join(normalize('NFKC', value).casefold().split())


class LiveQuestionRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    curriculum_id: Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)] = 1
    concept_id: ConceptId
    difficulty: Difficulty


class LiveQuestionChoices(BaseModel):
    model_config = ConfigDict(extra='forbid')

    question_title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]
    answers: list[ChoiceText] = Field(min_length=4, max_length=4)

    @field_validator('answers')
    @classmethod
    def validate_distinct_answers(cls, answers: list[str]) -> list[str]:
        if len({question_text_key(answer) for answer in answers}) != len(answers):
            raise ValueError('The four answers must be distinct.')
        return answers


class GeneratedLiveQuestion(LiveQuestionChoices):
    question_correct_index: ChoiceIndex


class LearnerLiveQuestion(LiveQuestionChoices):
    question_id: QuestionId
    concept_id: ConceptId
    difficulty: Difficulty


class StoredLiveQuestion(LearnerLiveQuestion):
    question_correct_index: ChoiceIndex


class LiveQuestionFile(BaseModel):
    questions: list[StoredLiveQuestion]

    @field_validator('questions')
    @classmethod
    def validate_unique_ids(cls, questions: list[StoredLiveQuestion]) -> list[StoredLiveQuestion]:
        if len({question.question_id for question in questions}) != len(questions):
            raise ValueError('Question IDs must be unique.')
        return questions


class LiveAttempt(BaseModel):
    model_config = ConfigDict(extra='forbid')

    learner_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]
    question_id: QuestionId
    learner_selected_index: ChoiceIndex


class LiveAttemptFile(BaseModel):
    attempts: list[LiveAttempt]


class LiveAttemptResult(BaseModel):
    question_id: QuestionId
    correct: bool

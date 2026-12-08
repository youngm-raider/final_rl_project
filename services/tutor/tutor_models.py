from pydantic import BaseModel

class QuestionResponse(BaseModel):
    curriculum_id: int
    question_id: int
    option_inx: int
    option_text: str

class QuestionsResponses(BaseModel):
    questions: list[QuestionResponse] = []

class Question(BaseModel):
    curriculum_id: int
    question_id: int
    concept_id: int
    prompt_text: str
    common_misconceptions: str
    difficulty_tier: int
    irt_difficulty: float
    irt_discrimination: float
    guessing_prob_c: float
    expected_time_sec: float
    correct_option_inx: int
    question_text: str
    is_assessment: bool
from pydantic import BaseModel, Field
from typing import List

class KnowledgeConcept(BaseModel):
    concept_id: int = Field(description="Contiguous 0-indexed integer ID in [0, K-1]")
    name: str = Field(description="Short concept slug, e.g., 'linux_file_permissions' or 'react_useeffect_deps'")
    prerequisites: List[int] = Field(description="List of parent concept_ids that must be mastered first")
    base_learning_rate: float = Field(description="Base mastery gain alpha_c in [0.08, 0.25] per successful practice")
    base_stability_hrs: float = Field(description="Initial Ebbinghaus memory half-life S_0 in hours, e.g., 12.0 to 72.0")

class CalibratedQuestion(BaseModel):
    question_id: int
    concept_id: int
    prompt_text: str
    options: List[str]
    correct_option_idx: int
    common_misconception: str = Field(description="Why a student with partial mastery would pick the main distractor")
    irt_difficulty_beta: float = Field(description="IRT difficulty in [-2.5, 2.5]")
    irt_discrimination_alpha: float = Field(description="IRT discrimination in [0.6, 2.0]")
    guessing_prob_c: float = Field(description="Guessing asymptote in [0.05, 0.25]")
    expected_time_sec: float = Field(description="Typical solve time in seconds, e.g., 15.0 to 120.0")

class DomainCurriculum(BaseModel):
    domain_name: str
    concepts: List[KnowledgeConcept]
    questions: List[CalibratedQuestion]
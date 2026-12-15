import os
from contextlib import contextmanager
from fcntl import LOCK_EX, flock
from pathlib import Path
from tempfile import NamedTemporaryFile

from dotenv import load_dotenv
import psycopg
from psycopg.rows import dict_row
from pydantic import BaseModel

from services.question.question_model import (
    GeneratedLiveQuestion,
    LiveAttempt,
    LiveAttemptFile,
    LiveQuestionFile,
    LiveQuestionRequest,
    StoredLiveQuestion,
    question_text_key,
)

load_dotenv()

DATABASE_URL = os.environ["DATABASE_URL"]

concepts = {'q-learning': 11, 'exploration_and_exploitation': 2, 'temporal_difference': 9}

GET_PRETEST_QUESTIONS_QUERY = "SELECT * FROM questions WHERE concept_id = %s and difficulty_tier = %s LIMIT %s"

GET_ANSWERS_QUERY = "SELECT * FROM question_options WHERE question_id = ANY(%s::integer[])"

TEST_QUERY = """
WITH ranked_questions AS (
    SELECT q AS question_row,
        ROW_NUMBER() OVER (
            PARTITION BY q.concept_id
            ORDER BY q.question_id
        ) AS question_rank
    FROM questions AS q
    WHERE q.curriculum_id = %s
      AND q.concept_id = ANY(%s::integer[])
      AND q.difficulty_tier = ANY(%s::smallint[])
      AND q.is_assessment = FALSE
)
SELECT (question_row).*
FROM ranked_questions
WHERE question_rank <= %s
ORDER BY concept_id, question_rank;
"""

def get_questions(concept_id: int, difficulty_tier: int, limit: int = 2):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(GET_PRETEST_QUESTIONS_QUERY, (concept_id, difficulty_tier, limit))
            return {"questions": [dict(row) for row in cur.fetchall()]}

def get_test_questions(curriculum_id: int, concept_ids: list[int], difficulty_tiers: list[int], limit: int = 2):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(TEST_QUERY, (curriculum_id, concept_ids, difficulty_tiers, limit))
            return {"questions": [dict(row) for row in cur.fetchall()]}

def get_questions_by_curriculum_id(curriculum_id: int):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("SELECT * FROM questions WHERE curriculum_id = %s", (curriculum_id,))
            return {"questions": [dict(row) for row in cur.fetchall()]}

def get_answers_by_question_ids(question_ids: list[int]):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(GET_ANSWERS_QUERY, (question_ids,))
            return {"options": [dict(row) for row in cur.fetchall()]}


def list_learners():
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("SELECT learner_id, learner_type, name FROM learners ORDER BY learner_id")
            return cur.fetchall()


def get_learner_concept_metrics(learner_id: int, curriculum_id: int, concept_id: int):
    params = {"learner_id": learner_id, "curriculum_id": curriculum_id, "concept_id": concept_id}
    with psycopg.connect(DATABASE_URL) as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""
            WITH learner_sessions AS (
                SELECT session_id, curriculum_id
                FROM learning_sessions
                WHERE learner_id = %(learner_id)s AND curriculum_id = %(curriculum_id)s
            ), recent_estimates AS (
                SELECT item.estimated_mastery, item.estimated_retention, snapshot.estimated_at, snapshot.snapshot_id
                FROM learner_sessions
                JOIN state_snapshots AS snapshot USING (session_id, curriculum_id)
                JOIN state_snapshot_items AS item USING (snapshot_id, curriculum_id)
                WHERE item.concept_id = %(concept_id)s
                ORDER BY snapshot.estimated_at DESC, snapshot.snapshot_id DESC
                LIMIT 6
            )
            SELECT (
                SELECT count(*)
                FROM learner_sessions
                JOIN recommendations USING (session_id, curriculum_id)
                JOIN attempts USING (recommendation_id, curriculum_id, question_id)
                JOIN questions USING (curriculum_id, question_id)
                WHERE questions.concept_id = %(concept_id)s AND attempts.outcome = 'answered'
            ) AS recorded_responses,
            ARRAY(
                SELECT estimated_mastery FROM recent_estimates
                ORDER BY estimated_at, snapshot_id
            ) AS mastery_estimates,
            (SELECT estimated_retention FROM recent_estimates
                ORDER BY estimated_at DESC, snapshot_id DESC LIMIT 1) AS latest_estimated_retention,
            (SELECT estimated_at FROM recent_estimates
                ORDER BY estimated_at DESC, snapshot_id DESC LIMIT 1) AS latest_estimated_at
            FROM learners
            WHERE learner_id = %(learner_id)s
        """, params)
        return cur.fetchone()


def create_learner(name: str):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "INSERT INTO learners (learner_type, name) VALUES ('real', %s) RETURNING learner_id, learner_type, name",
                (name,),
            )
            return cur.fetchone()


def delete_learner(learner_id: int) -> bool:
    with psycopg.connect(DATABASE_URL) as conn, conn.cursor() as cur:
        # Lock parents in the foreign key chain before deleting their dependent rows.
        cur.execute("SELECT learner_id FROM learners WHERE learner_id = %s FOR UPDATE", (learner_id,))
        if cur.fetchone() is None:
            return False

        cur.execute("SELECT session_id FROM learning_sessions WHERE learner_id = %s FOR UPDATE", (learner_id,))
        session_ids = [session_id for (session_id,) in cur.fetchall()]
        if session_ids:
            cur.execute(
                "SELECT recommendation_id FROM recommendations WHERE session_id = ANY(%s::bigint[]) FOR UPDATE",
                (session_ids,),
            )
            recommendation_ids = [recommendation_id for (recommendation_id,) in cur.fetchall()]
            cur.execute(
                "SELECT snapshot_id FROM state_snapshots WHERE session_id = ANY(%s::bigint[]) FOR UPDATE",
                (session_ids,),
            )
            snapshot_ids = [snapshot_id for (snapshot_id,) in cur.fetchall()]

            cur.execute("DELETE FROM step_rewards WHERE session_id = ANY(%s::bigint[])", (session_ids,))
            cur.execute("DELETE FROM attempts WHERE recommendation_id = ANY(%s::bigint[])", (recommendation_ids,))
            cur.execute("DELETE FROM state_snapshot_items WHERE snapshot_id = ANY(%s::bigint[])", (snapshot_ids,))
            cur.execute("DELETE FROM recommendations WHERE session_id = ANY(%s::bigint[])", (session_ids,))
            cur.execute("DELETE FROM state_snapshots WHERE session_id = ANY(%s::bigint[])", (session_ids,))
            cur.execute("DELETE FROM session_goals WHERE session_id = ANY(%s::bigint[])", (session_ids,))
            cur.execute("DELETE FROM learning_sessions WHERE learner_id = %s", (learner_id,))

        cur.execute("DELETE FROM learners WHERE learner_id = %s", (learner_id,))
        return True


def get_curriculum_concepts(curriculum_id: int):
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("""
                SELECT
                    c.concept_id, c.name, c.description,
                    ARRAY(
                        SELECT p.prerequisite_concept_id
                        FROM concept_prerequisites AS p
                        WHERE p.curriculum_id = c.curriculum_id AND p.concept_id = c.concept_id
                        ORDER BY p.prerequisite_concept_id
                    ) AS prerequisite_ids,
                    ARRAY(
                        SELECT DISTINCT q.difficulty_tier
                        FROM questions AS q
                        WHERE q.curriculum_id = c.curriculum_id AND q.concept_id = c.concept_id
                          AND NOT q.is_assessment
                        ORDER BY q.difficulty_tier
                    ) AS difficulty_tiers
                FROM concepts AS c
                WHERE c.curriculum_id = %s
                ORDER BY c.concept_id
            """, (curriculum_id,))
            return cur.fetchall()


def get_live_question_context(curriculum_id: int, concept_id: int):
    with psycopg.connect(DATABASE_URL, connect_timeout=5, row_factory=dict_row) as conn:
        concept = conn.execute('''
            SELECT name, description FROM concepts WHERE curriculum_id = %s AND concept_id = %s
        ''', (curriculum_id, concept_id)).fetchone()
        if concept is None:
            return None
        questions = conn.execute('''
            SELECT prompt_text FROM questions WHERE curriculum_id = %s AND concept_id = %s
            ORDER BY question_id
        ''', (curriculum_id, concept_id)).fetchall()
        return concept, [question['prompt_text'] for question in questions]


class LiveAttemptConflict(Exception):
    pass


def live_data_directory() -> Path:
    return Path(os.getenv('LIVE_QUESTION_DATA_DIR', '/data'))


@contextmanager
def locked_live_data():
    directory = live_data_directory()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    descriptor = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        flock(descriptor, LOCK_EX)
        yield directory
    finally:
        os.close(descriptor)


def read_live_records[Record: BaseModel](path: Path, model: type[Record], collection: str) -> Record:
    try:
        return model.model_validate_json(path.read_bytes())
    except FileNotFoundError:
        return model.model_validate({collection: []})


def write_live_records(path: Path, records: BaseModel):
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as pending:
        temporary = Path(pending.name)
        try:
            pending.write(records.model_dump_json(indent=2) + '\n')
            pending.flush()
            os.fsync(pending.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def live_question_history(concept_id: int) -> list[str]:
    bank = read_live_records(live_data_directory() / 'questions.json', LiveQuestionFile, 'questions')
    return [question.question_title for question in bank.questions if question.concept_id == concept_id]


def save_live_question(request: LiveQuestionRequest, generated: GeneratedLiveQuestion) -> StoredLiveQuestion | None:
    with locked_live_data() as directory:
        path = directory / 'questions.json'
        bank = read_live_records(path, LiveQuestionFile, 'questions')
        key = question_text_key(generated.question_title)
        if any(question_text_key(question.question_title) == key for question in bank.questions):
            return None
        question = StoredLiveQuestion(
            question_id=max((item.question_id for item in bank.questions), default=0) + 1,
            concept_id=request.concept_id,
            difficulty=request.difficulty,
            **generated.model_dump(),
        )
        bank.questions.append(question)
        write_live_records(path, bank)
        return question


def save_live_attempt(attempt: LiveAttempt) -> bool:
    with locked_live_data() as directory:
        bank = read_live_records(directory / 'questions.json', LiveQuestionFile, 'questions')
        question = next((item for item in bank.questions if item.question_id == attempt.question_id), None)
        if question is None:
            raise KeyError(attempt.question_id)

        path = directory / 'attempts.json'
        records = read_live_records(path, LiveAttemptFile, 'attempts')
        previous = next((item for item in records.attempts if (
            item.learner_id == attempt.learner_id and item.question_id == attempt.question_id
        )), None)
        if previous is None:
            records.attempts.append(attempt)
            write_live_records(path, records)
        elif previous.learner_selected_index != attempt.learner_selected_index:
            raise LiveAttemptConflict
        return attempt.learner_selected_index == question.question_correct_index

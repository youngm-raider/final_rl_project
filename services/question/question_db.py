import os
from dotenv import load_dotenv
import psycopg
from psycopg.rows import dict_row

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
                SELECT estimated_mastery
                FROM (
                    SELECT item.estimated_mastery, snapshot.estimated_at, snapshot.snapshot_id
                    FROM learner_sessions
                    JOIN state_snapshots AS snapshot USING (session_id, curriculum_id)
                    JOIN state_snapshot_items AS item USING (snapshot_id, curriculum_id)
                    WHERE item.concept_id = %(concept_id)s
                    ORDER BY snapshot.estimated_at DESC, snapshot.snapshot_id DESC
                    LIMIT 6
                ) AS latest
                ORDER BY estimated_at, snapshot_id
            ) AS mastery_estimates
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

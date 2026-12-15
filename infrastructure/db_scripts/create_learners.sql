BEGIN;

CREATE TABLE IF NOT EXISTS learners (
    learner_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_key UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,

    learner_type TEXT NOT NULL
        CHECK (learner_type IN ('real', 'synthetic', 'imported')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Existing learners and simulator inserts may omit a display name.
ALTER TABLE learners
    ADD COLUMN IF NOT EXISTS name TEXT
        CONSTRAINT learners_name_check CHECK (name ~ '[^[:space:]]');

CREATE TABLE IF NOT EXISTS learning_sessions (
    session_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_id BIGINT NOT NULL,
    curriculum_id BIGINT NOT NULL,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'abandoned')),

    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMPTZ,

    -- Required by the recommendations table's composite foreign key.
    UNIQUE (session_id, curriculum_id),

    CHECK (
        (status = 'active' AND ended_at IS NULL)
        OR
        (
            status IN ('completed', 'abandoned')
            AND ended_at IS NOT NULL
            AND ended_at >= started_at
        )
    ),

    FOREIGN KEY (learner_id)
        REFERENCES learners (learner_id),

    FOREIGN KEY (curriculum_id)
        REFERENCES curricula (curriculum_id)
);

CREATE TABLE IF NOT EXISTS session_goals (
    session_id BIGINT NOT NULL,
    curriculum_id BIGINT NOT NULL,
    concept_id INTEGER NOT NULL,

    target_mastery DOUBLE PRECISION NOT NULL DEFAULT 0.8
        CHECK (target_mastery > 0 AND target_mastery <= 1),

    PRIMARY KEY (session_id, concept_id),

    FOREIGN KEY (session_id, curriculum_id)
        REFERENCES learning_sessions (session_id, curriculum_id),

    FOREIGN KEY (curriculum_id, concept_id)
        REFERENCES concepts (curriculum_id, concept_id)
);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_learner_started
    ON learning_sessions (learner_id, started_at);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_curriculum
    ON learning_sessions (curriculum_id);

CREATE INDEX IF NOT EXISTS idx_session_goals_concept
    ON session_goals (curriculum_id, concept_id);

CREATE TABLE IF NOT EXISTS learner_simulation_results (
    learner_id BIGINT PRIMARY KEY REFERENCES learners (learner_id) ON DELETE CASCADE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    report JSONB NOT NULL CHECK (jsonb_typeof(report) = 'object')
);

COMMIT;

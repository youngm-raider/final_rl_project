BEGIN;

CREATE TABLE recommendations (
    recommendation_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id BIGINT NOT NULL,
    curriculum_id BIGINT NOT NULL,
    question_id INTEGER NOT NULL,
    step_index INTEGER NOT NULL CHECK (step_index >= 0),

    policy_name TEXT NOT NULL CHECK (btrim(policy_name) <> ''),
    policy_version TEXT NOT NULL CHECK (btrim(policy_version) <> ''),
    kt_model_version TEXT NOT NULL CHECK (btrim(kt_model_version) <> ''),

    -- Exact observed state used by the policy, not simulator ground truth.
    belief_state JSONB NOT NULL
        CHECK (jsonb_typeof(belief_state) = 'object'),

    action_probability DOUBLE PRECISION
        CHECK (action_probability > 0 AND action_probability <= 1),

    recommended_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (session_id, step_index),
    UNIQUE (recommendation_id, curriculum_id, question_id),

    FOREIGN KEY (session_id, curriculum_id)
        REFERENCES learning_sessions (session_id, curriculum_id),

    FOREIGN KEY (curriculum_id, question_id)
        REFERENCES questions (curriculum_id, question_id)
);

CREATE TABLE attempts (
    attempt_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recommendation_id BIGINT NOT NULL UNIQUE,
    curriculum_id BIGINT NOT NULL,
    question_id INTEGER NOT NULL,

    outcome TEXT NOT NULL
        CHECK (outcome IN ('answered', 'skipped')),

    selected_option_idx INTEGER,
    is_correct BOOLEAN,

    presented_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL,
    response_time_sec DOUBLE PRECISION NOT NULL
        CHECK (
            response_time_sec >= 0
            AND response_time_sec < 'Infinity'::DOUBLE PRECISION
        ),

    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (completed_at >= presented_at),

    CHECK (
        (
            outcome = 'answered'
            AND selected_option_idx IS NOT NULL
            AND is_correct IS NOT NULL
        )
        OR
        (
            outcome = 'skipped'
            AND selected_option_idx IS NULL
            AND is_correct IS NULL
        )
    ),

    FOREIGN KEY (recommendation_id, curriculum_id, question_id)
        REFERENCES recommendations (
            recommendation_id,
            curriculum_id,
            question_id
        ),

    FOREIGN KEY (curriculum_id, question_id, selected_option_idx)
        REFERENCES question_options (
            curriculum_id,
            question_id,
            option_idx
        )
);

CREATE INDEX idx_recommendations_question
    ON recommendations (curriculum_id, question_id);

CREATE INDEX idx_attempts_selected_option
    ON attempts (curriculum_id, question_id, selected_option_idx);

COMMIT;
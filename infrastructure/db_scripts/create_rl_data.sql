BEGIN;

CREATE TABLE reward_functions (
    reward_function_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    version INTEGER NOT NULL CHECK (version > 0),

    -- Formula, component definitions, weights, thresholds, and units.
    configuration JSONB NOT NULL
        CHECK (jsonb_typeof(configuration) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (name, version)
);

-- Composite keys enforce matching sessions, steps, and model versions.
ALTER TABLE recommendations
    ADD CONSTRAINT uq_recommendations_rl_context
    UNIQUE (
        recommendation_id,
        session_id,
        step_index,
        kt_model_version
    );

ALTER TABLE attempts
    ADD CONSTRAINT uq_attempts_rl_context
    UNIQUE (attempt_id, recommendation_id);

ALTER TABLE state_snapshots
    ADD CONSTRAINT uq_state_snapshots_rl_context
    UNIQUE (
        snapshot_id,
        session_id,
        step_index,
        kt_model_version,
        state_schema_version
    );

CREATE TABLE step_rewards (
    step_reward_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reward_function_id BIGINT NOT NULL,

    recommendation_id BIGINT NOT NULL,
    attempt_id BIGINT NOT NULL,
    session_id BIGINT NOT NULL,

    step_index INTEGER NOT NULL
        CHECK (step_index >= 0 AND step_index < 2147483647),

    next_step_index INTEGER
        GENERATED ALWAYS AS (step_index + 1) STORED,

    state_snapshot_id BIGINT NOT NULL,
    next_state_snapshot_id BIGINT NOT NULL,

    kt_model_version TEXT NOT NULL
        CHECK (btrim(kt_model_version) <> ''),

    state_schema_version INTEGER NOT NULL
        CHECK (state_schema_version > 0),

    mastery_gain DOUBLE PRECISION NOT NULL
        CHECK (mastery_gain BETWEEN -1 AND 1),

    zpd_score DOUBLE PRECISION NOT NULL
        CHECK (zpd_score BETWEEN 0 AND 1),

    forgetting_penalty DOUBLE PRECISION NOT NULL
        CHECK (
            forgetting_penalty >= 0
            AND forgetting_penalty < 'Infinity'::DOUBLE PRECISION
        ),

    time_cost DOUBLE PRECISION NOT NULL
        CHECK (
            time_cost >= 0
            AND time_cost < 'Infinity'::DOUBLE PRECISION
        ),

    terminal_bonus DOUBLE PRECISION NOT NULL DEFAULT 0
        CHECK (
            terminal_bonus > '-Infinity'::DOUBLE PRECISION
            AND terminal_bonus < 'Infinity'::DOUBLE PRECISION
        ),

    total_reward DOUBLE PRECISION NOT NULL
        CHECK (
            total_reward > '-Infinity'::DOUBLE PRECISION
            AND total_reward < 'Infinity'::DOUBLE PRECISION
        ),

    terminated BOOLEAN NOT NULL DEFAULT FALSE,
    truncated BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (
        recommendation_id,
        reward_function_id,
        state_snapshot_id,
        next_state_snapshot_id
    ),

    CHECK (state_snapshot_id <> next_state_snapshot_id),
    CHECK (terminated OR terminal_bonus = 0),

    FOREIGN KEY (reward_function_id)
        REFERENCES reward_functions (reward_function_id),

    FOREIGN KEY (
        recommendation_id,
        session_id,
        step_index,
        kt_model_version
    )
        REFERENCES recommendations (
            recommendation_id,
            session_id,
            step_index,
            kt_model_version
        ),

    FOREIGN KEY (attempt_id, recommendation_id)
        REFERENCES attempts (attempt_id, recommendation_id),

    FOREIGN KEY (
        state_snapshot_id,
        session_id,
        step_index,
        kt_model_version,
        state_schema_version
    )
        REFERENCES state_snapshots (
            snapshot_id,
            session_id,
            step_index,
            kt_model_version,
            state_schema_version
        ),

    FOREIGN KEY (
        next_state_snapshot_id,
        session_id,
        next_step_index,
        kt_model_version,
        state_schema_version
    )
        REFERENCES state_snapshots (
            snapshot_id,
            session_id,
            step_index,
            kt_model_version,
            state_schema_version
        )
);

CREATE INDEX idx_step_rewards_session_step
    ON step_rewards (session_id, step_index);

CREATE INDEX idx_step_rewards_reward_function
    ON step_rewards (reward_function_id);

CREATE INDEX idx_step_rewards_attempt
    ON step_rewards (attempt_id, recommendation_id);

CREATE INDEX idx_step_rewards_state
    ON step_rewards (state_snapshot_id);

CREATE INDEX idx_step_rewards_next_state
    ON step_rewards (next_state_snapshot_id);

COMMIT;
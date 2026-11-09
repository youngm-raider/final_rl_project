BEGIN;

CREATE TABLE state_snapshots (
    snapshot_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id BIGINT NOT NULL,
    curriculum_id BIGINT NOT NULL,

    -- State before action t; snapshot 0 is the initial state.
    step_index INTEGER NOT NULL CHECK (step_index >= 0),

    kt_model_version TEXT NOT NULL
        CHECK (btrim(kt_model_version) <> ''),

    state_schema_version INTEGER NOT NULL DEFAULT 1
        CHECK (state_schema_version > 0),

    estimated_at TIMESTAMPTZ NOT NULL,

    -- Rolling response-time, consecutive-error, and other features.
    history_features JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(history_features) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (
        session_id,
        step_index,
        kt_model_version,
        state_schema_version
    ),

    UNIQUE (snapshot_id, curriculum_id),

    FOREIGN KEY (session_id, curriculum_id)
        REFERENCES learning_sessions (session_id, curriculum_id)
);

CREATE TABLE state_snapshot_items (
    snapshot_id BIGINT NOT NULL,
    curriculum_id BIGINT NOT NULL,
    concept_id INTEGER NOT NULL,

    estimated_mastery DOUBLE PRECISION NOT NULL
        CHECK (estimated_mastery BETWEEN 0 AND 1),

    estimated_retention DOUBLE PRECISION NOT NULL
        CHECK (estimated_retention BETWEEN 0 AND 1),

    peak_estimated_mastery DOUBLE PRECISION NOT NULL
        CHECK (peak_estimated_mastery BETWEEN 0 AND 1),

    -- Exponential decay time constant S, not memory half-life.
    memory_stability_hrs DOUBLE PRECISION NOT NULL
        CHECK (
            memory_stability_hrs > 0
            AND memory_stability_hrs < 'Infinity'::DOUBLE PRECISION
        ),

    last_practiced_at TIMESTAMPTZ,
    practice_count INTEGER NOT NULL DEFAULT 0
        CHECK (practice_count >= 0),

    PRIMARY KEY (snapshot_id, concept_id),

    CHECK (peak_estimated_mastery >= estimated_mastery),

    FOREIGN KEY (snapshot_id, curriculum_id)
        REFERENCES state_snapshots (snapshot_id, curriculum_id),

    FOREIGN KEY (curriculum_id, concept_id)
        REFERENCES concepts (curriculum_id, concept_id)
);

CREATE INDEX idx_state_snapshots_session_time
    ON state_snapshots (
        session_id,
        kt_model_version,
        estimated_at DESC
    );

CREATE INDEX idx_state_snapshot_items_concept
    ON state_snapshot_items (curriculum_id, concept_id);

COMMIT;
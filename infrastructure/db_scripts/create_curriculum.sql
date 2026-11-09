BEGIN;

CREATE TABLE curricula (
    curriculum_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    domain_name TEXT NOT NULL CHECK (btrim(domain_name) <> ''),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (domain_name, version)
);

CREATE TABLE concepts (
    curriculum_id BIGINT NOT NULL,
    concept_id INTEGER NOT NULL CHECK (concept_id >= 0),
    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    description TEXT,
    base_learning_rate DOUBLE PRECISION NOT NULL
        CHECK (base_learning_rate BETWEEN 0.08 AND 0.25),
    base_stability_hrs DOUBLE PRECISION NOT NULL
        CHECK (
            base_stability_hrs > 0
            AND base_stability_hrs < 'Infinity'::DOUBLE PRECISION
        ),

    PRIMARY KEY (curriculum_id, concept_id),
    UNIQUE (curriculum_id, name),

    FOREIGN KEY (curriculum_id)
        REFERENCES curricula (curriculum_id)
        ON DELETE CASCADE
);

-- An edge means prerequisite_concept_id must precede concept_id.
CREATE TABLE concept_prerequisites (
    curriculum_id BIGINT NOT NULL,
    concept_id INTEGER NOT NULL,
    prerequisite_concept_id INTEGER NOT NULL,

    PRIMARY KEY (
        curriculum_id,
        concept_id,
        prerequisite_concept_id
    ),

    CHECK (concept_id <> prerequisite_concept_id),

    FOREIGN KEY (curriculum_id, concept_id)
        REFERENCES concepts (curriculum_id, concept_id)
        ON DELETE CASCADE,

    FOREIGN KEY (curriculum_id, prerequisite_concept_id)
        REFERENCES concepts (curriculum_id, concept_id)
        ON DELETE CASCADE
);

CREATE INDEX idx_concept_prerequisites_reverse
    ON concept_prerequisites (
        curriculum_id,
        prerequisite_concept_id,
        concept_id
    );

COMMIT;
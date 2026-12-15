BEGIN;

CREATE TABLE questions (
    curriculum_id BIGINT NOT NULL,
    question_id INTEGER NOT NULL CHECK (question_id >= 0),
    concept_id INTEGER NOT NULL,

    prompt_text TEXT NOT NULL CHECK (btrim(prompt_text) <> ''),
    common_misconception TEXT,

    difficulty_tier TEXT NOT NULL
        CHECK (difficulty_tier IN ('easy', 'medium', 'hard')),

    irt_difficulty_beta DOUBLE PRECISION NOT NULL
        CHECK (irt_difficulty_beta BETWEEN -2.5 AND 2.5),

    irt_discrimination_alpha DOUBLE PRECISION NOT NULL
        CHECK (irt_discrimination_alpha BETWEEN 0.6 AND 2.0),

    guessing_prob_c DOUBLE PRECISION NOT NULL
        CHECK (guessing_prob_c BETWEEN 0.05 AND 0.25),

    expected_time_sec DOUBLE PRECISION NOT NULL
        CHECK (
            expected_time_sec > 0
            AND expected_time_sec < 'Infinity'::DOUBLE PRECISION
        ),

    is_assessment BOOLEAN NOT NULL DEFAULT FALSE,
    is_training_assessment BOOLEAN NOT NULL DEFAULT FALSE
        CHECK (NOT is_training_assessment OR is_assessment),

    correct_option_idx INTEGER NOT NULL CHECK (correct_option_idx >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (curriculum_id, question_id),

    FOREIGN KEY (curriculum_id, concept_id)
        REFERENCES concepts (curriculum_id, concept_id)
        ON DELETE CASCADE
);

CREATE TABLE question_options (
    curriculum_id BIGINT NOT NULL,
    question_id INTEGER NOT NULL,
    option_idx INTEGER NOT NULL CHECK (option_idx >= 0),
    option_text TEXT NOT NULL CHECK (btrim(option_text) <> ''),

    PRIMARY KEY (curriculum_id, question_id, option_idx),

    FOREIGN KEY (curriculum_id, question_id)
        REFERENCES questions (curriculum_id, question_id)
        ON DELETE CASCADE
);

-- Validate the answer key after the question and its options are inserted.
ALTER TABLE questions
    ADD CONSTRAINT fk_questions_correct_option
    FOREIGN KEY (curriculum_id, question_id, correct_option_idx)
    REFERENCES question_options (curriculum_id, question_id, option_idx)
    DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX idx_questions_concept_difficulty
    ON questions (curriculum_id, concept_id, difficulty_tier);

COMMIT;

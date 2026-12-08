BEGIN;

CREATE TABLE difficulty_tiers (
    tier_level SMALLINT PRIMARY KEY,
    tier_name TEXT NOT NULL UNIQUE
);

INSERT INTO difficulty_tiers (tier_level, tier_name)
VALUES
    (1, 'easy'),
    (2, 'medium'),
    (3, 'hard');

ALTER TABLE questions
    DROP CONSTRAINT questions_difficulty_tier_check;

ALTER TABLE questions
    ALTER COLUMN difficulty_tier TYPE SMALLINT
    USING (CASE difficulty_tier
        WHEN 'easy'   THEN 1
        WHEN 'medium' THEN 2
        WHEN 'hard'   THEN 3
    END)::SMALLINT;

ALTER TABLE questions
    ADD CONSTRAINT questions_difficulty_tier_fkey
    FOREIGN KEY (difficulty_tier)
    REFERENCES difficulty_tiers (tier_level);

COMMIT;
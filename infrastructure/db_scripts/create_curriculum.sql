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


BEGIN;

DO $$
DECLARE
    new_curriculum_id BIGINT;
BEGIN
    INSERT INTO curricula (domain_name, version, description)
    VALUES (
        'Reinforcement Learning',
        1,
        'From the agent-environment loop to Q-learning, DQN, PPO, and evaluation for adaptive tutoring.'
    )
    RETURNING curriculum_id INTO new_curriculum_id;

    INSERT INTO concepts (
        curriculum_id, concept_id, name, description,
        base_learning_rate, base_stability_hrs
    )
    SELECT new_curriculum_id, seed.concept_id, seed.name, seed.description, 0.15, 36.0
    FROM (VALUES
        (0,  'agent_environment_loop',           'Identify observations, actions, rewards, and episode boundaries.'),
        (1,  'multi_armed_bandits',              'Estimate the expected reward of actions in a problem without state transitions.'),
        (2,  'exploration_exploitation',         'Balance trying uncertain actions with choosing known good actions using epsilon-greedy selection.'),
        (3,  'markov_decision_processes',        'Model states, actions, transition probabilities, and rewards; explain the Markov property.'),
        (4,  'returns_and_discounting',          'Compute discounted returns and explain how gamma changes the value of future rewards.'),
        (5,  'policies_and_value_functions',     'Distinguish a policy from state values V and action values Q.'),
        (6,  'bellman_equations',                'Relate a value to immediate reward and successor values under a policy or optimal control.'),
        (7,  'dynamic_programming',             'Use a known MDP model for policy evaluation, policy iteration, and value iteration.'),
        (8,  'monte_carlo_prediction',          'Estimate a policy value by averaging sampled returns from completed episodes.'),
        (9,  'temporal_difference_learning',    'Update a value estimate with TD(0), bootstrapping from the next state.'),
        (10, 'sarsa',                            'Update action values using the next action actually selected by the behavior policy.'),
        (11, 'q_learning',                       'Learn off-policy using the maximum estimated action value at the next state.'),
        (12, 'value_function_approximation',     'Approximate values with features or neural networks and train the estimator using TD errors.'),
        (13, 'deep_q_networks',                  'Explain how experience replay and target networks help stabilize neural Q-learning.'),
        (14, 'policy_gradients',                 'Use sampled returns in REINFORCE to estimate gradients of a stochastic policy.'),
        (15, 'actor_critic',                     'Train an actor with a learned critic and interpret advantage relative to a state-value baseline.'),
        (16, 'generalized_advantage_estimation', 'Combine TD errors across horizons and explain the bias-variance trade-off controlled by lambda.'),
        (17, 'proximal_policy_optimization',     'Use estimated advantages and a clipped probability-ratio objective to update a policy.'),
        (18, 'partial_observability',            'Use interaction history or a belief state when learner mastery is not directly observable.'),
        (19, 'adaptive_tutoring_evaluation',     'Compare Q-learning and PPO with simple baselines on held-out learner episodes and report learning gains across seeds.')
    ) AS seed(concept_id, name, description);

    -- Each pair is (concept_id, prerequisite_concept_id).
    INSERT INTO concept_prerequisites (
        curriculum_id, concept_id, prerequisite_concept_id
    )
    SELECT new_curriculum_id, edge.concept_id, edge.prerequisite_concept_id
    FROM (VALUES
        (1, 0), (2, 1), (3, 0), (4, 3), (5, 4), (6, 5), (7, 6), (8, 5),
        (9, 6), (9, 8), (10, 2), (10, 9), (11, 2), (11, 9), (12, 9),
        (13, 11), (13, 12), (14, 8), (15, 12), (15, 14), (16, 15),
        (17, 16), (18, 3), (19, 11), (19, 17), (19, 18)
    ) AS edge(concept_id, prerequisite_concept_id);
END;
$$;

COMMIT;
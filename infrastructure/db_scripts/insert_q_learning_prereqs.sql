BEGIN;

CREATE TEMP TABLE q_learning_seed (
    concept_id INTEGER,
    slot INTEGER CHECK (slot BETWEEN 1 AND 17),
    prompt TEXT NOT NULL,
    answer TEXT NOT NULL,
    distractor_1 TEXT NOT NULL,
    distractor_2 TEXT NOT NULL,
    distractor_3 TEXT NOT NULL,
    PRIMARY KEY (concept_id, slot)
) ON COMMIT DROP;

-- Slots 1–5 are easy, 6–10 medium, and 11–15 hard.
-- Slots 5, 10, and 15 are held out for assessment.
-- Each row lists the correct answer first. Insertion rotates the options.
INSERT INTO q_learning_seed VALUES
-- 0. Agent–environment loop
(0, 1, 'Which part of an RL system chooses an action?', 'The agent', 'The reward signal', 'The environment', 'The next observation'),
(0, 2, 'A robot receives a camera image before moving. What is the image?', 'An observation', 'An action', 'A reward', 'An episode'),
(0, 3, 'A game awards +10 when a player reaches the exit. What is +10?', 'A reward', 'A policy', 'An observation', 'A transition probability'),
(0, 4, 'In an episodic maze, when does a new episode normally start?', 'When the environment resets', 'After every action', 'After every positive reward', 'Whenever the action changes'),
(0, 5, 'A thermostat agent commands its heater to turn on. What is that command?', 'An action', 'An observation', 'A reward', 'A reset'),
(0, 6, 'Which order describes a standard interaction step?', 'Observe, choose an action, receive reward and next observation', 'Choose the reward, observe, reset', 'Observe, receive the next observation, choose an action', 'Reset, choose a reward, observe'),
(0, 7, 'A drone requests a move north but wind carries it east. Which was its action?', 'Requesting a move north', 'Moving east', 'Measuring the wind', 'Receiving a penalty'),
(0, 8, 'One maze run has seven actions and ends at the exit. How many transitions did the run record?', 'Seven', 'One', 'Six', 'Eight'),
(0, 9, 'An agent sees a grid cell and chooses left. The environment returns a new cell and -1. Which signal evaluates the step?', '-1', 'The original cell', 'Left', 'The new cell'),
(0, 10, 'An irrigation agent reads soil moisture, opens a valve, and then receives a cost and new reading. Which pair is returned by the environment after the action?', 'The cost and new reading', 'The old reading and valve command', 'The valve command and cost', 'The old and new valve commands'),
(0, 11, 'A log row stores the current observation, chosen action, resulting reward, and next observation. Which action produced the reward in that row?', 'The action stored in the same row', 'The action in the next row', 'The action before the current observation', 'The first action of the episode'),
(0, 12, 'A collector records a final transition, resets the environment, and starts a new run. What observation belongs in the final transition?', 'The observation returned by the final action before reset', 'The initial observation after reset', 'The observation from two steps earlier', 'The initial observation of the completed episode'),
(0, 13, 'A robot and its environment both use randomness. Who samples an action from the policy?', 'The agent', 'The environment transition model', 'The reward function', 'The episode timer'),
(0, 14, 'A game ends on a loss at step 23. A second run stops at step 100 because the collector has a time limit. Which event is a true termination?', 'The loss at step 23', 'The collector time limit', 'Both events', 'Neither event'),
(0, 15, 'An elevator log stores action A, reward -2, and next observation O. Its next row starts at O and stores action B. Which action should receive the -2 in its transition?', 'Action A', 'Action B', 'Both actions', 'The action preceding A'),

-- 1. Multi-armed bandits
(1, 1, 'What is an arm in a multi-armed bandit?', 'An available action', 'The reward from an action', 'A future state', 'An episode boundary'),
(1, 2, 'A stationary bandit has arms with expected rewards 0.2 and 0.7. Which maximizes expected reward for one pull?', 'The arm with mean 0.7', 'The arm with mean 0.2', 'Either arm equally', 'Whichever arm was pulled last'),
(1, 3, 'An arm pays 1 on success and 0 otherwise. What is its expected reward?', 'Its probability of success', 'Its probability of failure', 'The total number of pulls', 'The number of available arms'),
(1, 4, 'After pulling one arm in a standard bandit, which reward do you observe?', 'The reward from the arm you pulled', 'A reward from every arm', 'Only the best possible reward', 'Only the expected reward of that arm'),
(1, 5, 'A drink experiment treats each recipe as an arm. What does selecting an arm mean?', 'Choosing one recipe to try', 'Observing every recipe outcome', 'Setting the score of a recipe', 'Ending the experiment'),
(1, 6, 'An arm gave rewards 2, 0, and 4. What is its sample-average reward?', '2', '3', '4', '6'),
(1, 7, 'An arm pays 4 with probability 0.25 and 0 otherwise. What is its expected payout?', '1', '0.25', '3', '4'),
(1, 8, 'Arm A has two observed rewards, 0 and 2. Arm B is pulled next. What happens to the sample mean for A?', 'It stays at 1', 'It gets replaced by the reward from B', 'It becomes 0', 'It increases to 2'),
(1, 9, 'The best arm has mean 0.8. You pull an arm with mean 0.5. What is the expected reward gap for that decision?', '0.3', '0.5', '0.8', '1.3'),
(1, 10, 'A lever returned 1, 1, 0, and 0. A fifth pull returns 1. What is the updated sample mean?', '0.6', '0.5', '0.4', '0.8'),
(1, 11, 'An arm has a sample mean of 3 after four pulls. The next reward is 8. What is the updated mean?', '4', '3.5', '5.5', '8'),
(1, 12, 'The best arm has mean 0.9. You pull an arm with mean 0.7 three times and one with mean 0.4 twice. What is the total expected reward gap?', '1.6', '0.7', '1.1', '2.5'),
(1, 13, 'An arm paid well yesterday and poorly today after its reward distribution changed. Which estimate responds fastest to the change?', 'A moving average over recent pulls', 'An equally weighted average over all pulls', 'The maximum reward ever observed', 'The average of the first ten pulls'),
(1, 14, 'Arm A pays 2 with probability 0.6. Arm B pays 5 with probability 0.3. Both pay zero on failure. Which has higher expected payout?', 'Arm B, with expected payout 1.5', 'Arm A, with expected payout 1.2', 'Both have expected payout 1.5', 'Arm A, with expected payout 2'),
(1, 15, 'An arm pays 8 on 20% of its pulls and -1 otherwise. What is its expected reward?', '0.8', '1.6', '-0.8', '2.4'),

-- 2. Exploration and exploitation
(2, 1, 'What does exploitation mean in a bandit?', 'Choosing an arm with the highest current estimate', 'Choosing the arm with the fewest pulls', 'Choosing an arm uniformly at random', 'Resetting all estimates'),
(2, 2, 'Why explore an arm with an uncertain reward estimate?', 'To learn whether it might be better than current estimates suggest', 'To guarantee a large immediate reward', 'To prevent future estimates from changing', 'To replace rewards with chosen values'),
(2, 3, 'In standard epsilon-greedy selection, what happens when epsilon is zero?', 'The agent always selects a greedy action', 'The agent always explores uniformly', 'The agent always picks a new action', 'The agent ignores value estimates half the time'),
(2, 4, 'If epsilon increases while everything else stays fixed, what happens?', 'Random exploration becomes more frequent', 'Learning updates become larger', 'Future rewards are discounted more', 'Observed rewards increase'),
(2, 5, 'A recommendation system occasionally tries an unfamiliar option to learn its payoff. What is this?', 'Exploration', 'Exploitation', 'Reward discounting', 'Bootstrapping'),
(2, 6, 'With epsilon = 0.2 and four actions, exploration is uniform over all actions. What is the chance of choosing a specific non-greedy action?', '0.05', '0.2', '0.25', '0.8'),
(2, 7, 'With epsilon = 0.1 and two actions, exploration is uniform over both. What is the chance of choosing the unique greedy action?', '0.95', '0.9', '0.5', '0.1'),
(2, 8, 'Why might a purely greedy agent keep choosing a worse arm?', 'A lucky early sample made the worse arm look better', 'Greedy choice automatically balances pull counts', 'The agent observes true expected rewards', 'Greedy choice tries every arm before using estimates'),
(2, 9, 'The exploration branch of epsilon-greedy samples uniformly over all available actions. Can it choose the greedy action?', 'Yes, it is in the uniform sample', 'No, it only samples non-greedy actions', 'Only if epsilon is zero', 'Only if rewards are deterministic'),
(2, 10, 'An agent uses epsilon = 0.3 with three actions and one unique greedy action. It explores uniformly over all three. What is the probability of a non-greedy action of any kind?', '0.2', '0.1', '0.3', '0.7'),
(2, 11, 'Two actions tie for best. Epsilon = 0.2, exploitation breaks ties uniformly, and exploration samples all four actions uniformly. What is the probability of one specified tied best action?', '0.45', '0.4', '0.5', '0.05'),
(2, 12, 'Two arms have the same estimated mean. A selection rule adds a larger uncertainty bonus to less-sampled arms. Which arm does it prefer?', 'The less-sampled arm', 'The more-sampled arm', 'The arm with the highest single reward', 'Always the first arm'),
(2, 13, 'Why keep a small positive epsilon in a changing environment?', 'Occasional exploration can reveal that a different action has become better', 'It ensures reward estimates never change', 'It removes the cost of trying poor actions', 'It guarantees every observed reward rises'),
(2, 14, 'Epsilon is 0.4 with five actions. Exploration is uniform over all five. How often does the agent choose an action other than the unique greedy one?', '0.32', '0.08', '0.4', '0.68'),
(2, 15, 'Epsilon decreases from 0.5 to 0.1. With four actions and uniform exploration over all four, how much does the probability of one specified non-greedy action decrease?', '0.10', '0.025', '0.125', '0.40'),

-- 3. Markov decision processes
(3, 1, 'Which information is sufficient to determine the next-state distribution in an MDP?', 'The current state and action', 'The current reward alone', 'The episode number alone', 'The previous action alone'),
(3, 2, 'What does a transition probability describe?', 'The chance of a next state given the current state and action', 'The chance that a policy is optimal', 'The size of the training set', 'The step size used by the learner'),
(3, 3, 'In a gridworld, which is an example of an action?', 'Move north', 'The current square', 'The score received after moving', 'The destination square'),
(3, 4, 'What do transition probabilities over all next states sum to for a fixed state and action?', '1', '0', 'The number of actions', 'The discount factor'),
(3, 5, 'A parcel sorter routes a parcel left or right. What would its MDP transition model predict?', 'The distribution of next states after the chosen routing action', 'Which action the policy prefers', 'The number of routes learned so far', 'The total reward already collected'),
(3, 6, 'A robot is equally likely to enter either of two cells after choosing forward. What are the two transition probabilities?', '0.5 and 0.5', '1 and 1', '0 and 0', '0.25 and 0.25'),
(3, 7, 'A pendulum sensor reports angle. At the same angle, different angular velocities cause different next angles under the same action. What should the state include?', 'Angle and angular velocity', 'Angle and episode count', 'Only angle and the immediate reward', 'Only the applied action'),
(3, 8, 'A robot reaches the same cell through different paths. Its next-state distribution depends only on that cell and its chosen action. Which property does this illustrate?', 'The Markov property', 'A deterministic policy', 'Zero discounting', 'Uniform exploration'),
(3, 9, 'An action leads to state A with probability 0.3 and state B with probability 0.7. What is the most likely next state?', 'State B', 'State A', 'Both equally', 'Neither state'),
(3, 10, 'A warehouse robot has identical position readings at two battery levels. A move succeeds with different probabilities at those levels. Which extra feature would resolve that ambiguity?', 'Battery level', 'The action name', 'Cumulative reward alone', 'The number of robots in the simulator'),
(3, 11, 'An action produces reward 3 with probability 0.25 and reward -1 otherwise. What is the expected immediate reward?', '0', '1', '0.5', '-0.5'),
(3, 12, 'An agent uses action A with probability 0.25 and B otherwise. A reaches goal G with probability 0.8 and B with probability 0.4. What is the chance of reaching G in one step?', '0.5', '0.4', '0.6', '0.8'),
(3, 13, 'An intersection alternates signal phases each step. The distribution of the next traffic state depends on the current phase and the control action. Which state representation captures that dependency?', 'Traffic state and signal phase', 'Traffic state and cumulative reward', 'Traffic state alone', 'Control action alone'),
(3, 14, 'From S, an action reaches A with probability 0.6. From A, the next action reaches G with probability 0.5. What is the probability of this two-step path S to A to G?', '0.3', '0.55', '0.6', '1.1'),
(3, 15, 'An action takes a machine to healthy, degraded, or failed with probabilities 0.6, 0.3, and 0.1. Their immediate rewards are 2, 0, and -6. What is the expected immediate reward?', '0.6', '1.2', '-0.6', '1.4'),

-- 4. Returns and discounting
(4, 1, 'What does return summarize?', 'Rewards received from a time step onward', 'Only the last action taken', 'Only the current state', 'The number of choices available'),
(4, 2, 'With gamma = 0, which reward contributes to the return?', 'Only the immediate next reward', 'Only the last reward of the episode', 'All rewards equally', 'Only rewards after the next step'),
(4, 3, 'A finite episode has future rewards 2, 1, and 4. What is the undiscounted return?', '7', '4', '3', '5'),
(4, 4, 'What happens to the weight of a fixed delayed reward as gamma decreases?', 'Its weight decreases', 'Its weight increases', 'Its weight stays equal to 1', 'Its weight becomes negative'),
(4, 5, 'A three-step run earns 3, -2, and 4. What is the undiscounted return for the whole run?', '5', '9', '3', '1'),
(4, 6, 'Rewards are 2 and 6, then the episode ends. With gamma = 0.5, what is the return before the first reward?', '5', '4', '7', '8'),
(4, 7, 'With gamma = 0.5, a reward of 8 arrives two steps after the immediate reward. What is its contribution to the current return?', '2', '4', '6', '8'),
(4, 8, 'The immediate reward is -1 and the next return is 6. What is the current return with gamma = 0.5?', '2', '2.5', '5', '-4'),
(4, 9, 'A choice pays 4 immediately and then ends. Another pays 0 immediately and 6 on the next step. At gamma = 0.5, which has higher return?', 'The immediate 4', 'The delayed 6', 'They tie', 'The outcome depends on the learning rate'),
(4, 10, 'A terminal sequence pays 1, 4, and 8. With gamma = 0.5, what is the return before the first reward?', '5', '4', '7', '13'),
(4, 11, 'A continuing task pays 3 on every step. What is its discounted return at gamma = 0.75?', '12', '4', '9', 'Infinity'),
(4, 12, 'Option A pays 2 now. Option B pays 5 one step later. When is B strictly better in discounted return?', 'When gamma is greater than 0.4', 'When gamma is less than 0.4', 'When gamma equals 0.4', 'For every gamma between 0 and 1'),
(4, 13, 'A terminal sequence pays -2, 0, and 16. What is the return before the first reward at gamma = 0.5?', '2', '4', '6', '14'),
(4, 14, 'Two finite trajectories have the same undiscounted total. One gets the entire positive reward now; the other gets it three steps later. Which has higher return for 0 < gamma < 1?', 'The one paid now', 'The one paid later', 'They tie for every gamma', 'It depends on the absolute episode number'),
(4, 15, 'A machine pays 2 immediately and 2 every step thereafter. What is its discounted return at gamma = 0.8?', '10', '8', '2.5', 'Infinity'),

-- 5. Policies and value functions
(5, 1, 'What does a policy specify?', 'How to choose actions from states', 'How rewards are discounted', 'How the environment changes state', 'How a value estimate is initialized'),
(5, 2, 'What does V under a fixed policy measure?', 'Expected return from a state when following that policy', 'The probability of the first action', 'Only the immediate reward from a state', 'The number of visits to the state'),
(5, 3, 'What extra input does Q take compared with V?', 'An action', 'A second discount factor', 'An episode number', 'A second reward'),
(5, 4, 'A policy always chooses north in state S. What kind of choice is this in S?', 'Deterministic', 'Uniformly random', 'An expected return', 'A transition probability'),
(5, 5, 'A warehouse agent chooses lift with probability 0.7 in a particular state. What kind of quantity is 0.7?', 'A policy probability', 'A state value', 'An action value', 'A reward'),
(5, 6, 'Q(S,left) is 2 and Q(S,right) is 6 for a fixed policy that chooses each equally in S. What is V(S) under that policy?', '4', '2', '6', '8'),
(5, 7, 'An agent chooses greedily from action values 4, 7, and 5. Which value belongs to the action selected?', '7', '4', '5', '16'),
(5, 8, 'A fixed policy always takes action A in S. How does V(S) relate to Q(S,A) for the same policy?', 'They are equal', 'V is always larger', 'Q is always larger', 'Q must equal zero'),
(5, 9, 'What makes two policies different in a given state?', 'Their action choices or action probabilities differ', 'They have different names', 'Their environment uses the same transitions', 'Their action sets are identical'),
(5, 10, 'An airport policy chooses route A with probability 0.25 and B with probability 0.75. Their Q values under that policy are 2 and 6. What is the state value?', '5', '4', '6', '8'),
(5, 11, 'Under the current policy, Q(S,A)=2, Q(S,B)=8, and the policy always chooses A in S. What is V(S) for the current policy?', '2', '5', '8', '10'),
(5, 12, 'What does the optimal state value V*(S) equal in a finite MDP?', 'The maximum of Q*(S,a) over available actions', 'The mean of Q*(S,a) over all actions', 'The minimum available immediate reward', 'The probability of choosing the best action'),
(5, 13, 'Two available actions tie for highest Q*(S,a). Which distribution is greedy in S?', 'Any mixture that assigns all probability to those two actions', 'Only a 50–50 mixture of the two actions', 'Only a distribution that assigns probability to all actions', 'Only a distribution that chooses the first action'),
(5, 14, 'Two policies have the same action probabilities in S but choose differently in states reached later. Can their V(S) values differ?', 'Yes, later choices can change expected return', 'No, the first action distribution determines all returns', 'Only when gamma is zero', 'Only if S is terminal'),
(5, 15, 'A policy picks an action valued at 4 three quarters of the time and an action valued at 0 the rest of the time. A third action valued at 9 has zero probability. What is V under this policy?', '3', '4', '9', '4.33'),

-- 6. Bellman equations
(6, 1, 'What two quantities appear in a one-step Bellman target for a state value?', 'Immediate reward and discounted successor value', 'Learning rate and episode length', 'Current action count and final score', 'Immediate reward and current state ID'),
(6, 2, 'What does a Bellman expectation equation evaluate?', 'Values under a specified policy', 'Only the best possible immediate reward', 'The uncertainty of an action count', 'The probability of a policy change'),
(6, 3, 'What operation over available actions appears in the Bellman optimality equation for V*?', 'Maximum', 'Uniform average', 'Minimum', 'Count'),
(6, 4, 'An action ends the episode. What future value is included after its terminal reward?', 'Zero', 'The value at the start of the next episode', 'The largest nonterminal value', 'The action probability'),
(6, 5, 'Which description gives a one-step value decomposition?', 'Immediate reward plus discounted value after the transition', 'Final score minus the learning rate', 'Current value plus the action count', 'Discount factor divided by time'),
(6, 6, 'A deterministic policy earns 2 and moves to a state worth 6. What is the Bellman value of the current state at gamma = 0.5?', '5', '4', '6', '8'),
(6, 7, 'Two equally likely next states have values 2 and 6. Immediate reward is 1 in either case. What is the Bellman backup with gamma = 0.5?', '3', '2', '4', '5'),
(6, 8, 'At gamma = 0.5, action A earns 2 and leads to a state worth 2. B earns 0 and leads to a state worth 8. Which action has the larger one-step backup?', 'B, with backup 4', 'A, with backup 3', 'A, with backup 4', 'Both have backup 3'),
(6, 9, 'A terminal transition earns -3. What is its one-step Bellman target?', '-3', '0', '3', 'It depends on the value of the reset state'),
(6, 10, 'A policy moves deterministically to a successor worth 12 and earns -2. What is the Bellman backup at gamma = 0.25?', '1', '-1', '3', '10'),
(6, 11, 'Under a fixed policy, a state loops to itself, receiving 2 every step. What value solves V = 2 + 0.5V?', '4', '2', '3', '8'),
(6, 12, 'An action reaches A with probability 0.25, reward 4, and successor value 4. Otherwise it reaches B with reward 0 and successor value 0. What is the Bellman backup at gamma = 0.5?', '1.5', '1', '2', '6'),
(6, 13, 'Two actions have exact one-step optimality backups of 3 and 7. What value does the Bellman optimality equation assign to the state?', '7', '5', '3', '10'),
(6, 14, 'A policy uses A with probability 0.75. Its Bellman action backups are 2 for A and 6 for B. What is its Bellman backup for the state?', '3', '4', '5', '6'),
(6, 15, 'An action ends with reward 8 half the time. Otherwise it earns 2 and reaches a state worth 6. What is its expected Bellman backup at gamma = 0.5?', '6.5', '5', '7.5', '11'),

-- 8. Monte Carlo prediction
(8, 1, 'What does Monte Carlo prediction average to estimate a state value?', 'Sampled returns following visits to that state', 'State IDs', 'Action probabilities alone', 'Learning rates from other episodes'),
(8, 2, 'When is the full return available in standard episodic Monte Carlo prediction?', 'After the episode finishes', 'Before its first action', 'Immediately after every state visit', 'When the policy changes'),
(8, 3, 'What does first-visit Monte Carlo use when a state occurs twice in the same episode?', 'The return from its first occurrence', 'The return from its last occurrence', 'The rewards from both visits added together', 'The next-state estimate after the first visit'),
(8, 4, 'Does standard episodic Monte Carlo prediction need a known transition model?', 'No, it can use sampled episodes', 'Yes, it needs every transition probability', 'Yes, it needs the optimal policy', 'Only if rewards are random'),
(8, 5, 'Which data would you collect to estimate a fixed policy value by Monte Carlo?', 'Complete episodes generated by the policy', 'Only the current value table', 'A list of all state names', 'Only the initial state of each episode'),
(8, 6, 'The first-visit returns for S over three episodes are 1, 3, and 8. What is their mean?', '4', '3', '6', '12'),
(8, 7, 'In an undiscounted episode, a state appears before reward 1 and again before reward 4, then the episode ends. What return does first-visit MC use for that state?', '5', '4', '1', '2.5'),
(8, 8, 'A state has been visited, but the current episode is still running. What does standard episodic Monte Carlo prediction do with that visit?', 'Waits until its full return is available', 'Uses only the reward on the next step', 'Uses the current successor value', 'Treats the current partial return as final'),
(8, 9, 'A state has a value estimate of 5 from two sampled returns. A third sampled return is 8. What is the updated sample-average estimate?', '6', '5.5', '6.5', '8'),
(8, 10, 'A visit is followed by rewards 2 and 8 before termination. What sample return is used at gamma = 0.5?', '6', '5', '8', '10'),
(8, 11, 'In one completed episode, a state appeared twice with returns 7 and 3 in visit order. What is the every-visit sample mean from this episode?', '5', '7', '3', '10'),
(8, 12, 'Three episodes reach S. The first has two visits with returns 6 and 2. The others each have one visit with returns 0 and 3. What is the first-visit estimate?', '3', '2.75', '2.5', '4'),
(8, 13, 'What happens to a completed-episode Monte Carlo target if you change only the stored estimate of the successor state?', 'The target stays the same', 'The target increases by the new estimate', 'The target changes by gamma times the estimate change', 'The target becomes the successor estimate'),
(8, 14, 'Two algorithms use the same observed episode. One averages its full returns and one uses reward plus a successor estimate. Which one is standard Monte Carlo prediction?', 'The one averaging full returns', 'The one using a successor estimate', 'Both algorithms', 'Neither algorithm'),
(8, 15, 'First-visit returns follow reward sequences (1, 4) and (3, 0). Both episodes end after the second reward. What is their mean discounted return at gamma = 0.5?', '3', '2', '4', '5'),

-- 9. Temporal-difference learning
(9, 1, 'What does TD(0) use for a nonterminal state-value target?', 'The observed reward plus the discounted next-state estimate', 'The entire final episode return', 'Only the next-state estimate', 'Only the current state estimate'),
(9, 2, 'What does bootstrapping mean in TD learning?', 'Updating an estimate using another current estimate', 'Averaging only full episode returns', 'Resetting the policy after each reward', 'Sampling rewards without actions'),
(9, 3, 'How soon can TD(0) update after a transition?', 'Once it has the reward and next state', 'Only once the episode ends', 'Only after all states have been visited', 'Only after the policy becomes greedy'),
(9, 4, 'Which parameter controls how far the TD estimate moves toward its target?', 'The step size alpha', 'The exploration rate epsilon', 'The discount factor gamma', 'The episode number'),
(9, 5, 'A prediction update uses one observed reward and the current value of the next state. Which method does this describe?', 'TD(0) prediction', 'First-visit Monte Carlo prediction', 'Uniform exploration', 'A sample average of complete episodes'),
(9, 6, 'V(s)=3, V(s_next)=4, reward=2, and gamma=0.5. What is the TD error?', '1', '3', '4', '-1'),
(9, 7, 'A value is 4, its TD target is 10, and alpha is 0.25. What is the updated value?', '5.5', '6.5', '4.25', '10'),
(9, 8, 'A terminal transition gives reward 2, and the current value is 5. What is the TD error?', '-3', '2', '3', '7'),
(9, 9, 'The TD target equals the current value. What happens to that value on this update?', 'It stays the same', 'It doubles', 'It becomes zero', 'It decreases by alpha'),
(9, 10, 'A successor is worth 8. The immediate reward is -1 and gamma is 0.5. What is the TD target?', '3', '-1', '4', '7'),
(9, 11, 'V(s)=5, V(s_next)=2, reward=1, gamma=0.5, and alpha=0.2. What is the updated value?', '4.4', '4.6', '5.6', '2'),
(9, 12, 'A final transition has reward 7. The starting state after reset is worth 20. What is the TD(0) target for the final transition?', '7', '20', '27', '0'),
(9, 13, 'Two runs see the same reward and successor state. Their stored successor values differ, and gamma is positive. Can their TD(0) targets differ?', 'Yes, the target depends on the stored successor value', 'No, the observed reward completely determines the target', 'Only if alpha is zero', 'Only if the successor is terminal'),
(9, 14, 'V(S)=2 and alpha=0.5. Two successive updates to S use fixed targets 6 and 2 in that order. What is V(S) after both updates?', '3', '4', '2', '5'),
(9, 15, 'V(s)=8, the immediate reward is -2, V(s_next)=6, gamma=0.5, and alpha=0.5. What is the updated value?', '4.5', '3.5', '5', '1'),

-- 11. Q-learning
(11, 1, 'What does tabular Q-learning estimate?', 'Values for state-action pairs', 'Only state visit counts', 'Transition probabilities for every state', 'A list of full episode returns'),
(11, 2, 'Which next-state value appears in the Q-learning target?', 'The largest estimated action value at the next state', 'The smallest estimated action value at the next state', 'The average reward so far', 'The value of the action actually taken next'),
(11, 3, 'What future value does Q-learning use after a true terminal transition?', 'Zero', 'The value after environment reset', 'The largest value anywhere in the table', 'The reward from the previous step'),
(11, 4, 'Which table entry is updated after observing a transition from state S using action A?', 'Q(S,A)', 'Every entry in row S', 'The entry for the greedy action at the successor', 'The values of every action at the successor'),
(11, 5, 'A Q-learning agent observes the result of choosing right in state S. Which estimate receives the update?', 'The estimate for choosing right in S', 'The estimate for choosing left in S', 'The highest value at the successor', 'Only the value at the initial state'),
(11, 6, 'Reward is 1, gamma is 0.5, and the next-state action values are 2 and 6. What is the Q-learning target?', '4', '2', '3', '7'),
(11, 7, 'The behavior policy chooses a next action valued at 2. Another available next action is valued at 8. Which value does Q-learning bootstrap from?', '8', '2', '5', '0'),
(11, 8, 'The current Q is 2, the Q-learning target is 6, and alpha is 0.25. What is the new Q?', '3', '4', '5', '6'),
(11, 9, 'A terminal transition gives reward -2. The reset state has a maximum action value of 10. What is the Q-learning target?', '-2', '0', '8', '10'),
(11, 10, 'An action earns 3 and moves to a state with action values 4 and 8. What is its Q-learning target at gamma = 0.5?', '7', '5', '6', '11'),
(11, 11, 'Current Q is 5, reward is -1, gamma is 0.5, alpha is 0.2, and next action values are 2 and 4. What is the updated Q?', '4.2', '4', '4.8', '5.8'),
(11, 12, 'The next state has legal action values 2 and 4. An illegal action is stored with value 9. What value should the Q-learning target use for its next-state maximum?', '4', '9', '5', '2'),
(11, 13, 'Why can Q-learning use data from an epsilon-greedy behavior policy while learning a greedy target policy?', 'Its target uses the maximum next-state action value independently of the next sampled action', 'The behavior policy always chooses the maximum action', 'It averages complete returns from the greedy policy', 'Its updates skip every exploratory action'),
(11, 14, 'Q starts at 0. Two visits to the same state-action pair use fixed targets 6 and 2, in that order, with alpha = 0.5. What is Q after the second update?', '2.5', '2', '3', '4'),
(11, 15, 'Current Q is 3, reward is 2, gamma and alpha are both 0.5, and the next action values are 1 and 6. The behavior policy selects the action valued at 1. What is the updated Q under Q-learning?', '4', '2.75', '5', '3');

INSERT INTO q_learning_seed VALUES
-- 7. Dynamic programming
(7, 1, 'What information does standard dynamic programming use to compute expected backups in an MDP?', 'The transition and reward model', 'Only a list of sampled actions', 'Only the initial state value', 'The final episode score alone'),
(7, 2, 'Which step estimates the value of a fixed policy?', 'Policy evaluation', 'Policy improvement', 'Reward shaping', 'Action sampling'),
(7, 3, 'What does greedy policy improvement select in a state?', 'An action with the highest expected return under the current value estimate', 'The most recently sampled action', 'The action with the smallest reward', 'An action with the smallest transition probability'),
(7, 4, 'Which dynamic programming method repeatedly applies the Bellman optimality backup to state values?', 'Value iteration', 'Policy evaluation for a fixed policy', 'Monte Carlo prediction', 'SARSA'),
(7, 5, 'What must a planner know to average the successor values exactly?', 'The probabilities of the possible transitions', 'The number of past training epochs', 'Only the best previous action', 'The final estimated value of the starting state'),
(7, 6, 'A fixed policy always takes an action that earns 2 and reaches a state worth 6. At gamma = 0.5, what is the backup?', '5', '3', '6', '8'),
(7, 7, 'An action leads to a state worth 8 with probability 0.25 and a state worth 4 otherwise. What is the expected successor value?', '5', '6', '7', '12'),
(7, 8, 'Two actions have expected returns 2 and 4 under the current value estimate. Which should greedy improvement choose?', 'The action worth 4', 'The action worth 2', 'Both actions with equal probability', 'Whichever action was previously selected'),
(7, 9, 'Under a fixed policy, actions with expected returns 0 and 6 are chosen with probabilities 0.75 and 0.25. What is their policy-weighted backup?', '1.5', '3', '4.5', '6'),
(7, 10, 'At gamma = 0.5, action A earns 4 then reaches a terminal state. Action B earns 1 then reaches a state worth 8. What is the optimality backup?', '5', '4', '8', '9'),
(7, 11, 'In a one-state MDP, the only action gives reward 3 then loops. What is its infinite discounted value at gamma = 0.5?', '6', '3', '4.5', '9'),
(7, 12, 'Values start at V(A) = V(B) = 0. A moves to B for reward 1, and B terminates for reward 4. After two synchronous sweeps with gamma = 0.5, what is V(A)?', '3', '1', '4', '5'),
(7, 13, 'Action A gives 2 and reaches values 2 and 6 with equal probability. Action B terminates for 3. At gamma = 0.5, which action improves the policy?', 'Action A, with backup 4', 'Action B, with backup 4', 'Action B, because the terminal backup is 5', 'Either action, because both backups equal 3'),
(7, 14, 'In discounted policy iteration, the fully evaluated policy is greedy with respect to its own value at every state. What does this imply?', 'Its value satisfies the Bellman optimality equation', 'Its value is zero everywhere', 'Each state has exactly one action', 'The transition model must be deterministic'),
(7, 15, 'One state offers a terminal reward of 5 or a self-loop reward of 2. With gamma = 0.5, what is the optimal value?', '5', '4', '7', '10'),

-- 10. SARSA
(10, 1, 'Which successor action does SARSA use in its TD target?', 'The action sampled by the behavior policy', 'The largest-valued action in all states', 'The most frequently used action in the episode', 'The least-valued available action'),
(10, 2, 'What makes ordinary SARSA an on-policy method?', 'Its updates evaluate the policy generating its actions', 'It always chooses greedy actions', 'It uses only terminal rewards', 'It stores a full transition model'),
(10, 3, 'Which entry does a SARSA transition from S using A update?', 'Q(S,A)', 'Q(S_next,A_next)', 'Every action value at S', 'The average value over all states'),
(10, 4, 'What successor contribution appears in a SARSA target after a true terminal transition?', 'Zero', 'The first action value after reset', 'The maximum Q-value in the table', 'The previous TD error'),
(10, 5, 'An exploratory policy chooses left as its next action. Which action should ordinary SARSA use to bootstrap?', 'Left', 'Always the greedy action', 'The action that produced the current reward', 'The terminal action from the last episode'),
(10, 6, 'Reward is 2, gamma is 0.5, and the sampled successor action is worth 4. What is the SARSA target?', '4', '2', '5', '6'),
(10, 7, 'Q(S,A) = 3 and its SARSA target is 7. With alpha = 0.25, what is its new value?', '4', '3.25', '5', '6'),
(10, 8, 'The sampled successor action has value 1 and the greedy action has value 5. With reward 0 and gamma = 0.5, what is the SARSA target?', '0.5', '1.5', '2.5', '5'),
(10, 9, 'A terminal action yields reward -4. Its current estimate is -1. What is its SARSA TD error?', '-3', '-5', '3', '4'),
(10, 10, 'Reward is -1 and gamma is 0.5. The behavior policy picks a successor action valued at 8. What target does SARSA use?', '3', '4', '7', '8'),
(10, 11, 'Q starts at 2. Two visits use SARSA targets 6 and 3 in that order with alpha = 0.5. What is the result?', '3.5', '3', '4', '4.5'),
(10, 12, 'When do SARSA and Q-learning produce the same target for the same nonterminal transition?', 'When the sampled successor action has a maximum successor value', 'Whenever the policy has a positive exploration rate', 'Whenever the reward is negative', 'Whenever the current estimate is zero'),
(10, 13, 'What does Expected SARSA use in place of the value of a single sampled successor action?', 'The action-probability-weighted successor value', 'The sum of the undiscounted past rewards', 'The minimum successor action value', 'The variance of all successor rewards'),
(10, 14, 'Q is 8, reward is 1, gamma is 0.5, alpha is 0.5, and the sampled successor action is worth 2. What is the new Q?', '5', '4', '6', '9'),
(10, 15, 'A transition gives reward 2. At gamma = 0.9, the sampled successor action is worth 3 and the greedy one is worth 5. How much lower is the SARSA target than the Q-learning target?', '1.8', '0.9', '2', '4.7'),

-- 12. Value-function approximation
(12, 1, 'Why use a value-function approximator when observations form a continuous space?', 'It estimates values from features with shared parameters', 'It stores a separate entry for every possible observation', 'It removes the need for a reward signal', 'It turns every reward into a transition probability'),
(12, 2, 'In a linear value approximator, what combines with the feature vector to produce a scalar value?', 'A weight vector', 'The episode number', 'A transition matrix', 'An action histogram'),
(12, 3, 'What is generalization in a value approximator?', 'An update can change predictions for other states with shared features', 'Every state must be visited exactly once', 'Every update changes only the terminal state', 'All states necessarily receive the same prediction'),
(12, 4, 'What does a zero feature contribute to a linear value prediction?', 'Zero', 'The full weight', 'The discount factor', 'The average of all features'),
(12, 5, 'Which input identifies a state to a linear value predictor?', 'Its feature vector', 'Its held-out accuracy', 'Its most recent optimizer update', 'Its episode reward by itself'),
(12, 6, 'Weights are [2, 3] and features are [1, 2]. What value does their dot product predict?', '8', '5', '7', '12'),
(12, 7, 'The linear update is alpha times TD error times the feature vector. What happens to a weight whose feature is zero?', 'It stays the same', 'It becomes zero', 'It increases by alpha', 'It is replaced by the TD target'),
(12, 8, 'A model predicts 3 and the target is 8. What is target minus prediction?', '5', '-5', '8', '11'),
(12, 9, 'A one-hot vector has its only 1 at index 2. Which value does a linear predictor return?', 'The weight at index 2', 'The sum of the weights', 'The square of the second feature', 'The largest weight'),
(12, 10, 'Weights are [-1, 4] and features are [2, 1]. What is the predicted value?', '2', '3', '4', '6'),
(12, 11, 'A linear TD update has weights [1, 2], features [2, 0], alpha = 0.1, and TD error 3. What are the new weights?', '[1.6, 2]', '[1.3, 2.3]', '[0.4, 2]', '[1.6, 2.6]'),
(12, 12, 'Why are one-hot state features with a linear predictor equivalent to a value table?', 'Each state selects its own weight without sharing it with other states', 'They create a transition model automatically', 'They force every state to have the same value', 'They predict the policy instead of the value'),
(12, 13, 'Two states have identical features but different true values. What can a deterministic approximator using only those features do?', 'Predict the same value for both states', 'Always predict both true values exactly', 'Assign a separate prediction by changing the discount factor', 'Separate them using a larger learning rate alone'),
(12, 14, 'What is held fixed when a semi-gradient TD update differentiates the prediction error?', 'The bootstrapped TD target', 'The current prediction', 'The parameter vector being updated', 'The discounted reward observation time'),
(12, 15, 'For weights [2, 1], features [1, 2], target 7, and alpha = 0.5, apply the linear update alpha times (target minus prediction) times features. What are the new weights?', '[3.5, 4]', '[2.5, 2]', '[3, 3]', '[0.5, -2]'),

-- 13. Deep Q-networks
(13, 1, 'What does the output layer of a standard discrete-action DQN estimate for a given state?', 'One action value per action', 'A transition matrix', 'One reward per training epoch', 'A sorted list of replay indices'),
(13, 2, 'What is stored in an experience replay buffer?', 'Past transitions', 'Only the network weights', 'Only the current action', 'The true values of all states'),
(13, 3, 'Why is a target network used in DQN?', 'To make bootstrapped training targets change less quickly', 'To generate the environment reward', 'To remove action values from training', 'To store every replay transition'),
(13, 4, 'Which DQN network is updated by the optimizer at each training step?', 'The online network', 'Only the target network', 'Both networks with the same gradient', 'The environment transition model'),
(13, 5, 'What operation selects the greedy action for a state from discrete DQN outputs?', 'Argmax of the legal action values', 'Argmin of all action probabilities', 'Averaging the values of every action', 'Selecting the next replay index'),
(13, 6, 'At reward 2 and gamma = 0.5, the maximum target-network successor value is 8. What is the vanilla DQN target?', '6', '4', '8', '10'),
(13, 7, 'The online network outputs [1, 4, 2], and the transition recorded action 0. Which prediction is compared with its target?', '1', '2', '4', '7'),
(13, 8, 'Why sample randomly from a replay buffer?', 'To reduce correlation between consecutive training samples', 'To ensure only the latest transition is used', 'To remove historical states from training', 'To make target updates happen after every sample'),
(13, 9, 'A true terminal transition ends with reward -2. What target should the DQN use for that transition?', '-2', '0', 'The next reset state value', 'The highest action value from the final observation'),
(13, 10, 'A batch has 32 states and the action space has 6 discrete actions. What are the dimensions of the online Q-values?', '32 by 6', '6 by 6', '32 by 1 by 32', '6 by 64 by 32'),
(13, 11, 'The online successor values are [5, 2] and the target successor values are [1, 6]. What value does Double DQN bootstrap from?', '1', '2', '5', '6'),
(13, 12, 'A target network uses a soft update target = 0.9 times target plus 0.1 times online. If a target weight is 2 and the online weight is 10, what is the new target weight?', '2.8', '8.2', '6', '10'),
(13, 13, 'How can frequently copying the online network to the target network affect learning?', 'It can make bootstrapped targets move more quickly', 'It makes replay samples independent of all past policies', 'It eliminates the need for a discount factor', 'It sets all terminal rewards to zero'),
(13, 14, 'Reward is 1, gamma is 0.5, and target-network successor values are [4, 8, 2]. The middle action is illegal. What is the masked vanilla DQN target?', '3', '2', '4', '5'),
(13, 15, 'The online network prefers successor action B. Target-network values for A and B are 10 and 4. With reward 2 and gamma = 0.5, what is the Double DQN target?', '4', '5', '7', '10'),

-- 14. Policy gradients
(14, 1, 'What parameters does a policy-gradient method update directly?', 'The parameters of the action-selection policy', 'Only the transition probabilities', 'Only the reward signal', 'Only the environment start state'),
(14, 2, 'What objective does REINFORCE seek to improve?', 'Expected return under the policy', 'The number of actions in each state', 'The absolute value of all rewards', 'The size of the replay buffer'),
(14, 3, 'What term connects a sampled action to the gradient in REINFORCE?', 'The gradient of its log probability', 'The maximum successor action value', 'The gradient of the observed reward with respect to time', 'The maximum transition probability'),
(14, 4, 'What weights the sampled action log-probability gradient in basic REINFORCE?', 'The sampled return', 'The action index', 'The episode length alone', 'The number of policy parameters'),
(14, 5, 'Which operation directly improves an expected-return objective using an estimated gradient?', 'Gradient ascent on expected return', 'Gradient ascent on the negative expected return', 'Randomly resetting every policy parameter', 'Replacing the policy with a transition table'),
(14, 6, 'Two sampled returns are 2 and 6. What is their mean?', '4', '2', '6', '8'),
(14, 7, 'If a sampled return is 5 and a state-dependent baseline is 3, what weight multiplies its log-probability gradient?', '2', '3', '5', '8'),
(14, 8, 'Why is a baseline often subtracted from returns in policy-gradient estimation?', 'To reduce gradient variance', 'To make the policy deterministic', 'To increase the number of actions', 'To change each environment reward'),
(14, 9, 'Rewards are 3 now and 4 on the next step. What is the return from now at gamma = 0.5?', '5', '3.5', '4', '7'),
(14, 10, 'A sampled action earns a return of 1 and the baseline is 4. What is the baseline-adjusted weight?', '-3', '-4', '3', '5'),
(14, 11, 'A scalar policy parameter equals 2 and its estimated ascent gradient is -3. With step size 0.1, what is the new parameter?', '1.7', '2.3', '0.3', '-1.7'),
(14, 12, 'Why can a state-only baseline be subtracted without changing the expected policy gradient?', 'The probability-weighted sum of the action log-probability gradients is zero', 'The baseline is equal to each sampled action reward', 'The actions all have equal probability', 'The policy gradient is zero for every sampled action'),
(14, 13, 'For gamma = 0.5 and rewards [1, 2, 4], what is the reward-to-go starting at the second reward?', '4', '2', '5', '6'),
(14, 14, 'Two samples have scalar log-probability gradients 0.5 and -0.25 and advantages 4 and 2. What is the mean of their gradient contributions?', '0.75', '1.5', '2.5', '-0.75'),
(14, 15, 'The optimizer minimizes a loss. Which loss encourages an action with a positive fixed advantage A?', 'Negative A times log probability of the action', 'A times log probability of the action', 'A times the action index', 'Negative A times the episode length');

INSERT INTO q_learning_seed VALUES
-- 15. Actor-critic
(15, 1, 'Which part of an actor-critic agent chooses an action?', 'The actor', 'The critic', 'The reward function', 'The training splitter'),
(15, 2, 'What does a state-value critic estimate?', 'Expected future return starting at a state under the policy', 'The transition probability of every action', 'The next action index', 'The number of parameters in the actor'),
(15, 3, 'What does a positive advantage indicate?', 'The action is estimated to be better than the state baseline', 'The immediate reward must be positive', 'The episode has terminated', 'The critic is exactly correct'),
(15, 4, 'Which component is directly updated with an action log-probability gradient?', 'The actor', 'The environment', 'A fixed replay buffer', 'The reward function'),
(15, 5, 'Which component supplies a learned baseline to reduce the variance of policy updates?', 'The critic', 'The action sampler', 'The discount rate', 'The episode reset'),
(15, 6, 'If Q(s,a) = 7 and V(s) = 4, what is A(s,a) = Q(s,a) - V(s)?', '3', '-3', '4', '11'),
(15, 7, 'A critic predicts 5 for the current state and 4 for the successor. Reward is 2 and gamma is 0.5. What is the TD error?', '-1', '1', '4', '5'),
(15, 8, 'A sampled action has a negative estimated advantage. What direction does the actor update favor for that action?', 'A decrease in its probability', 'An increase in its probability', 'An increase in the episode length', 'A reset of the critic weights'),
(15, 9, 'The critic predicts 3 for a state with TD target 5. What is the critic squared error, without a factor of one-half?', '4', '2', '5', '8'),
(15, 10, 'Reward is 1, the current critic value is 2, and the successor critic value is 6. What is the one-step advantage estimate at gamma = 0.5?', '2', '-2', '4', '5'),
(15, 11, 'The current critic value is 6, and a true terminal transition gives reward 1. What TD error can be used as the actor advantage?', '-5', '-1', '1', '7'),
(15, 12, 'How can a biased critic affect the actor?', 'Its advantage estimates can favor the wrong policy updates', 'It can change the action labels in the environment', 'It can add future rewards to the recorded history', 'It makes all action probabilities exactly equal'),
(15, 13, 'The actor samples two actions with advantages 2 and 0. Which sample contributes a policy-gradient update when using only advantage-weighted log probability?', 'The sample with advantage 2', 'The sample with advantage 0', 'Both have the same contribution magnitude', 'Neither sample can produce an update'),
(15, 14, 'With a fixed state value of 4, gamma = 0.5, two rewards of 1 and 2, and a bootstrap value of 8 after them, what is the two-step advantage estimate?', '0', '2', '4', '-2'),
(15, 15, 'A sampled action has log probability -0.5 and advantage 3. What is its contribution to a negative advantage-weighted log-probability loss?', '1.5', '-1.5', '0.5', '3.5'),

-- 16. Generalized advantage estimation
(16, 1, 'Which quantities does GAE combine across time?', 'Temporal-difference errors', 'The largest Q-value from each replay buffer', 'Policy architecture sizes', 'Only the terminal rewards'),
(16, 2, 'What does lambda control in GAE?', 'How strongly later TD errors contribute', 'How many actions the agent can take', 'Which concept the policy sees first', 'Which episode seed is sampled'),
(16, 3, 'Which error contributes to GAE when lambda = 0?', 'Only the current-step TD error', 'Only the final TD error', 'The mean of all future TD errors', 'The previous episode TD error'),
(16, 4, 'What factor multiplies the next-step GAE term in its standard recurrence?', 'Gamma times lambda', 'Gamma plus lambda', 'One minus gamma times the reward', 'The action probability ratio'),
(16, 5, 'At the end of a true terminal trajectory, what future advantage term is used?', 'Zero', 'The first advantage of the reset episode', 'The maximum past advantage', 'The last action log probability'),
(16, 6, 'At gamma = 0.9 and lambda = 0.5, what is the next-step GAE weight?', '0.45', '0.50', '0.90', '1.40'),
(16, 7, 'The current TD error is 2, the next advantage is 4, and gamma times lambda is 0.5. What is the current advantage?', '4', '2', '3', '6'),
(16, 8, 'All else equal, what happens to the weight on later TD errors when lambda increases?', 'It increases', 'It decreases', 'It becomes zero immediately', 'It stays fixed by the action probability'),
(16, 9, 'At a true terminal step the reward is 3 and the critic predicts 1. What is the final TD error?', '2', '3', '4', '-2'),
(16, 10, 'The current TD error is -1, the next advantage is 6, gamma is 0.5, and lambda is 0.5. What is the current advantage?', '0.5', '-0.5', '1.5', '2'),
(16, 11, 'With gamma times lambda equal to 0.5, TD errors at the current and next two steps are 1, 2, and 4. What is the current GAE value?', '3', '2', '4', '7'),
(16, 12, 'What is the usual trade-off when increasing lambda with an imperfect critic?', 'Longer-horizon estimates can reduce bootstrap bias while increasing variance', 'Bias and variance always both increase by lambda', 'Only the action count changes', 'The critic no longer needs value predictions'),
(16, 13, 'A rollout ends at a collection cutoff in a nonterminal state. What value can be used for its final TD target?', 'The critic value of the final observation', 'A mandatory zero regardless of the environment', 'The first action probability of the episode', 'The last policy gradient norm'),
(16, 14, 'With the same TD errors, what happens to GAE when gamma is zero?', 'Only the current TD error remains for any lambda', 'All TD errors are weighted equally', 'Only the terminal TD error remains', 'Every advantage becomes zero'),
(16, 15, 'Two steps have TD errors -1 and 4. They are followed by a true terminal boundary. With gamma = 0.8 and lambda = 0.5, what is the first GAE value?', '0.6', '-0.6', '1.6', '3'),

-- 17. Proximal policy optimization
(17, 1, 'What does the PPO probability ratio compare for a sampled action?', 'Its probability under the new and old policies', 'Its reward and value estimate', 'Its probability and its action index', 'Its next-state and previous-state values'),
(17, 2, 'What does the clipped PPO objective aim to discourage?', 'Large policy updates on sampled actions', 'Any change to the critic', 'Exploration in every state', 'Using held-out learners for evaluation'),
(17, 3, 'Which policy supplied the action probabilities in the denominator of the PPO ratio?', 'The policy that collected the rollout', 'The next rollout policy', 'A uniform policy in every case', 'The value-function critic'),
(17, 4, 'What does the advantage say about a sampled action relative to a state baseline?', 'Whether its return is estimated to be better or worse', 'Which replay index stores it', 'How many episodes the agent will run', 'Whether the environment state can be observed'),
(17, 5, 'Why does PPO retain action log probabilities from data collection?', 'To compare updated action probabilities with the behavior policy', 'To reconstruct the transition matrix exactly', 'To choose the largest reward in the next episode', 'To make all action probabilities equal'),
(17, 6, 'If the old action probability is 0.25 and the new one is 0.50, what is their new-to-old ratio?', '2', '0.5', '0.75', '1'),
(17, 7, 'With a PPO clipping parameter of 0.2, what interval is used for the clipped ratio?', '[0.8, 1.2]', '[0.2, 0.8]', '[0.0, 1.0]', '[1.0, 1.2]'),
(17, 8, 'What is the PPO ratio when the sampled action probability has not changed?', '1', '0', '0.5', 'The action probability itself'),
(17, 9, 'If the new action probability is 0.1 and the rollout probability is 0.2, what is the PPO ratio?', '0.5', '0.1', '1', '2'),
(17, 10, 'An action had rollout probability 0.4 and updated probability 0.48. What is the new-to-old ratio?', '1.2', '0.8', '0.92', '2'),
(17, 11, 'With advantage 2, ratio 1.5, and clipping parameter 0.2, what is min(ratio times advantage, clipped ratio times advantage)?', '2.4', '1.6', '3', '3.6'),
(17, 12, 'With advantage -2, ratio 0.5, and clipping parameter 0.2, what is the clipped surrogate contribution using the minimum?', '-1.6', '-1', '1', '1.6'),
(17, 13, 'With a positive advantage, what happens to the clipped surrogate contribution as the ratio rises above the upper threshold?', 'It stops increasing from that sample', 'It grows at the same rate forever', 'It becomes zero immediately', 'It switches to using the reward without the advantage'),
(17, 14, 'With advantage -1, ratio 1.5, and clipping parameter 0.2, what is the minimum of the two PPO terms?', '-1.5', '-1.2', '-0.8', '1.5'),
(17, 15, 'Two samples have ratio and advantage pairs (1.5, 2) and (0.5, -2). With clipping parameter 0.2, what is the mean clipped surrogate contribution?', '0.4', '1', '-0.4', '2'),

-- 18. Partial observability
(18, 1, 'What does partial observability mean for a learner tutor?', 'The tutor has incomplete information about the learner state', 'The tutor sees exact mastery for every concept', 'Actions have no possible effect on learning', 'The tutor cannot receive any observations at all'),
(18, 2, 'What can a belief state represent?', 'A probability distribution over possible hidden states', 'Only the final reward', 'The fixed order of available actions', 'The total number of concepts'),
(18, 3, 'Which signal is observable when a learner answers a quiz question?', 'The chosen answer', 'The exact private mastery value', 'The future delayed assessment score', 'The full distribution of possible model parameters'),
(18, 4, 'Why can a policy use interaction history under partial observability?', 'Earlier observations can help infer the current hidden state', 'History reveals all future rewards', 'History replaces the environment transitions', 'History makes the environment deterministic'),
(18, 5, 'Two learners give the same latest answer but have different earlier histories. What can a history-aware tutor assign?', 'Different beliefs about their mastery', 'Only identical beliefs', 'Identical future answers with certainty', 'Identical mastery when both answers were correct'),
(18, 6, 'A belief assigns probabilities 0.7 and 0.3 to two exhaustive learner states. What is the probability of the first state?', '0.7', '0.3', '0.5', '1'),
(18, 7, 'The same observation can be emitted by two states. What kind of information could distinguish them?', 'A sequence of earlier observations and actions', 'The current observation repeated as a label', 'The number of model parameters alone', 'The name of the current action'),
(18, 8, 'In a simulator, which quantity may be available to the environment while hidden from the tutoring policy?', 'The sampled true mastery', 'The observed answer outcome', 'The concept identifier of the question', 'The question the tutor selected'),
(18, 9, 'What can a recurrent network retain across observations?', 'A hidden representation of the interaction history', 'The exact future observations', 'Only a fixed copy of the first question', 'The complete environment distribution regardless of data'),
(18, 10, 'A possible mastery state has prior probability 0.2. An answer is equally likely under both possible states. What is its posterior probability?', '0.2', '0.5', '0.8', '1'),
(18, 11, 'Prior mastery probability is 0.5. A correct answer has likelihood 0.8 when mastered and 0.2 otherwise. What is the posterior mastery probability after a correct answer?', '0.8', '0.5', '0.6', '0.9'),
(18, 12, 'Two hidden states look identical now, but produce different next observations under the same action. How can the tutor use this?', 'Choose an informative action and update its belief from the result', 'Treat them as equally mastered forever', 'Ignore the observation generated by the action', 'Switch off its probabilistic state estimate'),
(18, 13, 'A tutor uses actual simulator mastery at decision time, although a deployed tutor will only see answers. What changes?', 'The evaluated policy has information unavailable during deployment', 'The simulated learner receives fewer questions by definition', 'The policy objective automatically becomes supervised loss', 'The observations become independent of mastery'),
(18, 14, 'Prior mastery is 0.25. Correct-answer likelihoods are 0.9 if mastered and 0.3 otherwise. What is the posterior after a correct answer?', '0.5', '0.25', '0.75', '0.9'),
(18, 15, 'A learner has two independent correct answers with a fixed hidden mastery state. Prior mastery is 0.5, and correct-answer likelihoods are 0.75 versus 0.25. What is the posterior mastery probability?', '0.9', '0.75', '0.5625', '0.5'),

-- 19. Adaptive tutoring evaluation
(19, 1, 'What does delayed assessment accuracy measure?', 'Performance on assessment questions after a delay', 'How many practice questions the tutor selected', 'The expected runtime of training', 'The exploration rate at the start of training'),
(19, 2, 'What does a uniform question-selection baseline do at a tutoring step?', 'Samples among the eligible actions with equal probability', 'Always picks the highest-valued action', 'Always chooses the easiest concept', 'Trains a new model after every assessment'),
(19, 3, 'Why evaluate a tutor on learners held out from policy training?', 'To measure its performance on unseen learner profiles', 'To let it tune its policy on the test answers', 'To make every prelearn score identical', 'To increase the practice question budget'),
(19, 4, 'What does a different policy training seed help measure?', 'Variation across independently trained policies', 'Only the difference in the assessment delay', 'The number of concepts in the question bank', 'The correct answer index for every question'),
(19, 5, 'What should be matched to compare two tutors with the same evaluation budget?', 'The evaluation learner cohort, assessment setup, and practice budget', 'Only the label of the tutoring algorithm', 'The exact questions selected during practice', 'The count of optimizer parameters alone'),
(19, 6, 'A learner scores 60 percent on prelearn and 68 percent after a delay. What is the gain?', '8 percentage points', '8 percent relative improvement', '60 percentage points', '128 percentage points'),
(19, 7, 'A DQN tutor gains 6 percentage points and its matched uniform baseline gains 4. What is its advantage?', '2 percentage points', '4 percentage points', '6 percentage points', '10 percentage points'),
(19, 8, 'What does adding held-out learners while keeping one trained policy fixed help estimate?', 'That policy performance across learner profiles', 'Variation across policy initializations', 'The size of a different policy network', 'The best possible value of the discount factor'),
(19, 9, 'Why select a DKT checkpoint using validation histories?', 'To reserve the test histories for the final score', 'To optimize the checkpoint on test answers', 'To let the uniform baseline choose the training seed', 'To use only the best test learner as evidence'),
(19, 10, 'A learner scores 75 percent at prelearn and 71 percent on the delayed assessment. What is its score gain?', '-4 percentage points', '4 percentage points', '-71 percentage points', '146 percentage points'),
(19, 11, 'Two matched learners gain 8 and 4 points under DQN, and 5 and 3 under uniform. What is the mean paired advantage?', '2 percentage points', '1 percentage point', '3 percentage points', '6 percentage points'),
(19, 12, 'What should be resampled for an interval that describes training-seed variability with a fixed evaluation cohort?', 'The per-training-seed paired differences', 'Only questions from one learner', 'Every simulator step as an independent policy', 'The list of prerequisite concept IDs'),
(19, 13, 'One tutor is trained once and tested on 500 held-out learners. What evidence is missing for comparing its training stability?', 'Results from independently trained policies', 'The number of learners in the cohort', 'The count of available action pairs', 'The delayed assessment scores for that policy'),
(19, 14, 'Three paired advantages across seeds are -1, 2, and 5 points. What is their mean?', '2 percentage points', '1 percentage point', '3 percentage points', '6 percentage points'),
(19, 15, 'A DKT model has lower test log loss, while its tutor has the same delayed assessment gain as the baseline. What did this comparison show?', 'Better next-answer predictions and a tied tutoring gain', 'Better tutoring gain and identical prediction accuracy', 'A guaranteed improvement on real learners', 'A change in the number of practice questions');

-- Separate easy (16) and medium (17) assessment items for terminal-reward training.
INSERT INTO q_learning_seed VALUES
(0, 16, 'A delivery robot reports its new location after each move. Which part of the RL system supplies that location?', 'The environment', 'The optimizer', 'The action selector', 'The replay sampler'),
(0, 17, 'A cart observes cell A, issues a right command, and arrives in cell B with a penalty of 2. Which tuple records the transition in state-action-reward-next-state order?', '(A, right, -2, B)', '(B, right, -2, A)', '(A, B, right, -2)', '(A, right, 2, B)'),
(1, 16, 'In a bandit that chooses among three ads, what is the reward when its goal is to get a click?', 'Whether the displayed ad received a click', 'The number of ads available', 'The ID of the displayed ad', 'The probability of displaying the ad'),
(1, 17, 'An arm has an estimated mean reward of 3 from four pulls. Its fifth pull pays 8. What is the updated sample mean?', '4', '5.5', '3', '8'),
(2, 16, 'A student chooses a rarely tried study method to learn whether it works. What kind of choice is this?', 'Exploration', 'Exploitation', 'Discounting', 'Bootstrapping'),
(2, 17, 'An epsilon-greedy policy has one greedy action among five. It explores uniformly over all actions with probability 0.3. How often does it choose the greedy action?', '0.76', '0.70', '0.06', '0.30'),
(3, 16, 'Which term describes an MDP transition that has a single possible successor for each state-action pair?', 'Deterministic', 'Partially observed', 'On-policy', 'Undiscounted'),
(3, 17, 'After an action, an MDP moves to X with probability 0.65 or Y with probability 0.20. If Z is the only other successor, what is its probability?', '0.15', '0.45', '0.20', '0.85'),
(4, 16, 'What happens to the weight of a reward as it moves farther into the future when gamma is 0.8?', 'Its weight decreases', 'Its weight increases', 'Its weight stays fixed', 'Its weight becomes negative'),
(4, 17, 'An episode pays rewards 1, 4, and 8 in that order. With gamma = 0.5, what is the return from the start?', '5', '7', '9', '13'),
(5, 16, 'What does V(s) describe for a fixed policy?', 'The expected return when starting in s and following the policy', 'The chance that s was the preceding state', 'The immediate reward for every action in s', 'The number of times the policy visited s'),
(5, 17, 'A policy chooses climb with probability 0.75 and wait with probability 0.25 in a state. Their Q-values are 8 and 4. What is the state value under this policy?', '7', '6', '8', '5'),
(6, 16, 'In a Bellman backup, which quantity multiplies the value of the successor state?', 'The discount factor', 'The exploration rate', 'The replay capacity', 'The number of actions'),
(6, 17, 'A policy gives two equally likely successors worth 2 and 10. The immediate reward is 1 and gamma is 0.5. What is the Bellman backup?', '4', '6', '7', '3'),
(7, 16, 'What does policy improvement change after dynamic programming evaluates a policy?', 'Which actions the policy selects', 'The transition probabilities', 'The number of states', 'The observed reward history'),
(7, 17, 'In a value iteration backup, one action earns 1 and leads to a state worth 8. Another earns 3 and leads to a state worth 2. With gamma at 0.5, what value does the backup assign?', '5', '4', '9', '3'),
(8, 16, 'When can ordinary episodic Monte Carlo calculate the full return after a visit?', 'After the rest of that episode has been observed', 'Before seeing any subsequent reward', 'As soon as the current state is encoded', 'Only once the transition model is known'),
(8, 17, 'A state is visited twice in the first episode, yielding returns 9 and 3. In a second episode its sole visit yields 5. What is the first-visit Monte Carlo estimate?', '7', '17/3', '4', '9'),
(9, 16, 'Why can TD(0) update a state value before the episode ends?', 'It estimates the remaining return using the next state value', 'It observes all final rewards in advance', 'It assigns the same return to every state', 'It uses the entire reward history as the target'),
(9, 17, 'TD(0) sees reward 1, has V(s) = 2 and V(next) = 8, and uses gamma = 0.5. With a step size of 0.25, what is the updated V(s)?', '2.75', '3.25', '5', '3'),
(10, 16, 'When SARSA learns using the same policy that generates its transitions, which term describes it?', 'On-policy', 'Off-policy', 'Model-based', 'Monte Carlo'),
(10, 17, 'SARSA observes reward 1 and samples a successor action worth 2. Another available successor action is worth 10. With gamma at 0.5, what target does SARSA use?', '2', '6', '3', '1'),
(11, 16, 'Which successor action value enters the Q-learning target?', 'The largest available action value', 'The smallest available action value', 'The value of the oldest action', 'The average of all available action values'),
(11, 17, 'Q(s,a) is 2 before an update. Reward is 2, the largest next-state action value is 8, gamma is 0.5, and the learning rate is 0.25. What is the updated Q(s,a)?', '3', '6', '2.5', '4'),
(12, 16, 'Why might a tutor represent a state by a vector of features for value prediction?', 'To share what it learns across states with similar features', 'To guarantee perfect mastery estimates', 'To eliminate the need for a policy', 'To give every state an independent parameter'),
(12, 17, 'A linear value model without a bias uses weights [1, -2, 0.5] and features [3, 1, 4]. What value does it predict?', '3', '1', '7', '9'),
(13, 16, 'What does a DQN replay buffer store for later training?', 'Previously observed transitions', 'Only the current network parameters', 'Only the labels of legal actions', 'The full environment model'),
(13, 17, 'A training transition ends the episode and pays reward -3. The target network predicts a maximum Q of 10 for its stored successor. What target should DQN use?', '-3', '7', '10', '0'),
(14, 16, 'What is optimized by a policy gradient in an episodic task?', 'The expected return under the policy', 'The number of legal actions', 'The frequency of state resets', 'The size of the state space'),
(14, 17, 'A policy-gradient update weights a sampled action by its return minus an action-independent baseline. Its return is 3 and the baseline is 5. What is the weight?', '-2', '2', '3', '8'),
(15, 16, 'Which part of an actor-critic system estimates the value used to judge the actor’s choices?', 'The critic', 'The actor', 'The environment reset', 'The replay index'),
(15, 17, 'An actor-critic uses a one-step TD error as an advantage estimate. The reward is 3, the current state is worth 5, the next state is worth 6, and gamma is 0.5. What advantage is estimated?', '1', '4', '-2', '6'),
(16, 16, 'At lambda = 0, how many TD errors contribute to GAE at the current step?', 'One', 'None', 'Two', 'All remaining errors'),
(16, 17, 'Two TD errors remain in an episode, 2 now and 4 at the next step. If gamma and lambda are both 0.5, what is GAE at the current step?', '3', '2', '4', '6'),
(17, 16, 'Which policy supplies the denominator in PPO’s probability ratio?', 'The policy that collected the rollout', 'A newly initialized policy', 'A uniformly random policy', 'The critic'),
(17, 17, 'PPO clips its probability ratio using epsilon = 0.2. If an action’s probability rises from 0.25 to 0.40, what is the clipped ratio?', '1.2', '1.6', '0.8', '0.625'),
(18, 16, 'Which quantity is hidden when a tutor observes answers under partial observability?', 'The learner’s true mastery', 'The selected question ID', 'The selected answer', 'The time when the attempt was recorded'),
(18, 17, 'A tutor believes two learners have identical current mastery but different forgetting rates. What additional observation could distinguish the rates?', 'Their answers after the same delay without practice', 'The length of their usernames', 'The current concept ID alone', 'The number of choices on the last item'),
(19, 16, 'Which score directly measures how much a learner recalls after a simulated day passes?', 'Delayed assessment accuracy', 'The last practice reward', 'The count of prelearn items', 'The number of optimizer updates'),
(19, 17, 'Two tutors start with prelearn accuracy of 50%. After the same delay one group scores 65% and the other scores 55%. What is the difference in gain between the groups?', '10 percentage points', '15 percentage points', '5 percentage points', '20 percentage points');

ALTER TABLE questions ADD COLUMN IF NOT EXISTS is_training_assessment BOOLEAN NOT NULL DEFAULT FALSE;

DO $seed$
DECLARE
    rl_curriculum_id BIGINT;
    has_boolean_split BOOLEAN;
    has_text_split BOOLEAN;
    split_column TEXT;
    split_expression TEXT;
    difficulty_expression TEXT;
BEGIN
    SELECT curriculum_id INTO STRICT rl_curriculum_id
    FROM curricula
    WHERE domain_name = 'Reinforcement Learning' AND version = 1;

    SELECT
        COALESCE(bool_or(attname = 'is_assessment'), FALSE),
        COALESCE(bool_or(attname = 'purpose'), FALSE)
    INTO has_boolean_split, has_text_split
    FROM pg_attribute
    WHERE attrelid = 'questions'::regclass
      AND attnum > 0
      AND NOT attisdropped;

    IF has_boolean_split AND has_text_split THEN
        RAISE EXCEPTION 'Both is_assessment and purpose exist on questions. Choose one field before seeding.';
    ELSIF has_text_split THEN
        split_column := 'purpose';
        split_expression :=
            'CASE WHEN mod(slot, 5) = 0 OR slot > 15 THEN ''assessment'' ELSE ''practice'' END';
    ELSE
        IF NOT has_boolean_split THEN
            ALTER TABLE questions ADD COLUMN is_assessment BOOLEAN NOT NULL DEFAULT FALSE;
        END IF;

        split_column := 'is_assessment';
        split_expression := 'mod(slot, 5) = 0 OR slot > 15';
    END IF;

    SELECT CASE WHEN atttypid IN ('smallint'::regtype, 'integer'::regtype, 'bigint'::regtype)
        THEN 'tier_level'
        ELSE 'CASE tier_level WHEN 1 THEN ''easy'' WHEN 2 THEN ''medium'' ELSE ''hard'' END'
    END INTO STRICT difficulty_expression
    FROM pg_attribute
    WHERE attrelid = 'questions'::regclass AND attname = 'difficulty_tier' AND NOT attisdropped;

    EXECUTE format($insert$
        WITH seed_items AS (
            SELECT *, CASE WHEN slot > 15 THEN slot - 15 ELSE (slot - 1) / 5 + 1 END AS tier_level
            FROM q_learning_seed
        ), inserted_questions AS (
        INSERT INTO questions (
            curriculum_id,
            question_id,
            concept_id,
            prompt_text,
            difficulty_tier,
            irt_difficulty_beta,
            irt_discrimination_alpha,
            guessing_prob_c,
            expected_time_sec,
            correct_option_idx,
            %I,
            is_training_assessment
        )
        SELECT
            $1,
            10000 + 100 * concept_id + slot,
            concept_id,
            prompt,
            %s,
            tier_level - 2,
            1.2,
            0.25,
            25 + 20 * (tier_level - 1),
            mod(concept_id + slot, 4),
            %s,
            slot > 15
        FROM seed_items
        ON CONFLICT (curriculum_id, question_id) DO NOTHING
        RETURNING question_id
        )
        INSERT INTO question_options (curriculum_id, question_id, option_idx, option_text)
        SELECT
            $1,
            inserted.question_id,
            mod(item.concept_id + item.slot + choice.position - 1, 4)::INTEGER,
            choice.option_text
        FROM q_learning_seed AS item
        JOIN inserted_questions AS inserted ON inserted.question_id = 10000 + 100 * item.concept_id + item.slot
        CROSS JOIN LATERAL unnest(ARRAY[
            item.answer, item.distractor_1, item.distractor_2, item.distractor_3
        ]) WITH ORDINALITY AS choice(option_text, position)
    $insert$, split_column, difficulty_expression, split_expression)
    USING rl_curriculum_id;
END;
$seed$;

COMMIT;

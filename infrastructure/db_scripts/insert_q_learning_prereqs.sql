BEGIN;

CREATE TEMP TABLE q_learning_seed (
    concept_id INTEGER,
    slot INTEGER CHECK (slot BETWEEN 1 AND 15),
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

DO $seed$
DECLARE
    rl_curriculum_id BIGINT;
    has_boolean_split BOOLEAN;
    has_text_split BOOLEAN;
    split_column TEXT;
    split_expression TEXT;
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
            'CASE WHEN mod(slot, 5) = 0 THEN ''assessment'' ELSE ''practice'' END';
    ELSE
        ALTER TABLE questions
            ADD COLUMN IF NOT EXISTS is_assessment BOOLEAN NOT NULL DEFAULT FALSE;

        split_column := 'is_assessment';
        split_expression := 'mod(slot, 5) = 0';
    END IF;

    EXECUTE format($insert$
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
            %I
        )
        SELECT
            $1,
            10000 + 100 * concept_id + slot,
            concept_id,
            prompt,
            CASE (slot - 1) / 5
                WHEN 0 THEN 'easy'
                WHEN 1 THEN 'medium'
                WHEN 2 THEN 'hard'
            END,
            (slot - 1) / 5 - 1,
            1.2,
            0.25,
            25 + 20 * ((slot - 1) / 5),
            mod(concept_id + slot, 4),
            %s
        FROM q_learning_seed
    $insert$, split_column, split_expression)
    USING rl_curriculum_id;

    INSERT INTO question_options (
        curriculum_id, question_id, option_idx, option_text
    )
    SELECT
        rl_curriculum_id,
        10000 + 100 * item.concept_id + item.slot,
        mod(item.concept_id + item.slot + choice.position - 1, 4)::INTEGER,
        choice.option_text
    FROM q_learning_seed AS item
    CROSS JOIN LATERAL unnest(ARRAY[
        item.answer, item.distractor_1, item.distractor_2, item.distractor_3
    ]) WITH ORDINALITY AS choice(option_text, position);
END;
$seed$;

COMMIT;
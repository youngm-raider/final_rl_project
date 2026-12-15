# Knowledge Tracer RL

## Run offline from JSON

Copy the five files in `offline_simulator/` to run the tutor from a terminal. The bundle contains three Python files, the 20-concept question bank, and an example batch configuration. Use the project's Python environment or install `torch` and `pydantic>=2` in a Python environment. Training and evaluation load JSON directly and use the same engine as the web Simulator.

```bash
# Train PPO on the default three concepts using the bundled question bank.
.venv/bin/python -B offline_simulator/simulate.py run --algorithm ppo --episodes 100 --eval-learners 60

# Train Dueling Double DQN on all 20 concepts with the difficulty-aware DKT.
.venv/bin/python -B offline_simulator/simulate.py run --algorithm double-dqn --architecture dueling \
  --train-kt difficulty --all-concepts --reward-mode terminal-assessment

# Compare both rewards across matched seeds using the example settings.
.venv/bin/python -B offline_simulator/simulate.py batch --config offline_simulator/example_experiment.json

# Print the same 24-hour mastery projection as the Simulator.
.venv/bin/python -B offline_simulator/simulate.py decay --starting-mastery 0.8
```

Use `--bank` to load another curriculum JSON with the same structure. The bundled bank includes the original prerequisites, question IDs, answer choices, difficulty parameters, and assessment roles. Use `--config` for detailed settings such as DKT layers, early stopping, and cohort sizes. A batch can reuse the `config` object from an existing experiment report. The `dqn_seed_count` field controls policy seeds for both DQN and PPO. Command-line settings override matching JSON values.

Each command prints JSON to standard output. Training also saves individual reports and batch manifests under `runs/` by default. Use `--output-dir` to change the archive location. Reports include training and evaluation returns, prelearn and delayed scores, mean gains and confidence intervals, difficulty breakdowns, mastery snapshots and per-concept learner metrics, plus DKT fit histories when enabled. Batch manifests include aggregate comparisons and elapsed time. Individual reports open via **Reports** or **Comparison Results**. Save into the web app’s `runs/` directory to open a batch in **Reports → Open experiment report**.

## Build Docker Postgres Database

```code
cd infrastructure
docker compose -f docker.compose.infra.yaml up
```

## Train from the command line

Run from the repository root with your seeded PostgreSQL database running and `DATABASE_URL` set in the environment or the project `.env` file.

```bash
.venv/bin/python -B trainer.py --algorithm double-dqn --architecture dueling \
  --episodes 300 --eval-learners 60
```

This trains **Dueling Double DQN**. Use `--algorithm dqn --architecture dueling` for **Dueling DQN**. The dueling network combines a state value and each action's mean-centered advantage to produce the Q-values used for question selection. [Dueling network paper](https://proceedings.mlr.press/v48/wangf16.html)

### Trainer parameters

| Flag | Options | Default | What it controls |
| --- | --- | --- | --- |
| `--algorithm` | `dqn`, `double-dqn`, `ppo` | `dqn` | Selects the policy trainer. DQN and Double DQN learn action values. PPO trains an actor and a critic using masked rollouts and a clipped policy objective. |
| `--architecture` | `standard`, `dueling` | `standard` | Chooses the DQN network. PPO uses `standard` with a shared feature network and separate policy and value heads. |
| `--reward-mode` | `mastery-change`, `terminal-assessment` | `mastery-change` | Chooses per-step change in estimated mastery or a single terminal reward from delayed assessment gain. |
| `--episodes` | Positive integer | `300` | Number of simulated learners used to train the policy. Each learner starts with prelearn and receives a practice session. |
| `--eval-learners` | Positive integer | `60` | Number of held-out simulated learners evaluated by both the trained policy and the uniform baseline. |
| `--practice-steps` | Positive integer | `12` | Maximum practice questions per learner. A session can end early if it has no valid actions remaining. |
| `--delay-hours` | Finite number, zero or greater | `24.0` | Simulated time between practice and the held-out assessment. The simulator applies exponential decay with a 72-hour half-life. |
| `--seed` | Integer random seed | `42` | Controls training learner generation, network initialization, action sampling, and training batches. |
| `--eval-seed` | Integer random seed | `42` | Controls the held-out learner cohort. Use the same evaluation seed and learner count when comparing architectures or algorithms. |
| `--concept-ids` | Space-separated curriculum concept IDs | `2 9 11` | Selects the concepts and their order in the model input. |
| `--all-concepts` | Flag | Off | Loads all concepts in the seeded curriculum in ID order. |
| `--kt-checkpoint` | Path to a trained `ForgettingAwareDKT` checkpoint | Smoothed correctness | Uses the frozen DKT model for mastery estimates. The checkpoint must cover every concept in the run. |
| `--train-kt` | `standard`, `difficulty` | Off | Trains a DKT on simulated histories before policy training. `difficulty` adds the answered question's IRT difficulty. Choose either this option or `--kt-checkpoint`. |
| `--dkt-epochs` | Positive integer | `5` | Sets the maximum epoch count for a DKT trained with `--train-kt`. |
| `--dkt-early-stopping` | Flag | Off | Enables early stopping for a fresh DKT fit and restores the best validation weights. |
| `--dkt-early-stopping-patience` | Positive integer | `5` | Sets the number of consecutive epochs without a lower validation log loss before stopping. |
| `--dkt-gru-layers` | `1`, `2` | `1` | Chooses the number of stacked GRU layers for `--train-kt`. Both layers use the same hidden width. |
| `--dkt-hidden-layers` | Up to eight space-separated widths of 1–1024 units | No added layers | Adds a dense layer followed by ReLU for each width, after the GRU and before the concept output layer. Requires `--train-kt`. |
| `-h`, `--help` | Flag | Off | Prints the command-line help and exits. |

The CLI prints a JSON report to standard output when a run completes and prints its archive path to standard error. The report includes the chosen algorithm and architecture, actual optimizer updates, held-out scores, and mean gain for each policy. The report compares the trained policy with the uniform baseline in percentage points. **Reports → Open JSON report** lists reports in `runs/` with the newest first. Use **Browse local files** for reports saved elsewhere.

**Reward trends** plots a trailing average over the window you enter, with a default of 20 episodes. The training plot follows simulated training episodes. The evaluation plot compares the final policy with uniform selection across the held-out learners. Episode reward is the sum of the practice-step changes in estimated mastery, displayed in percentage points. Older reports can show their existing training rewards. Generate a new report to include evaluation rewards.

**Practice questions by difficulty** shows each policy's share of easy, medium, and hard questions during evaluation practice. The denominator is the number of practice questions the policy actually asked. The JSON includes counts by learner and percentages by policy. The batch view pools DQN counts across training seeds and uses one uniform evaluation per estimator. This breakdown is recorded on new policy runs.

**Estimated mastery by concept** compares estimates after prelearn and after practice for the trained policy and uniform. The JSON stores paired snapshots for each simulated evaluation learner and averages for each policy. Open an individual report or **Comparison Results** to choose a learner seed. Batch reports show averages by mastery estimator. These snapshots are recorded before the delayed assessment in new policy runs.

The default scope contains exploration vs. exploitation, temporal-difference learning, and Q-learning. Use **Simulator → Training concepts** to choose a subset or select all 20 concepts for a single run or batch experiment. Each selected concept contributes two prelearn questions and two held-out assessment questions. The practice budget is shared across the selected concepts, and the tutor uses prerequisites within the selected scope to determine eligible actions. Train a new DKT or supply a checkpoint that covers the selected concepts.

```bash
.venv/bin/python -B trainer.py --all-concepts --algorithm double-dqn --architecture dueling --practice-steps 24
```

The curriculum question seed supplies 12 practice items, three held-out items, and two training-only assessment items per concept. Run the idempotent seed to populate an initialized PostgreSQL database or add the training assessment items to an existing bank.

```bash
docker compose --env-file .env -f infrastructure/docker.compose.infra.yaml \
  -f services/question/docker.compose.question.yaml exec -T postgres-db \
  sh -c 'psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"' \
  < infrastructure/db_scripts/insert_q_learning_prereqs.sql
```

### Compare policy rewards

In **Simulator → Run simulator**, set **Reward** to **Terminal assessment gain**. Practice steps pay zero until the last step, then the trainer uses `(delayed accuracy − prelearn accuracy) / 100` with accuracies expressed as percentages. The default delay is 24 simulated hours. The terminal score uses an easy and a medium training-only question per concept. Final evaluation uses the same held-out questions for both rewards.

In **Simulator → Batch experiment**, choose **Compare both** under **Experiment reward**. Both arms share the training seeds, frozen DKT checkpoints, uniform baselines, and evaluation cohort. Keep **Practice questions per learner** at 12 and **Assessment delay (hours)** at 24 for the comparison. The experiment report shows each seed’s terminal-minus-mastery difference in held-out gain and a paired confidence interval across seeds. The report also lets you select a reward for the practice difficulty and mastery tables.

```bash
.venv/bin/python -B trainer.py --reward-mode terminal-assessment --practice-steps 12 --delay-hours 24
```

### Compare DKT with and without question difficulty

For an individual **Simulator** run, select **Train DKT** and use **Include question difficulty** to control the IRT difficulty input. Open the saved reports in **Comparison Results**. The DKT next-answer log loss measures prediction quality on held-out histories. Lower is better. Mean gain and delayed accuracy measure the tutor's performance on the separate policy evaluation cohort.

Turn on **Second GRU layer** while training DKT in a single run or batch experiment. The second GRU receives the first GRU's sequence of outputs and feeds the concept output through any added ReLU layers. Each GRU uses 128 hidden units with the Simulator's default width. The Python model accepts `ForgettingAwareDKT(..., gru_layers=2)`.

Use **Add hidden layer** under **DKT hidden layers** in a single run or batch experiment. Set the units per layer in order. For example, 64 and 32 adds `Linear(128, 64) → ReLU → Linear(64, 32) → ReLU` before the per-concept output. The batch uses those widths for all DKT fits, including both difficulty settings when selected. Checkpoints and reports record the widths.

```bash
.venv/bin/python -B trainer.py --train-kt difficulty --dkt-gru-layers 2 --dkt-hidden-layers 64 32
```

**DKT training log loss** plots the weighted average of the training batch losses for each epoch alongside validation loss measured at the end of that epoch. Both averages count scored next-answer predictions and exclude padding. The Simulator and saved reports show the curves, and **Comparison Results** can overlay them across runs.

Check **Early stopping** in **Run simulator** after selecting **Train DKT**, or in **Batch experiment**. **Early stopping patience** defaults to five epochs without a lower validation log loss. A new minimum resets the count. The fit restores the weights from the lowest-loss epoch when patience runs out or the fit reaches its epoch limit. With patience set to five, the earliest possible stop is epoch six, so set **DKT epochs** above six to allow a shorter fit. Reports show the patience, epochs trained, and epoch that supplied the final weights. With the checkbox off, the fit runs every requested epoch and keeps the final weights.

The CLI runs the same comparison.

```bash
for mode in standard difficulty; do
  .venv/bin/python -B trainer.py --train-kt "$mode" \
    --algorithm double-dqn --architecture dueling \
    --episodes 300 --eval-learners 60 --practice-steps 12 --seed 42 --eval-seed 42
done
```

Each DKT trains for five epochs on prelearn and practice histories generated by uniform selection. `--episodes` sets the DKT training cohort size and `--eval-learners` sets the DKT validation cohort size. Both DKT modes use matching histories for the same seeds. DKT training, DKT validation, policy training, and policy evaluation use separate learner cohorts.

For custom training data, instantiate `ForgettingAwareDKT(..., include_difficulty=True)` and append a `(batch, sequence length)` tensor of question-bank `irt_difficulty_beta` values as the sixth batch element passed to `train_kt`. Each value describes the already answered question at the same position in `x_seq`. Use zero at padding positions. Saved checkpoints record the difficulty option and the simulator loads it automatically.

### Run a matched-seed batch experiment

In **Simulator → Batch experiment**, edit the cohort sizes, seed counts, epochs, and difficulty settings, then click **Run experiment**. The form uses the algorithm chosen under **Run simulator**. The defaults for a first experiment are five DKT initializations, ten policy seeds per configuration, and 500 learners in each of the separate DKT test and policy evaluation cohorts. Turn on **Compare both difficulty settings** to fit both DKT variants and train policies for all three estimators.

The DKT training, validation, and test histories use distinct simulated learners and stay fixed across initializations. Each DKT mode selects its checkpoint by validation log loss before test scoring. The worker reuses those frozen checkpoints across matched policy seeds and evaluates uniform once per tracer. The smoothed-correctness next-answer baseline scores the same DKT test histories using only earlier answers.

Set **DKT epochs** and **DKT training seeds** to control the number of passes and independent fits. Set **PPO seeds per configuration** or **DQN seeds per configuration** to `0` for a DKT-only experiment.

Use **View experiment report** in Simulator or **Reports → Open experiment report** to review DKT test log loss, per-epoch curves by DKT initialization seed, policy gains, and individual policy reports. The report link can be reopened after refreshing the browser. The experiment-level 95% intervals use a paired percentile bootstrap across training seeds, conditional on the fixed policy evaluation cohort and tracers.

Use **Stop Training** during a Simulator run or batch experiment to cancel the current attempt and discard its results. The web simulator keeps batch outputs in memory during training. A failed or interrupted batch with previously saved trials can resume from those trials as long as the question bank and concept order match.

The simulator accepts `POST /experiments`, returns a job ID, and serves the report at `GET /experiments/{id}`. The manifest and DKT checkpoints are under `runs/experiments/<id>/`. The manifest records the seed lists, question-bank fingerprint, and validation-selected checkpoints.

### Try the PPO tutor

Choose **PPO** under **Simulator → Run simulator → Algorithm**. During training it samples valid concept-and-difficulty pairs using the same prerequisites, available practice questions, and mastery estimates as DQN. It learns from groups of 16 simulated learners using generalized advantage estimation and four passes of clipped updates. Evaluation selects the highest-scored valid action and measures delayed assessment gain against uniform selection. Both reward modes and DKT settings work with PPO.

```bash
.venv/bin/python -B trainer.py --algorithm ppo --episodes 300 --eval-learners 60
```

To compare PPO with DQN, open their saved JSON reports in **Comparison Results**. Use the same concepts, mastery estimator, reward, practice budget, delay, and evaluation seed and size for both runs.

### Saved run reports

Each completed CLI or Simulator run writes its own JSON report inside the repository's `runs/` folder. This includes guest runs and commands in a batch loop.

```text
runs/
├── dqn/
│   ├── standard/
│   └── dueling/
├── double-dqn/
│   ├── standard/
│   └── dueling/
└── ppo/
    └── standard/
```

Report names identify the architecture, algorithm, training episodes, evaluation learners, practice budget, delay, both seeds, concepts, and mastery estimator. A UTC timestamp and a short ID distinguish repeat runs with the same settings. Fixed settings such as the discount factor and learning rate are recorded in the report.

```text
dueling-double-dqn__ep300__eval60__steps12__delay24h__seed42__eval-seed42__c2-9-11__kt-smoothed__20261212T205000123456Z-3a14e1bf.json
```

## Live questions

Set `OPENAI_API_KEY` in the project `.env`. The live question service uses the OpenAI Responses API with `gpt-6.1-terra` by default. Set `OPENAI_MODEL` to select another model that supports Structured Outputs. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)

From the repository root, build the tutor and its services against the seeded PostgreSQL database.

```bash
docker compose --env-file .env -f infrastructure/docker.compose.infra.yaml \
  -f services/question/docker.compose.question.yaml up -d --build tutor
```

In the web app, select a learner, open a concept from the concept map, and click **Live question**. Choose **Easy**, **Medium**, or **Hard**, then generate a question and submit one answer.

The tutor calls the internal `live-question` container. Requests to the tutor go through port `9710`.

```bash
question=$(curl -fsS http://127.0.0.1:9710/live_questions \
  --json '{"curriculum_id":1,"concept_id":11,"difficulty":"easy"}')
printf '%s\n' "$question" | jq .
question_id=$(printf '%s\n' "$question" | jq -er '.question_id')

jq -n --argjson id "$question_id" \
  '{learner_id:"learner_42",question_id:$id,learner_selected_index:0}' |
  curl -fsS http://127.0.0.1:9710/live_attempts --json @- | jq .
```

The `live-question-data` Docker volume holds `/data/questions.json` and `/data/attempts.json`. The question file contains the server-side answer key. The learner response contains the ID, concept, difficulty, prompt, and four choices. Grading returns `question_id` and `correct`. Each learner can submit one answer per generated question. Retrying the same answer returns the original grade.

## Run the simulator from the frontend

From the repository root, start PostgreSQL and the question and tutor APIs.

```bash
docker compose --env-file .env -f infrastructure/docker.compose.infra.yaml \
  -f services/question/docker.compose.question.yaml up -d --build
```

Apply the learner schema update to an initialized database.

```bash
docker compose --env-file .env -f infrastructure/docker.compose.infra.yaml \
  -f services/question/docker.compose.question.yaml exec -T postgres-db \
  sh -c 'psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"' \
  < infrastructure/db_scripts/create_learners.sql
```

Start the simulator API in the project's Python environment and the frontend in a second terminal.

```bash
.venv/bin/python -B -m uvicorn trainer:app --host 127.0.0.1 --port 9720
```

```bash
pnpm --dir frontend dev
```

Open **Simulator** in the sidebar to select the algorithm and network architecture. **Latest simulator run** shows the archive path. PostgreSQL also stores the most recent report for the selected learner. The simulator evaluates a synthetic cohort and the learner metrics panel reads from the learner's saved records. To use a frozen DKT model, set `SIMULATOR_KT_CHECKPOINT` to its local path before starting the simulator API and select **Configured DKT checkpoint**.

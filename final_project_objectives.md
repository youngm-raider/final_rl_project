# Knowledge Power final project objectives

**December 8–14, 2026.** This plan uses Monday, December 14 as presentation day, based on the earlier date in the project discussion. October 14, 2026 fell on a Wednesday.

**Project question.** Can a tutor that uses estimated mastery to choose the next question improve delayed Q-learning assessment scores under a fixed practice budget? Scope the experiment to exploration vs. exploitation, temporal-difference learning, and Q-learning. Use the existing question bank, prerequisite graph, simulator response function, and prelearn endpoint.

## Tuesday, December 8 — Define the environment and evaluation

- [ ] Confirm the presentation time limit in the expanded **Length** criterion, the presentation time and location, and the upload deadline for both slides and source code.
- [ ] Walk through one seeded episode from the six-question prelearn to practice to delayed assessment. Build the minimum episode loop around the existing learner and tutor code. Fix a practice budget and delay, such as 12 questions and 24 simulated hours.
- [ ] Pin distinct prelearn, practice, and delayed assessment item IDs. Match prelearn and assessment by concept and difficulty where the bank permits. Check the IDs directly because the current prelearn and practice queries both draw from non-assessment items. Keep the assessment items out of policy training and reward calculation.
- [ ] Write down what the simulator stores and how it changes after an action. Specify the tutor's observable inputs, the mastery update, and how each `(concept_id, difficulty_tier)` maps to a discrete action ID. Check that the mask handles missing items, unmet prerequisites, and the end of an episode.
- [ ] Define the primary metric as delayed assessment percent correct minus prelearn percent correct, in percentage points per learner. Report delayed accuracy alongside it. Use matched test forms and the same held-out learner profiles, practice budget, and delay across policies.

## Wednesday, December 9 — Run the baselines

- [ ] Run uniform selection over valid actions using the existing mask and a fixed seed. Add a prerequisite-first comparator that prioritizes eligible prerequisite concepts before the target skill. Record these as fixed policies with zero training episodes.
- [ ] Train a small tabular Q-learning baseline with binned mastery states and the same action IDs. Fix one reward for the learned policies, such as the change in mean estimated mastery across the three concepts. Record the reward formula, learning rate, discount, exploration schedule, episode count, and seeds.
- [ ] Use one mastery estimator across the policies. If a validated DKT checkpoint is ready, freeze it and record its source. Otherwise, use a simple per-concept estimate from observed correct and incorrect answers and describe DKT as a prototype. Keep the simulator's hidden mastery out of the policy inputs.
- [ ] Save one complete baseline run, its configuration, and a first plot of assessment performance. Lock the final evaluation learner seeds apart from any used to train or tune.

## Thursday, December 10 — Get one DQN experiment working

- [ ] Use the continuous mastery estimates as DQN inputs and keep the baseline's action IDs and reward. Record any extra inputs, such as remaining practice steps. Apply the valid-action mask during exploration, greedy selection, and next-state target calculation.
- [ ] Check a short run for deterministic evaluation, correct terminal handling, and valid question IDs. Then run a modest training budget. Save the checkpoint or reproducible run command, actual episode count, and settings such as discount, learning rate, exploration schedule, replay size, and target update frequency.
- [ ] If DQN is still unstable by the end of the day, preserve the failure evidence and protect the uniform, prerequisite-first, and tabular results. Use prerequisite-first as the additional comparison if the learned run cannot be evaluated.

## Friday, December 11 — Collect final comparison results

- [ ] Evaluate each completed policy on the same held-out simulator cohort. Use a fixed list of learner seeds, such as 30, with the same prelearn outcomes and matched delayed assessment per learner across policies. Save raw per-learner scores and aggregate results.
- [ ] Create a plot for the baseline and at least one plot or clearly labeled panel for each additional approach you present. Show units, sample size, and variation across learners. Record what improved, what stayed flat, and any failures.
- [ ] Try PPO only after the baseline and DQN comparison is reproducible and the plots are saved. If you run PPO, report its action mask, reward, hyperparameters, actual episode count, and results under the same evaluation protocol.

## Saturday, December 12 — Build the presentation and demo

- [ ] Draft slides covering motivation, the simulator and policy inputs, the metric and why it matters, baseline setup and results, additional approaches and results, interpretation, and future work.
- [ ] Pick one logged episode and explain why the policy chose two specific actions. Show the relevant mastery estimates, eligible actions, and selected concept or difficulty. Discuss simulator assumptions and one follow-up, such as testing against real learner logs.
- [ ] Prepare a short demo of selecting a learner, opening the concept map, and viewing their metrics. Keep a saved experiment plot and screenshots available as a fallback. Use measured experiment output for performance claims.

## Sunday, December 13 — Freeze and package

- [ ] Reproduce a representative run from the documented commands. Verify that the source package includes the runner, configuration, question seed scripts, and any artifacts needed to reproduce the figures. Exclude local credentials.
- [ ] Compare the deck against the rubric below. Export a backup copy and confirm that the slides and source package open. Submit both by the confirmed deadline.
- [ ] Do one timed rehearsal with the demo. Trim material to the posted limit and freeze the experiment and feature scope before Monday.

## Monday, December 14 — Cleanup, rehearsal, and presentation

- [ ] Fix slide typos, check the demo and its backup, and confirm both submission receipts.
- [ ] Do two timed runs. Practice the transition from the environment to the results and prepare answers about the metric, prerequisite mask, and simulator limitations.
- [ ] Attend the final presentations as required and ask at least one substantive question by voice or chat. Present the finished work.

## Rubric checklist

| Criterion | Points | What to have ready |
| --- | ---: | --- |
| Motivation | 5 | Explain why a tutor should adapt question choice to mastery and prerequisites. |
| Environment, state, and actions | 5 | Trace one simulator step and show the raw observations, engineered state, action IDs, and what enters `Q(s,a)` or `π(s)`. |
| Quantitative metric | 5 | Define delayed score gain, justify the delay, and show the shared evaluation setup. |
| Baseline setup | 5 | Document training or fixed policy rules, reward, settings, and episode counts. |
| Baseline results | 10 | Include a labeled baseline performance plot. |
| Additional approaches | 5 | Document the reward, hyperparameters, and episode counts for each approach tried. |
| Additional results | 5 | Show a plot for each reported approach and explain what worked. |
| Discussion | 5 | Explain observed policy decisions, interpret the results, and name a future experiment. |
| Participation | 10 | Ask at least one question by voice or chat. |
| Attendance | 30 | Attend the final presentations. |
| Submission | 10 | Submit the presentation and source code. |
| Length | 5 | Rehearse to the time limit posted in the course rubric. |

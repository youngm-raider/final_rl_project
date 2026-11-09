# Graduate Project Guide: Knowledge Tracing with Reinforcement Learning (KT-RL)

---

## Part 1: MDP Formulation, Algorithms, and System Architecture

### User Prompt
> I'm taking a Reinforcement Learning graduate course and I want to design my final project around Knowledge Tracing with Reinforcement Learning probably with Q-Learning or PPO to recommend a task or learning path to maximize a user's learning.
>
> **State, Action, and Reward:**
> - **State ($s$):** The student's current estimated knowledge mastery vector and historical performance.
> - **Action ($a$):** Choosing the next question, concept, or learning module to present.
> - **Reward ($r$):** Formulated around learning gains, task completion time, engagement, or minimizing forgetting risks (e.g., using Ebbinghaus curves).

---

### 1.1 The Core Architectural Insight: Solving a POMDP via Belief States

Designing a graduate reinforcement learning project around **Knowledge Tracing (KT) for Adaptive Learning Path Recommendation** is an excellent choice. In the Educational Data Mining (EDM) and RL literature—most notably frameworks like **CSEAL** (*Cognitive Structure Enhanced Adaptive Learning*) and **RL-DKT**—this problem is formalized by bridging a latent student belief model with sequential decision-making.

A student's true knowledge state is latent and never directly observable; you only observe binary correctness responses $y_t \in \{0, 1\}$ and response times $\tau_t$ on administered questions $q_t$. Consequently, adaptive teaching is fundamentally a **Partially Observable Markov Decision Process (POMDP)** defined by the tuple $(\mathcal{S}, \mathcal{A}, \mathcal{O}, \mathcal{T}, \mathcal{R}, \gamma)$.

To apply standard **Deep Q-Networks (DQN)** or **Proximal Policy Optimization (PPO)**, you convert this POMDP into a continuous **Belief-State MDP**:
1. **The Knowledge Tracer as Belief Encoder:** A pre-trained KT model (such as **DKT**, **AKT**, or **DKT-Forget**) ingests the discrete interaction history $h_t = \{(q_1, y_1, \tau_1), \dots, (q_t, y_t, \tau_t)\}$ and outputs a continuous hidden state or mastery probability vector $\mathbf{k}_t \in [0, 1]^K$ across $K$ Knowledge Concepts (KCs).
2. **The RL Agent as Pedagogical Planner:** The RL policy $\pi_\theta(a_t \mid \mathbf{s}_t)$ treats the KT belief state (augmented with temporal decay and curriculum goals) as a fully observable Markov state $\mathbf{s}_t$ and selects the next instructional action $a_t$.

---

### 1.2 Rigorous MDP Formulation (State, Action, Reward)

To make your graduate project stand out in both mathematical rigor and empirical stability, structure your MDP components to prevent **reward hacking** and **combinatorial action explosion**.

#### State Space ($\mathcal{S}$)
If $\mathbf{s}_t$ contains only the instantaneous mastery vector $\mathbf{k}_t \in [0, 1]^K$, the RL agent cannot distinguish between a concept mastered 5 minutes ago and one mastered 10 days ago that is about to decay, unless the KT model explicitly incorporates timestamps (e.g., **HawkesKT** or **DKT-Forget**). Construct a concatenated state vector $\mathbf{s}_t \in \mathbb{R}^{3K + d}$:

$$\mathbf{s}_t = \left[ \mathbf{k}_t \;\oplus\; \mathbf{m}_t \;\oplus\; \mathbf{g} \;\oplus\; \mathbf{f}_t \right]$$

* **Estimated Mastery ($\mathbf{k}_t \in [0, 1]^K$):** Concept-level mastery probabilities extracted from the KT model's output layer.
* **Ebbinghaus Memory Retention ($\mathbf{m}_t \in [0, 1]^K$):** Time-decayed mastery for each concept $c \in \{1, \dots, K\}$, computed via Ebbinghaus exponential decay:
  $$m_{t,c} = k_{t,c} \cdot \exp\left( -\frac{\Delta t_{t,c}}{S_{t,c}} \right)$$
  where $\Delta t_{t,c}$ is the time (or number of steps) elapsed since concept $c$ was last practiced, and $S_{t,c}$ is the *memory stability* of concept $c$ (which increments each time the student successfully recalls $c$, modeling the psychological spacing effect).
* **Learning Target Mask ($\mathbf{g} \in \{0, 1\}^K$):** A binary vector specifying which target concepts the student aims to master by the end of the session (enabling goal-conditioned RL, as in CSEAL).
* **Recent Frustration / Fatigue Features ($\mathbf{f}_t \in \mathbb{R}^d$):** Rolling window metrics such as consecutive incorrect attempts and normalized response time $\tilde{\tau}_t$.

#### Action Space ($\mathcal{A}$) and Prerequisite Action Masking
A major pitfall in educational RL is defining $\mathcal{A}$ as the raw set of all questions in a bank (e.g., $10,000+$ exercises), which causes severe sample inefficiency. You have two clean design options:
* **Option A: Concept-Difficulty Routing (Recommended for PPO):** Define each discrete action as a tuple $a_t = (c, d)$ where $c \in \{1, \dots, K\}$ is the Knowledge Concept and $d \in \{\text{Easy}, \text{Medium}, \text{Hard}\}$ is the Item Response Theory (IRT) difficulty tier. Once $a_t = (c, d)$ is chosen by the RL agent, a deterministic or bandit sub-selector samples an unvisited question matching $(c, d)$.
* **Option B: Parametric Action Embeddings (Recommended for DQN):** Rather than outputting a fixed $Q$-vector of size $|\mathcal{A}|$, feed both the student state $\mathbf{s}_t$ and the candidate question embedding $\mathbf{e}_a$ into the network to output a scalar $Q(\mathbf{s}_t, \mathbf{e}_a)$.
* **Prerequisite Graph Action Masking:** Use a directed acyclic Prerequisite Graph $\mathcal{G} = (V, E)$ over concepts. At step $t$, any concept $c$ whose prerequisite parents have mastery below a threshold $\theta_{\text{pre}}$ (or any concept already mastered above $\theta_{\text{master}}$) is masked out by setting its policy logit to $-\infty$.

#### Multi-Objective Reward Function ($r_t$)
**Critical Trap:** Never reward the agent simply for the student answering correctly ($r_t = y_t$). If you do, the RL agent will immediately learn to spam the easiest, already-mastered concept on every step so the student gets $100\%$ accuracy with zero actual learning.

Instead, design a shaped multi-objective reward at each step $t$:

$$r_t = w_1 \, \Delta M_t + w_2 \, R_{\text{ZPD}}(p_t) - w_3 \, L_{\text{forget}}(\mathbf{m}_{t+1}) - w_4 \, C_{\text{time}}(\tau_t)$$

1. **Knowledge Acquisition Gain ($\Delta M_t$):** Measures immediate progress across target concepts $\mathbf{g}$:
   $$\Delta M_t = \frac{1}{\|\mathbf{g}\|_1} \sum_{c=1}^{K} g_c \left( k_{t+1,c} - k_{t,c} \right)$$
   At episode termination $T$, you can also add the normalized session promotion metric used in CSEAL:
   $$E_p = \frac{\sum_{c} g_c (k_{T,c} - k_{0,c})}{\sum_{c} g_c (1 - k_{0,c})}$$
2. **Zone of Proximal Development (ZPD) Engagement Reward ($R_{\text{ZPD}}$):** Cognitive psychology shows that learning and engagement peak when task difficulty matches the student's current ability—specifically, when the KT model's predicted probability of correctness $p_t = \hat{P}(y_t = 1 \mid \mathbf{s}_t, a_t)$ is around $p^* \approx 0.75$ (the "85% / 75% rule" of optimal challenge). Formulate this as a Gaussian bell reward:
   $$R_{\text{ZPD}}(p_t) = \exp\left( -\frac{(p_t - p^*)^2}{2\sigma^2} \right)$$
   This automatically penalizes both boredom ($p_t \to 1.0$) and frustration/dropout ($p_t \to 0.0$).
3. **Ebbinghaus Forgetting Risk Penalty ($L_{\text{forget}}$):** Penalize the agent whenever previously acquired concepts (where peak mastery exceeded $0.7$) decay below a retention floor $\theta_{\text{ret}} = 0.5$:
   $$L_{\text{forget}}(\mathbf{m}_{t+1}) = \sum_{c \in \mathcal{C}_{\text{learned}}} \max\left(0, \; \theta_{\text{ret}} - m_{t+1,c}\right)$$
4. **Time / Effort Cost ($C_{\text{time}}$):** A small step penalty $\frac{\tau_t}{\tau_{\max}}$ that encourages the policy to reach mastery in the fewest possible interactions.

---

### 1.3 Choosing Your Algorithm: Dueling Double DQN vs. Maskable PPO

For a graduate RL course project, implementing **both** a value-based method (Dueling Double DQN) and a policy-gradient method (Maskable PPO) and comparing their learning dynamics is a great way to earn top marks.

| Dimension | Dueling Double DQN (Q-Learning) | Maskable PPO (Actor-Critic) |
| :--- | :--- | :--- |
| **Action Representation** | Best with **Question Embeddings** $Q_\theta(\mathbf{s}_t, \mathbf{e}_a)$ or moderate discrete KC sets. | Best with discrete **Concept-Difficulty** policies $\pi_\theta(a \mid \mathbf{s}_t)$ and prerequisite action masks. |
| **Why It Fits KT** | The **Dueling architecture** decomposes $Q(\mathbf{s}, a) = V(\mathbf{s}) + A(\mathbf{s}, a)$, where $V(\mathbf{s})$ naturally learns overall student proficiency and $A(\mathbf{s}, a)$ isolates the pedagogical advantage of item $a$. | Stochastic policy naturally explores multiple valid prerequisite branches; clipping ($1 \pm \epsilon$) prevents catastrophic policy shifts when rewards are sparse. |
| **Sample Efficiency** | **Higher** (Off-policy replay buffer reuses simulated student trajectories across updates). | **Lower** (On-policy rollouts discard trajectories after each epoch, though fast in a vectorized simulator). |
| **Handling Large Action Spaces** | Struggles with $\max_a Q(\mathbf{s}_{t+1}, a)$ over thousands of items unless candidate sets are pre-filtered by a prerequisite graph. | Easily integrates invalid action masking (setting invalid prerequisite logits to $-\infty$ before `Softmax`). |
| **Credit Assignment** | Can suffer from overestimation bias on noisy student outcomes; requires Double-Q target networks. | Generalized Advantage Estimation (**GAE-$\lambda$**) smoothly bridges immediate ZPD rewards and delayed terminal exam gains. |

---

### 1.4 Addressing the "Simulator Bias" Trap & Implementation Workflow

The biggest methodological critique in RL-for-Education papers is the **Offline Evaluation / Simulator Bias Problem**: historical datasets (like ASSISTments) are static logs. When your RL agent recommends question $a_t$ that the real student in the dataset never took at step $t$, the dataset has no ground-truth response $y_t$.

Therefore, you **must** build a **Student Simulator Environment** wrapping an OpenAI `Gymnasium` interface. However, if you use the *exact same* DKT network weights as both the environment ground-truth simulator and the RL agent's state encoder, your agent will simply exploit model artifacts ("reward hacking the KT model").

#### 4-Stage Experimental Workflow

1. **Stage 1: Curate Dataset & Pre-train Decoupled KT Models (Prevent simulator reward hacking)**
   Select a standard benchmark dataset with concept prerequisite structures, such as **Junyi Academy** (which includes an explicit KC prerequisite graph), **ASSISTments 2009 / 2017**, or **EdNet**. Use the open-source `pyKT` benchmark library (`pykt-toolkit`) to train two distinct models:
   * **Environment Ground-Truth Model (The Virtual Student):** Train an interpretable psychometric-neural hybrid model like **Deep-IRT** or **AKT** augmented with an explicit Ebbinghaus decay kernel on the full dataset. This model acts as the hidden environment dynamics $\mathcal{T}(\mathbf{z}_{t+1} \mid \mathbf{z}_t, a_t)$.
   * **Agent Belief Tracker:** Train a recurrent **DKT** or **DKT-Forget** model. The RL agent only sees the belief state $\mathbf{s}_t$ produced by this tracker, keeping the true student state $\mathbf{z}_t$ hidden inside the simulator.

2. **Stage 2: Build the Gymnasium Student Environment (`KT-Gym`)**
   Wrap your Virtual Student into a custom `gymnasium.Env` class:
   * **`reset()`:** Samples an initial student interaction history $h_0$ from the test set (e.g., a struggling student with initial mastery below $0.35$, or a mixed-ability student), initializes the Ebbinghaus memory stability vector $\mathbf{S}_0$, and selects a target concept subset $\mathbf{g}$.
   * **`step(a_t)`:** Computes the student's correctness probability $p_t$ using the Ground-Truth Simulator, samples a binary outcome $y_t \sim \text{Bernoulli}(p_t)$, updates the Ebbinghaus elapsed time $\Delta \mathbf{t}_{t+1}$ (resetting $\Delta t_{t+1, a_t} = 0$ and boosting stability $S_{t+1, a_t}$ if $y_t = 1$), passes $(a_t, y_t)$ to the Agent's KT Tracker to get $\mathbf{s}_{t+1}$, and returns $(\mathbf{s}_{t+1}, r_t, \text{terminated}, \text{truncated}, \text{info})$.
   * **`action_masks()`:** Returns a boolean mask over $\mathcal{A}$ enforcing the prerequisite graph $\mathcal{G}$ so unready concepts are blocked.

3. **Stage 3: Train Dueling Double DQN and Maskable PPO Agents**
   Train both RL architectures across $T = 20\text{ to }50$ step learning sessions:
   * **Maskable PPO:** Use `sb3-contrib`'s `MaskablePPO` with Generalized Advantage Estimation ($\gamma = 0.99, \lambda = 0.95$) and an MLP Actor-Critic taking $\mathbf{s}_t$ as input.
   * **Dueling Double DQN:** Implement a dueling network with a state-value stream $V(\mathbf{s}_t)$ and advantage stream $A(\mathbf{s}_t, a)$, masking invalid prerequisite actions in the target calculation:
     $$y_{\text{target}} = r_t + \gamma \, Q_{\theta^-}\!\left(\mathbf{s}_{t+1}, \, \arg\max_{a' \in \mathcal{A}_{\text{valid}}(\mathbf{s}_{t+1})} Q_\theta(\mathbf{s}_{t+1}, a')\right)$$

4. **Stage 4: Evaluate Against Pedagogical Baselines & Run Ablation Studies**
   Benchmark your trained RL policies against four non-RL baselines and conduct reward ablations:
   * **Baselines:** (1) *Random Valid Policy* (uniform over prerequisite-valid concepts), (2) *Fixed Rule-Based Curriculum* (topological sort order of the prerequisite graph), (3) *Myopic ZPD Heuristic* (greedily picking the item closest to $p_t = 0.75$ at step $t$ without long-horizon planning), and (4) *Upper Confidence Bound / Thompson Sampling Bandit*.
   * **Ablation Studies:** Remove the Ebbinghaus forgetting penalty ($w_3 = 0$) and the ZPD engagement term ($w_2 = 0$) one at a time, plotting how long-term retention at $t + 7\text{ days}$ drops when the agent only optimizes immediate mastery gain $\Delta M_t$.

---

### 1.5 Open-Source Toolkits & Benchmarks

* **`pyKT` (`pykt-team/pykt-toolkit`):** The standard NeurIPS benchmark library containing preprocessed datasets (ASSISTments, Junyi, EdNet, Statics2011) and PyTorch implementations of over 20 KT models including `DKT`, `DKT+`, `DKT-Forget`, `AKT`, `Deep-IRT`, and `HawkesKT`.
* **`EduStudio` / `EduKTM` / `EduSim` (`bigdata-ustc`):** Maintained by the USTC group that authored the **CSEAL** (KDD 2019) paper, along with their **KSS** (*Knowledge Sensing Simulator*) environment specifically built for evaluating RL path recommendation policies.
* **`Stable-Baselines3` + `sb3-contrib`:** Provides a clean, bug-free implementation of `MaskablePPO` and `DQN` compatible with custom `Gymnasium` environments.

---
---

## Part 2: Off-the-Shelf KT Models vs. Pre-Training & Public Datasets

### User Prompt
> Must the pre-trained knowledge tracer be built or is there an off the shelf model I can use, if not how would I get a dataset for the knowledge concept a user would want to master and train a base model with that dataset for knowledge tracing?

---

### 2.1 Three Off-the-Shelf Pathways

You **do not** need to write a Knowledge Tracing (KT) architecture from scratch, and depending on which benchmark environment you choose, you may not even need to train one yourself.

However, there is an important architectural distinction to understand: unlike pretrained LLMs or vision backbones, **a neural KT model is tied to the specific concept vocabulary of the dataset it was trained on**. Because models like **DKT** or **AKT** learn an embedding lookup table indexed by discrete concept IDs $c \in \{0, 1, \dots, K-1\}$, a checkpoint trained on 110 high-school algebra concepts cannot be applied zero-shot to a dataset of 50 Python programming concepts without matching those exact concept indices.

#### Path A: Zero-Training Turnkey RL Simulators (`EduSim` / `pyBKT`)
If you want to jump straight into writing **Q-Learning (DQN)** and **PPO** without spending time preprocessing logs or training a neural KT network:
* **`EduSim` (`bigdata-ustc/EduSim`):** Built by the authors of the **CSEAL** paper, this repository provides OpenAI Gym-compatible environments specifically designed for RL learning path recommendation:
  * **`KSS` (Knowledge Sensing Simulator):** A self-contained simulated environment with $K = 10$ Knowledge Concepts, a built-in directed Prerequisite Graph, Item Response Theory (IRT) transition dynamics, and time decay. It requires **zero pre-training**—you can instantiate the environment and begin training DQN and PPO within minutes.
  * **`KES-ASSIST09` & `KES-Junyi` (Knowledge Evolution Simulators):** Pre-packaged environments that ship with **already pre-trained DKT checkpoints** and concept graphs for the ASSISTments 2009 and Junyi Academy datasets.
* **`pyBKT` (Analytical Bayesian Knowledge Tracing):** A C++/Python library that fits an interpretable Hidden Markov Model ($P(L_0), P(T), P(G), P(S)$) to any dataset in seconds on a CPU, directly exposing the posterior mastery probability $P(L_t)$ as your RL state vector $\mathbf{k}_t$.

#### Path B: Off-the-Shelf Neural KT Libraries (`pyKT` & `EduKTM`)
If you want to use modern deep learning KT architectures (such as **DKT**, **DKT-Forget**, **DKVMN**, or **AKT**) as your belief encoder and simulator without writing the KT neural network or data loaders yourself:
* **`pyKT` (`pykt-team/pykt-toolkit`):** Covers over 20 deep KT models (including forgetting-aware models like `DKT-Forget`, `HawkesKT`, and `FoLiBiKT`) and automated preprocessing pipelines for 7+ public datasets. Training a base `DKT` or `AKT` model on a single GPU takes roughly **5 to 15 minutes**.
* **`EduKTM` (`bigdata-ustc/EduKTM`):** A lightweight PyTorch model zoo implementing `DKT`, `DKT+`, `DKVMN`, `GKT` (Graph-based KT), and `AKT` with clean 50-line training scripts.

#### Path C: Custom Domain via Psychometric + LLM Simulation
If you want your RL project to recommend paths for a custom domain that lacks public student logs (for example, mastering a tree of 20 Linux, React, or Machine Learning concepts):
* Define your own directed acyclic Prerequisite Graph $\mathcal{G} = (V, E)$ over $K = 20$ concepts and assign each question an IRT difficulty $\beta_q \in [-2.5, 2.5]$ and discrimination $\alpha_q$.
* Generate synthetic student interaction trajectories using a **3-Parameter Logistic IRT + Ebbinghaus Decay** ground-truth simulator, then pre-train a lightweight `DKT` model on those synthetic logs to act as your RL agent's belief tracker.

---

### 2.2 Public KT Datasets Comparison

In Knowledge Tracing datasets, **you do not need the actual text of the questions** for your RL agent; every interaction is logged as a tuple of integer IDs: `(user_id, question_id, concept_id, correct, timestamp)`.

| Dataset Name | # Concepts ($K$) | # Interactions | Explicit Prerequisite Graph? | Timestamps (Forgetting)? | Best Use Case for Your RL Project |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Junyi Academy (`junyi2015`)** | 835 (usually filtered to a 20–40 KC subgraph) | 25.9M | **Yes** (Expert-annotated DAG included) | **Yes** | **#1 Choice for RL Path Planning:** Has both a ground-truth prerequisite graph and timestamps for Ebbinghaus decay. |
| **ASSISTments 2017 (`assist2017`)** | 102 | 942K | Inferred via transition matrix | **Yes** (`startTime`, `timeTaken`) | **Best for Forgetting / ZPD Rewards:** Rich timing and elapsed-interval features ideal for `DKT-Forget`. |
| **ASSISTments 2009 (`assist2009`)** | 110–123 | 346K | Inferred via transition matrix | No (sequence order only) | **Fastest Standard Benchmark:** Most widely cited baseline in DKT and RL-KT literature. |
| **XES3G5M (`xes3g5m`)** | 865 | 5.5M | **Yes** (Hierarchical KC routes) | **Yes** | Modern MIT-licensed benchmark with rich question-level metadata and multi-concept routes. |

> **Practical Tip on Concept Count ($K$):** If you pick **Junyi Academy** or **ASSISTments**, filter the dataset down to a connected subgraph of **$K = 15\text{ to }30$ Knowledge Concepts** (e.g., the "Fractions & Decimals" or "Linear Equations" branch). Keeping $K \le 30$ makes your RL action space clean, speeds up PPO/DQN rollouts by $10\times$, and makes it easy to visualize the learned curriculum paths in your final project report.

---

### 2.3 How to Train and Freeze a Base KT Model for RL (Step-by-Step)

#### Step 1: Interaction Token Encoding ($2K$ Encoding Trick)
A KT model must know *both* which concept $c_t \in \{0, \dots, K-1\}$ the student attempted at step $t$ *and* whether they got it right ($y_t \in \{0, 1\}$). Standard DKT encodes each historical interaction into a single integer token $x_t \in \{0, \dots, 2K-1\}$:

$$x_t = c_t + K \cdot y_t$$

* If $K = 20$ and the student fails Concept $3$ ($y_t = 0$), the input token is $x_t = 3$.
* If the student passes Concept $3$ ($y_t = 1$), the input token is $x_t = 3 + 20 = 23$.
* (Optional for `DKT-Forget`): Concatenate the log-normalized elapsed time since the concept was last seen, $\Delta t_{t, c_t}$, to the embedding of $x_t$.

#### Step 2: Autoregressive Next-Step Masked Training
Given a student sequence of length $L$, at each step $t$ the LSTM/GRU processes $(x_1, \dots, x_t)$ and outputs a vector of $K$ logits $\hat{\mathbf{z}}_t \in \mathbb{R}^K$. Applying a sigmoid gives the simultaneous mastery estimate across **all $K$ concepts**:

$$\mathbf{k}_t = \sigma(\hat{\mathbf{z}}_t) \in [0, 1]^K$$

Because we only observe the student's actual answer $y_{t+1}$ on the *single* concept $c_{t+1}$ they attempt next, we compute the Binary Cross-Entropy loss **only at index $c_{t+1}$**:

$$\mathcal{L}(\theta) = \sum_{t=1}^{L-1} \text{BCE}\!\left( k_{t, \, c_{t+1}}, \; y_{t+1} \right)$$

#### Step 3: Complete PyTorch Implementation (Pre-Training + RL State Extraction)

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

class ForgettingAwareDKT(nn.Module):
    """
    Lightweight DKT-Forget model that outputs the K-dimensional 
    mastery vector k_t for an RL Belief-State MDP.
    """
    def __init__(self, num_concepts: int, emb_dim: int = 64, hidden_dim: int = 128):
        super().__init__()
        self.K = num_concepts
        # 2*K interaction tokens: [0..K-1] = incorrect, [K..2K-1] = correct
        # +1 index (2*K) reserved for padding
        self.interaction_emb = nn.Embedding(2 * num_concepts + 1, emb_dim, padding_idx=2 * num_concepts)
        
        # Continuous time-gap projection (log elapsed time since last attempt & concept repeat gap)
        self.time_proj = nn.Linear(2, 16)
        
        self.gru = nn.GRU(emb_dim + 16, hidden_dim, batch_first=True)
        self.dropout = nn.Dropout(0.2)
        self.out_head = nn.Linear(hidden_dim, num_concepts)

    def forward(self, x_tokens: torch.Tensor, time_gaps: torch.Tensor, h_prev: torch.Tensor = None):
        """
        x_tokens: (B, T) integer tensor in [0, 2K]
        time_gaps: (B, T, 2) float tensor of [log(delta_t_total + 1), log(delta_t_concept + 1)]
        Returns:
          mastery_probs: (B, T, K) in [0, 1] -> This is your RL belief state k_t!
          logits: (B, T, K) raw unnormalized logits
          h_next: (1, B, hidden_dim) recurrent hidden state for step-by-step RL rollouts
        """
        e_x = self.interaction_emb(x_tokens)          # (B, T, emb_dim)
        e_t = F.relu(self.time_proj(time_gaps))       # (B, T, 16)
        rnn_in = torch.cat([e_x, e_t], dim=-1)        # (B, T, emb_dim + 16)
        
        out, h_next = self.gru(rnn_in, h_prev)        # out: (B, T, hidden_dim)
        logits = self.out_head(self.dropout(out))     # (B, T, K)
        mastery_probs = torch.sigmoid(logits)         # (B, T, K)
        return mastery_probs, logits, h_next


def train_kt_step(model, optimizer, x_seq, time_gaps, next_concepts, next_responses, pad_mask):
    """
    Single batch update on historical logs:
      x_seq:          (B, T-1) interactions at steps 1..T-1
      time_gaps:      (B, T-1, 2) elapsed time features
      next_concepts:  (B, T-1) concept IDs c_{t+1} in [0, K-1] attempted at steps 2..T
      next_responses: (B, T-1) binary outcomes y_{t+1} in {0.0, 1.0} at steps 2..T
      pad_mask:       (B, T-1) boolean mask (True for valid steps, False for padded steps)
    """
    model.train()
    optimizer.zero_grad()
    
    _, logits, _ = model(x_seq, time_gaps)            # logits: (B, T-1, K)
    
    # Gather the predicted logit specifically for the concept attempted at t+1
    pred_logits = torch.gather(logits, dim=-1, index=next_concepts.unsqueeze(-1)).squeeze(-1)
    
    # Compute Binary Cross-Entropy only on valid (non-padded) sequence steps
    loss = F.binary_cross_entropy_with_logits(
        pred_logits[pad_mask], 
        next_responses[pad_mask]
    )
    loss.backward()
    optimizer.step()
    return loss.item()


@torch.no_grad()
def update_rl_belief_state(frozen_kt_model, h_t, chosen_concept: int, outcome: int, delta_t_features: torch.Tensor):
    """
    Called inside your Gymnasium env.step(action) to update the student belief state k_{t+1}.
    """
    frozen_kt_model.eval()
    x_token = torch.tensor([[chosen_concept + frozen_kt_model.K * outcome]], dtype=torch.long)
    # delta_t_features shape: (1, 1, 2)
    mastery_probs, _, h_next = frozen_kt_model(x_token, delta_t_features, h_t)
    k_next = mastery_probs.squeeze(0).squeeze(0)  # Shape: (K,) vector in [0, 1]
    return k_next, h_next
```

#### Step 4: Inferring a Prerequisite Graph When the Dataset Doesn't Include One
If you use a dataset like **ASSISTments 2009** that does not include an explicit expert Prerequisite Graph $\mathcal{G}$, the standard method from the **CSEAL** paper is to compute the **Empirical Prerequisite Transition Matrix** directly from the dataset logs or from your trained DKT model using the **DKT Concept Dependency metric** ($J_{i \to j}$):

$$J_{i \to j} = \frac{y(j \mid i)}{\sum_{k=1}^{K} y(j \mid k)}$$

where $y(j \mid i)$ is the probability assigned by the trained DKT model of answering concept $j$ correctly at step $2$ given that the student answered concept $i$ correctly at step $1$. Thresholding $J_{i \to j}$ gives you a clean directed prerequisite graph $\mathcal{G}$ for action masking.

---
---

## Part 3: Dataset Schemas & Preprocessing Pipeline

### User Prompt
> In the datasets above what is the schema of the data?

---

### 3.1 Raw Event-Log Schema Across the Four Benchmarks

Knowledge Tracing datasets use a **two-stage schema**:
1. **Raw Interaction Event Logs (Long Format):** One row per student-question attempt.
2. **Preprocessed Trajectory Sequences (`pyKT` Wide/Array Format):** One row per student, where chronological interactions are aggregated into comma-separated arrays for recurrent/Transformer training and RL episode initialization.

| Canonical Field | Data Type | ASSISTments 2009 (`skill_builder_data.csv`) | ASSISTments 2017 (`anonymized_dataset.csv`) | Junyi Academy (`junyi_ProblemLog.csv`) | XES3G5M (`train_valid_sequences`) | Role in Your KT-RL Pipeline |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Student ID** | `int64` | `user_id` | `studentId` | `uuid` / `user_id` | `uid` | Groups rows into episode trajectories $h_t$. |
| **Question ID** | `int64` | `problem_id` | `problemId` | `problem_number` | `questions` | Item-level ID $q_t$ (used for IRT difficulty $\beta_q$). |
| **Concept ID (KC)** | `int64` / `str` | `skill_id` (`skill_name`) | `skill` | `exercise` (string name) | `concepts` | **RL Action Space ($c_t \in \{0, \dots, K-1\}$)** and state index. |
| **Correctness** | `int8` $\{0,1\}$ | `correct` (`0` or `1`) | `correct` (`0` or `1`) | `correct` (`true`/`false`) | `responses` (`0` or `1`) | Binary observation $y_t \in \{0, 1\}$ on first attempt without hints. |
| **Timestamp** | `int64` | `order_id` *(ordinal only, no wall-clock)* | `startTime` *(Unix epoch sec)* | `time_done` *(Unix epoch $\mu\text{s}$)* | `timestamps` *(Unix epoch ms)* | Computes elapsed time $\Delta t$ for **Ebbinghaus decay**. |
| **Response Time** | `float32` | `ms_first_response` *(milliseconds)* | `timeTaken` *(seconds)* | `time_taken` *(seconds)* | `usetimes` *(milliseconds)* | Computes **RL Time Cost ($C_{\text{time}}(\tau_t)$)** & fatigue features. |
| **Aux / Hints** | `int16` | `attempt_count`, `hint_count`, `opportunity` | `attemptCount`, `hintCount` | `count_hints`, `count_attempts` | `is_repeat` | Optional frustration features $\mathbf{f}_t$ in state vector $\mathbf{s}_t$. |

---

### 3.2 Concrete Raw Data Examples & Companion Schemas

#### A. Raw Interaction Log Example (ASSISTments 2017 / Junyi Format)

```csv
user_id,problem_id,skill_id,skill_name,correct,start_time,time_taken_sec,hint_count,attempt_count
41092,88412,14,"Addition and Subtraction of Fractions",1,1489152010,24.5,0,1
41092,88419,14,"Addition and Subtraction of Fractions",0,1489152045,68.0,2,3
41092,90104,19,"Multiplying Fractions",1,1489324890,19.2,0,1
```

Notice the timestamp jump between row 2 (`1489152045`) and row 3 (`1489324890`): that difference is $172,845\text{ seconds}$ ($\approx 48\text{ hours}$), which directly drives your Ebbinghaus retention decay $m_{t,c} = k_{t,c} \exp(-\Delta t_{t,c} / S_{t,c})$.

#### B. Companion Graph & Metadata Schema (`Junyi Academy`)
What makes **Junyi Academy** particularly valuable for RL path recommendation is its companion table (`junyi_Exercise_table.csv` or `prerequisite.json`), which defines the **Prerequisite DAG** and visual layout coordinates of the curriculum:

```csv
name,prerequisites,topic,area,h_position,v_position
"addition_1","","arithmetic","numbers",-12,1
"addition_2","addition_1","arithmetic","numbers",-11,2
"fractions_add_1","multiplying_fractions_1,least_common_multiple","fractions","numbers",-4,8
```

---

### 3.3 Preprocessed Sequence Schema (`pyKT` Standard Format)

When you run `pyKT`'s data pipeline (or download its pre-processed `train_valid_sequences.csv`), it groups the raw logs by `user_id`, remaps all Question IDs and Concept IDs to contiguous $0$-indexed integers, pads/truncates sequences to length $L = 200$, and produces the following schema:

| Column Name | Format | Description |
| :--- | :--- | :--- |
| `uid` | `int` | Unique student identifier. |
| `questions` | `str` (CSV of `int`) | Sequence of question IDs $q_1, q_2, \dots, q_T$ (`-1` denotes padding). |
| `concepts` | `str` (CSV of `int`) | Sequence of concept IDs $c_1, c_2, \dots, c_T \in \{0, \dots, K-1\}$. |
| `responses` | `str` (CSV of `int`) | Sequence of binary outcomes $y_1, y_2, \dots, y_T \in \{0, 1\}$. |
| `timestamps` | `str` (CSV of `int`) | Raw Unix timestamps $t_1, t_2, \dots, t_T$. |
| `usetimes` | `str` (CSV of `float`) | Time spent solving each question $\tau_1, \tau_2, \dots, \tau_T$. |
| `itseqs` | `str` (CSV of `float`) | **Inter-Interaction Time ($\Delta t_{\text{step}}$):** Time elapsed since the student's *immediately preceding* question attempt ($t_i - t_{i-1}$). |
| `citseqs` | `str` (CSV of `float`) | **Concept-Specific Elapsed Time ($\Delta t_{t,c}$):** Time elapsed since the student last practiced *that specific concept* $c_i$ (critical for Ebbinghaus decay). |

#### Concrete Row in `train_valid_sequences.csv` ($K = 20$, Sequence Length = 5)
```json
{
  "uid": 1042,
  "questions": "412,415,809,418,1102",
  "concepts":  "3,3,7,3,12",
  "responses": "0,1,1,1,0",
  "usetimes":  "45.0,22.0,31.5,14.0,78.0",
  "itseqs":    "0.0,1.2,5.0,2880.0,1.5",
  "citseqs":   "0.0,1.2,0.0,2885.0,0.0"
}
```

---

### 3.4 Transforming Raw CSV Logs into KT & RL Tensors (Polars Pipeline)

```python
import polars as pl
import numpy as np

def preprocess_kt_logs(csv_path: str, min_seq_len: int = 15, top_k_concepts: int = 25):
    """
    Transforms a raw KT interaction CSV into contiguous 0-indexed concept IDs,
    2K interaction tokens, and Ebbinghaus elapsed-time features.
    """
    df = pl.read_csv(csv_path)

    # 1. Filter out rows with missing skills and keep top K concepts (or a target subgraph)
    top_kcs = (
        df.drop_nulls("skill_id")
        .group_by("skill_id")
        .len()
        .sort("len", descending=True)
        .head(top_k_concepts)["skill_id"]
    )
    df = df.filter(pl.col("skill_id").is_in(top_kcs))

    # 2. Map arbitrary skill_ids to contiguous integers c_t in [0, K-1]
    unique_kcs = df["skill_id"].unique().sort()
    kc_to_idx = {kc: idx for idx, kc in enumerate(unique_kcs.to_list())}
    K = len(kc_to_idx)

    df = (
        df.with_columns(
            pl.col("skill_id").replace_strict(kc_to_idx).cast(pl.Int64).alias("concept_id"),
            pl.col("correct").clip(0, 1).cast(pl.Int64).alias("y_t"),
        )
        # 3. Sort chronologically per student
        .sort(["user_id", "start_time"])
    )

    # 4. Compute Ebbinghaus elapsed time features (in hours) using window functions
    df = df.with_columns(
        # Delta_t since previous interaction (any concept)
        ((pl.col("start_time") - pl.col("start_time").shift(1).over("user_id")) / 3600.0)
        .fill_null(0.0)
        .clip(lower_bound=0.0)
        .alias("delta_t_step_hrs"),

        # Delta_t since last interaction on THIS SPECIFIC concept (Ebbinghaus decay input)
        ((pl.col("start_time") - pl.col("start_time").shift(1).over(["user_id", "concept_id"])) / 3600.0)
        .fill_null(0.0)
        .clip(lower_bound=0.0)
        .alias("delta_t_concept_hrs"),

        # Cumulative count of prior correct reviews on this concept (drives Ebbinghaus stability S_t)
        pl.col("y_t")
        .cum_sum()
        .shift(1, fill_value=0)
        .over(["user_id", "concept_id"])
        .alias("prior_correct_reviews"),

        # 2K DKT Token: c_t + K * y_t
        (pl.col("concept_id") + K * pl.col("y_t")).alias("x_token")
    )

    # 5. Aggregate into student trajectory sequences for PyTorch / RL reset() sampling
    trajectories = (
        df.group_by("user_id", maintain_order=True)
        .agg(
            pl.len().alias("seq_len"),
            pl.col("concept_id"),
            pl.col("y_t"),
            pl.col("x_token"),
            pl.col("delta_t_step_hrs"),
            pl.col("delta_t_concept_hrs"),
            pl.col("prior_correct_reviews"),
            pl.col("time_taken_sec"),
        )
        .filter(pl.col("seq_len") >= min_seq_len)
    )

    return trajectories, kc_to_idx
```

---
---

## Part 4: Creating a Custom Domain Dataset with a Frontier LLM

### User Prompt
> Is creating my own data using a frontier LLM model feasible, I want the project to be applicable to the studies I've taken, or a similar learning skill with a lot of information to build questions from such as learning Linux or React, and have the LLM model maybe generate student answers based on the distribution of data on the above datasets?

---

### 4.1 Two Pitfalls to Avoid When Using LLMs for KT Data

Creating your own dataset with a frontier LLM for a technical domain like **Linux Systems**, **React**, or **Machine Learning** is not only feasible—it actually makes for a much more compelling graduate project. Because public datasets like ASSISTments anonymize question text into bare integer IDs (`problem_id = 88412`), using an LLM to build a real curriculum means **you can run a live interactive demo during your final presentation** where your trained PPO/DQN agent recommends real Linux or React questions and adapts in real time.

To make this both **computationally feasible** and **academically defensible**, avoid these two pitfalls:
1. **The Runtime Rollout Bottleneck:** Training Maskable PPO or Dueling Double DQN requires $100,000$ to $500,000$ environment steps (`env.step()`). Calling a frontier LLM API inside `env.step()` to simulate every student answer would take days and cost hundreds of dollars. **Solution:** Use the LLM *offline* to generate the Concept Prerequisite DAG, the Question Bank, and calibrated Item Response Theory (IRT) parameters, then run a fast vectorized mathematical simulator calibrated to real dataset distributions for trajectory generation and RL rollouts.
2. **The "RLHF Overconfidence" Calibration Bias:** If you prompt a frontier LLM with *"Pretend you are a student with 30% mastery of Linux permissions and answer this `chmod` question,"* the LLM will still answer correctly $85\%$ of the time due to RLHF training, or it will hallucinate unnatural mistakes. **Solution:** Invert the control flow. Sample the student's binary outcome $y_t \in \{0, 1\}$ and response time $\tau_t$ mathematically from empirical KT distributions first, and (when needed for qualitative logs) prompt the LLM conditioned on that outcome.

---

### 4.2 The 3-Stage Hybrid Neuro-Psychometric Generation Architecture

#### Stage 1: LLM Curriculum & IRT Item-Bank Generation (Structured JSON)
Pick a focused technical domain with clear prerequisite dependencies—for example, **Linux Administration & Containers ($K = 20$ concepts)** or **Modern React & TypeScript ($K = 20$ concepts)**.
1. Prompt the frontier LLM (using Structured Outputs / Pydantic) to generate a **Directed Acyclic Graph (DAG)** of $K = 20$ Knowledge Concepts (`concept_id` $0$ to $19$), including explicit parent prerequisites and intrinsic concept difficulty.
2. Prompt the LLM to generate $10\text{ to }15$ multiple-choice or short-answer questions per concept ($200\text{ to }300$ total items), assigning each question psychometrically grounded **3-Parameter Logistic (3PL) IRT attributes**:
   * **Difficulty ($\beta_q \in [-2.5, +2.5]$):** $-2.0$ for basic syntax recall (`ls -la`), $+2.0$ for multi-step debugging (`iptables` packet forwarding or React `useEffect` stale closure race conditions).
   * **Discrimination ($\alpha_q \in [0.6, 2.0]$):** How sharply the question separates novices from masters.
   * **Guessing Floor ($c_q \in [0.05, 0.25]$):** $0.25$ for 4-option multiple choice; $0.05$ for command-line fill-in-the-blank.
   * **Expected Solve Time ($\mu_{\tau, q}$ in seconds):** Baseline reading and reasoning time.

```python
from pydantic import BaseModel, Field
from typing import List

class KnowledgeConcept(BaseModel):
    concept_id: int = Field(description="Contiguous 0-indexed integer ID in [0, K-1]")
    name: str = Field(description="Short concept slug, e.g., 'linux_file_permissions' or 'react_useeffect_deps'")
    prerequisites: List[int] = Field(description="List of parent concept_ids that must be mastered first")
    base_learning_rate: float = Field(description="Base mastery gain alpha_c in [0.08, 0.25] per successful practice")
    base_stability_hrs: float = Field(description="Initial Ebbinghaus memory half-life S_0 in hours, e.g., 12.0 to 72.0")

class CalibratedQuestion(BaseModel):
    question_id: int
    concept_id: int
    prompt_text: str
    options: List[str]
    correct_option_idx: int
    common_misconception: str = Field(description="Why a student with partial mastery would pick the main distractor")
    irt_difficulty_beta: float = Field(description="IRT difficulty in [-2.5, 2.5]")
    irt_discrimination_alpha: float = Field(description="IRT discrimination in [0.6, 2.0]")
    guessing_prob_c: float = Field(description="Guessing asymptote in [0.05, 0.25]")
    expected_time_sec: float = Field(description="Typical solve time in seconds, e.g., 15.0 to 120.0")

class DomainCurriculum(BaseModel):
    domain_name: str
    concepts: List[KnowledgeConcept]
    questions: List[CalibratedQuestion]
```

#### Stage 2: Matching Empirical Distributions from ASSISTments & Junyi
To ensure your synthetic student trajectories exhibit the exact statistical properties of real benchmarks like **ASSISTments 2017** and **Junyi Academy**, parameterize your student population using the empirical distributions documented in the KT literature:

| Behavioral Variable | Real Dataset Distribution (ASSISTments / Junyi) | Parameterization for Your Synthetic Generator |
| :--- | :--- | :--- |
| **Student Global Ability ($\theta_u$)** | Standard Normal | $\theta_u \sim \mathcal{N}(0, 1)$, controlling individual learning speed and baseline mastery. |
| **Initial Concept Mastery ($z_{u,c,0}$)** | Right-skewed Beta / Logit-Normal (most students start low on downstream KCs) | Root KCs: $k_{u,c,0} \sim \text{Beta}(2, 3)$; Dependent KCs: $k_{u,c,0} \sim \text{Beta}(1.2, 5.0)$. |
| **Correctness Probability ($p_{u,q,t}$)** | 3PL Item Response Theory + Slip ($s_q$) & Guess ($c_q$) | $p_{u,q,t} = c_q + (1 - c_q - s_q) \cdot \sigma\!\left(\alpha_q \left(\text{logit}(m_{u,c,t}) - \beta_q\right)\right)$ |
| **Inter-Session Elapsed Time ($\Delta t$)** | Bimodal Mixture (within-session seconds vs. between-session hours/days) | $85\%$ probability **within-session**: $\Delta t \sim \text{LogNormal}(\mu=3.5\text{s}, \sigma=0.6)$; $15\%$ probability **session break**: $\Delta t \sim \text{Pareto/LogNormal}$ spanning $6\text{ to }168\text{ hours}$. |
| **Question Response Time ($\tau_{u,q,t}$)** | Psychometric Log-Normal Response Time Model (van der Linden) | $\ln(\tau_{u,q,t}) \sim \mathcal{N}\!\left(\ln(\mu_{\tau,q}) - 0.25 \cdot m_{u,c,t}, \; 0.35^2\right)$ (lower mastery = slower, higher variance). |
| **Behavior Policy in Historical Logs** | Mixture of sequential syllabus order + random review (sub-optimal) | $60\%$ topological prerequisite order, $25\%$ random unlocked concept, $15\%$ unready jump (gives DKT full action-space coverage!). |

#### Stage 3: Generating the `pyKT`-Compatible Dataset in Seconds

```python
import numpy as np
import polars as pl
from scipy.special import expit, logit

def simulate_calibrated_kt_dataset(
    concepts: list[dict],
    questions: list[dict],
    num_students: int = 3000,
    min_steps: int = 30,
    max_steps: int = 80,
    seed: int = 42
) -> pl.DataFrame:
    """
    Generates realistic student interaction logs matching ASSISTments/Junyi 
    statistical distributions using an LLM-generated curriculum and IRT item bank.
    """
    rng = np.random.default_rng(seed)
    K = len(concepts)
    
    # Group questions by concept_id for fast lookup
    kc_to_questions = {c["concept_id"]: [] for c in concepts}
    for q in questions:
        kc_to_questions[q["concept_id"]].append(q)
        
    prereq_map = {c["concept_id"]: c["prerequisites"] for c in concepts}
    base_lr = np.array([c["base_learning_rate"] for c in concepts])
    base_stability = np.array([c["base_stability_hrs"] for c in concepts])

    records = []

    for user_id in range(1, num_students + 1):
        # 1. Sample student latent learning ability trait from N(0, 1)
        student_ability = rng.normal(0.0, 1.0)
        learning_rate_mult = np.clip(1.0 + 0.25 * student_ability, 0.5, 1.8)
        
        # 2. Initialize latent mastery k_0 and Ebbinghaus stability S_0
        k_t = np.zeros(K)
        for c_id in range(K):
            if len(prereq_map[c_id]) == 0:
                k_t[c_id] = rng.beta(2.0, 3.0)   # Root concept prior
            else:
                k_t[c_id] = rng.beta(1.2, 5.0)   # Downstream concept prior
                
        S_t = base_stability.copy()
        last_practiced_hr = np.zeros(K)
        current_time_hr = 0.0
        
        seq_len = rng.integers(min_steps, max_steps + 1)
        current_kc = 0

        for step in range(seq_len):
            # 3. Advance wall-clock time (85% within-session, 15% multi-day session gap)
            if step == 0:
                delta_step_hr = 0.0
            elif rng.random() < 0.85:
                delta_step_hr = rng.lognormal(mean=-4.5, sigma=0.5) # ~30-90 seconds in hours
            else:
                delta_step_hr = rng.lognormal(mean=2.8, sigma=0.8)  # ~12-48 hour session break
            current_time_hr += delta_step_hr

            # 4. Compute Ebbinghaus decayed retention m_t across all K concepts
            elapsed_kc_hrs = np.maximum(0.0, current_time_hr - last_practiced_hr)
            # Only decay concepts that have been practiced at least once
            practiced_mask = (last_practiced_hr > 0)
            m_t = np.where(practiced_mask, k_t * np.exp(-elapsed_kc_hrs / S_t), k_t)

            # 5. Behavior Policy for Offline Logs (Mixture of curriculum, review, and exploration)
            unlocked_kcs = [
                c for c in range(K)
                if all(m_t[p] >= 0.55 for p in prereq_map[c])
            ]
            u_rand = rng.random()
            if u_rand < 0.65 and unlocked_kcs:
                # Practice an unlocked concept that isn't fully mastered yet
                unmastered = [c for c in unlocked_kcs if m_t[c] < 0.85]
                current_kc = rng.choice(unmastered if unmastered else unlocked_kcs)
            elif u_rand < 0.85:
                # Repeat current KC or review a previously practiced KC
                current_kc = int(rng.integers(0, K))
            else:
                # Exploratory jump (crucial so DKT observes out-of-order prerequisite failures)
                current_kc = int(rng.integers(0, K))

            # 6. Sample a question from current_kc and compute 3PL-IRT correctness probability
            q_obj = rng.choice(kc_to_questions[current_kc])
            q_id = q_obj["question_id"]
            beta = q_obj["irt_difficulty_beta"]
            alpha = q_obj["irt_discrimination_alpha"]
            c_guess = q_obj["guessing_prob_c"]
            s_slip = 0.05

            # Map retained mastery m_t in (0,1) to IRT theta scale in (-3, +3)
            theta_eff = np.clip(logit(np.clip(m_t[current_kc], 0.02, 0.98)), -3.0, 3.0)
            p_correct = c_guess + (1.0 - c_guess - s_slip) * expit(alpha * (theta_eff - beta))
            y_t = int(rng.random() < p_correct)

            # 7. Sample realistic response time (van der Linden log-normal model)
            base_sec = q_obj["expected_time_sec"]
            time_taken_sec = float(
                np.clip(rng.lognormal(np.log(base_sec) - 0.25 * m_t[current_kc], 0.35), 3.0, 300.0)
            )

            # Record interaction in standard KT schema
            records.append({
                "user_id": user_id,
                "problem_id": q_id,
                "skill_id": current_kc,
                "correct": y_t,
                "start_time": int(1700000000 + current_time_hr * 3600),
                "time_taken_sec": round(time_taken_sec, 2),
                "true_mastery_m_t": round(float(m_t[current_kc]), 4) # Ground truth for debugging!
            })

            # 8. State Transition: Update student mastery k_t and Ebbinghaus stability S_t
            prereqs_met = all(m_t[p] >= 0.55 for p in prereq_map[current_kc])
            prereq_penalty = 1.0 if prereqs_met else 0.25  # Hard to learn if prerequisites aren't met!

            if y_t == 1:
                # Mastery increases (diminishing returns near 1.0)
                gain = base_lr[current_kc] * learning_rate_mult * prereq_penalty * (1.0 - m_t[current_kc])
                k_t[current_kc] = np.clip(m_t[current_kc] + gain, 0.02, 0.99)
                # Spacing effect: stability grows more if recalled after a meaningful gap
                spacing_bonus = 1.4 + 0.4 * np.tanh(elapsed_kc_hrs[current_kc] / 24.0)
                S_t[current_kc] = np.clip(S_t[current_kc] * spacing_bonus, 6.0, 720.0)
            else:
                # Small learning from error feedback, slight stability reset
                gain = 0.04 * prereq_penalty * (1.0 - m_t[current_kc])
                k_t[current_kc] = np.clip(m_t[current_kc] + gain, 0.02, 0.95)
                S_t[current_kc] = np.maximum(base_stability[current_kc], S_t[current_kc] * 0.85)

            last_practiced_hr[current_kc] = current_time_hr

    return pl.DataFrame(records)
```

---

### 4.3 Strategic Advantages of This Setup for Your Graduate Project

By combining an **LLM-generated technical curriculum** with a **distribution-matched psychometric simulator**, you unlock three major advantages:
1. **Oracle Ground-Truth Evaluation:** In real datasets, a student's true mastery is never known—you can only evaluate RL agents against another neural model's guess. In your hybrid simulator, you have `true_mastery_m_t` inside the environment (which stays hidden from the `ForgettingAwareDKT` belief encoder and RL agent), letting you plot **True Latent Mastery vs. DKT Estimated Belief State** in your paper.
2. **Domain Relevance:** You can structure your $K = 20$ Knowledge Concepts around **Reinforcement Learning & Machine Learning** (e.g., *MDPs $\to$ Bellman Equations $\to$ Monte Carlo $\to$ TD(0) $\to$ Q-Learning $\to$ DQN $\to$ Policy Gradients $\to$ Actor-Critic $\to$ GAE $\to$ PPO*), **Linux & Docker**, or **React & TypeScript**.
3. **Live Human-in-the-Loop Demo:** Once your Maskable PPO and Dueling Double DQN policies are trained, you can wrap them in a simple CLI or web UI that pulls the actual `prompt_text` and `options` from your LLM-generated question bank, allowing anyone to take a 10-question adaptive diagnostic test guided by your RL agent.
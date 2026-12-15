import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import CheckCircleOutlineRounded from '@mui/icons-material/CheckCircleOutlineRounded'
import CheckBoxOutlineBlankRounded from '@mui/icons-material/CheckBoxOutlineBlankRounded'
import CheckBoxRounded from '@mui/icons-material/CheckBoxRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import FileOpenOutlined from '@mui/icons-material/FileOpenOutlined'
import MenuOpenRounded from '@mui/icons-material/MenuOpenRounded'
import MenuRounded from '@mui/icons-material/MenuRounded'
import {
  Alert, Box, Button, Checkbox, CircularProgress, CssBaseline, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, LinearProgress, List, ListItemButton, ListItemIcon, ListItemText, MenuItem,
  Paper, Switch, TextField, ThemeProvider, Typography, createTheme, useMediaQuery,
} from '@mui/material'
import NavBar from './components/NavBar'
import type { Learner, Page } from './components/NavBar'
import QuestionPanel, { ConceptMap, ConceptStatus } from './components/QuestionPanel'
import type { ConceptProgressStatus, CurriculumConcept } from './components/QuestionPanel'
import AnswerInput from './AnswerInput'
import QuestionCard, { QuestionDifficultyLabel } from './QuestionCard'
import type { Question } from './QuestionCard'
import './App.css'

const theme = createTheme({
  palette: {
    mode: 'dark',
    background: { default: '#171819', paper: '#202223' },
    divider: '#363938',
    primary: { main: '#aee3b0', contrastText: '#142418' },
    text: { primary: '#f2f3ee', secondary: '#adb5b1' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Inter Variable", Inter, system-ui, sans-serif',
    h3: { fontWeight: 670, letterSpacing: '-0.045em' },
    h5: { fontWeight: 640, letterSpacing: '-0.025em', lineHeight: 1.36 },
    h6: { fontWeight: 630, letterSpacing: '-0.02em' },
    button: { textTransform: 'none', fontWeight: 650 },
  },
  components: {
    MuiButton: { styleOverrides: { root: { minHeight: 42, paddingInline: 16, borderRadius: 8 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiLinearProgress: { styleOverrides: { root: { height: 6, borderRadius: 4 } } },
  },
})

const conceptNames: Record<number, string> = {
  2: 'Exploration vs. exploitation',
  9: 'Temporal-difference learning',
  11: 'Q-learning',
}

const curriculumId = 1
const learnerStorageKey = 'knowledge-power.selected-learner'
const progressStorageKey = 'knowledge-power.concept-progress'
const simulatorScopeStorageKey = 'knowledge-power.simulator-concepts'

const sampleConcepts: CurriculumConcept[] = [
  { concept_id: 2, name: 'exploration_exploitation', description: null, prerequisite_ids: [], difficulty_tiers: [1, 2] },
  { concept_id: 9, name: 'temporal_difference_learning', description: null, prerequisite_ids: [], difficulty_tiers: [1, 2] },
  { concept_id: 11, name: 'q_learning', description: null, prerequisite_ids: [2, 9], difficulty_tiers: [1, 2] },
]

function sampleQuestion(id: number, concept: number, tier: number, prompt: string, choices: string[]): Question {
  return {
    curriculum_id: 1,
    question_id: id,
    concept_id: concept,
    difficulty_tier: tier,
    prompt_text: prompt,
    options: choices.map((option_text, option_idx) => ({ option_idx, option_text })),
  }
}

const sampleQuestions = [
  sampleQuestion(1, 2, 1, 'What is the purpose of exploration?', [
    'Find out how unfamiliar actions perform', 'Repeat the action with the highest known reward',
    'Reduce the learning rate', 'End the episode sooner',
  ]),
  sampleQuestion(2, 2, 2, 'What happens to an ε-greedy agent as ε decreases?', [
    'It selects exploratory actions more often', 'It selects greedy actions more often',
    'It stops updating action values', 'It applies a higher discount factor',
  ]),
  sampleQuestion(3, 9, 1, 'What does a one-step TD update use as its target?', [
    'The final return for the entire episode', 'The current value estimate alone',
    'The reward plus the discounted estimate for the next state', 'The average reward of past episodes',
  ]),
  sampleQuestion(4, 9, 2, 'Which part of a TD target makes it a bootstrapped estimate?', [
    'The observed reward', 'The learning rate', 'The current time step', 'The estimated next-state value',
  ]),
  sampleQuestion(5, 11, 1, 'Which action value does Q-learning use in its next-state target?', [
    'The highest estimated action value', 'The value of the action actually taken',
    'The lowest estimated action value', 'The mean of the available action values',
  ]),
  sampleQuestion(6, 11, 2, 'A Q-learning transition earns 2. The largest next-state Q-value is 6 and γ is 0.5. What is the target?', [
    '3', '4', '5', '8',
  ]),
]

type QuestionLoad =
  | { status: 'loading' | 'live', questions: Question[] }
  | { status: 'sample', questions: Question[], recovery: 'retrying' | 'manual' | Question[] }

type ConceptCatalog = {
  status: 'loading' | 'live' | 'sample'
  concepts: CurriculumConcept[]
}

type SavedConceptProgress = { status: ConceptProgressStatus, questionIds: number[] }
type ConceptProgressEntry = SavedConceptProgress | ConceptProgressStatus
type LearnerProgress = Record<string, Record<number, ConceptProgressEntry>>

type StoredConceptMetrics = {
  recorded_responses: number
  mastery_estimates: number[]
  latest_estimated_retention: number | null
  latest_estimated_at: string | null
}

type MetricsResult = {
  learnerId: number
  conceptId: number
  metrics: StoredConceptMetrics | null
}

const statusText = { loading: 'Connecting to tutor', live: 'Tutor connected', sample: 'Sample questions' }
const masteryAxis = [100, 75, 50, 25, 0]

function experimentReportLink(id: string) {
  return `#/results/experiments/${id}`
}

function currentRoute(): { page: Page, reportExperimentId?: string } {
  const hash = window.location.hash
  const experiment = /^#\/results\/experiments\/([0-9a-f]{32})$/.exec(hash)
  if (experiment) return { page: 'results', reportExperimentId: experiment[1] }
  if (hash === '#/map') return { page: 'map' }
  if (hash === '#/simulator') return { page: 'simulator' }
  if (hash === '#/results') return { page: 'results' }
  if (hash === '#/comparison') return { page: 'comparison' }
  return { page: hash === '#/metrics' ? 'metrics' : 'practice' }
}

function curriculumConceptName(concept: Pick<CurriculumConcept, 'concept_id' | 'name'>) {
  const title = concept.name.replaceAll('_', ' ')
  return conceptNames[concept.concept_id] ?? title.charAt(0).toUpperCase() + title.slice(1)
}

function readPreference<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function savePreference(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The current session still works when browser storage is unavailable.
  }
}

function questionKey(question: Question) {
  return question.curriculum_id + ':' + question.question_id
}

function savedConceptStatus(entry: ConceptProgressEntry | undefined) {
  return typeof entry === 'string' ? entry : entry?.status
}

function useLearnerConceptMetrics(learnerId: number | null, concept: number) {
  const [result, setResult] = useState<MetricsResult | null>(null)

  useEffect(() => {
    if (learnerId === null) return
    const request = new AbortController()
    const url = `/api/question/learners/${learnerId}/concept_metrics?curriculum_id=${curriculumId}&concept_id=${concept}`
    fetch(url, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Metrics request failed')
        const metrics: StoredConceptMetrics = await response.json()
        if (!request.signal.aborted) setResult({ learnerId, conceptId: concept, metrics })
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ learnerId, conceptId: concept, metrics: null })
      })
    return () => request.abort()
  }, [learnerId, concept])

  return result?.learnerId === learnerId && result.conceptId === concept ? result : null
}

function ConceptPicker({ concept, concepts, nameFor, onSelect }: {
  concept: number
  concepts: CurriculumConcept[]
  nameFor: (id: number) => string
  onSelect: (id: number) => void
}) {
  const conceptIds = [...new Set([...concepts.map((item) => item.concept_id), concept])]
  return (
    <div className="metrics-filter">
      <TextField select label="Concept" size="small" value={concept} onChange={(event) => onSelect(Number(event.target.value))}>
        {conceptIds.map((id) => <MenuItem key={id} value={id}>{nameFor(id)}</MenuItem>)}
      </TextField>
    </div>
  )
}

function ConceptMetrics({
  concept, concepts, learnerId, displayName, progress, usingSamples, nameFor, onSelect,
}: {
  concept: number
  concepts: CurriculumConcept[]
  learnerId: number | null
  displayName: string
  progress: ConceptProgressEntry | undefined
  usingSamples: boolean
  nameFor: (id: number) => string
  onSelect: (id: number) => void
}) {
  const currentResult = useLearnerConceptMetrics(learnerId, concept)
  const metrics = currentResult?.metrics
  const series = metrics?.mastery_estimates.map((estimate) => Math.round(estimate * 100)) ?? []
  const tierCount = concepts.find((item) => item.concept_id === concept)?.difficulty_tiers.length
  const answeredHere = typeof progress === 'object' ? progress.questionIds.length : 0
  const progressStatus = savedConceptStatus(progress) ?? 'not-started'
  const chartMessage = learnerId === null ? 'Select a saved learner to view stored mastery estimates.'
    : currentResult === null ? 'Loading mastery estimates…'
    : metrics === null ? 'Mastery estimates are unavailable.'
    : 'No mastery estimates saved for this concept yet.'

  return (
    <>
      <div className="page-heading">
        <div>
          <Typography component="h1" variant="h3">Concept metrics</Typography>
          <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>Showing metrics for <strong>{displayName}</strong></Typography>
        </div>
        <Button variant="outlined" href="#/simulator">Open simulator</Button>
      </div>
      <ConceptPicker concept={concept} concepts={concepts} nameFor={nameFor} onSelect={onSelect} />
      <div className="metric-summary">
        <Paper variant="outlined" className="metric-stat">
          <Typography variant="body2" color="text.secondary">Estimated mastery</Typography>
          <strong>{series.length ? series.at(-1) + '%' : '—'}</strong>
        </Paper>
        <Paper variant="outlined" className="metric-stat">
          <Typography variant="body2" color="text.secondary">
            {usingSamples ? 'Sample questions answered here' : 'Practice questions answered here'}
          </Typography>
          <strong>{answeredHere}</strong>
          <ConceptStatus status={progressStatus} />
        </Paper>
        <Paper variant="outlined" className="metric-stat">
          <Typography variant="body2" color="text.secondary">Responses saved to database</Typography>
          <strong>{metrics?.recorded_responses ?? '—'}</strong>
        </Paper>
        <Paper variant="outlined" className="metric-stat">
          <Typography variant="body2" color="text.secondary">Difficulty levels available</Typography>
          <strong>{tierCount ?? '—'}</strong>
        </Paper>
      </div>
      <Paper component="section" variant="outlined" className="chart-panel" aria-labelledby="mastery-heading">
        <div className="chart-header">
          <div>
            <Typography id="mastery-heading" component="h2" variant="h6">Mastery trend</Typography>
            <Typography variant="body2" color="text.secondary">{nameFor(concept)}</Typography>
          </div>
        </div>
        {series.length > 0 ? (
          <figure className="mastery-chart">
            <div className="chart-layout">
              <div className="chart-y-axis" aria-hidden="true">
                {masteryAxis.map((point) => <span key={point}>{point}%</span>)}
              </div>
              <div className="chart-plot" role="img" aria-label={'Mastery estimates from oldest to newest: ' + series.join('%, ') + '%'}>
                <div className="chart-grid" aria-hidden="true">
                  {masteryAxis.map((point) => <span key={point} />)}
                </div>
                <div className="chart-bars" aria-hidden="true">
                  {series.map((point, index) => (
                    <div key={index} className="chart-bar-slot">
                      <div
                        className={index === series.length - 1 ? 'chart-bar is-last' : 'chart-bar'}
                        style={{ height: point + '%' }}
                      >
                        <span>{point}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="chart-x-axis" aria-hidden="true">
                {series.map((_, index) => <span key={index}>{index + 1}</span>)}
              </div>
            </div>
            <figcaption>Recent saved estimates, oldest to newest</figcaption>
          </figure>
        ) : (
          <Typography color="text.secondary" className="chart-empty" role="status">{chartMessage}</Typography>
        )}
      </Paper>
    </>
  )
}

const resultSummaryFields = ['learners', 'mean_prelearn_pct', 'mean_delayed_pct', 'mean_gain_pp'] as const
const resultConfigFields = ['seed', 'training_episodes', 'practice_budget', 'assessment_delay_hours'] as const
const learnerResultFields = ['learner_seed', 'prelearn_pct', 'delayed_pct', 'gain_pp'] as const
const dktEpochFields = ['epoch', 'training_log_loss', 'validation_log_loss'] as const
const dktFitFields = ['epochs_trained', 'max_epochs', 'selected_epoch'] as const
type LearnerResult = Record<(typeof learnerResultFields)[number], number> & { episode_return: number | null }
type DKTEpochLoss = Record<(typeof dktEpochFields)[number], number>
type DKTFit = Record<(typeof dktFitFields)[number], number> & { early_stopping: boolean, stopped_early: boolean, patience?: number | null }
const gainFormat = new Intl.NumberFormat(undefined, {
  signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2,
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function hasNumericFields<Key extends string>(value: unknown, keys: readonly Key[]): value is Record<Key, number> {
  return isRecord(value) && keys.every((key) => isFiniteNumber(value[key]))
}

function numericSeries(value: unknown): number[] {
  return Array.isArray(value) && value.every(isFiniteNumber) ? value : []
}

function evaluationRewards(learners: unknown): number[] {
  if (!Array.isArray(learners)) return []
  return numericSeries(learners.map((learner: unknown) => isRecord(learner) ? learner.episode_return : undefined))
}

type ConceptMastery = { after_prelearn: Record<string, number>, after_practice: Record<string, number> }

function isMasteryMap(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.entries(value).every(([id, estimate]) => (
    /^\d+$/.test(id) && isFiniteNumber(estimate) && estimate >= 0 && estimate <= 1
  ))
}

function readConceptMastery(value: unknown): ConceptMastery | null {
  if (!isRecord(value)) return null
  const { after_prelearn, after_practice } = value
  if (!isMasteryMap(after_prelearn) || !isMasteryMap(after_practice)) return null
  const concepts = Object.keys(after_prelearn)
  return concepts.length > 0 && concepts.length === Object.keys(after_practice).length &&
    concepts.every((id) => Object.hasOwn(after_practice, id)) ? { after_prelearn, after_practice } : null
}

function policyConceptMastery(summary: unknown, learners: unknown) {
  const average = isRecord(summary) ? readConceptMastery(summary.estimated_mastery_by_concept) : null
  const byLearner = new Map<number, ConceptMastery>()
  if (Array.isArray(learners)) {
    for (const learner of learners) {
      if (!isRecord(learner) || !isFiniteNumber(learner.learner_seed)) continue
      const mastery = readConceptMastery(learner.estimated_mastery_by_concept)
      if (mastery) byLearner.set(learner.learner_seed, mastery)
    }
  }
  return { average, byLearner }
}

type PracticeDifficulty = { difficulty_tier: number, count: number, percentage: number | null }
type PracticeDifficultyGroup = { label: string, breakdown: PracticeDifficulty[] }
const rewardLabels = {
  'mastery-change': 'Mastery change',
  'terminal-assessment': 'Terminal assessment gain',
} as const
type PolicyReward = keyof typeof rewardLabels
type RewardSelection = PolicyReward | 'compare-both'
const policyRewards = Object.keys(rewardLabels) as PolicyReward[]

function describeDktLayers(gruLayers: number | null | undefined, widths: number[] | null | undefined) {
  const recurrent = gruLayers && `${gruLayers} GRU ${gruLayers === 1 ? 'layer' : 'layers'}`
  const dense = widths && (widths.length ? `DKT ReLU layers ${widths.join(' → ')}` : '0 added DKT layers')
  return [recurrent, dense].filter(Boolean).join(' · ')
}

function policyDisplayName(algorithm: unknown, architecture: unknown) {
  if (algorithm === 'ppo') return 'PPO'
  const name = algorithm === 'double-dqn' ? 'Double DQN' : 'DQN'
  return architecture === 'dueling' ? `Dueling ${name}` : name
}

function practiceDifficulty(value: unknown): PracticeDifficulty[] {
  return Array.isArray(value) && value.every((row: unknown): row is PracticeDifficulty => (
    hasNumericFields(row, ['difficulty_tier', 'count']) &&
    Number.isSafeInteger(row.difficulty_tier) &&
    Number.isSafeInteger(row.count) && row.count >= 0 &&
    'percentage' in row && (row.percentage === null || (isFiniteNumber(row.percentage) && row.percentage >= 0 && row.percentage <= 100))
  )) ? value : []
}

function parseExperimentReport(raw: string, filename: string) {
  const value: unknown = JSON.parse(raw)
  if (!isRecord(value)) throw new Error('Expected an experiment report.')

  const { config, uniform } = value
  const policy = value.policy ?? value.dqn
  const advantage = value.policy_minus_uniform_gain_pp ?? value.dqn_minus_uniform_gain_pp
  if (!hasNumericFields(config, resultConfigFields) || !isRecord(uniform) || !isRecord(policy) ||
      !hasNumericFields(uniform.summary, resultSummaryFields) || !hasNumericFields(policy.summary, resultSummaryFields) ||
      !isFiniteNumber(advantage)) {
    throw new Error('Expected a report from trainer.py.')
  }

  const bounds = value.paired_gain_bootstrap_95pct_interval_pp
  const interval = Array.isArray(bounds) && bounds.length === 2 && bounds.every(isFiniteNumber) ? bounds : null
  const rewardMode: PolicyReward = 'reward_mode' in config && config.reward_mode === 'terminal-assessment'
    ? 'terminal-assessment' : 'mastery-change'
  const policyName = policyDisplayName('algorithm' in config ? config.algorithm : null, 'architecture' in config ? config.architecture : null)
  const archivePath = isRecord(value.archive) && typeof value.archive.path === 'string' ? value.archive.path : null
  const beliefEstimator = 'belief_estimator' in config && typeof config.belief_estimator === 'string' ? config.belief_estimator : null
  const conceptCount = 'concept_order' in config && Array.isArray(config.concept_order) ? config.concept_order.length : null
  const storedConceptNames = 'concept_names' in config && isRecord(config.concept_names) ? config.concept_names : {}
  const ktLogLoss = hasNumericFields(value.knowledge_tracer, ['next_answer_log_loss']) ? value.knowledge_tracer.next_answer_log_loss : null
  const layers = 'dkt_hidden_layers' in config ? config.dkt_hidden_layers : null
  const dktHiddenLayers = Array.isArray(layers) && layers.every((width) => Number.isSafeInteger(width) && width > 0) ? layers : null
  const gruLayers = 'dkt_gru_layers' in config && (config.dkt_gru_layers === 1 || config.dkt_gru_layers === 2)
    ? config.dkt_gru_layers : null
  const dktArchitecture = describeDktLayers(gruLayers, dktHiddenLayers)
  const epochs = isRecord(value.knowledge_tracer) ? value.knowledge_tracer.epoch_log_loss : undefined
  const fit = isRecord(value.knowledge_tracer) ? value.knowledge_tracer.fit : undefined
  const ktFit: DKTFit | undefined = hasNumericFields(fit, dktFitFields) &&
    'early_stopping' in fit && typeof fit.early_stopping === 'boolean' &&
    'stopped_early' in fit && typeof fit.stopped_early === 'boolean'
    ? { ...fit, early_stopping: fit.early_stopping, stopped_early: fit.stopped_early,
      patience: 'patience' in fit && isFiniteNumber(fit.patience) ? fit.patience : null } : undefined
  const ktEpochLoss = Array.isArray(epochs)
    ? epochs.filter((entry: unknown): entry is DKTEpochLoss => hasNumericFields(entry, dktEpochFields)) : []
  const rewards = {
    training: isRecord(value.training) ? numericSeries(value.training.episode_returns) : [],
    uniform: evaluationRewards(uniform.learners),
    policy: evaluationRewards(policy.learners),
  }
  const difficulty = {
    uniform: practiceDifficulty('practice_difficulty' in uniform.summary ? uniform.summary.practice_difficulty : null),
    policy: practiceDifficulty('practice_difficulty' in policy.summary ? policy.summary.practice_difficulty : null),
  }
  const mastery = {
    uniform: policyConceptMastery(uniform.summary, uniform.learners),
    policy: policyConceptMastery(policy.summary, policy.learners),
  }
  const learnerResults: LearnerResult[] = Array.isArray(policy.learners)
    ? policy.learners.filter((row: unknown) => hasNumericFields(row, learnerResultFields)).map((row) => ({
      ...row, episode_return: 'episode_return' in row && isFiniteNumber(row.episode_return) ? row.episode_return : null,
    }))
    : []
  return { config, uniform: uniform.summary, policy: policy.summary, policyName, advantage, interval, filename, raw,
    rewardMode, rewards, difficulty, mastery, storedConceptNames, archivePath, learnerResults, beliefEstimator, conceptCount,
    ktLogLoss, ktEpochLoss, ktFit, dktArchitecture }
}

type ExperimentReport = ReturnType<typeof parseExperimentReport>

type PlotUnit = 'pp' | '%' | 'log loss'
type PlotLine = { label: string, points: (number | null)[], color: string, dashed?: boolean, opacity?: number }

function plotBounds(lines: PlotLine[], { includeZero = true, minPadding = 1 } = {}) {
  let lowest = includeZero ? 0 : Infinity
  let highest = includeZero ? 0 : -Infinity
  for (const line of lines) {
    for (const point of line.points) {
      if (point === null) continue
      lowest = Math.min(lowest, point)
      highest = Math.max(highest, point)
    }
  }
  if (!Number.isFinite(lowest)) return { lowerBound: -minPadding, upperBound: minPadding }
  const padding = Math.max(minPadding, (highest - lowest) * 0.08)
  return { lowerBound: lowest - padding, upperBound: highest + padding }
}

function formatPlotValue(value: number | null, unit: PlotUnit) {
  if (value === null) return 'N/A'
  if (unit === '%') return `${value.toFixed(2)}%`
  if (unit === 'log loss') return value.toFixed(4)
  return `${gainFormat.format(value)} pp`
}

function ConceptMasteryCells({ mastery, id }: { mastery: ConceptMastery | null, id: string }) {
  const before = mastery?.after_prelearn[id]
  const after = mastery?.after_practice[id]
  const change = before !== undefined && after !== undefined ? (after - before) * 100 : null
  return <><td>{masteryPercent(before)}</td><td>{masteryPercent(after)}</td><td>{formatPlotValue(change, 'pp')}</td></>
}

function ConceptMasteryCard({ policy, uniform, policyName, names, description, spaced, children }: {
  policy: ConceptMastery | null, uniform: ConceptMastery | null, policyName: string, names: Record<string, unknown>,
  description: string, spaced?: boolean, children?: ReactNode,
}) {
  const ids = [...new Set([...Object.keys(policy?.after_prelearn ?? {}), ...Object.keys(uniform?.after_prelearn ?? {})])]
    .sort((a, b) => Number(a) - Number(b))
  if (!ids.length) return null

  return (
    <Paper component="section" variant="outlined" className="comparison-key" sx={{ minWidth: 0, mt: spaced ? 2 : undefined }}>
      <Typography component="h2" variant="h6">Estimated mastery by concept</Typography>
      <Typography variant="body2" color="text.secondary">{description} Change is in percentage points.</Typography>
      {children}
      <div className="experiment-table-scroll">
        <table className="comparison-values concept-mastery-table" aria-label="Estimated mastery by concept">
          <thead>
            <tr><th scope="col" rowSpan={2}>Concept</th>
              <th scope="colgroup" colSpan={3}>{policyName}</th><th scope="colgroup" colSpan={3}>Uniform</th></tr>
            <tr>
              {['trained', 'uniform'].map((group) => (
                <MasteryColumnHeaders key={group} />
              ))}
            </tr>
          </thead>
          <tbody>
            {ids.map((id) => (
              <tr key={id}>
                <th scope="row">{curriculumConceptName({ concept_id: Number(id), name: typeof names[id] === 'string' ? names[id] : `Concept ${id}` })}</th>
                <ConceptMasteryCells mastery={policy} id={id} />
                <ConceptMasteryCells mastery={uniform} id={id} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Paper>
  )
}

function MasteryColumnHeaders() {
  return <><th scope="col">After prelearn</th><th scope="col">After practice</th><th scope="col">Change</th></>
}

function ReportConceptMastery({ reports, spaced }: { reports: { report: ExperimentReport, label: string }[], spaced?: boolean }) {
  const [run, setRun] = useState('')
  const [learner, setLearner] = useState('average')
  const choices = reports.filter(({ report }) => report.mastery.policy.average || report.mastery.uniform.average)
  const selected = choices.find(({ label }) => label === run) ?? choices[0]
  if (!selected) return null

  const { report } = selected
  const seeds = [...new Set([...report.mastery.policy.byLearner.keys(), ...report.mastery.uniform.byLearner.keys()])].sort((a, b) => a - b)
  const seed = seeds.find((candidate) => String(candidate) === learner)
  const policy = seed === undefined ? report.mastery.policy.average : report.mastery.policy.byLearner.get(seed) ?? null
  const uniform = seed === undefined ? report.mastery.uniform.average : report.mastery.uniform.byLearner.get(seed) ?? null

  return (
    <ConceptMasteryCard policy={policy} uniform={uniform} policyName={report.policyName} names={report.storedConceptNames} spaced={spaced}
      description={seed === undefined ? 'Average mastery estimates across held-out simulated learners.' : `Mastery estimates for simulated learner seed ${seed}.`}>
      {(choices.length > 1 || seeds.length > 0) && <div className="simulator-fields concept-mastery-controls">
        {choices.length > 1 && <TextField select size="small" label="Mastery report" value={selected.label} onChange={(event) => setRun(event.target.value)}>
          {choices.map(({ label }) => <MenuItem key={label} value={label}>{label}</MenuItem>)}
        </TextField>}
        {seeds.length > 0 && <TextField select size="small" label="Evaluation learner" value={seed === undefined ? 'average' : String(seed)}
          onChange={(event) => setLearner(event.target.value)}>
          <MenuItem value="average">Cohort average</MenuItem>
          {seeds.map((id) => <MenuItem key={id} value={String(id)}>Learner {id}</MenuItem>)}
        </TextField>}
      </div>}
    </ConceptMasteryCard>
  )
}

function practiceDifficultyGroups(report: ExperimentReport, runLabel?: string): PracticeDifficultyGroup[] {
  const prefix = runLabel ? `${runLabel} · ` : ''
  return [
    { label: prefix + report.policyName, breakdown: report.difficulty.policy },
    { label: prefix + 'Uniform', breakdown: report.difficulty.uniform },
  ]
}

function difficultyColor(tier: number) {
  return ['#aee3b0', '#8fc7ff', '#ffbf75'][tier - 1] ?? `hsl(${tier * 137.5 % 360} 75% 70%)`
}

function PracticeDifficultyCard({ groups, description = 'Share of questions asked during evaluation practice.', spaced = false }: {
  groups: PracticeDifficultyGroup[], description?: string, spaced?: boolean,
}) {
  const rows = groups.filter(({ breakdown }) => breakdown.length).map(({ label, breakdown }) => ({
    label,
    total: breakdown.reduce((sum, entry) => sum + entry.count, 0),
    byTier: new Map(breakdown.map((entry) => [entry.difficulty_tier, entry])),
  }))
  if (!rows.length) return null
  const tiers = [...new Set(rows.flatMap(({ byTier }) => [...byTier.keys()]))].sort((a, b) => a - b)

  return (
    <Paper component="section" variant="outlined" className="comparison-key practice-difficulty-card" sx={{ mt: spaced ? 2 : undefined }}>
      <Typography component="h2" variant="h6">Practice questions by difficulty</Typography>
      <Typography color="text.secondary" variant="body2">{description}</Typography>
      <div className="practice-difficulty-bars" aria-hidden="true">
        {rows.map(({ label, byTier }) => (
          <div key={label}>
            <Typography variant="body2">{label}</Typography>
            <div className="practice-difficulty-bar">
              {tiers.map((tier) => (
                <span key={tier} style={{ width: `${byTier.get(tier)?.percentage ?? 0}%`, backgroundColor: difficultyColor(tier) }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="practice-difficulty-table">
        <table className="comparison-values" aria-label="Practice questions by difficulty">
          <thead><tr><th scope="col">Policy</th><th scope="col">Total questions</th>
            {tiers.map((tier) => (
              <th scope="col" key={tier}><span aria-hidden="true" className="practice-difficulty-key" style={{ backgroundColor: difficultyColor(tier) }} />
                <QuestionDifficultyLabel tier={tier} /></th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map(({ label, total, byTier }) => (
              <tr key={label}><th scope="row">{label}</th><td>{total.toLocaleString()}</td>
                {tiers.map((tier) => {
                  const entry = byTier.get(tier)
                  return <td key={tier}>{total ? formatPlotValue(entry?.percentage ?? 0, '%') : 'N/A'}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Paper>
  )
}

function rollingReward(values: number[], windowSize: number) {
  let total = 0
  return values.map((value, index) => {
    total += value
    if (index >= windowSize) total -= values[index - windowSize]
    return 100 * total / Math.min(index + 1, windowSize)
  })
}

function LinePlot({ title, xLabel, lines, lowerBound, upperBound, emptyMessage, unit = 'pp',
  categoryLabels, legendLines = lines, heading = 'h3', children }: {
  title: string
  xLabel: string
  lines: PlotLine[]
  lowerBound: number
  upperBound: number
  emptyMessage: string
  unit?: PlotUnit
  categoryLabels?: string[]
  legendLines?: PlotLine[]
  heading?: 'h2' | 'h3'
  children?: ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const count = categoryLabels?.length ?? lines.reduce((largest, line) => Math.max(largest, line.points.length), 0)
  const hasPoints = lines.some(({ points }) => points.some((point) => point !== null))
  const unitsLabel = unit === '%' ? ', in percent' : unit === 'pp' ? ', in percentage points' : ''

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return

    const draw = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (width < 100 || height === 0) return
      const scale = window.devicePixelRatio || 1
      element.width = Math.round(width * scale)
      element.height = Math.round(height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      const left = 47
      const right = width - 17
      const top = 12
      const bottom = height - 41
      const x = (index: number) => left + (right - left) * (count === 1 ? 0.5 : index / (count - 1))
      const y = (value: number) => bottom - (bottom - top) * (value - lowerBound) / (upperBound - lowerBound)
      context.font = '11px system-ui'
      context.fillStyle = '#adb5b1'
      context.textBaseline = 'middle'
      context.textAlign = 'right'
      for (let tick = 0; tick <= 4; tick += 1) {
        const value = lowerBound + tick * (upperBound - lowerBound) / 4
        context.strokeStyle = '#363938'
        context.beginPath()
        context.moveTo(left, y(value))
        context.lineTo(right, y(value))
        context.stroke()
        const label = unit === '%' ? `${value.toFixed(0)}%` : value.toFixed(unit === 'log loss' ? 3 : 1)
        context.fillText(label, left - 7, y(value))
      }
      if (lowerBound < 0 && upperBound > 0) {
        context.strokeStyle = '#69736e'
        context.setLineDash([3, 4])
        context.beginPath()
        context.moveTo(left, y(0))
        context.lineTo(right, y(0))
        context.stroke()
        context.setLineDash([])
      }

      context.textAlign = 'center'
      const lastIndex = count - 1
      const ticks = categoryLabels && count <= Math.floor((right - left) / 24)
        ? categoryLabels.keys() : new Set([0, Math.round(lastIndex / 3), Math.round(2 * lastIndex / 3), lastIndex])
      for (const index of ticks) context.fillText(categoryLabels?.[index] ?? String(index + 1), x(index), bottom + 12)
      context.fillText(xLabel, (left + right) / 2, height - 9)

      for (const line of lines) {
        context.strokeStyle = line.color
        context.fillStyle = line.color
        context.lineWidth = 2
        context.globalAlpha = line.opacity ?? 1
        context.setLineDash(line.dashed ? [6, 4] : [])
        context.beginPath()
        line.points.forEach((point, index) => {
          if (point === null) return
          if (index === 0 || line.points[index - 1] === null) context.moveTo(x(index), y(point))
          else context.lineTo(x(index), y(point))
        })
        context.stroke()
        line.points.forEach((point, index) => {
          if (point === null || (!categoryLabels && index !== line.points.length - 1)) return
          context.beginPath()
          context.arc(x(index), y(point), 2.8, 0, Math.PI * 2)
          context.fill()
        })
      }
      context.globalAlpha = 1
    }

    const observer = new ResizeObserver(draw)
    observer.observe(element)
    draw()
    return () => observer.disconnect()
  }, [categoryLabels, count, hasPoints, lines, lowerBound, unit, upperBound, xLabel])

  return (
    <div className="reward-plot">
      <Typography component={heading} variant={heading === 'h2' ? 'h6' : 'subtitle2'}>{title}</Typography>
      {hasPoints ? (
        <figure>
          <canvas ref={canvas} role="img" aria-label={`${title} by ${xLabel.toLowerCase()}${unitsLabel}`} />
          <figcaption className="reward-legend" aria-label="Chart legend">
            {legendLines.map((line) => (
              <span key={line.label}>
                <i aria-hidden="true" style={{ borderColor: line.color, borderTopStyle: line.dashed ? 'dashed' : 'solid' }} />
                {line.label} {!categoryLabels && <strong>{formatPlotValue(line.points.at(-1) ?? null, unit)}</strong>}
              </span>
            ))}
          </figcaption>
        </figure>
      ) : <Typography color="text.secondary" variant="body2">{emptyMessage}</Typography>}
      {children}
    </div>
  )
}

function DKTTrainingLoss({ series, fit }: {
  series: { label?: string, color: string, history: DKTEpochLoss[] }[], fit?: DKTFit | null,
}) {
  const histories = series.filter(({ history }) => history.length > 0)
  const epochs = [...new Set(histories.flatMap(({ history }) => history.map(({ epoch }) => epoch)))].sort((a, b) => a - b)
  if (!epochs.length) return null
  const lines = histories.flatMap(({ label, color, history }) => {
    const byEpoch = new Map(history.map((row) => [row.epoch, row]))
    const prefix = label ? `${label} · ` : ''
    return [
      { label: prefix + 'Training', color, points: epochs.map((epoch) => byEpoch.get(epoch)?.training_log_loss ?? null) },
      { label: prefix + 'Validation', color: label ? color : '#9fc6ff', dashed: true,
        points: epochs.map((epoch) => byEpoch.get(epoch)?.validation_log_loss ?? null) },
    ]
  })
  const bounds = plotBounds(lines, { includeZero: false, minPadding: 0.002 })

  return (
    <LinePlot title="DKT training log loss" xLabel="Epoch" heading="h2" unit="log loss" categoryLabels={epochs.map(String)}
      lines={lines} lowerBound={Math.max(0, bounds.lowerBound)} upperBound={bounds.upperBound} emptyMessage="No DKT training history.">
      <Typography color="text.secondary" variant="body2">Lower is better. Validation uses held-out learner histories.</Typography>
      {fit && <Typography color="text.secondary" variant="body2">
        {fit.stopped_early ? 'Stopped early' : fit.early_stopping ? 'Early stopping enabled' : 'Early stopping off'}
        {` · ${fit.epochs_trained} of ${fit.max_epochs} epochs · Using epoch ${fit.selected_epoch} weights`}
        {fit.patience && ` · Patience ${fit.patience} ${fit.patience === 1 ? 'epoch' : 'epochs'}`}
      </Typography>}
      {histories.length === 1 && (
        <table className="comparison-values" aria-label="DKT training and validation log loss by epoch">
          <thead><tr><th scope="col">Epoch</th><th scope="col">Training</th><th scope="col">Validation</th></tr></thead>
          <tbody>
            {epochs.map((epoch, index) => (
              <tr key={epoch}><th scope="row">{epoch}</th><td>{formatPlotValue(lines[0].points[index], 'log loss')}</td>
                <td>{formatPlotValue(lines[1].points[index], 'log loss')}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </LinePlot>
  )
}

function RewardTrends({ report }: { report: ExperimentReport }) {
  const [windowInput, setWindowInput] = useState('20')
  const requestedWindow = Number(windowInput)
  const validWindow = Number.isSafeInteger(requestedWindow) && requestedWindow > 0
  const windowSize = validWindow ? requestedWindow : 20
  const training = [
    { label: report.policyName, points: rollingReward(report.rewards.training, windowSize), color: '#aee3b0' },
  ].filter((line) => line.points.length > 0)
  const evaluation = [
    { label: 'Uniform', points: rollingReward(report.rewards.uniform, windowSize), color: '#bac3d7', dashed: true },
    { label: report.policyName, points: rollingReward(report.rewards.policy, windowSize), color: '#aee3b0' },
  ].filter((line) => line.points.length > 0)
  const bounds = plotBounds([...training, ...evaluation])

  return (
    <Paper component="section" variant="outlined" className="chart-panel reward-trends" aria-labelledby="reward-heading">
      <div className="chart-header reward-header">
        <div>
          <Typography id="reward-heading" component="h2" variant="h6">Reward trends</Typography>
          <Typography variant="body2" color="text.secondary">
            {report.rewardMode === 'terminal-assessment'
              ? 'Episode reward is delayed assessment gain over prelearn. Training and evaluation use separate assessment questions.'
              : 'Episode reward is the total change in estimated mastery during practice.'}
            {' '}The trailing average uses a window of {windowSize} and is shown in percentage points.
            Evaluation uses the final policy on held-out learners in report order.
          </Typography>
        </div>
        <TextField
          size="small"
          label="Rolling window"
          type="number"
          value={windowInput}
          error={windowInput !== '' && !validWindow}
          helperText={windowInput !== '' && !validWindow ? 'Enter a positive whole number' : 'Episodes'}
          slotProps={{ htmlInput: { min: 1, step: 1 } }}
          onChange={(event) => setWindowInput(event.target.value)}
        />
      </div>
      <div className="reward-plots">
        <LinePlot title="Training reward" xLabel="Training episode" lines={training} {...bounds}
          emptyMessage="This report has no training rewards." />
        <LinePlot title="Evaluation reward" xLabel="Held-out learner" lines={evaluation} {...bounds}
          emptyMessage="Run the updated trainer to record evaluation rewards." />
      </div>
    </Paper>
  )
}

type ArchivedReport = { path: string, modified_at: string }
const maxComparisonReports = 5

function reportFilename(path: string) {
  return path.split('/').at(-1) ?? path
}

async function readArchivedReport(path: string, signal?: AbortSignal) {
  const response = await fetch('/api/simulator/runs/report?' + new URLSearchParams({ path }), { signal })
  if (!response.ok) throw await readApiError(response, 'Could not open this report.')
  return parseExperimentReport(await response.text(), reportFilename(path))
}

function SavedReportDialog({ initialSelection, loading, error, onSelect, onBrowse, onClose }: {
  initialSelection?: string[]
  loading: boolean
  error: string | null
  onSelect: (paths: string[]) => void
  onBrowse: () => void
  onClose: () => void
}) {
  const multiple = initialSelection !== undefined
  const [selection, setSelection] = useState(initialSelection ?? [])
  const [reports, setReports] = useState<ArchivedReport[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  useEffect(() => {
    const request = new AbortController()
    requestSimulator<{ reports: ArchivedReport[] }>('/runs', undefined, request.signal)
      .then(({ reports }) => {
        if (!request.signal.aborted) {
          setReports(reports)
          const available = new Set(reports.map(({ path }) => path))
          setSelection((current) => current.filter((path) => available.has(path)))
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setListError('Could not load reports from runs/.')
      })
    return () => request.abort()
  }, [])

  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby="open-report-title" onClose={() => { if (!loading) onClose() }}>
      <DialogTitle id="open-report-title">{multiple ? 'Select reports to compare' : 'Open JSON report'}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Saved reports in <code>runs/</code></Typography>
        {(error || listError) && <Alert severity="error">{error ?? listError}</Alert>}
        {reports === null && !listError && (
          <Typography variant="body2" color="text.secondary" role="status">Loading saved reports…</Typography>
        )}
        {reports?.length === 0 && <Typography color="text.secondary">No saved reports yet.</Typography>}
        {reports && reports.length > 0 && (
          <List component="div" disablePadding aria-label="Saved run reports">
            {reports.map(({ path, modified_at }, index) => {
              const filename = reportFilename(path)
              const folder = 'runs/' + path.slice(0, -filename.length)
              const selected = selection.includes(path)
              return (
                <ListItemButton key={path} disabled={loading || (multiple && !selected && selection.length >= maxComparisonReports)}
                  divider={index < reports.length - 1} selected={selected} aria-pressed={multiple ? selected : undefined}
                  onClick={() => {
                    if (!multiple) onSelect([path])
                    else setSelection((current) => current.includes(path) ? current.filter((item) => item !== path) : [...current, path])
                  }}>
                  {multiple && <ListItemIcon>{selected ? <CheckBoxRounded color="primary" /> : <CheckBoxOutlineBlankRounded />}</ListItemIcon>}
                  <ListItemText
                    primary={filename}
                    secondary={folder + ' · ' + simulatorDateFormat.format(new Date(modified_at))}
                    slotProps={{ primary: { variant: 'body2', sx: { overflowWrap: 'anywhere' } } }}
                  />
                </ListItemButton>
              )
            })}
          </List>
        )}
      </DialogContent>
      <DialogActions className="report-dialog-actions">
        {multiple && <Typography variant="body2" color="text.secondary" sx={{ mr: 'auto' }} role="status">{selection.length} of {maxComparisonReports} selected</Typography>}
        <Button disabled={loading} onClick={onClose}>Cancel</Button>
        <Button disabled={loading} variant="outlined" onClick={onBrowse}>Browse local files</Button>
        {multiple && <Button variant="contained" disabled={loading || !reports || selection.length === 0}
          onClick={() => onSelect(selection)}>{loading ? 'Opening…' : 'Compare selected'}</Button>}
      </DialogActions>
    </Dialog>
  )
}

function ExperimentResults({ report, onLoad }: {
  report: ExperimentReport | null
  onLoad: (report: ExperimentReport) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [experimentsOpen, setExperimentsOpen] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const policyName = report?.policyName ?? 'DQN'

  function showReportPicker() {
    setArchiveError(null)
    setArchiveOpen(true)
  }

  async function openArchivedReport(path: string) {
    setLoading(true)
    setError(false)
    setArchiveError(null)
    try {
      onLoad(await readArchivedReport(path))
      setArchiveOpen(false)
    } catch (failure) {
      setArchiveError(failure instanceof Error ? failure.message : 'Could not open this report.')
    } finally {
      setLoading(false)
    }
  }

  async function openReport(file: File) {
    setLoading(true)
    setError(false)
    try {
      onLoad(parseExperimentReport(await file.text(), file.name))
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <Typography component="h1" variant="h3">Reports</Typography>
          <Typography color="text.secondary">
            {report ? `Compare ${policyName} with uniform question selection on held-out simulated learners.` : 'Open a simulator run or a saved batch experiment.'}
          </Typography>
        </div>
        <div className="practice-heading-actions">
          <Button variant="outlined" onClick={() => setExperimentsOpen(true)}>Open experiment report</Button>
          <Button variant={report ? 'outlined' : 'contained'} startIcon={<FileOpenOutlined />}
            disabled={loading} onClick={showReportPicker}>
            {loading ? 'Opening…' : 'Open JSON report'}
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Experiment JSON file"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void openReport(file)
          }}
        />
      </div>
      {experimentsOpen && <ExperimentPicker onClose={() => setExperimentsOpen(false)}
        onSelect={(id) => window.location.assign(experimentReportLink(id))} />}
      {archiveOpen && <SavedReportDialog loading={loading} error={archiveError}
        onSelect={([path]) => { void openArchivedReport(path) }}
        onClose={() => setArchiveOpen(false)} onBrowse={() => {
          setArchiveOpen(false)
          fileInput.current?.click()
        }} />}
      {error && <Alert severity="error" className="sample-alert">Choose a valid JSON report generated by trainer.py.</Alert>}
      {report ? (
        <>
          <Typography variant="body2" color="text.secondary" className="experiment-file" role="status">
            {report.filename} · Training seed {report.config.seed} · {rewardLabels[report.rewardMode]} reward
            {report.beliefEstimator && ` · ${report.beliefEstimator}`}
            {report.dktArchitecture && ` · ${report.dktArchitecture}`}
            {report.conceptCount !== null && ` · ${report.conceptCount} ${report.conceptCount === 1 ? 'concept' : 'concepts'}`}
            {report.ktLogLoss !== null && ` · DKT next-answer log loss ${report.ktLogLoss.toFixed(4)}`}
          </Typography>
          <div className="metric-summary">
            <Paper variant="outlined" className="metric-stat">
              <Typography variant="body2" color="text.secondary">{policyName} mean gain</Typography>
              <strong>{gainFormat.format(report.policy.mean_gain_pp)} pp</strong>
            </Paper>
            <Paper variant="outlined" className="metric-stat">
              <Typography variant="body2" color="text.secondary">Uniform mean gain</Typography>
              <strong>{gainFormat.format(report.uniform.mean_gain_pp)} pp</strong>
            </Paper>
            <Paper variant="outlined" className="metric-stat">
              <Typography variant="body2" color="text.secondary">{policyName} minus uniform</Typography>
              <strong>{gainFormat.format(report.advantage)} pp</strong>
              {report.interval && (
                <Typography variant="body2" color="text.secondary">
                  95% interval {report.interval.map((bound) => gainFormat.format(bound)).join(' to ')} pp
                </Typography>
              )}
            </Paper>
            <Paper variant="outlined" className="metric-stat">
              <Typography variant="body2" color="text.secondary">Held-out learners</Typography>
              <strong>{report.policy.learners}</strong>
            </Paper>
          </div>
          <Paper component="section" variant="outlined" className="chart-panel" aria-labelledby="assessment-heading">
            <Typography id="assessment-heading" component="h2" variant="h6">Assessment accuracy</Typography>
            <Typography variant="body2" color="text.secondary">
              Both policies start with the same prelearn assessment. The uniform baseline stays the same across runs that reuse the evaluation settings.
            </Typography>
            <div className="assessment-comparison">
              {([[policyName, report.policy], ['Uniform baseline', report.uniform]] as const).map(([policy, summary]) => (
                <div key={policy}>
                  <Typography component="h3" variant="subtitle2">{policy}</Typography>
                  {([['Prelearn', summary.mean_prelearn_pct], ['Delayed', summary.mean_delayed_pct]] as const).map(([label, score]) => (
                    <div className="assessment-score" key={label}>
                      <span>{label}</span>
                      <span className="assessment-track" aria-hidden="true">
                        <span className={label === 'Delayed' ? 'delayed' : ''} style={{ width: `${Math.min(100, Math.max(0, score))}%` }} />
                      </span>
                      <strong>{score.toFixed(2)}%</strong>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <Typography className="experiment-setup" variant="body2" color="text.secondary">
              {report.config.training_episodes} {policyName} training episodes
              {'eval_seed' in report.config && isFiniteNumber(report.config.eval_seed) && ` · Evaluation seed ${report.config.eval_seed}`}
              {' · Up to '}{report.config.practice_budget} practice questions per learner · {report.config.assessment_delay_hours} simulated hours before the delayed assessment
            </Typography>
          </Paper>
          <RewardTrends report={report} />
          <PracticeDifficultyCard groups={practiceDifficultyGroups(report)} spaced />
          <ReportConceptMastery reports={[{ report, label: report.filename }]} spaced />
          {report.ktEpochLoss.length > 0 && (
            <div className="dkt-training-history">
              <DKTTrainingLoss series={[{ color: '#aee3b0', history: report.ktEpochLoss }]} fit={report.ktFit} />
            </div>
          )}
          <Paper component="details" variant="outlined" className="experiment-raw">
            <summary>Full JSON report</summary>
            <pre>{report.raw}</pre>
          </Paper>
        </>
      ) : (
        <Paper variant="outlined" className="question-state">
          <FileOpenOutlined color="primary" fontSize="large" aria-hidden="true" />
          <Typography component="h2" variant="h5">Open a training report</Typography>
          <Typography color="text.secondary">Choose a saved run or browse for a JSON report on your computer.</Typography>
        </Paper>
      )}
    </>
  )
}

type ComparisonRun = { path?: string, report: ExperimentReport }
type ComparisonLearner = { seed: number, color: string }
type ComparisonMetric = {
  title: string
  unit: PlotUnit
  learnerField: 'episode_return' | 'gain_pp' | 'prelearn_pct' | 'delayed_pct'
  summaryField?: 'mean_gain_pp' | 'mean_prelearn_pct' | 'mean_delayed_pct'
}

const comparisonMetrics: ComparisonMetric[] = [
  { title: 'Mean evaluation reward', unit: 'pp', learnerField: 'episode_return' },
  { title: 'Mean gain', unit: 'pp', learnerField: 'gain_pp', summaryField: 'mean_gain_pp' },
  { title: 'Delayed assessment accuracy', unit: '%', learnerField: 'delayed_pct', summaryField: 'mean_delayed_pct' },
  { title: 'Prelearn assessment accuracy', unit: '%', learnerField: 'prelearn_pct', summaryField: 'mean_prelearn_pct' },
]
const runColors = ['#aee3b0', '#8fc7ff', '#ffbf75', '#d6acff', '#ff96ad']
const comparisonRewardWindow = 20

function meanEvaluationReward(values: number[]) {
  return values.length ? 100 * values.reduce((sum, value) => sum + value, 0) / values.length : null
}

function ComparisonMetricCard({ metric, runs, runLabels, rowsByRun, learners, focusedSeed }: {
  metric: ComparisonMetric
  runs: ComparisonRun[]
  runLabels: string[]
  rowsByRun: Map<number, LearnerResult>[]
  learners: ComparisonLearner[]
  focusedSeed: number | null
}) {
  const summary = metric.summaryField
  const learnerLines = learners.map(({ seed, color }) => ({
    label: `Learner ${seed}`, color, opacity: focusedSeed === null ? 0.35 : 1,
    points: rowsByRun.map((rows) => {
      const value = rows.get(seed)?.[metric.learnerField] ?? null
      return value !== null && metric.learnerField === 'episode_return' ? value * 100 : value
    }),
  }))
  const average = {
    label: 'Trained policy mean', color: '#f2f3ee',
    points: runs.map(({ report }) => summary ? report.policy[summary] : meanEvaluationReward(report.rewards.policy)),
  }
  const baseline = {
    label: 'Uniform baseline mean', color: '#a9b3c7', dashed: true,
    points: runs.map(({ report }) => summary ? report.uniform[summary] : meanEvaluationReward(report.rewards.uniform)),
  }
  const averages = [baseline, average].filter(({ points }) => points.some((point) => point !== null))
  const lines = focusedSeed === null ? [...learnerLines, ...averages] : [...averages, ...learnerLines]
  const bounds = metric.unit === '%' ? { lowerBound: 0, upperBound: 100 } : plotBounds(lines)
  const focusedLine = focusedSeed === null ? null : learnerLines[0]

  return (
    <LinePlot title={metric.title} xLabel="Run" heading="h2" categoryLabels={runLabels} unit={metric.unit}
      lines={lines} legendLines={focusedLine ? [...averages, focusedLine] : averages} {...bounds}
      emptyMessage="These reports have no data for this metric.">
      <table className="comparison-values" aria-label={metric.title + ' values by run'}>
        <thead><tr><th scope="col">Run</th><th scope="col">Trained</th><th scope="col">Uniform</th>
          {focusedLine && <th scope="col">Learner</th>}</tr></thead>
        <tbody>
          {runLabels.map((label, index) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{formatPlotValue(average.points[index], metric.unit)}</td>
              <td>{formatPlotValue(baseline.points[index], metric.unit)}</td>
              {focusedLine && <td>{formatPlotValue(focusedLine.points[index], metric.unit)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </LinePlot>
  )
}

function DKTValidationCard({ runs, runLabels }: { runs: ComparisonRun[], runLabels: string[] }) {
  const points = runs.map(({ report }) => report.ktLogLoss)
  if (points.every((point) => point === null)) return null
  const lines = [{ label: 'Held-out predictions', color: '#aee3b0', points }]

  return (
    <LinePlot title="DKT next-answer log loss" xLabel="Run" heading="h2" categoryLabels={runLabels} unit="log loss"
      lines={lines} {...plotBounds(lines, { includeZero: false, minPadding: 0.002 })} emptyMessage="No validation results.">
      <table className="comparison-values" aria-label="DKT next-answer log loss values by run">
        <thead><tr><th scope="col">Run</th><th scope="col">Log loss</th></tr></thead>
        <tbody>
          {runLabels.map((label, index) => (
            <tr key={label}><th scope="row">{label}</th><td>{formatPlotValue(points[index], 'log loss')}</td></tr>
          ))}
        </tbody>
      </table>
    </LinePlot>
  )
}

function ComparisonResults({ runs, onLoad, onOpenExperiment }: {
  runs: ComparisonRun[], onLoad: (runs: ComparisonRun[]) => void, onOpenExperiment: (id: string) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const pendingLoad = useRef<AbortController | null>(null)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [experimentsOpen, setExperimentsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [showLearners, setShowLearners] = useState(true)
  const [focusedSeed, setFocusedSeed] = useState<number | null>(null)

  const runLabels = runs.map((_, index) => `Run ${index + 1}`)
  const training = runs.map(({ report }, index) => ({
    label: runLabels[index], color: runColors[index], points: rollingReward(report.rewards.training, comparisonRewardWindow),
  }))
  const rowsByRun = runs.map(({ report }) => new Map(report.learnerResults.map((row) => [row.learner_seed, row])))
  const seeds = [...new Set(rowsByRun.flatMap((rows) => [...rows.keys()]))].sort((a, b) => a - b)
  const learners = seeds.map((seed, index) => ({ seed, color: `hsl(${(index * 137.508) % 360} 82% ${index % 2 ? 72 : 60}%)` }))
  const visibleLearners = showLearners ? learners.filter(({ seed }) => focusedSeed === null || seed === focusedSeed) : []

  useEffect(() => () => pendingLoad.current?.abort(), [])

  async function openReports(selected: string[] | File[]) {
    if (selected.length === 0) return
    setLocalError(null)
    setArchiveError(null)
    const fromArchive = typeof selected[0] === 'string'
    const setError = fromArchive ? setArchiveError : setLocalError
    if (selected.length > maxComparisonReports) {
      setError(`Select up to ${maxComparisonReports} reports at a time.`)
      return
    }

    pendingLoad.current?.abort()
    const request = new AbortController()
    pendingLoad.current = request
    setLoading(true)
    try {
      const next = await Promise.all(selected.map(async (item): Promise<ComparisonRun> => {
        try {
          if (typeof item === 'string') return { path: item, report: await readArchivedReport(item, request.signal) }
          return { report: parseExperimentReport(await item.text(), item.name) }
        } catch (error) {
          const filename = typeof item === 'string' ? reportFilename(item) : item.name
          const detail = error instanceof Error ? error.message : 'Could not read this report.'
          throw new Error(`${filename} — ${detail}`)
        }
      }))
      if (request.signal.aborted) return
      onLoad(next)
      setFocusedSeed(null)
      setArchiveOpen(false)
    } catch (error) {
      if (!request.signal.aborted) setError(error instanceof Error ? error.message : 'Could not open the selected reports.')
    } finally {
      if (!request.signal.aborted) setLoading(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <Typography component="h1" variant="h3">Comparison Results</Typography>
          <Typography color="text.secondary">Compare up to {maxComparisonReports} saved simulator reports.</Typography>
        </div>
        <div className="practice-heading-actions">
          <Button variant="outlined" onClick={() => setExperimentsOpen(true)}>Open experiment</Button>
          <Button variant={runs.length ? 'outlined' : 'contained'} startIcon={<FileOpenOutlined />}
            disabled={loading} onClick={() => { setArchiveError(null); setArchiveOpen(true) }}>
            {loading ? 'Opening…' : 'Select reports'}
          </Button>
        </div>
        <input ref={fileInput} type="file" multiple accept=".json,application/json" aria-label="Comparison JSON reports" hidden
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            void openReports(files)
          }} />
      </div>
      {experimentsOpen && <ExperimentPicker onClose={() => setExperimentsOpen(false)} onSelect={onOpenExperiment} />}
      {archiveOpen && <SavedReportDialog initialSelection={runs.flatMap(({ path }) => path ? [path] : [])}
        loading={loading} error={archiveError} onSelect={(paths) => { void openReports(paths) }}
        onClose={() => setArchiveOpen(false)} onBrowse={() => {
          setArchiveOpen(false)
          fileInput.current?.click()
        }} />}
      {localError && <Alert severity="error" className="sample-alert">{localError}</Alert>}
      {runs.length ? (
        <div className="comparison-results">
          <Paper component="section" variant="outlined" className="comparison-key" aria-labelledby="comparison-runs-heading">
            <Typography component="h2" variant="h6" id="comparison-runs-heading">Selected reports</Typography>
            <ul className="comparison-runs">
              {runs.map(({ report }, index) => (
                <li key={runLabels[index]}>
                  <Typography variant="subtitle2" className="comparison-run-title">
                    <i aria-hidden="true" style={{ backgroundColor: runColors[index] }} />{runLabels[index]} · {report.policyName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {report.config.training_episodes} episodes · {report.policy.learners} learners
                    {report.conceptCount !== null && ` · ${report.conceptCount} ${report.conceptCount === 1 ? 'concept' : 'concepts'}`}
                    {'eval_seed' in report.config && isFiniteNumber(report.config.eval_seed) && ` · Eval seed ${report.config.eval_seed}`}
                    {` · ${report.config.assessment_delay_hours} h delay`}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {rewardLabels[report.rewardMode]} reward{report.beliefEstimator && ` · ${report.beliefEstimator}`}
                    {report.dktArchitecture && ` · ${report.dktArchitecture}`}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" title={report.filename}>{report.filename}</Typography>
                </li>
              ))}
            </ul>
          </Paper>
          <LinePlot title="Training reward" xLabel="Training episode" heading="h2" lines={training} {...plotBounds(training)}
            emptyMessage="These reports have no training rewards.">
            {training.some(({ points }) => points.length > 0) && <Typography color="text.secondary" variant="body2">
              Trailing average over {comparisonRewardWindow} episodes using each run’s selected reward. Compare mean gain to measure performance on the delayed assessment.
            </Typography>}
          </LinePlot>
          <DKTTrainingLoss series={runs.map(({ report }, index) => ({
            label: runLabels[index], color: runColors[index], history: report.ktEpochLoss,
          }))} />
          <PracticeDifficultyCard groups={runs.flatMap(({ report }, index) => practiceDifficultyGroups(report, runLabels[index]))} />
          <ReportConceptMastery reports={runs.map(({ report }, index) => ({ report, label: runLabels[index] }))} />
          {learners.length > 0 && (
            <Paper component="section" variant="outlined" className="comparison-key" aria-labelledby="comparison-learner-heading">
              <div className="comparison-learner-heading">
                <Typography component="h2" variant="h6" id="comparison-learner-heading">Learner legend</Typography>
                <FormControlLabel control={<Switch checked={showLearners} onChange={(event) => setShowLearners(event.target.checked)} />}
                  label="Show learner lines" />
              </div>
              {showLearners && (
                <>
                  <Typography color="text.secondary" variant="body2">
                    Learner seeds match lines across runs. Select a learner to focus their results. Missing results appear as gaps.
                  </Typography>
                  <div className="comparison-learner-legend" role="group" aria-label="Focus a learner by seed">
                    {learners.map(({ seed, color }) => (
                      <Button key={seed} size="small" variant={focusedSeed === seed ? 'contained' : 'outlined'}
                        color="inherit" aria-pressed={focusedSeed === seed}
                        onClick={() => setFocusedSeed(focusedSeed === seed ? null : seed)}>
                        <i aria-hidden="true" style={{ backgroundColor: color }} />Learner {seed}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </Paper>
          )}
          <div className="comparison-metrics">
            <DKTValidationCard runs={runs} runLabels={runLabels} />
            {comparisonMetrics.map((metric) => (
              <ComparisonMetricCard key={metric.title} metric={metric} runs={runs} runLabels={runLabels}
                rowsByRun={rowsByRun} learners={visibleLearners} focusedSeed={showLearners ? focusedSeed : null} />
            ))}
          </div>
        </div>
      ) : (
        <Paper variant="outlined" className="question-state">
          <FileOpenOutlined color="primary" fontSize="large" aria-hidden="true" />
          <Typography component="h2" variant="h5">Select reports to compare</Typography>
          <Typography color="text.secondary">Choose from <code>runs/</code> or select JSON files from a folder on your computer.</Typography>
        </Paper>
      )}
    </>
  )
}

const simulationNumberInputs = [
  { name: 'episodes', label: 'Training episodes', min: 1, max: 5000 },
  { name: 'eval_learners', label: 'Evaluation learners', min: 1, max: 1000 },
  { name: 'practice_steps', label: 'Practice questions per learner', min: 1 },
  { name: 'delay_hours', label: 'Assessment delay (hours)', min: 0, step: 'any' },
  { name: 'seed', label: 'Training seed', min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
  { name: 'eval_seed', label: 'Evaluation seed', min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
] as const

type SimulationRunResponse = { completed_at: string, report: unknown }
type SimulationRun = { completedAt: string, report: ExperimentReport }
type DecayProjection = { half_life_hours: number, points: { hours: number, mastery: number }[] }

const simulatorDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function masteryPercent(mastery: number | null | undefined) {
  return mastery == null ? 'N/A' : (mastery * 100).toFixed(2) + '%'
}

async function readApiError(response: Response, fallback: string, describeDetails?: (detail: unknown) => string | undefined) {
  const error: { detail?: unknown } | null = await response.json().catch(() => null)
  const detail = error?.detail
  return new Error(typeof detail === 'string' ? detail : describeDetails?.(detail) ?? fallback)
}

const liveDifficulties = ['easy', 'medium', 'hard'] as const
type LiveDifficulty = (typeof liveDifficulties)[number]
type LiveQuestion = {
  question_id: number
  concept_id: number
  difficulty: LiveDifficulty
  question_title: string
  answers: string[]
}

async function requestLiveTutor<T>(path: string, body: object, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/tutor/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  })
  if (!response.ok) throw await readApiError(response, 'The live question request failed. Try again.')
  return response.json()
}

type LiveQuestionProps = { concept: CurriculumConcept, conceptName: string, learnerId: number | null }

function LiveQuestionDialog({ concept, conceptName, learnerId, onClose }: LiveQuestionProps & { onClose: () => void }) {
  const [difficulty, setDifficulty] = useState<LiveDifficulty>('medium')
  const [question, setQuestion] = useState<LiveQuestion | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [correct, setCorrect] = useState<boolean | null>(null)
  const [pending, setPending] = useState<'question' | 'answer' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const answering = question !== null && correct === null

  useEffect(() => () => requestRef.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || learnerId === null || (answering && selected === null)) return
    const request = new AbortController()
    requestRef.current = request
    setPending(answering ? 'answer' : 'question')
    setError(null)
    try {
      if (answering) {
        const result = await requestLiveTutor<{ question_id: number, correct: boolean }>('live_attempts', {
          learner_id: String(learnerId), question_id: question.question_id, learner_selected_index: selected,
        }, request.signal)
        if (!request.signal.aborted) setCorrect(result.correct)
      } else {
        const generated = await requestLiveTutor<LiveQuestion>('live_questions', {
          curriculum_id: curriculumId, concept_id: concept.concept_id, difficulty,
        }, request.signal)
        if (!request.signal.aborted) {
          setQuestion(generated)
          setCorrect(null)
          setSelected(null)
        }
      }
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : 'The live question request failed.')
    } finally {
      if (!request.signal.aborted) setPending(null)
    }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" aria-labelledby="live-question-dialog-title"
      onClose={() => { if (pending !== 'answer') onClose() }}>
      <DialogTitle id="live-question-dialog-title">Live question</DialogTitle>
      <form onSubmit={submit}>
        <DialogContent dividers className="live-question-content">
          <Typography color="text.secondary" variant="body2">
            {conceptName}{question && ` · ${question.difficulty[0].toUpperCase() + question.difficulty.slice(1)}`}
          </Typography>
          {learnerId === null && <Alert severity="info">Select a learner in the sidebar to save live answers.</Alert>}
          {question && (
            <>
              <Typography component="h2" variant="h6" id="live-question-prompt">{question.question_title}</Typography>
              <AnswerInput labelledBy="live-question-prompt"
                options={question.answers.map((answer, index) => ({ option_idx: index, option_text: answer }))}
                selected={selected} onSelect={setSelected} disabled={!answering || pending !== null} />
              {correct !== null && <Alert severity={correct ? 'success' : 'info'}>
                {correct ? 'Correct. Answer saved.' : 'Incorrect. Answer saved.'}
              </Alert>}
            </>
          )}
          {!answering && (
            <TextField select label="Difficulty" value={difficulty} disabled={pending !== null} size="small"
              onChange={(event) => setDifficulty(event.target.value as LiveDifficulty)}>
              {liveDifficulties.map((level) => <MenuItem key={level} value={level}>{level[0].toUpperCase() + level.slice(1)}</MenuItem>)}
            </TextField>
          )}
          {pending === 'question' && <Typography role="status" variant="body2" color="text.secondary">Generating a question…</Typography>}
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={pending === 'answer'} onClick={onClose}>Close</Button>
          <Button type="submit" variant="contained" disabled={pending !== null || learnerId === null || (answering && selected === null)}>
            {answering ? (pending === 'answer' ? 'Saving…' : 'Submit answer') : question ? 'Next question' : 'Generate question'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

function LiveQuestionButton(props: LiveQuestionProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="contained" onClick={() => setOpen(true)}>Live question</Button>
      {open && <LiveQuestionDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

async function requestSimulator<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/simulator' + path, {
    signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const invalid = response.status === 422
    throw await readApiError(response, invalid ? 'Check the simulator parameters.' : 'Simulator service is unavailable.',
      invalid ? simulatorValidationMessage : undefined)
  }
  return response.json()
}

function StopTrainingButton({ jobId, onStopped }: { jobId: string, onStopped: () => void }) {
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function stop() {
    setStopping(true)
    setError(null)
    try {
      await requestSimulator(`/training/${jobId}/stop`, {})
      onStopped()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not stop training.')
    } finally {
      setStopping(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outlined" color="error" disabled={stopping} onClick={() => { void stop() }}>
        {stopping ? 'Stopping training…' : 'Stop Training'}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </>
  )
}

const trainingStoppedMessage = 'Training stopped. No new results were saved.'

const experimentModeLabels = {
  smoothed: 'Smoothed correctness', standard: 'DKT without difficulty', difficulty: 'DKT with IRT difficulty',
} as const
type ExperimentMode = keyof typeof experimentModeLabels
type DKTMode = Exclude<ExperimentMode, 'smoothed'>
type ExperimentStatus = 'running' | 'completed' | 'interrupted' | 'failed' | 'cancelled'
type ExperimentSummary = {
  id: string
  training_id?: string | null
  created_at: string
  updated_at: string
  elapsed_seconds: number
  status: ExperimentStatus
  progress: { stage: string, completed: number, total: number }
  config: {
    algorithm: string, architecture: string, episodes: number, practice_steps: number, delay_hours: number,
    concept_ids?: number[] | null,
    seed: number, eval_seed: number, dataset_seed: number, eval_learners: number,
    dkt_seed_count: number, dqn_seed_count: number, dkt_epochs?: number, dkt_training_learners: number, dkt_validation_learners: number,
    dkt_hidden_layers?: number[],
    dkt_gru_layers?: number,
    dkt_early_stopping?: boolean,
    dkt_early_stopping_patience?: number,
    include_difficulty: boolean, compare_difficulty: boolean, precision_target_pp: number,
    reward_mode?: RewardSelection,
  }
  error: string | null
}
type ExperimentDKTTrial = {
  mode: DKTMode, seed: number, validation_log_loss: number, test_log_loss: number | null, checkpoint: string,
  epoch_log_loss?: DKTEpochLoss[],
  fit?: DKTFit,
}
type ExperimentDifference = {
  label: string
  differences: { seed: number, difference_pp: number }[]
  mean_pp: number
  interval_pp: [number, number] | null
  margin_pp: number | null
  precision_target_met: boolean | null
}
type PolicyEvaluationPair<T> = { uniform: T } & ({ policy: T, dqn?: never } | { dqn: T, policy?: never })
type ExperimentPolicyMetrics = {
  practice_difficulty?: Partial<Record<ExperimentMode, PolicyEvaluationPair<PracticeDifficulty[]>>>
  estimated_mastery_by_concept?: Partial<Record<ExperimentMode, PolicyEvaluationPair<ConceptMastery>>>
}
type BatchPolicyRun = { mode: ExperimentMode, seed: number, path: string, reward_mode?: PolicyReward } & (
  { policy_mean_gain_pp: number, policy_mean_delayed_pct: number, policy_minus_uniform_gain_pp: number } |
  { dqn_mean_gain_pp: number, dqn_mean_delayed_pct: number, dqn_minus_uniform_gain_pp: number }
)

function batchPolicyRunMetrics(run: BatchPolicyRun) {
  return 'policy_mean_gain_pp' in run
    ? { gain: run.policy_mean_gain_pp, delayed: run.policy_mean_delayed_pct, advantage: run.policy_minus_uniform_gain_pp }
    : { gain: run.dqn_mean_gain_pp, delayed: run.dqn_mean_delayed_pct, advantage: run.dqn_minus_uniform_gain_pp }
}
type SimulatorExperiment = ExperimentSummary & ExperimentPolicyMetrics & {
  concept_order: number[]
  concept_names?: Record<string, string>
  question_bank_sha256?: string
  seeds: Record<string, number[]>
  dkt: {
    epochs: number
    trials: ExperimentDKTTrial[]
    selected: Partial<Record<DKTMode, { seed: number, checkpoint: string }>>
    smoothed_test_log_loss: number | null
    test_interactions?: number
  }
  uniform: Partial<Record<ExperimentMode, { mean_gain_pp: number, mean_delayed_pct: number }>>
  policy_metrics_by_reward?: Record<PolicyReward, ExperimentPolicyMetrics>
  policy_runs: BatchPolicyRun[]
  comparisons: ExperimentDifference[]
}

function experimentProgress(job: ExperimentSummary) {
  const { stage, completed, total } = job.progress
  return total ? `${stage} · ${completed} of ${total}` : stage
}

function latestCompletedBatch(current: ExperimentSummary | null, batch: ExperimentSummary) {
  return batch.status === 'completed' && (!current || Date.parse(batch.updated_at) > Date.parse(current.updated_at))
    ? batch : current
}

function formatBatchDuration(seconds: number | undefined) {
  if (!isFiniteNumber(seconds)) return 'N/A'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  return `${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${total % 60}s`
}

function ExperimentPicker({ onClose, onSelect }: { onClose: () => void, onSelect: (id: string) => void }) {
  const [experiments, setExperiments] = useState<ExperimentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const request = new AbortController()
    requestSimulator<{ experiments: ExperimentSummary[] }>('/experiments', undefined, request.signal)
      .then(({ experiments }) => { if (!request.signal.aborted) setExperiments(experiments) })
      .catch((failure: Error) => { if (!request.signal.aborted) setError(failure.message) })
    return () => request.abort()
  }, [])

  return (
    <Dialog open fullWidth maxWidth="sm" aria-labelledby="experiment-picker-heading" onClose={onClose}>
      <DialogTitle id="experiment-picker-heading">Open experiment</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {!error && !experiments && <Typography role="status">Loading experiments…</Typography>}
        {experiments?.length === 0 && <Typography color="text.secondary">No saved experiments yet.</Typography>}
        {experiments && (
          <List disablePadding aria-label="Saved simulator experiments">
            {experiments.map((job) => (
              <ListItemButton key={job.id} onClick={() => onSelect(job.id)}>
                <ListItemText primary={simulatorDateFormat.format(new Date(job.created_at))}
                  secondary={job.config.dqn_seed_count
                    ? `${policyDisplayName(job.config.algorithm, job.config.architecture)} · ${job.config.dqn_seed_count} policy seeds · ${job.status}`
                    : `${job.config.dkt_seed_count} DKT seeds · ${job.config.dkt_early_stopping ? 'up to ' : ''}${job.config.dkt_epochs ?? 5} epochs per fit · ${job.status}`} />
              </ListItemButton>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  )
}

const experimentNumberInputs = [
  { name: 'dkt_seed_count', label: 'DKT training seeds', initial: 5, min: 1, max: 30 },
  { name: 'dkt_epochs', label: 'DKT epochs', initial: 5, min: 1 },
  { name: 'dqn_seed_count', label: 'DQN seeds per configuration', initial: 10, min: 0, max: 50 },
  { name: 'dkt_training_learners', label: 'DKT training learners', initial: 300, min: 1, max: 5000 },
  { name: 'dkt_validation_learners', label: 'DKT validation learners', initial: 100, min: 1, max: 1000 },
  { name: 'eval_learners', label: 'Held-out learners per evaluation cohort', initial: 500, min: 1, max: 1000 },
  { name: 'dataset_seed', label: 'DKT data split seed', initial: 42, min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
  { name: 'precision_target_pp', label: 'CI margin target (pp)', initial: 1, min: 0.01, step: 'any' },
] as const

const simulatorFieldLabels: Record<string, string> = {
  ...Object.fromEntries([...simulationNumberInputs, ...experimentNumberInputs].map(({ name, label }) => [name, label])),
  algorithm: 'Algorithm', architecture: 'Network architecture', reward_mode: 'Reward', concept_ids: 'Training concepts',
  dqn_seed_count: 'Policy seeds per configuration', dkt_hidden_layers: 'DKT hidden layers', dkt_gru_layers: 'GRU layers',
  dkt_early_stopping: 'Early stopping', dkt_early_stopping_patience: 'Early stopping patience',
}

function simulatorValidationMessage(detail: unknown) {
  if (!Array.isArray(detail)) return undefined
  const messages = detail.flatMap((issue: unknown) => {
    if (!isRecord(issue) || typeof issue.msg !== 'string') return []
    const field = Array.isArray(issue.loc) ? issue.loc[1] : undefined
    const label = typeof field === 'string' ? simulatorFieldLabels[field] ?? field : undefined
    const message = issue.msg.replace(/^Value error, /, '')
    return [label ? `${label} · ${message}` : message]
  })
  return [...new Set(messages)].join('. ') || undefined
}

function experimentSettings(config?: ExperimentSummary['config']) {
  return Object.fromEntries(experimentNumberInputs.map(({ name, initial }) => [name, String(config?.[name] ?? initial)]))
}

const maxDktHiddenLayers = 8
const maxDktHiddenUnits = 1024
const defaultDktPatience = 5

function DktPatienceField({ value, onChange, disabled }: {
  value: string, onChange: (value: string) => void, disabled: boolean,
}) {
  return <TextField label="Early stopping patience" type="number" size="small" required value={value} disabled={disabled}
    helperText="Epochs without lower validation loss" slotProps={{ htmlInput: { min: 1, step: 1 } }}
    onChange={(event) => onChange(event.target.value)} />
}

function DktHiddenLayerFields({ layers, onChange, disabled }: {
  layers: string[], onChange: (layers: string[]) => void, disabled: boolean,
}) {
  return (
    <Box role="group" aria-label="DKT hidden layers">
      <Typography variant="subtitle2">DKT hidden layers</Typography>
      <Typography variant="body2" color="text.secondary">
        Each added layer uses ReLU after the recurrent layers.
      </Typography>
      {layers.length > 0 && <Box className="simulator-fields" sx={{ mt: 1.5 }}>
        {layers.map((units, index) => (
          <Box key={index} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <TextField label={`Layer ${index + 1} units`} type="number" size="small" fullWidth required value={units} disabled={disabled}
              slotProps={{ htmlInput: { min: 1, max: maxDktHiddenUnits, step: 1 } }}
              onChange={(event) => onChange(layers.map((value, position) => position === index ? event.target.value : value))} />
            <IconButton aria-label={`Remove layer ${index + 1}`} disabled={disabled}
              onClick={() => onChange(layers.filter((_, position) => position !== index))}>
              <CloseRounded fontSize="small" />
            </IconButton>
          </Box>
        ))}
      </Box>}
      <Button type="button" size="small" sx={{ mt: 1 }} disabled={disabled || layers.length >= maxDktHiddenLayers}
        onClick={() => onChange([...layers, '128'])}>Add hidden layer</Button>
    </Box>
  )
}

function RunExperimentPanel({ policySettings, validatePolicySettings, singleRunning }: {
  policySettings: { algorithm: string, architecture: string, episodes: number, practice_steps: number, delay_hours: number, seed: number, eval_seed: number, concept_ids: number[] }
  validatePolicySettings: () => string | null
  singleRunning: boolean
}) {
  const [settings, setSettings] = useState(() => experimentSettings())
  const [dktHiddenLayers, setDktHiddenLayers] = useState<string[]>([])
  const [secondGruLayer, setSecondGruLayer] = useState(false)
  const [earlyStopping, setEarlyStopping] = useState(false)
  const [dktPatience, setDktPatience] = useState(String(defaultDktPatience))
  const [includeDifficulty, setIncludeDifficulty] = useState(false)
  const [compareDifficulty, setCompareDifficulty] = useState(false)
  const [rewardMode, setRewardMode] = useState<RewardSelection>('mastery-change')
  const settingsEdited = useRef(false)
  const [job, setJob] = useState<ExperimentSummary | null>(null)
  const [lastCompleted, setLastCompleted] = useState<ExperimentSummary | null>(null)
  const [saving, setSaving] = useState(false)
  const [stopped, setStopped] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const runningId = job?.status === 'running' ? job.id : null

  useEffect(() => {
    const request = new AbortController()
    requestSimulator<{ experiments: ExperimentSummary[] }>('/experiments', undefined, request.signal)
      .then(({ experiments }) => {
        if (request.signal.aborted) return
        const latest = experiments.find((item) => item.status === 'running') ?? experiments[0] ?? null
        setJob((loaded) => loaded ?? latest)
        setLastCompleted((completed) => experiments.reduce(latestCompletedBatch, completed))
        if (latest && !settingsEdited.current) {
          setSettings(experimentSettings(latest.config))
          setDktHiddenLayers(latest.config.dkt_hidden_layers?.map(String) ?? [])
          setSecondGruLayer(latest.config.dkt_gru_layers === 2)
          setEarlyStopping(latest.config.dkt_early_stopping ?? false)
          setDktPatience(String(latest.config.dkt_early_stopping_patience ?? defaultDktPatience))
          setIncludeDifficulty(latest.config.include_difficulty)
          setCompareDifficulty(latest.config.compare_difficulty)
          setRewardMode(latest.config.reward_mode ?? 'mastery-change')
        }
      })
      .catch((failure: Error) => { if (!request.signal.aborted) setStatusError(failure.message) })
    return () => request.abort()
  }, [])

  useEffect(() => {
    if (!runningId) return
    const request = new AbortController()
    let timer: number | undefined
    async function refresh() {
      try {
        const next = await requestSimulator<ExperimentSummary>(`/experiments/${runningId}?summary=true`, undefined, request.signal)
        if (request.signal.aborted) return
        setJob(next)
        setLastCompleted((completed) => latestCompletedBatch(completed, next))
        setStatusError(null)
        if (next.status !== 'running') return
      } catch (failure) {
        if (request.signal.aborted) return
        setStatusError(failure instanceof Error ? failure.message : 'Could not refresh experiment progress.')
      }
      timer = window.setTimeout(() => { void refresh() }, 1500)
    }
    void refresh()
    return () => { request.abort(); window.clearTimeout(timer) }
  }, [runningId])

  async function start(resumeId?: string) {
    settingsEdited.current = true
    if (!resumeId) {
      const invalidSetting = validatePolicySettings()
      if (invalidSetting) {
        setError(invalidSetting)
        return
      }
    }
    setSaving(true)
    setStopped(false)
    setError(null)
    try {
      const next = resumeId
        ? await requestSimulator<ExperimentSummary>(`/experiments/${resumeId}/resume`, {})
        : await requestSimulator<ExperimentSummary>('/experiments', {
          ...policySettings, include_difficulty: includeDifficulty, compare_difficulty: compareDifficulty,
          reward_mode: rewardMode,
          dkt_hidden_layers: dktHiddenLayers.map(Number),
          dkt_gru_layers: secondGruLayer ? 2 : 1,
          dkt_early_stopping: earlyStopping,
          ...(earlyStopping && { dkt_early_stopping_patience: Number(dktPatience) }),
          ...Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, Number(value)])),
        })
      setJob(next)
      setStatusError(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not start the experiment.')
    } finally {
      setSaving(false)
    }
  }

  const modes = compareDifficulty ? 2 : 1
  const policyFits = Number(settings.dqn_seed_count) * (modes + 1) * (rewardMode === 'compare-both' ? 2 : 1)
  const algorithmLabel = policySettings.algorithm === 'ppo' ? 'PPO' : 'DQN'
  const startDisabled = singleRunning || saving || runningId !== null || policySettings.concept_ids.length === 0
  return (
    <Paper component="form" variant="outlined" className="chart-panel simulator-panel" aria-labelledby="run-experiment-heading"
      onSubmit={(event) => { event.preventDefault(); if (!startDisabled) void start() }}>
      <Typography component="h2" variant="h6" id="run-experiment-heading">Batch experiment</Typography>
      <div className="simulator-fields">
        <TextField select label="Experiment reward" size="small" value={rewardMode} disabled={saving || Number(settings.dqn_seed_count) === 0}
          helperText={rewardMode === 'compare-both' ? 'Reuse training seeds and the evaluation cohort across rewards.' : undefined}
          onChange={(event) => { settingsEdited.current = true; setRewardMode(event.target.value as RewardSelection) }}>
          {policyRewards.map((reward) => <MenuItem key={reward} value={reward}>{rewardLabels[reward]}</MenuItem>)}
          <MenuItem value="compare-both">Compare both</MenuItem>
        </TextField>
        {experimentNumberInputs.map(({ name, label, initial: _initial, min, ...limits }) => (
          <TextField key={name} type="number" label={name === 'dqn_seed_count' ? `${algorithmLabel} seeds per configuration` : label}
            size="small" required value={settings[name]} disabled={saving}
            slotProps={{ htmlInput: { min, step: 1, ...limits } }}
            helperText={name === 'dqn_seed_count' ? 'Use 0 for DKT only.' : undefined}
            onChange={(event) => {
              settingsEdited.current = true
              setSettings((previous) => ({ ...previous, [name]: event.target.value }))
            }} />
        ))}
      </div>
      <DktHiddenLayerFields layers={dktHiddenLayers} disabled={saving}
        onChange={(layers) => { settingsEdited.current = true; setDktHiddenLayers(layers) }} />
      <div className="experiment-options">
        <FormControlLabel label="Early stopping" control={<Checkbox checked={earlyStopping} disabled={saving}
          onChange={(event) => { settingsEdited.current = true; setEarlyStopping(event.target.checked) }} />} />
        <FormControlLabel label="Second GRU layer" control={<Switch checked={secondGruLayer} disabled={saving}
          onChange={(event) => { settingsEdited.current = true; setSecondGruLayer(event.target.checked) }} />} />
        <FormControlLabel label="Include question difficulty" control={<Switch checked={includeDifficulty} disabled={saving || compareDifficulty}
          onChange={(event) => { settingsEdited.current = true; setIncludeDifficulty(event.target.checked) }} />} />
        <FormControlLabel label="Compare both difficulty settings" control={<Switch checked={compareDifficulty} disabled={saving}
          onChange={(event) => { settingsEdited.current = true; setCompareDifficulty(event.target.checked) }} />} />
      </div>
      {earlyStopping && <div className="simulator-fields">
        <DktPatienceField value={dktPatience} disabled={saving}
          onChange={(value) => { settingsEdited.current = true; setDktPatience(value) }} />
      </div>}
      <Typography variant="body2" color="text.secondary">
        {Number(settings.dkt_seed_count) * modes} DKT fits · {earlyStopping && 'up to '}{settings.dkt_epochs} epochs per fit
        {policyFits > 0 && ` · ${policyFits} ${algorithmLabel} fits using the settings above`}
      </Typography>
      {job && (
        <div className="experiment-progress">
          <Typography variant="body2" role="status">{job.status === 'running' ? experimentProgress(job) : `Latest experiment · ${job.status}`}</Typography>
          {job.status === 'running' && <LinearProgress aria-label="Experiment progress" variant={job.progress.total ? 'determinate' : 'indeterminate'}
            value={job.progress.total ? 100 * job.progress.completed / job.progress.total : undefined} />}
          <div className="experiment-options">
            {job.status === 'running' && <Typography variant="body2" color="text.secondary">
              Elapsed time <strong>{formatBatchDuration(job.elapsed_seconds)}</strong>
            </Typography>}
            <Typography variant="body2" color="text.secondary">
              Last completed batch <strong>{formatBatchDuration(lastCompleted?.elapsed_seconds)}</strong>
            </Typography>
          </div>
        </div>
      )}
      {job?.error && <Alert severity="warning">{job.error}</Alert>}
      {statusError && <Alert severity="warning">{statusError}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {(stopped || job?.status === 'cancelled') && <Alert severity="info">{trainingStoppedMessage}</Alert>}
      <div className="simulator-action">
        <Button type="submit" variant="contained" disabled={startDisabled}>{saving ? 'Submitting…' : 'Run experiment'}</Button>
        {job?.training_id && !stopped && <StopTrainingButton key={job.training_id} jobId={job.training_id} onStopped={() => setStopped(true)} />}
        {job && job.status !== 'cancelled' && <Button variant="outlined" href={experimentReportLink(job.id)}>View experiment report</Button>}
        {job && (job.status === 'interrupted' || job.status === 'failed') && (
          <Button type="button" disabled={singleRunning || saving} onClick={() => { void start(job.id) }}>Resume experiment</Button>
        )}
      </div>
    </Paper>
  )
}

function ExperimentTracerCard({ mode, trials, selectedSeed, baseline }: {
  mode: DKTMode, trials: ExperimentDKTTrial[], selectedSeed?: number, baseline: number | null,
}) {
  const lines = [
    { label: 'DKT test log loss', color: '#aee3b0', points: trials.map((trial) => trial.test_log_loss) },
    { label: 'Smoothed test log loss', color: '#bac3d7', points: trials.map(() => baseline), dashed: true },
  ].filter(({ points }) => points.some((point) => point !== null))
  const labels = trials.map((_, index) => String(index + 1))
  return (
    <LinePlot title={experimentModeLabels[mode]} xLabel="DKT fit" heading="h2" unit="log loss" categoryLabels={labels}
      lines={lines} {...plotBounds(lines, { includeZero: false, minPadding: 0.002 })}
      emptyMessage="Test log loss appears after checkpoint selection.">
      <table className="comparison-values" aria-label={`${experimentModeLabels[mode]} log loss by initialization seed`}>
        <thead><tr><th scope="col">Fit</th><th scope="col">Initialization seed</th><th scope="col">Validation</th><th scope="col">Test</th></tr></thead>
        <tbody>
          {trials.map((trial, index) => (
            <tr key={trial.seed}>
              <th scope="row">{index + 1}{trial.seed === selectedSeed && ' · Selected'}</th>
              <td>{trial.seed}</td>
              <td>{formatPlotValue(trial.validation_log_loss, 'log loss')}</td>
              <td>{formatPlotValue(trial.test_log_loss, 'log loss')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </LinePlot>
  )
}

function ExperimentTrainingLoss({ dkt }: { dkt: SimulatorExperiment['dkt'] }) {
  const [trialId, setTrialId] = useState('')
  const choices = dkt.trials.flatMap((trial) => trial.epoch_log_loss?.length ? [{
    id: `${trial.mode}-${trial.seed}`,
    label: `${experimentModeLabels[trial.mode]} · Seed ${trial.seed}`,
    history: trial.epoch_log_loss,
    fit: trial.fit,
    selected: dkt.selected[trial.mode]?.seed === trial.seed,
  }] : [])
  const choice = choices.find(({ id }) => id === trialId) ?? choices.find(({ selected }) => selected) ?? choices[0]
  if (!choice) return null

  return (
    <div className="comparison-results">
      <TextField select label="DKT initialization" size="small" value={choice.id} fullWidth
        onChange={(event) => setTrialId(event.target.value)} sx={{ maxWidth: 480 }}>
        {choices.map(({ id, label, selected }) => <MenuItem key={id} value={id}>{label}{selected && ' · Selected'}</MenuItem>)}
      </TextField>
      <DKTTrainingLoss series={[{ color: '#aee3b0', history: choice.history }]} fit={choice.fit} />
    </div>
  )
}

function ExperimentDifferenceCard({ comparison, precisionTarget }: { comparison: ExperimentDifference, precisionTarget: number }) {
  const lines = [{ label: 'Paired seed difference', color: '#aee3b0', points: comparison.differences.map((row) => row.difference_pp) }]
  return (
    <LinePlot title={comparison.label} xLabel="Policy training run" heading="h2" categoryLabels={comparison.differences.map((_, index) => String(index + 1))}
      lines={lines} {...plotBounds(lines)} emptyMessage="No completed training seed pairs.">
      <Typography variant="body2" color="text.secondary">
        Mean {gainFormat.format(comparison.mean_pp)} pp
        {comparison.interval_pp && ` · 95% CI ${comparison.interval_pp.map((bound) => gainFormat.format(bound)).join(' to ')} pp`}
      </Typography>
      {comparison.margin_pp !== null ? (
        <Typography variant="body2" color="text.secondary">
          Margin {comparison.margin_pp.toFixed(2)} pp · {precisionTarget} pp target {comparison.precision_target_met ? 'met' : 'exceeded'}
        </Typography>
      ) : <Typography variant="body2" color="text.secondary">The interval requires at least two training seeds.</Typography>}
      <table className="comparison-values" aria-label={`${comparison.label} by training seed`}>
        <thead><tr><th scope="col">Run</th><th scope="col">Training seed</th><th scope="col">Gain difference</th></tr></thead>
        <tbody>
          {comparison.differences.map((row, index) => (
            <tr key={row.seed}><th scope="row">{index + 1}</th><td>{row.seed}</td><td>{formatPlotValue(row.difference_pp, 'pp')}</td></tr>
          ))}
        </tbody>
      </table>
    </LinePlot>
  )
}

function BatchMeanGain({ experiment, policyName }: { experiment: SimulatorExperiment, policyName: string }) {
  if (!experiment.policy_runs.length) return null

  const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  const estimators = Object.keys(experimentModeLabels) as ExperimentMode[]
  const rows = policyRewards.flatMap((reward) => {
    const rewardRuns = experiment.policy_runs.filter((run) => (run.reward_mode ?? 'mastery-change') === reward)
      .map((run) => ({ ...run, ...batchPolicyRunMetrics(run) }))
    const smoothedBySeed = new Map(rewardRuns.filter((run) => run.mode === 'smoothed').map((run) => [run.seed, run.gain]))

    return estimators.flatMap((mode) => {
      const runs = rewardRuns.filter((run) => run.mode === mode)
      if (!runs.length) return []
      const differences = runs.flatMap((run) => {
        const smoothed = smoothedBySeed.get(run.seed)
        return smoothed === undefined ? [] : [run.gain - smoothed]
      })
      return [{
        mode, reward, count: runs.length,
        policyGain: average(runs.map((run) => run.gain)),
        uniformGain: experiment.uniform[mode]?.mean_gain_pp ?? null,
        versusUniform: average(runs.map((run) => run.advantage)),
        versusSmoothed: average(differences), matchedCount: differences.length,
      }]
    })
  })

  return (
    <Paper component="section" variant="outlined" className="chart-panel" aria-labelledby="batch-mean-gain-heading">
      <Typography component="h2" variant="h6" id="batch-mean-gain-heading">Mean gain by mastery estimator</Typography>
      <Typography variant="body2" color="text.secondary">
        Each completed {policyName} run contributes one gain. DKT vs. Smoothed pairs runs by training seed for the same reward.
      </Typography>
      <div className="experiment-table-scroll">
        <table className="comparison-values" aria-labelledby="batch-mean-gain-heading">
          <thead><tr>
            <th scope="col">Mastery estimator</th><th scope="col">Reward</th><th scope="col">Runs</th>
            <th scope="col">{policyName} mean gain</th><th scope="col">Uniform mean gain</th>
            <th scope="col">{policyName} vs. uniform</th><th scope="col">DKT vs. Smoothed</th>
          </tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.reward}-${row.mode}`}>
                <th scope="row">{experimentModeLabels[row.mode]}</th><td>{rewardLabels[row.reward]}</td><td>{row.count}</td>
                <td>{formatPlotValue(row.policyGain, 'pp')}</td><td>{formatPlotValue(row.uniformGain, 'pp')}</td>
                <td>{formatPlotValue(row.versusUniform, 'pp')}</td>
                <td>
                  {row.mode === 'smoothed' ? '—' : formatPlotValue(row.versusSmoothed, 'pp')}
                  {row.mode !== 'smoothed' && row.matchedCount > 0 && row.matchedCount < row.count && ` (${row.matchedCount} matched)`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Paper>
  )
}

function BatchConceptMastery({ byEstimator, names, policyName }: {
  byEstimator: ExperimentPolicyMetrics['estimated_mastery_by_concept'], names: Record<string, string>, policyName: string,
}) {
  const [estimator, setEstimator] = useState<ExperimentMode>('smoothed')
  const choices = (Object.keys(experimentModeLabels) as ExperimentMode[])
    .filter((mode) => byEstimator?.[mode])
  const selected = choices.includes(estimator) ? estimator : choices[0]
  const mastery = byEstimator?.[selected]
  if (!mastery) return null

  return (
    <ConceptMasteryCard policy={mastery.policy ?? mastery.dqn} uniform={mastery.uniform} policyName={policyName} names={names}
      description="The trained policy averages across training seeds and held-out learners. Uniform uses one evaluation per estimator.">
      {choices.length > 1 && <div className="simulator-fields concept-mastery-controls">
        <TextField select size="small" label="Mastery estimator" value={selected} onChange={(event) => setEstimator(event.target.value as ExperimentMode)}>
          {choices.map((mode) => <MenuItem key={mode} value={mode}>{experimentModeLabels[mode]}</MenuItem>)}
        </TextField>
      </div>}
    </ConceptMasteryCard>
  )
}

function BatchExperimentResults({ experimentId, onBack, onOpenReport, backLabel = 'Back to comparisons' }: {
  experimentId: string, onBack: () => void, onOpenReport: (report: ExperimentReport) => void, backLabel?: string,
}) {
  const [experiment, setExperiment] = useState<SimulatorExperiment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openingReport, setOpeningReport] = useState<string | null>(null)
  const [resuming, setResuming] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const [stopped, setStopped] = useState(false)
  const [metricsReward, setMetricsReward] = useState<PolicyReward>('mastery-change')
  const reportRequest = useRef<AbortController | null>(null)

  useEffect(() => () => reportRequest.current?.abort(), [])

  useEffect(() => {
    const request = new AbortController()
    let timer: number | undefined
    let running = false
    async function refresh() {
      try {
        const next = await requestSimulator<SimulatorExperiment>(`/experiments/${experimentId}`, undefined, request.signal)
        if (request.signal.aborted) return
        setExperiment(next)
        setError(null)
        running = next.status === 'running'
      } catch (failure) {
        if (request.signal.aborted) return
        setError(failure instanceof Error ? failure.message : 'Could not read the experiment.')
      }
      if (running) timer = window.setTimeout(() => { void refresh() }, 2000)
    }
    void refresh()
    return () => { request.abort(); window.clearTimeout(timer) }
  }, [experimentId, refreshCount])

  async function resume() {
    setResuming(true)
    setStopped(false)
    setError(null)
    try {
      const summary = await requestSimulator<ExperimentSummary>(`/experiments/${experimentId}/resume`, {})
      setExperiment((current) => current && { ...current, ...summary })
      setRefreshCount((count) => count + 1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not resume the experiment.')
    } finally {
      setResuming(false)
    }
  }

  async function openReport(path: string) {
    const request = new AbortController()
    reportRequest.current = request
    setOpeningReport(path)
    setError(null)
    try {
      const report = await readArchivedReport(path, request.signal)
      if (request.signal.aborted) return
      onOpenReport(report)
      window.location.assign('#/results')
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not open the individual run.')
    } finally {
      if (!request.signal.aborted) setOpeningReport(null)
    }
  }

  const config = experiment?.config
  const policyName = policyDisplayName(config?.algorithm, config?.architecture)
  const dktArchitecture = describeDktLayers(config?.dkt_gru_layers, config?.dkt_hidden_layers)
  const reward = config?.reward_mode ?? 'mastery-change'
  const rewardSummary = reward === 'compare-both' ? 'Both reward settings' : `${rewardLabels[reward]} reward`
  const policyMetrics = experiment?.policy_metrics_by_reward?.[metricsReward] ?? experiment
  const difficultyGroups = (Object.keys(experimentModeLabels) as ExperimentMode[]).flatMap((mode) => {
    const mix = policyMetrics?.practice_difficulty?.[mode]
    return mix ? [
      { label: `${experimentModeLabels[mode]} · ${policyName}`, breakdown: mix.policy ?? mix.dqn },
      { label: `${experimentModeLabels[mode]} · Uniform`, breakdown: mix.uniform },
    ] : []
  })
  return (
    <>
      <div className="page-heading">
        <div>
          <Typography component="h1" variant="h3">Experiment results</Typography>
          {experiment && config && (
            <Typography color="text.secondary">
              {simulatorDateFormat.format(new Date(experiment.created_at))}
              {` · ${experiment.concept_order.length} ${experiment.concept_order.length === 1 ? 'concept' : 'concepts'}`}
              {config.dqn_seed_count ? ` · ${policyName} · ${rewardSummary} · ${config.eval_learners} policy evaluation learners`
                : ` · ${config.dkt_seed_count} DKT seeds per setting · ${config.dkt_early_stopping ? 'up to ' : ''}${experiment.dkt.epochs} epochs per fit · ${config.eval_learners} DKT test learners`}
            </Typography>
          )}
        </div>
        <Button variant="outlined" onClick={onBack}>{backLabel}</Button>
      </div>
      {error && <Alert severity="error" className="sample-alert">{error}</Alert>}
      {!experiment && !error && <Typography role="status">Loading experiment…</Typography>}
      {experiment && (
        <div className="comparison-results">
          <Paper component="section" variant="outlined" className="comparison-key" aria-labelledby="experiment-status-heading">
            <Typography component="h2" variant="h6" id="experiment-status-heading">Experiment status</Typography>
            <Typography variant="body2" role="status" color="text.secondary">
              {experiment.status === 'running' ? experimentProgress(experiment) : experiment.status}
            </Typography>
            {(stopped || experiment.status === 'cancelled') && <Alert severity="info">{trainingStoppedMessage}</Alert>}
            {experiment.training_id && !stopped && (
              <StopTrainingButton key={experiment.training_id} jobId={experiment.training_id} onStopped={() => {
                setStopped(true)
                setRefreshCount((count) => count + 1)
              }} />
            )}
            {experiment.error && <Alert severity="warning">{experiment.error}</Alert>}
            {(experiment.status === 'failed' || experiment.status === 'interrupted') && (
              <Button disabled={resuming} onClick={() => { void resume() }}>Resume experiment</Button>
            )}
          </Paper>
          <BatchMeanGain experiment={experiment} policyName={policyName} />
          {experiment.dkt.trials.length > 0 && (
            <section className="comparison-results" aria-labelledby="experiment-kt-heading">
              <div>
                <Typography component="h2" variant="h6" id="experiment-kt-heading">DKT next-answer log loss</Typography>
                <Typography variant="body2" color="text.secondary">
                  Lower is better. Checkpoints are selected on validation histories and scored on a separate test cohort.
                  {experiment.dkt.smoothed_test_log_loss !== null && ` Smoothed correctness scored ${experiment.dkt.smoothed_test_log_loss.toFixed(4)} on the same test histories.`}
                </Typography>
                {dktArchitecture && <Typography variant="body2" color="text.secondary">
                  {dktArchitecture}
                </Typography>}
              </div>
              <div className="comparison-metrics">
                {(['standard', 'difficulty'] as const).map((mode) => {
                  const trials = experiment.dkt.trials.filter((trial) => trial.mode === mode)
                  return trials.length > 0 && <ExperimentTracerCard key={mode} mode={mode} trials={trials}
                    baseline={experiment.dkt.smoothed_test_log_loss} selectedSeed={experiment.dkt.selected[mode]?.seed} />
                })}
              </div>
              <ExperimentTrainingLoss dkt={experiment.dkt} />
            </section>
          )}
          {experiment.comparisons.length > 0 && (
            <section className="comparison-results" aria-labelledby="experiment-policy-heading">
              <div>
                <Typography component="h2" variant="h6" id="experiment-policy-heading">Policy gain across training seeds</Typography>
                <Typography variant="body2" color="text.secondary">
                  The 95% intervals resample paired policy training seeds for this fixed evaluation cohort and the selected tracers.
                </Typography>
              </div>
              <div className="comparison-metrics">
                {experiment.comparisons.map((comparison) => <ExperimentDifferenceCard key={comparison.label} comparison={comparison}
                  precisionTarget={experiment.config.precision_target_pp} />)}
              </div>
            </section>
          )}
          {experiment.policy_metrics_by_reward && (
            <div className="simulator-fields">
              <TextField select size="small" label="Practice metrics reward" value={metricsReward}
                onChange={(event) => setMetricsReward(event.target.value as PolicyReward)}>
                {policyRewards.map((mode) => <MenuItem key={mode} value={mode}>{rewardLabels[mode]}</MenuItem>)}
              </TextField>
            </div>
          )}
          <PracticeDifficultyCard groups={difficultyGroups}
            description="Policy counts are pooled across training seeds. Uniform counts come from one evaluation per estimator." />
          <BatchConceptMastery byEstimator={policyMetrics?.estimated_mastery_by_concept} names={experiment.concept_names ?? {}}
            policyName={policyName} />
          {experiment.policy_runs.length > 0 && (
            <Paper component="details" variant="outlined" className="experiment-raw">
              <summary>Individual {policyName} runs ({experiment.policy_runs.length})</summary>
              <div className="experiment-table-scroll">
                <table className="comparison-values" aria-label={`Individual ${policyName} reports`}>
                  <thead><tr><th scope="col">Estimator</th><th scope="col">Reward</th><th scope="col">Seed</th><th scope="col">Delayed accuracy</th>
                    <th scope="col">Mean gain</th><th scope="col">Uniform gain</th><th scope="col">{policyName} vs. uniform</th><th scope="col">Report</th></tr></thead>
                  <tbody>
                    {experiment.policy_runs.map((run) => ({ ...run, ...batchPolicyRunMetrics(run) })).map((run) => (
                      <tr key={run.path}>
                        <th scope="row">{experimentModeLabels[run.mode]}</th><td>{rewardLabels[run.reward_mode ?? 'mastery-change']}</td><td>{run.seed}</td>
                        <td>{formatPlotValue(run.delayed, '%')}</td><td>{formatPlotValue(run.gain, 'pp')}</td>
                        <td>{formatPlotValue(experiment.uniform[run.mode]?.mean_gain_pp ?? null, 'pp')}</td>
                        <td>{formatPlotValue(run.advantage, 'pp')}</td>
                        <td>{experiment.status === 'running' ? 'Available after training' : (
                          <Button size="small" disabled={openingReport !== null} onClick={() => { void openReport(run.path) }}>
                            {openingReport === run.path ? 'Opening…' : 'Open report'}
                          </Button>
                        )}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Paper>
          )}
          <Paper component="details" variant="outlined" className="experiment-raw">
            <summary>Settings, seeds, and selected checkpoints</summary>
            <pre>{JSON.stringify({
              config: experiment.config, concept_order: experiment.concept_order, question_bank_sha256: experiment.question_bank_sha256,
              seeds: experiment.seeds, selected_dkt_checkpoints: experiment.dkt.selected,
            }, null, 2)}</pre>
          </Paper>
        </div>
      )}
    </>
  )
}

function parseSimulationRun(response: SimulationRunResponse): SimulationRun {
  return {
    completedAt: response.completed_at,
    report: parseExperimentReport(JSON.stringify(response.report, null, 2), 'Simulator run'),
  }
}

function MasteryDecayPreview({ latestMastery }: { latestMastery: number | undefined }) {
  const [startingPercent, setStartingPercent] = useState('')
  const [projection, setProjection] = useState<DecayProjection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const defaultMastery = latestMastery ?? 0.8
  const finalMastery = projection?.points.at(-1)?.mastery
  const startingMastery = projection?.points[0]?.mastery

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    try {
      setProjection(await requestSimulator<DecayProjection>('/mastery/decay', {
        starting_mastery: startingPercent === '' ? defaultMastery : Number(startingPercent) / 100,
      }))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not calculate mastery decay.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Paper component="section" variant="outlined" className="chart-panel simulator-panel" aria-labelledby="decay-heading">
      <Typography component="h2" variant="h6" id="decay-heading">24-hour mastery preview</Typography>
      <form className="simulator-preview-form" onSubmit={preview}>
        <TextField
          label="Starting mastery (%)"
          type="number"
          size="small"
          value={startingPercent}
          placeholder={(defaultMastery * 100).toFixed(2)}
          helperText={latestMastery === undefined ? 'Default 80% example' : 'Default from the latest saved estimate'}
          slotProps={{ htmlInput: { min: 0, max: 100, step: 'any' }, inputLabel: { shrink: true } }}
          onChange={(event) => { setStartingPercent(event.target.value); setProjection(null) }}
          disabled={loading}
        />
        <Button type="submit" variant="outlined" disabled={loading}>{loading ? 'Calculating…' : 'Simulate 24 hours'}</Button>
      </form>
      {error && <Alert severity="error">{error}</Alert>}
      {projection && startingMastery !== undefined && finalMastery !== undefined && (
        <div role="status">
          <Typography variant="body2">
            <strong>{masteryPercent(startingMastery)} → {masteryPercent(finalMastery)}</strong>
            {' · Drop of ' + ((startingMastery - finalMastery) * 100).toFixed(2) + ' pp'}
          </Typography>
          {projection.points.map(({ hours, mastery }) => (
            <div className="assessment-score" key={hours}>
              <span>{hours} h</span>
              <span className="assessment-track" aria-hidden="true">
                <span className="delayed" style={{ width: mastery * 100 + '%' }} />
              </span>
              <strong>{masteryPercent(mastery)}</strong>
            </div>
          ))}
          <Typography variant="body2" color="text.secondary" className="simulator-timestamp">
            {projection.half_life_hours}-hour half-life
          </Typography>
        </div>
      )}
    </Paper>
  )
}

function useSimulationRun(visible: boolean) {
  const [submitting, setSubmitting] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const [failure, setFailure] = useState<{ learnerId: number | null, message: string } | null>(null)
  const [submitted, setSubmitted] = useState<{ learnerId: number | null, run: SimulationRun } | null>(null)

  useEffect(() => {
    if (!visible) return
    const request = new AbortController()
    let timer: number | undefined
    async function refresh() {
      try {
        const active = await requestSimulator<{ single_run_id: string | null }>('/training/active', undefined, request.signal)
        if (!request.signal.aborted) setJobId(active.single_run_id)
      } catch {
        // A transient status error can be retried without interrupting the submitted run.
      }
      if (!request.signal.aborted) timer = window.setTimeout(() => { void refresh() }, 1000)
    }
    void refresh()
    return () => { request.abort(); window.clearTimeout(timer) }
  }, [visible, submitting])

  async function start(learnerId: number | null, parameters: object) {
    setSubmitting(true)
    setStopped(false)
    setFailure(null)
    try {
      const result = await requestSimulator<SimulationRunResponse | { status: 'cancelled' }>('/runs', {
        ...parameters, learner_id: learnerId,
      })
      if ('status' in result) {
        setStopped(true)
      } else {
        setSubmitted({ learnerId, run: parseSimulationRun(result) })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The simulator run failed.'
      setFailure({ learnerId, message })
    } finally {
      setSubmitting(false)
    }
  }

  return { running: submitting || jobId !== null, jobId, stopped, failure, submitted, start, markStopped: () => {
    setStopped(true)
    setJobId(null)
  } }
}

function SimulatorConceptScope({ concepts, selected, onSelect, nameFor }: {
  concepts: CurriculumConcept[], selected: number[], onSelect: (ids: number[]) => void, nameFor: (id: number) => string,
}) {
  const [draft, setDraft] = useState<number[] | null>(null)
  const all = concepts.map(({ concept_id }) => concept_id)

  return (
    <Paper component="section" variant="outlined" className="comparison-key simulator-scope" aria-labelledby="training-concepts-heading">
      <div className="chart-header simulator-scope-header">
        <div>
          <Typography component="h2" variant="h6" id="training-concepts-heading">Training concepts</Typography>
          <Typography variant="body2" color="text.secondary" role="status">{selected.length} of {all.length} selected for single runs and batch experiments</Typography>
          {selected.length > 0 && selected.length <= 3 && (
            <Typography variant="body2" color="text.secondary">{selected.map(nameFor).join(' · ')}</Typography>
          )}
        </div>
        <div className="practice-heading-actions">
          <Button variant="outlined" disabled={!all.length} onClick={() => setDraft(selected)}>Choose concepts</Button>
          <Button disabled={!all.length || selected.length === all.length} onClick={() => onSelect(all)}>Select all concepts</Button>
        </div>
      </div>
      {draft !== null && (
        <Dialog open fullWidth maxWidth="sm" aria-labelledby="choose-training-concepts-heading" onClose={() => setDraft(null)}>
          <DialogTitle id="choose-training-concepts-heading">Choose training concepts</DialogTitle>
          <DialogContent dividers>
            <List disablePadding aria-label="Training concept choices">
              {concepts.map(({ concept_id }) => {
                const chosen = draft.includes(concept_id)
                return (
                  <ListItemButton key={concept_id} aria-pressed={chosen} selected={chosen}
                    onClick={() => setDraft(draft.includes(concept_id) ? draft.filter((id) => id !== concept_id) : [...draft, concept_id])}>
                    <ListItemIcon>{chosen ? <CheckBoxRounded color="primary" /> : <CheckBoxOutlineBlankRounded />}</ListItemIcon>
                    <ListItemText primary={nameFor(concept_id)} />
                  </ListItemButton>
                )
              })}
            </List>
          </DialogContent>
          <DialogActions className="report-dialog-actions">
            <Button onClick={() => setDraft(draft.length === all.length ? [] : all)}>
              {draft.length === all.length ? 'Clear selection' : 'Select all'}
            </Button>
            <Button onClick={() => setDraft(null)}>Cancel</Button>
            <Button variant="contained" disabled={!draft.length} onClick={() => {
              onSelect(all.filter((id) => draft.includes(id)))
              setDraft(null)
            }}>Apply selection</Button>
          </DialogActions>
        </Dialog>
      )}
    </Paper>
  )
}

function Simulator({ learnerId, displayName, concept, concepts, nameFor, onSelectConcept, onOpenReport, simulation }: {
  learnerId: number | null
  displayName: string
  concept: number
  concepts: CurriculumConcept[]
  nameFor: (id: number) => string
  onSelectConcept: (id: number) => void
  onOpenReport: (report: ExperimentReport) => void
  simulation: ReturnType<typeof useSimulationRun>
}) {
  const [algorithm, setAlgorithm] = useState('dqn')
  const runForm = useRef<HTMLFormElement>(null)
  const [architecture, setArchitecture] = useState('standard')
  const [rewardMode, setRewardMode] = useState<PolicyReward>('mastery-change')
  const [masteryEstimator, setMasteryEstimator] = useState('smoothed')
  const [includeDifficulty, setIncludeDifficulty] = useState(false)
  const [dktEpochs, setDktEpochs] = useState('5')
  const [dktHiddenLayers, setDktHiddenLayers] = useState<string[]>([])
  const [secondGruLayer, setSecondGruLayer] = useState(false)
  const [earlyStopping, setEarlyStopping] = useState(false)
  const [dktPatience, setDktPatience] = useState(String(defaultDktPatience))
  const [trainingConceptIds, setTrainingConceptIds] = useState(() => {
    const saved = readPreference(simulatorScopeStorageKey, [2, 9, 11])
    return Array.isArray(saved) ? saved : [2, 9, 11]
  })
  const [parameters, setParameters] = useState({
    episodes: '300', eval_learners: '60', practice_steps: '12', delay_hours: '24', seed: '42', eval_seed: '42',
  })
  const [saved, setSaved] = useState<{ learnerId: number, run: SimulationRun | null, error?: string } | null>(null)
  const { running, jobId, stopped, failure, submitted, markStopped } = simulation
  const metricsResult = useLearnerConceptMetrics(learnerId, concept)
  const metrics = metricsResult?.metrics
  const latestMastery = metrics?.mastery_estimates.at(-1)

  useEffect(() => {
    if (learnerId === null) return
    const request = new AbortController()
    requestSimulator<{ result: SimulationRunResponse | null }>('/learners/' + learnerId + '/latest', undefined, request.signal)
      .then(({ result }) => {
        if (!request.signal.aborted) setSaved({ learnerId, run: result ? parseSimulationRun(result) : null })
      })
      .catch(() => {
        if (!request.signal.aborted) setSaved({ learnerId, run: null, error: 'Saved simulator reports are unavailable.' })
      })
    return () => request.abort()
  }, [learnerId])

  const learnerHistory = saved?.learnerId === learnerId ? saved : null
  const latestRun = submitted?.learnerId === learnerId && (
    !learnerHistory?.run || Date.parse(submitted.run.completedAt) >= Date.parse(learnerHistory.run.completedAt)
  ) ? submitted.run : learnerHistory?.run
  const selectedConceptIds = concepts.map(({ concept_id }) => concept_id).filter((id) => trainingConceptIds.includes(id))
  const policySettings = {
    algorithm, architecture: algorithm === 'ppo' ? 'standard' : architecture,
    episodes: Number(parameters.episodes), practice_steps: Number(parameters.practice_steps),
    delay_hours: Number(parameters.delay_hours), seed: Number(parameters.seed), eval_seed: Number(parameters.eval_seed),
    concept_ids: selectedConceptIds,
  }

  function validatePolicySettings() {
    for (const { name, label } of simulationNumberInputs) {
      if (name === 'eval_learners') continue
      const input = runForm.current?.elements.namedItem(name)
      if (input instanceof HTMLInputElement && !input.reportValidity()) {
        return `${label} · ${input.validationMessage}`
      }
    }
    return null
  }

  function runSimulator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running || !selectedConceptIds.length) return
    const ktTraining = masteryEstimator === 'train-dkt' ? (includeDifficulty ? 'difficulty' : 'standard') : null
    void simulation.start(learnerId, {
      ...policySettings,
      reward_mode: rewardMode,
      use_kt_checkpoint: masteryEstimator === 'checkpoint',
      kt_training: ktTraining,
      ...(ktTraining && {
        dkt_epochs: Number(dktEpochs), dkt_hidden_layers: dktHiddenLayers.map(Number),
        dkt_gru_layers: secondGruLayer ? 2 : 1,
        dkt_early_stopping: earlyStopping,
        ...(earlyStopping && { dkt_early_stopping_patience: Number(dktPatience) }),
      }),
      eval_learners: Number(parameters.eval_learners),
    })
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <Typography component="h1" variant="h3">Simulator</Typography>
          <Typography color="text.secondary">Train a question-selection policy and compare it with uniform selection on simulated learners.</Typography>
        </div>
      </div>
      <SimulatorConceptScope concepts={concepts} selected={selectedConceptIds} nameFor={nameFor} onSelect={(ids) => {
        setTrainingConceptIds(ids)
        savePreference(simulatorScopeStorageKey, ids)
      }} />
      <div className="simulator-layout">
        <div className="simulator-stack">
          <Paper component="form" ref={runForm} variant="outlined" className="chart-panel simulator-panel" onSubmit={runSimulator} aria-labelledby="run-heading">
            <Typography component="h2" variant="h6" id="run-heading">Run simulator</Typography>
            <div className="simulator-fields">
              <TextField select label="Algorithm" size="small" value={algorithm} disabled={running} onChange={(event) => setAlgorithm(event.target.value)}>
                <MenuItem value="dqn">DQN</MenuItem>
                <MenuItem value="double-dqn">Double DQN</MenuItem>
                <MenuItem value="ppo">PPO</MenuItem>
              </TextField>
              {algorithm !== 'ppo' && <TextField select label="Network architecture" size="small" value={architecture} disabled={running} onChange={(event) => setArchitecture(event.target.value)}>
                <MenuItem value="standard">Standard</MenuItem>
                <MenuItem value="dueling">Dueling</MenuItem>
              </TextField>}
              <TextField select label="Reward" size="small" value={rewardMode} disabled={running}
                onChange={(event) => setRewardMode(event.target.value as PolicyReward)}>
                {policyRewards.map((reward) => <MenuItem key={reward} value={reward}>{rewardLabels[reward]}</MenuItem>)}
              </TextField>
              <TextField select label="Mastery estimator" size="small" value={masteryEstimator} disabled={running} onChange={(event) => setMasteryEstimator(event.target.value)}>
                <MenuItem value="smoothed">Smoothed correctness</MenuItem>
                <MenuItem value="checkpoint">Configured DKT checkpoint</MenuItem>
                <MenuItem value="train-dkt">Train DKT</MenuItem>
              </TextField>
              {simulationNumberInputs.map(({ name, label, min, ...limits }) => (
                <TextField
                  key={name}
                  name={name}
                  label={label}
                  type="number"
                  size="small"
                  required
                  value={parameters[name]}
                  disabled={running}
                  slotProps={{ htmlInput: { min, step: 1, ...limits } }}
                  onChange={(event) => setParameters((current) => ({ ...current, [name]: event.target.value }))}
                />
              ))}
            </div>
            {masteryEstimator === 'train-dkt' && (
              <>
                <div className="simulator-fields">
                  <TextField label="DKT epochs" size="small" type="number" required value={dktEpochs} disabled={running}
                    helperText={earlyStopping ? 'Maximum epochs with early stopping' : undefined}
                    slotProps={{ htmlInput: { min: 1, step: 1 } }} onChange={(event) => setDktEpochs(event.target.value)} />
                  <FormControlLabel label="Early stopping" control={<Checkbox checked={earlyStopping} disabled={running}
                    onChange={(event) => setEarlyStopping(event.target.checked)} />} />
                  <FormControlLabel label="Second GRU layer" control={<Switch checked={secondGruLayer} disabled={running}
                    onChange={(event) => setSecondGruLayer(event.target.checked)} />} />
                  <FormControlLabel label="Include question difficulty" control={<Switch checked={includeDifficulty} disabled={running}
                    onChange={(event) => setIncludeDifficulty(event.target.checked)} />} />
                  {earlyStopping && <DktPatienceField value={dktPatience} disabled={running} onChange={setDktPatience} />}
                </div>
                <DktHiddenLayerFields layers={dktHiddenLayers} disabled={running} onChange={setDktHiddenLayers} />
              </>
            )}
            <div className="simulator-action">
              <Button type="submit" variant="contained" disabled={running || !selectedConceptIds.length} startIcon={running ? <CircularProgress size={15} color="inherit" /> : undefined}>
                {running ? 'Running simulator…' : 'Run simulator'}
              </Button>
              {jobId && <StopTrainingButton key={jobId} jobId={jobId} onStopped={markStopped} />}
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {learnerId === null ? 'Guest runs are available in this tab.' : 'Save the latest report with ' + displayName + '.'}
              </Typography>
            </div>
            {failure?.learnerId === learnerId && <Alert severity="error">{failure.message}</Alert>}
            {stopped && <Alert severity="info">{trainingStoppedMessage}</Alert>}
          </Paper>
          <RunExperimentPanel policySettings={policySettings} validatePolicySettings={validatePolicySettings} singleRunning={running} />
          <Paper component="section" variant="outlined" className="chart-panel simulator-panel" aria-labelledby="latest-run-heading">
            <Typography component="h2" variant="h6" id="latest-run-heading">Latest simulator run</Typography>
            {latestRun ? (
              <>
                <Typography variant="body2" color="text.secondary" role="status">
                  {latestRun.report.policyName} · {rewardLabels[latestRun.report.rewardMode]} reward · {simulatorDateFormat.format(new Date(latestRun.completedAt))}
                  {latestRun.report.beliefEstimator && ` · ${latestRun.report.beliefEstimator}`}
                  {latestRun.report.conceptCount !== null && ` · ${latestRun.report.conceptCount} ${latestRun.report.conceptCount === 1 ? 'concept' : 'concepts'}`}
                </Typography>
                {latestRun.report.archivePath && (
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                    Saved to <code>{latestRun.report.archivePath}</code>
                  </Typography>
                )}
                <dl className="simulator-metrics">
                  <div><dt>Mean delayed accuracy</dt><dd>{latestRun.report.policy.mean_delayed_pct.toFixed(2)}%</dd></div>
                  <div><dt>Mean gain</dt><dd>{gainFormat.format(latestRun.report.policy.mean_gain_pp)} pp</dd></div>
                  <div><dt>Difference from uniform</dt><dd>{gainFormat.format(latestRun.report.advantage)} pp</dd></div>
                  <div><dt>Evaluated learners</dt><dd>{latestRun.report.policy.learners}</dd></div>
                  {latestRun.report.ktLogLoss !== null && (
                    <div><dt>DKT next-answer log loss</dt><dd>{latestRun.report.ktLogLoss.toFixed(4)}</dd></div>
                  )}
                </dl>
                <Button variant="outlined" href="#/results" onClick={() => onOpenReport(latestRun.report)}>View full report</Button>
              </>
            ) : <Typography color="text.secondary" role="status">{learnerHistory?.error ?? 'N/A'}</Typography>}
          </Paper>
          {latestRun && latestRun.report.ktEpochLoss.length > 0 && (
            <DKTTrainingLoss series={[{ color: '#aee3b0', history: latestRun.report.ktEpochLoss }]} />
          )}
        </div>
        <div className="simulator-stack">
          <Paper component="section" variant="outlined" className="chart-panel simulator-panel" aria-labelledby="latest-metrics-heading">
            <Typography component="h2" variant="h6" id="latest-metrics-heading">Latest learner metrics</Typography>
            <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{displayName}</Typography>
            <ConceptPicker concept={concept} concepts={concepts} nameFor={nameFor} onSelect={onSelectConcept} />
            <dl className="simulator-metrics">
              <div><dt>Estimated mastery</dt><dd>{masteryPercent(latestMastery)}</dd></div>
              <div><dt>Estimated retention</dt><dd>{masteryPercent(metrics?.latest_estimated_retention)}</dd></div>
              <div><dt>Saved responses</dt><dd>{metrics?.recorded_responses || 'N/A'}</dd></div>
              <div><dt>Estimate saved</dt><dd>{metrics?.latest_estimated_at ? simulatorDateFormat.format(new Date(metrics.latest_estimated_at)) : 'N/A'}</dd></div>
            </dl>
            {metricsResult?.metrics === null && <Alert severity="warning">Saved learner metrics are unavailable.</Alert>}
          </Paper>
          <MasteryDecayPreview key={learnerId + ':' + concept} latestMastery={latestMastery} />
        </div>
      </div>
    </>
  )
}

export default function App() {
  const compact = useMediaQuery('(max-width: 760px)')
  const [sidebarPreference, setSidebarPreference] = useState<boolean | null>(null)
  const sidebarOpen = sidebarPreference ?? !compact
  const [{ page, reportExperimentId }, setRoute] = useState(currentRoute)
  const [learners, setLearners] = useState<Learner[]>([])
  const [selectedLearner, setSelectedLearner] = useState(() => readPreference<number | null>(learnerStorageKey, null))
  const [learnersLoading, setLearnersLoading] = useState(true)
  const [learnerError, setLearnerError] = useState<string | null>(null)
  const [progressByLearner, setProgressByLearner] = useState(() => readPreference<LearnerProgress>(progressStorageKey, {}) ?? {})
  const [catalog, setCatalog] = useState<ConceptCatalog>({ status: 'loading', concepts: [] })
  const [practiceConcept, setPracticeConcept] = useState<CurriculumConcept | null>(null)
  const [load, setLoad] = useState<QuestionLoad>({ status: 'loading', questions: [] })
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [questionIndex, setQuestionIndex] = useState(0)
  const [draft, setDraft] = useState<number | null>(null)
  const [finished, setFinished] = useState(false)
  const [selectedConcept, setSelectedConcept] = useState(11)
  const [experimentReport, setExperimentReport] = useState<ExperimentReport | null>(null)
  const [comparisonRuns, setComparisonRuns] = useState<ComparisonRun[]>([])
  const [comparisonExperimentId, setComparisonExperimentId] = useState<string | null>(null)
  const simulation = useSimulationRun(page === 'simulator')

  useEffect(() => {
    const updateRoute = () => setRoute(currentRoute())
    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/question/learners', { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Learner request failed')
        const body: { learners: Learner[] } = await response.json()
        if (!request.signal.aborted) {
          setLearners(body.learners)
          setLearnerError(null)
          setSelectedLearner((current) => body.learners.some((learner) => learner.learner_id === current) ? current : null)
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setLearnerError('Learner list unavailable.')
      })
      .finally(() => {
        if (!request.signal.aborted) setLearnersLoading(false)
      })

    fetch('/api/question/curricula/' + curriculumId + '/concepts', { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Concept request failed')
        const body: { concepts: CurriculumConcept[] } = await response.json()
        if (!request.signal.aborted) setCatalog({ status: 'live', concepts: body.concepts })
      })
      .catch(() => {
        if (!request.signal.aborted) setCatalog({ status: 'sample', concepts: sampleConcepts })
      })
    return () => request.abort()
  }, [])

  useEffect(() => {
    savePreference(learnerStorageKey, selectedLearner)
  }, [selectedLearner])

  useEffect(() => {
    savePreference(progressStorageKey, progressByLearner)
  }, [progressByLearner])

  useEffect(() => {
    if (page !== 'practice' || load.status === 'live' || (load.status === 'sample' && load.recovery !== 'retrying')) return

    const request = new AbortController()
    const samples = practiceConcept
      ? sampleQuestions.filter((question) => question.concept_id === practiceConcept.concept_id)
      : sampleQuestions
    let retryTimer: number | undefined
    let delay = 1000
    let attempts = 0

    function scheduleRetry() {
      retryTimer = window.setTimeout(() => { void loadQuestions() }, delay)
      delay = Math.min(delay * 2, 8000)
    }

    async function loadQuestions() {
      if (request.signal.aborted) return
      attempts += 1
      let retryable = true
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)])
        const response = practiceConcept
          ? await fetch('/api/tutor/practice_questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              curriculum_id: curriculumId,
              concept_id: practiceConcept.concept_id,
              difficulty_tiers: practiceConcept.difficulty_tiers,
            }),
            signal,
          })
          : await fetch('/api/tutor/prelearn_test?learner_view=true', { signal })
        retryable = response.status === 502 || response.status === 503 || response.status === 504
        if (!response.ok) throw new Error('Tutor request failed')
        const body: { questions: Question[] } = await response.json()
        if (!Array.isArray(body.questions) || !body.questions.every((question) => question.options?.length)) {
          throw new Error('Tutor response is missing question options')
        }
        if (request.signal.aborted) return

        // Keep any sample answers visible until the learner chooses to switch.
        if (load.status === 'sample' && load.questions.length) {
          setLoad({ ...load, recovery: body.questions })
        } else {
          setLoad({ status: 'live', questions: body.questions })
          setAnswers({})
          setQuestionIndex(0)
          setDraft(null)
          setFinished(false)
        }
      } catch {
        if (request.signal.aborted) return
        if (retryable && (load.status === 'sample' || attempts < 3)) {
          scheduleRetry()
        } else {
          setLoad({ status: 'sample', questions: samples, recovery: retryable ? 'retrying' : 'manual' })
        }
      }
    }

    if (load.status === 'sample') scheduleRetry()
    else retryTimer = window.setTimeout(() => { void loadQuestions() }, 0)
    return () => {
      request.abort()
      window.clearTimeout(retryTimer)
    }
  }, [page, practiceConcept, load])

  useEffect(() => {
    if (!compact || !sidebarOpen) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarPreference(false)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [compact, sidebarOpen])

  const questions = load.questions
  const question = questions[questionIndex]
  const previousAnswer = question ? answers[questionKey(question)] : undefined
  const selected = draft ?? previousAnswer ?? null
  const answered = questions.filter((item) => answers[questionKey(item)] !== undefined).length
  const learnerKey = curriculumId + ':' + (selectedLearner ?? 'guest')
  const practiceProgressKey = learnerKey + ':' + (load.status === 'sample' ? 'sample' : 'live')
  const mapProgressKey = learnerKey + ':' + (catalog.status === 'sample' ? 'sample' : 'live')
  const mapProgress = progressByLearner[mapProgressKey] ?? {}
  const activeLearner = learners.find((learner) => learner.learner_id === selectedLearner)
  const displayName = selectedLearner === null ? 'Guest learner' : activeLearner?.name ?? 'Learner ' + selectedLearner

  function nameForConcept(id: number) {
    const concept = catalog.concepts.find((item) => item.concept_id === id)
    return concept ? curriculumConceptName(concept) : conceptNames[id] ?? 'Concept ' + id
  }

  const concepts = [...new Set(questions.map((item) => item.concept_id))].map((id) => {
    const items = questions.filter((item) => item.concept_id === id)
    return {
      id, name: nameForConcept(id), total: items.length,
      answered: items.filter((item) => answers[questionKey(item)] !== undefined).length,
    }
  })

  function goToQuestion(index: number) {
    setQuestionIndex(index)
    setDraft(null)
    setFinished(false)
  }

  function saveAnswer() {
    if (!question || selected === null) return
    const currentAnswers = { ...answers, [questionKey(question)]: selected }
    setAnswers(currentAnswers)
    const completedConcept = questions.every(
      (item) => item.concept_id !== question.concept_id || currentAnswers[questionKey(item)] !== undefined,
    )
    setProgressByLearner((current) => {
      const learnerProgress = current[practiceProgressKey] ?? {}
      const previous = learnerProgress[question.concept_id]
      const previousStatus = savedConceptStatus(previous)
      const status = previousStatus === 'completed' || completedConcept ? 'completed' : 'attempted'
      const questionIds = typeof previous === 'object' ? previous.questionIds : []
      const repeatedQuestion = questionIds.includes(question.question_id)
      if (repeatedQuestion && status === previousStatus) return current
      return {
        ...current,
        [practiceProgressKey]: {
          ...learnerProgress,
          [question.concept_id]: {
            status,
            questionIds: repeatedQuestion ? questionIds : [...questionIds, question.question_id],
          },
        },
      }
    })
    if (questionIndex + 1 === questions.length) {
      setFinished(true)
    } else {
      goToQuestion(questionIndex + 1)
    }
  }

  function retryQuestions() {
    if (load.status === 'sample') {
      if (Array.isArray(load.recovery)) {
        setLoad({ status: 'live', questions: load.recovery })
        setAnswers({})
        goToQuestion(0)
        return
      }
      setLoad({ ...load, recovery: 'retrying' })
    } else {
      setLoad({ status: 'loading', questions: [] })
    }
  }

  function startPractice(concept: CurriculumConcept | null) {
    setPracticeConcept(concept)
    if (concept) setSelectedConcept(concept.concept_id)
    setLoad({ status: 'loading', questions: [] })
    setAnswers({})
    goToQuestion(0)
    window.location.hash = '#/practice'
  }

  function selectLearner(id: number | null) {
    if (id === selectedLearner) return
    setSelectedLearner(id)
    setAnswers({})
    goToQuestion(0)
  }

  async function addLearner(name: string) {
    const response = await fetch('/api/question/learners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    if (!response.ok) throw await readApiError(response, 'Could not add learner. Try again.')
    const learner: Learner = await response.json()
    setLearners((current) => [...current, learner])
    selectLearner(learner.learner_id)
  }

  async function deleteLearner(id: number) {
    const response = await fetch('/api/question/learners/' + id, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) throw await readApiError(response, 'Could not delete learner. Try again.')

    setLearners((current) => current.filter((learner) => learner.learner_id !== id))
    setProgressByLearner((current) => Object.fromEntries(
      Object.entries(current).filter(([key]) => key.split(':')[1] !== String(id)),
    ))
    if (selectedLearner === id) selectLearner(null)
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        Skip to content
      </a>
      <div className={sidebarOpen ? 'app-shell sidebar-open' : 'app-shell sidebar-collapsed'}>
        <NavBar
          activePage={page}
          open={sidebarOpen}
          learners={learners}
          selectedLearner={selectedLearner}
          activeName={displayName}
          learnersLoading={learnersLoading}
          learnerError={learnerError}
          onSelectLearner={selectLearner}
          onAddLearner={addLearner}
          onDeleteLearner={deleteLearner}
          onNavigate={() => { if (compact) setSidebarPreference(false) }}
        />
        {compact && sidebarOpen && (
          <button type="button" className="sidebar-backdrop" aria-label="Close sidebar" onClick={() => setSidebarPreference(false)} />
        )}
        <div className="workspace">
          <header className="topbar">
            <div className="topbar-title">
              <IconButton
                aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
                aria-controls="learner-sidebar"
                aria-expanded={sidebarOpen}
                onClick={() => setSidebarPreference(!sidebarOpen)}
                size="small"
              >
                {sidebarOpen ? <MenuOpenRounded /> : <MenuRounded />}
              </IconButton>
              <span>Learner workspace</span>
            </div>
            {page === 'practice' && (
              <span className={'connection-status ' + load.status} role="status">
                <span aria-hidden="true" />
                {load.status === 'sample' && !load.questions.length ? 'Tutor unavailable' : statusText[load.status]}
              </span>
            )}
          </header>
          <main id="main-content" className="page-content" tabIndex={-1}>
            {page === 'practice' ? (
              <>
                <div className="page-heading">
                  <div>
                    <Typography component="h1" variant="h3">
                      {practiceConcept ? curriculumConceptName(practiceConcept) : 'Practice reinforcement learning'}
                    </Typography>
                    <Typography color="text.secondary">
                      {practiceConcept ? 'Practice this concept and track your progress on the concept map.'
                        : 'Answer the prelearn questions and review your progress by concept.'}
                    </Typography>
                  </div>
                  {practiceConcept && (
                    <div className="practice-heading-actions">
                      <Button variant="outlined" onClick={() => startPractice(null)}>Prelearn questions</Button>
                      <LiveQuestionButton key={`${practiceConcept.concept_id}:${selectedLearner}`} concept={practiceConcept}
                        conceptName={curriculumConceptName(practiceConcept)} learnerId={selectedLearner} />
                    </div>
                  )}
                </div>
                {load.status === 'sample' && (
                  <Alert
                    severity="info"
                    className="sample-alert"
                    action={
                      <Button color="inherit" size="small" onClick={retryQuestions}>
                        {Array.isArray(load.recovery) ? 'Load live questions' : 'Retry connection'}
                      </Button>
                    }
                  >
                    {Array.isArray(load.recovery) ? 'The tutor is back online. You can finish the sample questions or load the live set.'
                      : load.recovery === 'retrying' ? (questions.length ? 'Sample questions are available while the tutor reconnects.' : 'Waiting for the tutor to reconnect.')
                      : (questions.length ? 'Live questions are unavailable. You can practice with sample questions.' : 'Live questions are unavailable. Try connecting again.')}
                  </Alert>
                )}
                <div className="practice-grid">
                  {load.status === 'loading' ? (
                    <Paper variant="outlined" className="question-state">
                      <CircularProgress size={24} />
                      <Typography>Loading questions…</Typography>
                    </Paper>
                  ) : finished ? (
                    <Paper variant="outlined" className="question-state completion-card" role="status">
                      <CheckCircleOutlineRounded color="primary" fontSize="large" />
                      <Typography component="h2" variant="h5">Practice complete</Typography>
                      <Typography color="text.secondary">{answered} responses recorded in this session.</Typography>
                      <div className="completion-actions">
                        <Button onClick={() => goToQuestion(0)}>Review responses</Button>
                        <Button variant="contained" href="#/map">View concept map</Button>
                      </div>
                    </Paper>
                  ) : question ? (
                    <QuestionCard
                      question={question}
                      conceptName={nameForConcept(question.concept_id)}
                      currentIndex={questionIndex}
                      total={questions.length}
                      selected={selected}
                      onSelect={setDraft}
                      onPrevious={() => goToQuestion(questionIndex - 1)}
                      onSubmit={saveAnswer}
                    />
                  ) : (
                    <Paper variant="outlined" className="question-state">
                      <Typography component="h2" variant="h5">No questions available</Typography>
                      <Button onClick={retryQuestions}>Load again</Button>
                    </Paper>
                  )}
                  <QuestionPanel
                    total={questions.length}
                    answered={answered}
                    concepts={concepts}
                    onViewConcept={setSelectedConcept}
                  />
                </div>
              </>
            ) : page === 'map' ? (
              <>
                <div className="page-heading">
                  <div>
                    <Typography component="h1" variant="h3">Concept map</Typography>
                    <Typography color="text.secondary">Select a concept to practice. Arrows show prerequisite order.</Typography>
                  </div>
                </div>
                {catalog.status === 'sample' && (
                  <Alert severity="info" className="sample-alert">The curriculum is unavailable. This map shows the sample concepts.</Alert>
                )}
                {catalog.status === 'loading' ? (
                  <Paper variant="outlined" className="question-state"><CircularProgress size={24} /><Typography>Loading concepts…</Typography></Paper>
                ) : catalog.concepts.length > 0 ? (
                  <ConceptMap
                    concepts={catalog.concepts}
                    progress={Object.fromEntries(Object.entries(mapProgress).map(
                      ([id, entry]) => [id, typeof entry === 'string' ? entry : entry.status],
                    ))}
                    nameFor={curriculumConceptName}
                    onStartPractice={startPractice}
                  />
                ) : (
                  <Alert severity="info">No concepts are available for this curriculum.</Alert>
                )}
                <Typography className="map-progress-note" variant="body2" color="text.secondary">
                  A concept is complete after you answer every question in a practice set. Progress is saved in this browser for each learner.
                </Typography>
              </>
            ) : page === 'simulator' ? (
              <Simulator
                learnerId={selectedLearner}
                displayName={displayName}
                concept={selectedConcept}
                concepts={catalog.concepts}
                nameFor={nameForConcept}
                onSelectConcept={setSelectedConcept}
                onOpenReport={setExperimentReport}
                simulation={simulation}
              />
            ) : page === 'results' ? (
              reportExperimentId ? (
                <BatchExperimentResults key={reportExperimentId} experimentId={reportExperimentId} backLabel="Back to reports"
                  onBack={() => window.location.assign('#/results')} onOpenReport={setExperimentReport} />
              ) : (
                <ExperimentResults report={experimentReport} onLoad={setExperimentReport} />
              )
            ) : page === 'comparison' ? (
              comparisonExperimentId ? (
                <BatchExperimentResults key={comparisonExperimentId} experimentId={comparisonExperimentId}
                  onBack={() => setComparisonExperimentId(null)} onOpenReport={setExperimentReport} />
              ) : (
                <ComparisonResults runs={comparisonRuns} onLoad={setComparisonRuns} onOpenExperiment={setComparisonExperimentId} />
              )
            ) : (
              <ConceptMetrics
                concept={selectedConcept}
                concepts={catalog.concepts}
                learnerId={selectedLearner}
                displayName={displayName}
                progress={mapProgress[selectedConcept]}
                usingSamples={catalog.status === 'sample'}
                nameFor={nameForConcept}
                onSelect={setSelectedConcept}
              />
            )}
          </main>
        </div>
      </div>
    </ThemeProvider>
  )
}

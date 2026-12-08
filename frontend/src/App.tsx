import { useEffect, useState } from 'react'
import CheckCircleOutlineRounded from '@mui/icons-material/CheckCircleOutlineRounded'
import MenuOpenRounded from '@mui/icons-material/MenuOpenRounded'
import MenuRounded from '@mui/icons-material/MenuRounded'
import {
  Alert, Button, CircularProgress, CssBaseline, IconButton, MenuItem,
  Paper, TextField, ThemeProvider, Tooltip, Typography, createTheme, useMediaQuery,
} from '@mui/material'
import NavBar from './components/NavBar'
import type { Learner, Page } from './components/NavBar'
import QuestionPanel, { ConceptMap, ConceptStatus } from './components/QuestionPanel'
import type { ConceptProgressStatus, CurriculumConcept } from './components/QuestionPanel'
import QuestionCard from './QuestionCard'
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

type QuestionLoad = {
  status: 'loading' | 'live' | 'sample'
  questions: Question[]
}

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
}

type MetricsResult = {
  learnerId: number
  conceptId: number
  metrics: StoredConceptMetrics | null
}

const statusText = { loading: 'Connecting to tutor', live: 'Tutor connected', sample: 'Sample questions' }
const masteryAxis = [100, 75, 50, 25, 0]

function currentPage(): Page {
  if (window.location.hash === '#/map') return 'map'
  return window.location.hash === '#/metrics' ? 'metrics' : 'practice'
}

function curriculumConceptName(concept: CurriculumConcept) {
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

  const currentResult = result?.learnerId === learnerId && result.conceptId === concept ? result : null
  const metrics = currentResult?.metrics
  const series = metrics?.mastery_estimates.map((estimate) => Math.round(estimate * 100)) ?? []
  const conceptIds = [...new Set([...concepts.map((item) => item.concept_id), concept])]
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
        <Tooltip title="Available when the reinforcement learning service is connected">
          <span><Button className="training-button" variant="outlined" disabled>Run training</Button></span>
        </Tooltip>
      </div>
      <div className="metrics-filter">
        <TextField
          select
          label="Concept"
          size="small"
          value={concept}
          onChange={(event) => onSelect(Number(event.target.value))}
        >
          {conceptIds.map((id) => <MenuItem key={id} value={id}>{nameFor(id)}</MenuItem>)}
        </TextField>
      </div>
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

export default function App() {
  const compact = useMediaQuery('(max-width: 760px)')
  const [sidebarPreference, setSidebarPreference] = useState<boolean | null>(null)
  const sidebarOpen = sidebarPreference ?? !compact
  const [page, setPage] = useState<Page>(currentPage)
  const [learners, setLearners] = useState<Learner[]>([])
  const [selectedLearner, setSelectedLearner] = useState(() => readPreference<number | null>(learnerStorageKey, null))
  const [learnersLoading, setLearnersLoading] = useState(true)
  const [learnerError, setLearnerError] = useState<string | null>(null)
  const [progressByLearner, setProgressByLearner] = useState(() => readPreference<LearnerProgress>(progressStorageKey, {}) ?? {})
  const [catalog, setCatalog] = useState<ConceptCatalog>({ status: 'loading', concepts: [] })
  const [practiceConcept, setPracticeConcept] = useState<CurriculumConcept | null>(null)
  const [load, setLoad] = useState<QuestionLoad>({ status: 'loading', questions: [] })
  const [requestCount, setRequestCount] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [questionIndex, setQuestionIndex] = useState(0)
  const [draft, setDraft] = useState<number | null>(null)
  const [finished, setFinished] = useState(false)
  const [selectedConcept, setSelectedConcept] = useState(11)

  useEffect(() => {
    const updatePage = () => setPage(currentPage())
    window.addEventListener('hashchange', updatePage)
    return () => window.removeEventListener('hashchange', updatePage)
  }, [])

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/question/learners', { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Learner request failed')
        const body: { learners: Learner[] } = await response.json()
        if (!request.signal.aborted) {
          setLearners(body.learners)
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
    const request = new AbortController()
    const questionRequest = practiceConcept
      ? fetch('/api/tutor/practice_questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          curriculum_id: curriculumId,
          concept_id: practiceConcept.concept_id,
          difficulty_tiers: practiceConcept.difficulty_tiers,
        }),
        signal: request.signal,
      })
      : fetch('/api/tutor/prelearn_test?learner_view=true', { signal: request.signal })

    questionRequest
      .then(async (response) => {
        if (!response.ok) throw new Error('Tutor request failed')
        const body: { questions: Question[] } = await response.json()
        if (!Array.isArray(body.questions) || !body.questions.every((question) => question.options?.length)) {
          throw new Error('Tutor response is missing question options')
        }
        if (!request.signal.aborted) {
          setLoad({ status: 'live', questions: body.questions })
          setAnswers({})
          setQuestionIndex(0)
          setDraft(null)
          setFinished(false)
        }
      })
      .catch(() => {
        if (!request.signal.aborted) {
          const samples = practiceConcept
            ? sampleQuestions.filter((question) => question.concept_id === practiceConcept.concept_id)
            : sampleQuestions
          setLoad({ status: 'sample', questions: samples })
        }
      })
    return () => request.abort()
  }, [practiceConcept, requestCount])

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
    setLoad((current) => ({ ...current, status: 'loading' }))
    setRequestCount((count) => count + 1)
  }

  function startPractice(concept: CurriculumConcept | null) {
    setPracticeConcept(concept)
    if (concept) setSelectedConcept(concept.concept_id)
    setLoad({ status: 'loading', questions: [] })
    setAnswers({})
    goToQuestion(0)
    setRequestCount((count) => count + 1)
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
    if (!response.ok) throw new Error('Could not create learner')
    const learner: Learner = await response.json()
    setLearners((current) => [...current, learner])
    selectLearner(learner.learner_id)
  }

  async function deleteLearner(id: number) {
    const response = await fetch('/api/question/learners/' + id, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) throw new Error('Could not delete learner')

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
            <span className={'connection-status ' + load.status} role="status">
              <span aria-hidden="true" />
              {statusText[load.status]}
            </span>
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
                  {practiceConcept && <Button variant="outlined" onClick={() => startPractice(null)}>Prelearn questions</Button>}
                </div>
                {load.status === 'sample' && (
                  <Alert
                    severity="info"
                    className="sample-alert"
                    action={<Button color="inherit" size="small" onClick={retryQuestions}>Retry connection</Button>}
                  >
                    {questions.length
                      ? 'The tutor service is unavailable. This session uses sample questions.'
                      : 'The tutor service is unavailable. Retry to load questions for this concept.'}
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

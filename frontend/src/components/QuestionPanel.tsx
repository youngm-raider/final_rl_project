import { useEffect, useMemo, useRef } from 'react'
import { ButtonBase, LinearProgress, List, ListItemButton, Paper, Typography } from '@mui/material'

export type CurriculumConcept = {
  concept_id: number
  name: string
  description: string | null
  prerequisite_ids: number[]
  difficulty_tiers: number[]
}

export type ConceptProgressStatus = 'attempted' | 'completed'

export type ConceptProgress = {
  id: number
  name: string
  answered: number
  total: number
}

type QuestionPanelProps = {
  total: number
  answered: number
  concepts: ConceptProgress[]
  onViewConcept: (concept: number) => void
}

export default function QuestionPanel({ total, answered, concepts, onViewConcept }: QuestionPanelProps) {
  return (
    <Paper component="section" variant="outlined" className="progress-panel" aria-labelledby="progress-title">
      <Typography id="progress-title" component="h2" variant="h6">Session progress</Typography>
      <div className="progress-count">
        <strong>{answered}</strong><span> / {total} answered</span>
      </div>
      <LinearProgress variant="determinate" value={total ? answered / total * 100 : 0} aria-label="Session progress" />
      {concepts.length > 0 && (
        <List className="concept-progress-list" aria-label="View progress by concept" disablePadding>
          {concepts.map((concept) => (
            <ListItemButton
              key={concept.id}
              component="a"
              href="#/metrics"
              className="concept-progress-link"
              onClick={() => onViewConcept(concept.id)}
            >
              <span>{concept.name}</span>
              <span className="concept-progress-number">{concept.answered}/{concept.total}</span>
            </ListItemButton>
          ))}
        </List>
      )}
    </Paper>
  )
}

const nodeWidth = 176
const nodeHeight = 68
const horizontalGap = 20
const verticalGap = 38
const padding = 22

function layoutConcepts(concepts: CurriculumConcept[]) {
  const remaining = new Map(concepts.map((concept) => [concept.concept_id, concept]))
  const levels: CurriculumConcept[][] = []

  while (remaining.size) {
    const level = [...remaining.values()].filter(
      (concept) => concept.prerequisite_ids.every((id) => !remaining.has(id)),
    )
    // Keep a malformed curriculum viewable if it contains a cycle.
    if (!level.length) {
      levels.push([...remaining.values()])
      break
    }
    levels.push(level)
    for (const concept of level) remaining.delete(concept.concept_id)
  }

  const columns = Math.max(1, ...levels.map((level) => level.length))
  const width = columns * nodeWidth + (columns - 1) * horizontalGap + padding * 2
  const height = Math.max(1, levels.length) * (nodeHeight + verticalGap) - verticalGap + padding * 2
  const nodes = levels.flatMap((level, row) => {
    const rowWidth = level.length * nodeWidth + (level.length - 1) * horizontalGap
    return level.map((concept, column) => ({
      concept,
      x: (width - rowWidth) / 2 + column * (nodeWidth + horizontalGap),
      y: padding + row * (nodeHeight + verticalGap),
    }))
  })
  return { width, height, nodes }
}

const conceptStatusLabels = {
  'not-started': 'Not started',
  attempted: 'Attempted',
  completed: 'Completed',
  unavailable: 'No questions',
}

export function ConceptStatus({ status }: { status: keyof typeof conceptStatusLabels }) {
  return <span className={'map-status ' + status}><i aria-hidden="true" />{conceptStatusLabels[status]}</span>
}

export function ConceptMap({
  concepts, progress, nameFor, onStartPractice,
}: {
  concepts: CurriculumConcept[]
  progress: Record<number, ConceptProgressStatus>
  nameFor: (concept: CurriculumConcept) => string
  onStartPractice: (concept: CurriculumConcept) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height, nodes } = useMemo(() => layoutConcepts(concepts), [concepts])

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return

    const ratio = window.devicePixelRatio || 1
    element.width = Math.ceil(width * ratio)
    element.height = Math.ceil(height * ratio)
    context.scale(ratio, ratio)
    context.strokeStyle = '#60766a'
    context.fillStyle = '#789286'
    context.lineWidth = 1.5
    const positions = new Map(nodes.map((node) => [node.concept.concept_id, node]))

    for (const target of nodes) {
      for (const id of target.concept.prerequisite_ids) {
        const source = positions.get(id)
        if (!source || source.y >= target.y) continue
        const x1 = source.x + nodeWidth / 2
        const y1 = source.y + nodeHeight
        const x2 = target.x + nodeWidth / 2
        const y2 = target.y - 3
        const bend = (y1 + y2) / 2
        context.beginPath()
        context.moveTo(x1, y1)
        context.bezierCurveTo(x1, bend, x2, bend, x2, y2 - 5)
        context.stroke()
        context.beginPath()
        context.moveTo(x2, y2)
        context.lineTo(x2 - 4, y2 - 7)
        context.lineTo(x2 + 4, y2 - 7)
        context.closePath()
        context.fill()
      }
    }
  }, [width, height, nodes])

  return (
    <Paper component="section" variant="outlined" className="concept-map-panel" aria-label="Concept prerequisites">
      <div className="concept-map-legend">
        {Object.entries(conceptStatusLabels).map(([status, label]) => (
          <span key={status} className={'map-status ' + status}><i aria-hidden="true" />{label}</span>
        ))}
      </div>
      <div className="concept-map-scroll">
        <div className="concept-map-board" style={{ width, height }}>
          <canvas ref={canvas} aria-hidden="true" style={{ width, height }} />
          {nodes.map(({ concept, x, y }) => {
            const available = concept.difficulty_tiers.length > 0
            const status = available ? progress[concept.concept_id] ?? 'not-started' : 'unavailable'
            return (
              <ButtonBase
                key={concept.concept_id}
                className={'concept-node ' + status}
                style={{ left: x, top: y, width: nodeWidth, height: nodeHeight }}
                disabled={!available}
                title={concept.description ?? undefined}
                onClick={() => onStartPractice(concept)}
              >
                <strong>{nameFor(concept)}</strong>
                <ConceptStatus status={status} />
              </ButtonBase>
            )
          })}
        </div>
      </div>
    </Paper>
  )
}

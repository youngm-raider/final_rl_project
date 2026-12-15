import { Button, Chip, Paper, Typography } from '@mui/material'
import AnswerInput from './AnswerInput'
import type { QuestionOption } from './AnswerInput'

export type Question = {
  curriculum_id: number
  question_id: number
  concept_id: number
  prompt_text: string
  difficulty_tier: number
  options: QuestionOption[]
}

type QuestionCardProps = {
  question: Question
  conceptName: string
  currentIndex: number
  total: number
  selected: number | null
  onSelect: (option: number) => void
  onPrevious: () => void
  onSubmit: () => void
}

const difficultyLabels: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

export function QuestionDifficultyLabel({ tier }: { tier: number }) {
  return difficultyLabels[tier] ?? `Tier ${tier}`
}

export default function QuestionCard({
  question, conceptName, currentIndex, total, selected, onSelect, onPrevious, onSubmit,
}: QuestionCardProps) {
  return (
    <Paper
      component="form"
      variant="outlined"
      className="question-card"
      onSubmit={(event) => {
        event.preventDefault()
        if (selected !== null) onSubmit()
      }}
    >
      <div className="question-meta">
        <Typography variant="body2" color="text.secondary">Question {currentIndex + 1} of {total}</Typography>
        <Chip size="small" label={<QuestionDifficultyLabel tier={question.difficulty_tier} />} variant="outlined" />
      </div>
      <div className="question-prompt">
        <Typography className="concept-label" variant="body2">{conceptName}</Typography>
        <Typography id="question-title" component="h2" variant="h5">{question.prompt_text}</Typography>
      </div>
      <AnswerInput
        labelledBy="question-title"
        options={question.options}
        selected={selected}
        onSelect={onSelect}
      />
      <div className="question-actions">
        <Button type="button" color="inherit" onClick={onPrevious} disabled={currentIndex === 0}>Previous</Button>
        <Button type="submit" variant="contained" disabled={selected === null}>
          {currentIndex + 1 === total ? 'Finish practice' : 'Save and continue'}
        </Button>
      </div>
    </Paper>
  )
}

import { FormControl, FormControlLabel, Radio, RadioGroup } from '@mui/material'

export type QuestionOption = {
  option_idx: number
  option_text: string
}

type AnswerInputProps = {
  labelledBy: string
  options: QuestionOption[]
  selected: number | null
  disabled?: boolean
  onSelect: (option: number) => void
}

export default function AnswerInput({ labelledBy, options, selected, disabled, onSelect }: AnswerInputProps) {
  return (
    <FormControl fullWidth disabled={disabled}>
      <RadioGroup
        aria-labelledby={labelledBy}
        className="answer-options"
        value={selected ?? ''}
        onChange={(_, value) => onSelect(Number(value))}
      >
        {options.map((option, index) => (
          <FormControlLabel
            key={option.option_idx}
            className={selected === option.option_idx ? 'answer-option is-selected' : 'answer-option'}
            value={option.option_idx}
            control={<Radio size="small" />}
            label={(
              <span className="answer-label">
                <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                <span>{option.option_text}</span>
              </span>
            )}
          />
        ))}
      </RadioGroup>
    </FormControl>
  )
}

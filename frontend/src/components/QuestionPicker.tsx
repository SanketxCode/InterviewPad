import { useEffect, useState } from 'react'
import { listQuestions, type QuestionSummary } from '../api/client'

export default function QuestionPicker(props: {
  value: number | string | null
  onChange: (id: number | string) => void
  allowEmpty?: boolean
}) {
  const [questions, setQuestions] = useState<QuestionSummary[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    listQuestions()
      .then(setQuestions)
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <div>
      <select
        className="select wide"
        aria-label="Question"
        value={props.value ?? ''}
        onChange={(e) => {
          const q = questions.find((x) => String(x.id) === e.target.value)
          if (q) props.onChange(q.id)
        }}
      >
        <option value="" disabled={!props.allowEmpty}>
          {props.allowEmpty ? 'No question' : 'Select a question'}
        </option>
        {questions.map((q) => (
          <option key={q.id} value={q.id}>
            {q.title} ({q.difficulty})
          </option>
        ))}
      </select>
      {error && <p className="error-text">{error}</p>}
    </div>
  )
}

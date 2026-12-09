import type { Language } from '../api/client'

export default function LanguageSelect(props: {
  value: Language
  onChange: (l: Language) => void
  disabled?: boolean
}) {
  return (
    <select
      className="select"
      aria-label="Language"
      value={props.value}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value as Language)}
    >
      <option value="javascript">JavaScript</option>
      <option value="python">Python</option>
    </select>
  )
}

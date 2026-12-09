import { LANGUAGE_LABELS, type Language } from '../api/client'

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
      {(Object.keys(LANGUAGE_LABELS) as Language[]).map((l) => (
        <option key={l} value={l}>
          {LANGUAGE_LABELS[l]}
        </option>
      ))}
    </select>
  )
}

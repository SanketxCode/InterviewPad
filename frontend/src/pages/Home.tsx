import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom, type CreateRoomResponse, type Language } from '../api/client'
import LanguageSelect from '../components/LanguageSelect'
import QuestionPicker from '../components/QuestionPicker'

function CopyField(props: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="copy-field">
      <label>{props.label}</label>
      <div className="copy-row">
        <input readOnly value={props.value} onFocus={(e) => e.currentTarget.select()} />
        <button
          className="btn"
          onClick={() => {
            void navigator.clipboard.writeText(props.value).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

export default function Home() {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [language, setLanguage] = useState<Language>('javascript')
  const [questionId, setQuestionId] = useState<number | string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<CreateRoomResponse | null>(null)

  useEffect(() => {
    document.title = 'InterviewPad'
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      setCreated(await createRoom({ title: title.trim() || 'Interview', language, questionId }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const link = (token: string) => `${location.origin}/room/${created!.roomId}?token=${token}`

  return (
    <main className="home">
      <div className="card home-card">
        <h1>
          Interview<span className="accent">Pad</span>
        </h1>
        <p className="muted">Live collaborative coding interviews. No sign-up.</p>
        {!created ? (
          <form onSubmit={submit} className="form">
            <label htmlFor="title">Interview title</label>
            <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Backend engineer, round 1" />
            <label>Language</label>
            <LanguageSelect value={language} onChange={setLanguage} />
            <label>Question (optional)</label>
            <QuestionPicker value={questionId} onChange={setQuestionId} allowEmpty />
            {error && <p className="error-text">{error}</p>}
            <button className="btn primary" disabled={busy} type="submit">
              {busy ? 'Creating...' : 'Create room'}
            </button>
          </form>
        ) : (
          <div className="form">
            <p>Room created. Share the candidate link; keep the interviewer link private.</p>
            <CopyField label="Candidate link" value={link(created.candidateToken)} />
            <CopyField label="Interviewer link" value={link(created.interviewerToken)} />
            <button
              className="btn primary"
              onClick={() => navigate(`/room/${created.roomId}?token=${created.interviewerToken}`)}
            >
              Enter as interviewer
            </button>
          </div>
        )}
      </div>
    </main>
  )
}

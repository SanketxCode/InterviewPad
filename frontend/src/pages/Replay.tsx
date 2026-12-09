import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getRoom } from '../api/client'
import ReplayView from '../replay/ReplayView'

export default function ReplayPage() {
  const { roomId = '' } = useParams()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [language, setLanguage] = useState<string | undefined>()
  useEffect(() => {
    if (!token) return
    getRoom(roomId, token)
      .then((r) => setLanguage(r.language))
      .catch(() => {})
  }, [roomId, token])
  if (!token) {
    return (
      <main className="home">
        <div className="card home-card">
          <h1>Missing token</h1>
          <p className="muted">Replay requires the interviewer link.</p>
          <Link className="btn primary" to="/">Back to home</Link>
        </div>
      </main>
    )
  }
  return (
    <div className="replay-page">
      <header className="topbar">
        <span className="brand">
          Interview<span className="accent">Pad</span> <span className="muted">replay</span>
        </span>
        <Link className="btn" to={`/room/${roomId}?token=${token}`}>
          Back to room
        </Link>
      </header>
      <div className="replay-body">
        <ReplayView roomId={roomId} token={token} language={language} />
      </div>
    </div>
  )
}

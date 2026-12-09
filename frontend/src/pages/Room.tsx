import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import { MonacoBinding } from 'y-monaco'
import * as Y from 'yjs'
import {
  ApiError,
  getQuestion,
  getRoom,
  SERVER_RUN_LANGUAGES,
  type Language,
  type Question,
  type RoomInfo,
} from '../api/client'
import { CollabProvider, type ConnStatus } from '../collab/provider'
import '../collab/monaco'
import Chat, { type ChatMessage } from '../components/Chat'
import LanguageSelect from '../components/LanguageSelect'
import NotesPanel from '../components/NotesPanel'
import OutputPanel from '../components/OutputPanel'
import QuestionPicker from '../components/QuestionPicker'
import ScorecardPanel from '../components/ScorecardPanel'
import Timer from '../components/Timer'
import { DEFAULT_TIMER, type TimerState } from '../components/timerState'
import { runCode, type RunResult } from '../runner'
import { STARTER_TEMPLATES } from '../runner/templates'

type EditorInstance = Parameters<NonNullable<React.ComponentProps<typeof Editor>['onMount']>>[0]

function ErrorScreen(props: { title: string; detail: string }) {
  return (
    <main className="home">
      <div className="card home-card">
        <h1>{props.title}</h1>
        <p className="muted">{props.detail}</p>
        <Link className="btn primary" to="/">
          Back to home
        </Link>
      </div>
    </main>
  )
}

export default function RoomPage() {
  const { roomId = '' } = useParams()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [error, setError] = useState<{ title: string; detail: string } | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    getRoom(roomId, token)
      .then((r) => !cancelled && setRoom(r))
      .catch((e: ApiError) => {
        if (cancelled) return
        if (e.status === 404) setError({ title: 'Room not found', detail: 'This room does not exist.' })
        else if (e.status === 401 || e.status === 403)
          setError({ title: 'Invalid link', detail: 'The access token is invalid. Ask the interviewer for a new link.' })
        else setError({ title: 'Something went wrong', detail: e.message })
      })
    return () => {
      cancelled = true
    }
  }, [roomId, token])

  if (!token) return <ErrorScreen title="Missing token" detail="This link has no access token. Use the full link you were given." />
  if (error) return <ErrorScreen {...error} />
  if (!room) return <div className="center-msg">Loading room...</div>
  return <RoomView room={room} token={token} />
}

function RoomView({ room, token }: { room: RoomInfo; token: string }) {
  const interviewer = room.role === 'INTERVIEWER'
  const name = interviewer ? 'Interviewer' : 'Candidate'
  const doc = useMemo(() => new Y.Doc(), [])
  const [provider, setProvider] = useState<CollabProvider | null>(null)
  const [status, setStatus] = useState<ConnStatus>('connecting')
  const [peers, setPeers] = useState(0)
  const [language, setLanguage] = useState<Language>(room.language)
  const [timer, setTimer] = useState<TimerState>(DEFAULT_TIMER)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [fetchedQuestion, setQuestion] = useState<Question | null>(null)
  const [questionId, setQuestionId] = useState<number | string | null>(room.questionId)
  const question = questionId == null ? null : fetchedQuestion
  const [tab, setTab] = useState<'chat' | 'question' | 'notes' | 'scorecard'>('chat')
  const [result, setResult] = useState<RunResult | null>(null)
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const serverRun = SERVER_RUN_LANGUAGES.includes(language)
  const editorRef = useRef<EditorInstance | null>(null)
  const [editorReady, setEditorReady] = useState(false)
  const starterDone = useRef(false)
  const applyStarterRef = useRef<(l: Language) => void>(() => {})
  const interviewerRef = useRef(interviewer)
  useEffect(() => {
    interviewerRef.current = interviewer
  }, [interviewer])

  // Interviewer only: when the language changes and the shared text is empty or an untouched
  // starter of another language, insert the starter template for the new language.
  const applyStarter = (l: Language) => {
    if (!interviewerRef.current) return
    const text = doc.getText('code')
    const cur = text.toString()
    const isUntouched = cur.trim() === '' || Object.values(STARTER_TEMPLATES).some((t) => t === cur)
    if (!isUntouched || cur === STARTER_TEMPLATES[l]) return
    doc.transact(() => {
      text.delete(0, text.length)
      text.insert(0, STARTER_TEMPLATES[l])
    })
  }
  useEffect(() => {
    applyStarterRef.current = applyStarter
  })

  useEffect(() => {
    document.title = `${room.title} - InterviewPad`
  }, [room.title])

  // connection + message handling
  useEffect(() => {
    const p = new CollabProvider(doc, room.roomId, token)
    setProvider(p)
    const offs = [
      p.onStatus(setStatus),
      p.onOpen(() => p.send({ type: 'presence', name, role: room.role })),
      p.onMessage((m) => {
        switch (m.type) {
          case 'chat':
            setMessages((prev) => [...prev, { from: m.from, text: m.text, ts: m.ts }])
            break
          case 'timer':
            setTimer({ action: m.action, startedAt: m.startedAt, durationSec: m.durationSec })
            break
          case 'language':
            setLanguage(m.language)
            applyStarterRef.current(m.language)
            break
          case 'question':
            setQuestionId(m.questionId)
            break
          case 'peers':
            setPeers(m.peers.length)
            break
        }
      }),
    ]
    return () => {
      offs.forEach((f) => f())
      p.destroy()
      setProvider(null)
    }
  }, [doc, room.roomId, room.role, token, name])

  // load question prompt whenever the active question changes
  useEffect(() => {
    if (questionId == null) return
    let cancelled = false
    getQuestion(questionId)
      .then((q) => !cancelled && setQuestion(q))
      .catch(() => !cancelled && setQuestion(null))
    return () => {
      cancelled = true
    }
  }, [questionId])

  // bind Monaco <-> Yjs
  useEffect(() => {
    const ed = editorRef.current
    const model = ed?.getModel()
    if (!editorReady || !ed || !model) return
    const binding = new MonacoBinding(doc.getText('code'), model, new Set([ed]))
    return () => binding.destroy()
  }, [doc, editorReady])

  // Room created with a question: interviewer seeds starter code once if the shared doc is still empty.
  useEffect(() => {
    if (!interviewer || status !== 'open' || !question || starterDone.current) return
    starterDone.current = true
    const t = setTimeout(() => {
      const text = doc.getText('code')
      if (text.length === 0 && question.starterCode) text.insert(0, question.starterCode)
    }, 1000)
    return () => {
      clearTimeout(t)
      starterDone.current = false
    }
  }, [interviewer, status, question, doc])

  const changeLanguage = useCallback(
    (l: Language) => {
      setLanguage(l)
      provider?.send({ type: 'language', language: l })
      applyStarterRef.current(l)
    },
    [provider],
  )

  const changeTimer = (t: TimerState) => {
    setTimer(t)
    provider?.send({ type: 'timer', ...t })
  }

  const pickQuestion = async (id: number | string) => {
    try {
      const q = await getQuestion(id)
      setQuestionId(id)
      setQuestion(q)
      provider?.send({ type: 'question', questionId: id })
      starterDone.current = true
      const text = doc.getText('code')
      const cur = text.toString()
      const untouched = cur.trim() === '' || Object.values(STARTER_TEMPLATES).includes(cur)
      if (untouched && q.starterCode) {
        doc.transact(() => {
          text.delete(0, text.length)
          text.insert(0, q.starterCode)
        })
      }
      if (q.language !== language) changeLanguage(q.language)
      setTab('question')
    } catch {
      /* keep current question */
    }
  }

  const sendChat = (text: string) => {
    const msg = { type: 'chat' as const, from: name, text, ts: Date.now() }
    provider?.send(msg)
    setMessages((prev) => [...prev, { from: name, text, ts: msg.ts, mine: true }])
  }

  const run = async () => {
    const code = editorRef.current?.getValue() ?? doc.getText('code').toString()
    setRunning(true)
    setElapsed(0)
    setResult(null)
    try {
      setResult(await runCode(language, code, undefined, { roomId: room.roomId, token }))
    } catch (e) {
      setResult({ stdout: '', stderr: String((e as Error).message ?? e), durationMs: 0, timedOut: false })
    } finally {
      setRunning(false)
    }
  }

  useEffect(() => {
    if (!running) return
    const start = Date.now()
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500)
    return () => clearInterval(id)
  }, [running])

  const tabs: { id: typeof tab; label: string }[] = [
    { id: 'chat', label: 'Chat' },
    { id: 'question', label: 'Question' },
    ...(interviewer
      ? [
          { id: 'notes' as const, label: 'Notes' },
          { id: 'scorecard' as const, label: 'Scorecard' },
        ]
      : []),
  ]

  return (
    <div className="room">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand">
            Interview<span className="accent">Pad</span>
          </span>
          <span className="room-title">{room.title}</span>
          <span className={`badge ${interviewer ? 'badge-int' : 'badge-cand'}`}>
            {interviewer ? 'Interviewer' : 'Candidate'}
          </span>
        </div>
        <div className="topbar-right">
          <span className={`status status-${status}`}>{status}</span>
          <span className="muted">{peers} online</span>
          <Timer state={timer} interviewer={interviewer} onChange={changeTimer} />
          <LanguageSelect value={language} onChange={changeLanguage} />
          <button className="btn primary" onClick={run} disabled={running}>
            {running ? (serverRun ? `Compiling and running... ${elapsed}s` : 'Running...') : 'Run'}
          </button>
          {serverRun && <span className="muted run-note">Runs in an isolated sandbox, no network, 10 s limit</span>}
          {interviewer && (
            <Link className="btn" to={`/room/${room.roomId}/replay?token=${token}`}>
              Replay
            </Link>
          )}
        </div>
      </header>
      <div className="room-main">
        <section className="editor-col">
          <div className="editor-wrap">
            <Editor
              height="100%"
              theme="vs-dark"
              language={language}
              options={{ minimap: { enabled: false }, fontSize: 14, automaticLayout: true, scrollBeyondLastLine: false }}
              onMount={(ed) => {
                editorRef.current = ed
                setEditorReady(true)
              }}
            />
          </div>
          <div className="output-wrap">
            <OutputPanel result={result} running={running} serverRun={serverRun} elapsed={elapsed} />
          </div>
        </section>
        <aside className="sidebar">
          <nav className="tabs">
            {tabs.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="tab-body">
            <div hidden={tab !== 'chat'} className="fill">
              <Chat messages={messages} onSend={sendChat} />
            </div>
            <div hidden={tab !== 'question'} className="pad">
              {interviewer && <QuestionPicker value={questionId} onChange={pickQuestion} />}
              {question ? (
                <div className="question">
                  <h3>
                    {question.title} <span className="muted">({question.difficulty})</span>
                  </h3>
                  <pre className="prompt">{question.prompt}</pre>
                </div>
              ) : (
                <p className="muted">{interviewer ? 'No question selected.' : 'No question has been chosen yet.'}</p>
              )}
            </div>
            {interviewer && (
              <>
                <div hidden={tab !== 'notes'} className="pad">
                  <NotesPanel roomId={room.roomId} token={token} />
                </div>
                <div hidden={tab !== 'scorecard'} className="pad">
                  <ScorecardPanel roomId={room.roomId} token={token} />
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

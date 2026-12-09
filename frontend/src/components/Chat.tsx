import { useEffect, useRef, useState } from 'react'

export interface ChatMessage {
  from: string
  text: string
  ts: number
  mine?: boolean
}

export default function Chat(props: { messages: ChatMessage[]; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [props.messages.length])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    props.onSend(t)
    setText('')
  }

  return (
    <div className="chat">
      <div className="chat-list">
        {props.messages.length === 0 && <p className="muted">No messages yet.</p>}
        {props.messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.mine ? 'mine' : ''}`}>
            <div className="chat-meta">
              {m.from} · {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
            <div className="chat-text">{m.text}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" />
        <button type="submit" className="btn primary">
          Send
        </button>
      </form>
    </div>
  )
}

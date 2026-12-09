import * as Y from 'yjs'
import type { Language, Role } from '../api/client'

export type ConnStatus = 'connecting' | 'open' | 'closed'

export type ServerMessage =
  | { type: 'chat'; from: string; text: string; ts: number }
  | { type: 'timer'; action: 'start' | 'stop' | 'reset'; startedAt: number; durationSec: number }
  | { type: 'language'; language: Language }
  | { type: 'question'; questionId: number | string | null }
  | { type: 'presence'; name: string; role: Role }
  | { type: 'peers'; peers: { role: Role }[] }

type Listener<T> = (v: T) => void

/** Minimal Yjs sync provider over a plain WebSocket (binary = Yjs updates, text = JSON). */
export class CollabProvider {
  readonly doc: Y.Doc
  status: ConnStatus = 'connecting'
  private ws: WebSocket | null = null
  private url: string
  private attempt = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false
  private hadConnection = false
  private msgListeners = new Set<Listener<ServerMessage>>()
  private statusListeners = new Set<Listener<ConnStatus>>()
  private openListeners = new Set<() => void>()

  constructor(doc: Y.Doc, roomId: string, token: string) {
    this.doc = doc
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    this.url = `${proto}://${location.host}/ws/rooms/${encodeURIComponent(roomId)}?token=${encodeURIComponent(token)}`
    doc.on('update', this.onDocUpdate)
    this.connect()
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === this) return
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(update as Uint8Array<ArrayBuffer>)
  }

  private setStatus(s: ConnStatus) {
    this.status = s
    this.statusListeners.forEach((l) => l(s))
  }

  private connect() {
    if (this.destroyed) return
    this.setStatus('connecting')
    const ws = new WebSocket(this.url)
    ws.binaryType = 'arraybuffer'
    this.ws = ws
    ws.onopen = () => {
      this.attempt = 0
      // after a reconnect, push local state the server may have missed while offline
      if (this.hadConnection) this.ws?.send(Y.encodeStateAsUpdate(this.doc) as Uint8Array<ArrayBuffer>)
      this.hadConnection = true
      this.setStatus('open')
      this.openListeners.forEach((l) => l())
    }
    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        Y.applyUpdate(this.doc, new Uint8Array(ev.data), this)
      } else if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data) as ServerMessage
          this.msgListeners.forEach((l) => l(msg))
        } catch {
          /* ignore malformed */
        }
      }
    }
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null
      if (this.destroyed) return
      this.setStatus('closed')
      const delay = Math.min(10000, 500 * 2 ** this.attempt++) + Math.random() * 250
      this.timer = setTimeout(() => this.connect(), delay)
    }
    ws.onerror = () => ws.close()
  }

  /** Send a JSON text message (relayed to other peers). */
  send(msg: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  onMessage(l: Listener<ServerMessage>) {
    this.msgListeners.add(l)
    return () => void this.msgListeners.delete(l)
  }
  onStatus(l: Listener<ConnStatus>) {
    this.statusListeners.add(l)
    return () => void this.statusListeners.delete(l)
  }
  /** Fires each time the socket (re)opens. */
  onOpen(l: () => void) {
    this.openListeners.add(l)
    return () => void this.openListeners.delete(l)
  }

  destroy() {
    this.destroyed = true
    if (this.timer) clearTimeout(this.timer)
    this.doc.off('update', this.onDocUpdate)
    this.ws?.close()
    this.ws = null
  }
}

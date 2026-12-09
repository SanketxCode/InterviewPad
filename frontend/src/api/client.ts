import { API_BASE } from '../config'
export type Language = 'javascript' | 'python' | 'java' | 'cpp'
export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: 'JavaScript',
  python: 'Python',
  java: 'Java',
  cpp: 'C++',
}
export const SERVER_RUN_LANGUAGES: Language[] = ['java', 'cpp']
export type Role = 'INTERVIEWER' | 'CANDIDATE'

export interface CreateRoomRequest {
  title: string
  language: Language
  questionId?: number | string | null
}
export interface CreateRoomResponse {
  roomId: string
  interviewerToken: string
  candidateToken: string
}
export interface RoomInfo {
  roomId: string
  title: string
  role: Role
  language: Language
  questionId: number | string | null
  createdAt: string | number
}
export interface QuestionSummary {
  id: number | string
  title: string
  difficulty: string
  language: Language
}
export interface Question extends QuestionSummary {
  prompt: string
  starterCode: string
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init.body) headers['Content-Type'] = 'application/json'
  if (token) headers['X-Room-Token'] = token
  let res: Response
  try {
    res = await fetch(`${API_BASE}/api${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Is the backend running?')
  }
  if (!res.ok) {
    let msg = res.statusText || `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body && typeof body.error === 'string') msg = body.error
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, msg)
  }
  return (await res.json()) as T
}

export const createRoom = (req: CreateRoomRequest) =>
  request<CreateRoomResponse>('/rooms', { method: 'POST', body: JSON.stringify(req) })

export const getRoom = (roomId: string, token: string) =>
  request<RoomInfo>(`/rooms/${encodeURIComponent(roomId)}`, {}, token)

export const listQuestions = () => request<QuestionSummary[]>('/questions')

export const getQuestion = (id: number | string) =>
  request<Question>(`/questions/${encodeURIComponent(String(id))}`)

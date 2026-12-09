# InterviewPad — live coding interview platform

Real-time collaborative editor for technical interviews. Free to build and run: no Docker, no paid APIs.

- `backend/`  Spring Boot 3, Java 17, Maven, H2 (file DB), WebSocket, JPA
- `frontend/` React + TypeScript + Vite, Monaco editor, Yjs (CRDT)

## Roles and tokens
Creating a room returns two opaque random tokens (32+ chars, URL-safe): `interviewerToken`, `candidateToken`.
Every request carries a token: REST header `X-Room-Token`, WebSocket query `?token=`.
Role is derived from the token. Interviewer-only: notes, scorecard, replay.

## REST API (base `/api`, JSON, CORS allowed for http://localhost:5173)
| Method | Path | Auth | Body / Response |
|---|---|---|---|
| POST | `/rooms` | none | `{title, language, questionId?}` -> `{roomId, interviewerToken, candidateToken}` |
| GET | `/rooms/{roomId}` | any token | `{roomId, title, role: "INTERVIEWER"\|"CANDIDATE", language, questionId, createdAt}` |
| GET | `/questions` | none | `[{id, title, difficulty, language}]` |
| GET | `/questions/{id}` | none | `{id, title, difficulty, language, prompt, starterCode}` |
| GET/PUT | `/rooms/{roomId}/notes` | interviewer | `{notes: string}` |
| GET/PUT | `/rooms/{roomId}/scorecard` | interviewer | `{problemSolving, codeQuality, communication, testing: 1-5, recommendation: "STRONG_HIRE"\|"HIRE"\|"NO_HIRE"\|"STRONG_NO_HIRE", comments}` |
| GET | `/rooms/{roomId}/replay` | interviewer | `[{seq, ts (epoch ms), kind: "update", data: base64 Yjs update}]` ordered by seq |

Errors: 401 missing/invalid token, 403 wrong role, 404 unknown room. Body `{error: string}`.
The question bank ships with at least 6 seeded questions (two sum, valid parentheses, reverse linked list, LRU cache, FizzBuzz, palindrome) with `language` of `javascript` or `python` and starter code.

## WebSocket `/ws/rooms/{roomId}?token=...`
Plain Spring `WebSocketHandler` (not STOMP). Invalid token -> close with policy violation.
- **Binary frames** = raw Yjs updates. Server (1) appends to DB (`seq`, `ts`, bytes), (2) relays to every other session in the room.
  On connect, before anything else, the server sends all stored updates in seq order as binary frames so late joiners sync.
- **Text frames** = JSON `{type, ...}`. Types: `chat` `{from, text, ts}`, `timer` `{action:"start"|"stop"|"reset", startedAt, durationSec}`,
  `language` `{language}`, `question` `{questionId}`, `presence` `{name, role}`.
  Server relays to all other sessions. It keeps the latest `timer`, `language`, `question` per room and sends them to new joiners (after the binary sync).
  Server stamps nothing on chat; the client sets `ts`.
- Presence: server sends `{type:"peers", peers:[{role}]}` to all when anyone joins or leaves.

## Frontend layout and ownership
Routes: `/` (create room), `/room/:roomId?token=...` (room), `/room/:roomId/replay?token=...` (interviewer replay).
Directory ownership (agents must only edit their own paths):
- **core agent**: `src/api/`, `src/collab/`, `src/pages/`, `src/components/Chat.tsx`, `Timer.tsx`, `LanguageSelect.tsx`, `QuestionPicker.tsx`, `src/App.tsx`, `src/main.tsx`, `src/styles/`
- **tools agent**: `src/runner/`, `src/components/OutputPanel.tsx`, `NotesPanel.tsx`, `ScorecardPanel.tsx`, `src/replay/`

Contracts the tools agent exports (the core agent imports them):
```ts
// src/runner/index.ts
export type RunResult = { stdout: string; stderr: string; durationMs: number; timedOut: boolean };
export function runCode(language: "javascript" | "python", code: string, timeoutMs?: number): Promise<RunResult>;
// src/components/OutputPanel.tsx
export default function OutputPanel(props: { result: RunResult | null; running: boolean }): JSX.Element;
// src/components/NotesPanel.tsx  (loads and autosaves via the REST notes endpoints)
export default function NotesPanel(props: { roomId: string; token: string }): JSX.Element;
// src/components/ScorecardPanel.tsx
export default function ScorecardPanel(props: { roomId: string; token: string }): JSX.Element;
// src/replay/ReplayView.tsx  (fetches /replay, rebuilds a Y.Doc progressively, scrubber + play/pause, read-only Monaco)
export default function ReplayView(props: { roomId: string; token: string }): JSX.Element;
```
Code execution is browser-only: JS in a Web Worker (terminate on timeout), Python via Pyodide loaded from the jsDelivr CDN inside a Worker. Nothing runs on the server.
The shared Yjs text lives at `doc.getText("code")`.

## Git rules
Single repo at the project root, branch `main`. Commit small and often with clear messages, staging only your own paths
(`git add backend` / `git add frontend/src/<yours>`). If `index.lock` exists, wait a few seconds and retry. Never `git add -A`, never force-push or rewrite history.
End each commit message with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

## Milestones
1. Scaffold + contract (this file) — lead
2. Backend: rooms, auth, questions, WS relay + persistence, notes/scorecard/replay, tests — backend agent
3. Frontend core: create room, room page, Monaco+Yjs over WS, chat, timer, language, questions — core agent
4. Frontend tools: runner, output, notes, scorecard, replay — tools agent
5. Integration, e2e check with two clients, README — lead

# InterviewPad

A live coding-interview platform: real-time collaborative editor, role-based rooms, in-browser code execution, notes, scorecard and keystroke-level session replay. Free to run, with no Docker and no paid services.

**Stack:** React + TypeScript + Vite, Monaco, Yjs (CRDT) | Spring Boot 3, WebSocket, JPA, H2

## Features
- Create a room and get two links: interviewer and candidate (opaque role tokens)
- Conflict-free real-time editing (Yjs) relayed by a Spring Boot WebSocket server; late joiners and reconnects sync from stored history
- Languages: JavaScript, Python, Java, C++. JavaScript (Web Worker) and Python (Pyodide/WASM) run entirely in the browser with timeouts. Java and C++ run server-side in a Vercel Sandbox via `POST /api/run` (isolated, no network, 10 s limit); this only works on the deployed site, not under `npm run dev`
- Question bank, shared countdown timer, chat, language switching, presence
- Interviewer-only private notes (autosave), scorecard with copyable report
- Session replay: every edit is stored with a timestamp; scrub or play back how the solution evolved

## Run
```bash
# terminal 1
cd backend && mvn spring-boot:run        # http://localhost:8080
# terminal 2
cd frontend && npm install && npm run dev # http://localhost:5173
```
Open http://localhost:5173, create a room, and open the candidate link in another window.

## Test
```bash
cd backend && mvn test                    # REST + WebSocket tests
cd frontend && npm test                   # runner + replay unit tests
node e2e/e2e.mjs                          # two live clients through the dev proxy (servers must be running)
```

## Docs
`DEPLOY.md` explains free hosting (Vercel + Render + Neon). `PLAN.md` holds the API and WebSocket contract. `backend/README.md` has backend details.

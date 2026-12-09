# Deploying InterviewPad (free tiers)

Frontend on **Vercel**, backend on **Render** (Docker), database on **Neon** (Postgres).
Free-tier limits change, so check each provider's current terms. Everything below needs only a GitHub account to sign in.

## 0. Push to GitHub
```bash
git remote add origin https://github.com/<you>/interviewpad.git
git push -u origin main
```

## 1. Database (Neon)
1. Create a project at neon.tech and copy the connection details.
2. Convert the connection string into a JDBC URL plus separate credentials. For
   `postgresql://USER:PASS@HOST/DB?sslmode=require` use:
   - `DATABASE_URL=jdbc:postgresql://HOST/DB?sslmode=require`
   - `DATABASE_USERNAME=USER`
   - `DATABASE_PASSWORD=PASS`

Tables are created automatically on first start.

## 2. Backend (Render)
1. Render dashboard -> New -> **Blueprint**, pick the repo (it reads `render.yaml`), or New -> Web Service with:
   Runtime **Docker**, Root Directory `backend`, Plan **Free**, Health Check Path `/api/health`.
2. Set the environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` / `DATABASE_USERNAME` / `DATABASE_PASSWORD` | from step 1 |
| `ALLOWED_ORIGINS` | your Vercel URL (set after step 3), e.g. `https://interviewpad.vercel.app` |
| optional `ROOMS_PER_HOUR` | room creations allowed per IP per hour (default 30) |
| optional `RETENTION_DAYS` | delete rooms older than this (default 7) |

3. Deploy and note the URL, e.g. `https://interviewpad-api.onrender.com`. Check `<url>/api/health` returns `{"status":"ok"}`.

## 3. Frontend (Vercel)
1. Vercel -> Add New Project -> import the repo, set **Root Directory** to `frontend` (framework: Vite).
2. Environment variable: `VITE_API_URL=https://interviewpad-api.onrender.com` (no trailing slash).
3. Deploy, then go back to Render and set `ALLOWED_ORIGINS` to the Vercel URL (add a custom domain here too if you attach one; separate several with commas). Redeploy the backend.

## 4. Verify
Open the Vercel URL, create a room, open the candidate link in a private window or on your phone, and type in both. The browser console should show no CORS errors.

## Notes
- Render's free tier sleeps after ~15 minutes idle; the first request afterwards takes 30-60 s. Open the site a minute before an interview, or use a free uptime pinger on `/api/health`.
- Room links are bearer tokens: anyone with the link has that role. Share them privately.
- Rooms and their edit history are deleted after `RETENTION_DAYS`.
- Python execution downloads Pyodide from a CDN on first use, so candidates need internet access.
- The backend keeps live-room state in memory, so run a single instance.

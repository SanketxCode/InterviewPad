import type { VercelRequest, VercelResponse } from "@vercel/node";
import { runCode, RunnerNotReadyError, type Language } from "./_lib/runner.js";
import { checkRate } from "./_lib/rateLimit.js";

export const config = { maxDuration: 60 };

const MAX_CODE = 20_000;
const BACKEND_TIMEOUT_MS = 60_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method not allowed" });
  }
  const body = (typeof req.body === "string" ? safeParse(req.body) : req.body) as
    | { language?: unknown; code?: unknown; roomId?: unknown; token?: unknown }
    | undefined;
  const { language, code, roomId, token } = body ?? {};
  if (language !== "java" && language !== "cpp") return res.status(400).json({ error: "unsupported language" });
  if (typeof code !== "string" || code.trim().length === 0) return res.status(400).json({ error: "code is empty" });
  if (code.length > MAX_CODE) return res.status(400).json({ error: `code exceeds ${MAX_CODE} characters` });
  if (typeof roomId !== "string" || !roomId || roomId.length > 100 || typeof token !== "string" || !token || token.length > 200) {
    return res.status(400).json({ error: "roomId and token are required" });
  }

  const backend = (process.env.BACKEND_URL ?? "").replace(/\/$/, "");
  if (!backend) return res.status(500).json({ error: "BACKEND_URL not configured" });
  try {
    const r = await fetch(`${backend}/api/rooms/${encodeURIComponent(roomId)}`, {
      headers: { "X-Room-Token": token },
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
    if (r.status !== 200) return res.status(401).json({ error: "invalid room or token" });
  } catch {
    return res.status(502).json({ error: "could not verify room" });
  }

  const limited = checkRate(token);
  if (limited) {
    res.setHeader("Retry-After", String(limited));
    return res.status(429).json({ error: "rate limited, try again shortly" });
  }

  try {
    return res.status(200).json(await runCode(language as Language, code));
  } catch (err) {
    if (err instanceof RunnerNotReadyError) return res.status(503).json({ error: "runner not ready" });
    console.error("sandbox failure", err instanceof Error ? err.message : err);
    return res.status(502).json({ error: "sandbox failure" });
  }
}

function safeParse(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

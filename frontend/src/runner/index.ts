import { JS_WORKER_SRC, PY_WORKER_SRC } from "./workerSource";

export type RunResult = { stdout: string; stderr: string; durationMs: number; timedOut: boolean };

export type PythonStatus = "idle" | "loading" | "ready" | "error";

const PYODIDE_INDEX = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";
const MAX_OUTPUT = 200_000;

function makeWorker(src: string): Worker {
  const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}

// ---- Python runtime status (so the UI can show "Loading Python runtime...") ----
let pyStatus: PythonStatus = "idle";
const listeners = new Set<(s: PythonStatus) => void>();
function setPyStatus(s: PythonStatus) {
  pyStatus = s;
  listeners.forEach((l) => l(s));
}
export function getPythonStatus(): PythonStatus {
  return pyStatus;
}
export function onPythonStatus(cb: (s: PythonStatus) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

let pyWorker: Worker | null = null;
let pyReady: Promise<Worker> | null = null;

function resetPython() {
  pyWorker?.terminate();
  pyWorker = null;
  pyReady = null;
  setPyStatus("idle");
}

function ensurePython(): Promise<Worker> {
  if (pyReady) return pyReady;
  setPyStatus("loading");
  const w = makeWorker(PY_WORKER_SRC(PYODIDE_INDEX));
  pyWorker = w;
  pyReady = new Promise<Worker>((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      if (e.data.type === "ready") {
        setPyStatus("ready");
        resolve(w);
      } else if (e.data.type === "loadError") {
        reject(new Error(e.data.text));
      }
    };
    w.onerror = (e) => reject(new Error(e.message || "Failed to load Python runtime"));
  });
  pyReady.catch(() => {
    if (pyWorker === w) {
      resetPython();
      setPyStatus("error");
    }
  });
  return pyReady;
}

/** Pre-warm the Python runtime (optional, call when a Python room opens). */
export function preloadPython(): void {
  ensurePython().catch(() => {});
}

function execute(worker: Worker, code: string, timeoutMs: number, onTimeout: () => void): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    const start = performance.now();
    let finished = false;
    const finish = (timedOut: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (timedOut) {
        stderr += (stderr && !stderr.endsWith("\n") ? "\n" : "") + `Execution timed out after ${timeoutMs}ms`;
        onTimeout();
      }
      resolve({ stdout, stderr, durationMs: Math.round(performance.now() - start), timedOut });
    };
    const timer = setTimeout(() => finish(true), timeoutMs);
    const append = (cur: string, text: string) => {
      if (cur.length > MAX_OUTPUT) return cur;
      const next = cur + text + "\n";
      return next.length > MAX_OUTPUT ? next.slice(0, MAX_OUTPUT) + "\n... output truncated\n" : next;
    };
    worker.onmessage = (e: MessageEvent) => {
      const d = e.data;
      if (d.type === "out") stdout = append(stdout, d.text);
      else if (d.type === "err") stderr = append(stderr, d.text);
      else if (d.type === "done") finish(false);
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      stderr = append(stderr, e.message || "Worker error");
      finish(false);
    };
    worker.postMessage({ code });
  });
}

export const MAX_SERVER_CODE_CHARS = 20_000;

type RunLanguage = "javascript" | "python" | "java" | "cpp";

function failure(stderr: string, t0: number): RunResult {
  return { stdout: "", stderr, durationMs: Math.round(performance.now() - t0), timedOut: false };
}

function httpErrorMessage(status: number, serverMsg?: string): string {
  if (status === 429) return "Too many runs, wait a minute and try again.";
  if (status === 503) return "Runner is unavailable right now. Try again shortly.";
  if (status === 401 || status === 403) return serverMsg || "Not authorized to run code in this room.";
  if (status === 400) return serverMsg || "The runner rejected this request.";
  return serverMsg || `Runner error (HTTP ${status}).`;
}

const DEV_ONLY_MSG = "Java/C++ run only on the deployed site (needs the Vercel runner)";

async function runRemote(
  language: "java" | "cpp",
  code: string,
  auth?: { roomId: string; token: string },
): Promise<RunResult> {
  const t0 = performance.now();
  if (code.length > MAX_SERVER_CODE_CHARS) {
    return failure(`Code is too long to run (${code.length} characters, limit ${MAX_SERVER_CODE_CHARS}).`, t0);
  }
  if (!auth) return failure("Cannot run: missing room credentials.", t0);
  let res: Response;
  try {
    res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ language, code, roomId: auth.roomId, token: auth.token }),
    });
  } catch {
    return failure("Could not reach the runner. Check your connection and try again.", t0);
  }
  const ctype = res.headers?.get?.("content-type") ?? "";
  if (import.meta.env.DEV && (res.status === 404 || ctype.includes("text/html"))) {
    return failure(DEV_ONLY_MSG, t0);
  }
  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = body && typeof body.error === "string" ? body.error : undefined;
    return failure(httpErrorMessage(res.status, res.status === 429 || res.status === 503 ? undefined : msg), t0);
  }
  if (!body) return failure("Runner returned an unreadable response.", t0);
  const stdout = typeof body.stdout === "string" ? body.stdout : "";
  let stderr = typeof body.stderr === "string" ? body.stderr : "";
  const exitCode = typeof body.exitCode === "number" ? body.exitCode : null;
  const timedOut = body.timedOut === true;
  if (!stderr && exitCode !== null && exitCode !== 0) stderr = `Process exited with code ${exitCode}`;
  if (timedOut && !stderr) stderr = "Execution timed out";
  const durationMs = typeof body.durationMs === "number" ? body.durationMs : Math.round(performance.now() - t0);
  return { stdout, stderr, durationMs, timedOut };
}

export async function runCode(
  language: RunLanguage,
  code: string,
  timeoutMs = 5000,
  auth?: { roomId: string; token: string },
): Promise<RunResult> {
  if (language === "java" || language === "cpp") return runRemote(language, code, auth);
  if (language === "javascript") {
    const worker = makeWorker(JS_WORKER_SRC);
    try {
      return await execute(worker, code, timeoutMs, () => {});
    } finally {
      worker.terminate();
    }
  }
  const t0 = performance.now();
  let worker: Worker;
  try {
    worker = await ensurePython();
  } catch (e) {
    return {
      stdout: "",
      stderr: `Could not load Python runtime (needs network access to cdn.jsdelivr.net): ${(e as Error).message}`,
      durationMs: Math.round(performance.now() - t0),
      timedOut: false,
    };
  }
  return execute(worker, code, timeoutMs, resetPython);
}

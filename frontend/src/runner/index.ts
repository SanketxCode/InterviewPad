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

export async function runCode(
  language: "javascript" | "python",
  code: string,
  timeoutMs = 5000,
): Promise<RunResult> {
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

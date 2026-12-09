import { Sandbox } from "@vercel/sandbox";

export type Language = "java" | "cpp";
export interface RunResult {
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  exitCode: number | null;
}

export const BASE_SANDBOX = "interviewpad-runner";
export const MAX_OUTPUT = 100_000;
export const COMPILE_TIMEOUT_S = 30;
export const RUN_TIMEOUT_S = 10;

export class RunnerNotReadyError extends Error {
  constructor(message = "runner not ready") {
    super(message);
    this.name = "RunnerNotReadyError";
  }
}

export function detectJavaClass(code: string): string {
  const m = /public\s+(?:(?:final|abstract|strictfp)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/.exec(code);
  const name = m?.[1] ?? "Main";
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : "Main";
}

function isNotFound(err: unknown): boolean {
  const e = err as { response?: { status?: number }; status?: number; message?: string };
  const status = e?.response?.status ?? e?.status;
  return status === 404 || /not found|404/i.test(e?.message ?? "");
}

const truncate = (s: string) => (s.length > MAX_OUTPUT ? s.slice(0, MAX_OUTPUT) + "\n[output truncated]" : s);

export async function runCode(language: Language, code: string): Promise<RunResult> {
  let sandbox: Sandbox;
  try {
    sandbox = await Sandbox.fork({
      sourceSandbox: BASE_SANDBOX,
      persistent: false,
      networkPolicy: "deny-all",
      resources: { vcpus: 1 },
      timeout: 60_000,
    });
  } catch (err) {
    if (isNotFound(err)) throw new RunnerNotReadyError();
    throw err;
  }

  try {
    let file: string;
    let compile: string;
    let run: string;
    if (language === "java") {
      const cls = detectJavaClass(code);
      file = `${cls}.java`;
      compile = `javac ${file}`;
      run = `java -Xmx256m -Xss4m ${cls}`;
    } else {
      file = "main.cpp";
      compile = "g++ -O2 -std=c++17 -o main main.cpp";
      run = "./main";
    }
    await sandbox.writeFiles([{ path: file, content: Buffer.from(code, "utf8") }]);

    const script = [
      "ulimit -f 200000",
      `timeout -k 1 ${COMPILE_TIMEOUT_S} ${compile} >cout.txt 2>cerr.txt`,
      "c=$?",
      'if [ $c -ne 0 ]; then echo $c >code.txt; echo "[compile]" >phase.txt; exit 0; fi',
      `timeout -k 1 ${RUN_TIMEOUT_S} ${run} >out.txt 2>err.txt </dev/null`,
      "echo $? >code.txt",
    ].join("\n");

    const started = Date.now();
    const res = await sandbox.runCommand("bash", ["-c", script]);
    const durationMs = Date.now() - started;
    if (res.exitCode !== 0) throw new Error("sandbox script failed: " + (await res.stderr()).slice(0, 500));

    const metaRes = await sandbox.runCommand("bash", ["-c", "cat code.txt; [ -f phase.txt ] && echo compile; true"]);
    const metaLines = (await metaRes.stdout()).trim().split("\n");
    const exitCode = parseInt(metaLines[0], 10);
    const compileFailed = metaLines[1] === "compile";

    const read = async (f: string) => {
      const r = await sandbox.runCommand("head", ["-c", String(MAX_OUTPUT + 1), f]);
      return truncate(await r.stdout());
    };
    if (compileFailed) {
      const [cout, cerr] = await Promise.all([read("cout.txt"), read("cerr.txt")]);
      return {
        stdout: cout,
        stderr: cerr || cout,
        durationMs,
        timedOut: exitCode === 124,
        exitCode: Number.isNaN(exitCode) ? null : exitCode,
      };
    }
    const [stdout, stderr] = await Promise.all([read("out.txt"), read("err.txt")]);
    return {
      stdout,
      stderr,
      durationMs,
      timedOut: exitCode === 124,
      exitCode: Number.isNaN(exitCode) ? null : exitCode,
    };
  } finally {
    try {
      await sandbox.delete();
    } catch {
      try {
        await sandbox.stop();
      } catch {
        /* best effort */
      }
    }
  }
}

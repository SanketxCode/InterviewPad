import { describe, expect, it } from "vitest";
import { FORMAT_SRC, JS_WORKER_SRC } from "./workerSource";

const { formatValue, formatArgs } = new Function(`${FORMAT_SRC}; return { formatValue, formatArgs };`)() as {
  formatValue: (v: unknown, d?: number, s?: unknown[]) => string;
  formatArgs: (a: unknown[]) => string;
};

describe("formatting", () => {
  it("formats primitives and top-level strings raw", () => {
    expect(formatArgs(["hi", 1, true, null, undefined])).toBe("hi 1 true null undefined");
  });
  it("formats nested structures", () => {
    expect(formatArgs([{ a: 1, b: [1, "x"] }])).toBe('{ a: 1, b: [ 1, "x" ] }');
    expect(formatValue([], 0, [])).toBe("[]");
    expect(formatValue(new Map([[1, 2]]))).toBe("Map(1) { 1 => 2 }");
  });
  it("handles circular references", () => {
    const o: Record<string, unknown> = {};
    o.self = o;
    expect(formatValue(o)).toBe("{ self: [Circular] }");
  });
});

// Run the worker source against a fake worker scope.
async function runInFakeWorker(code: string) {
  const messages: { type: string; text?: string }[] = [];
  const scope: { postMessage: (m: { type: string; text?: string }) => void; onmessage?: (e: unknown) => Promise<void> } = {
    postMessage: (m) => messages.push(m),
  };
  // The user code runs in the real global scope, so patch the real console temporarily.
  const saved = { ...console };
  try {
    new Function("self", "console", JS_WORKER_SRC)(scope, console);
    await scope.onmessage!({ data: { code } });
  } finally {
    Object.assign(console, saved);
  }
  return messages;
}

describe("JS worker script", () => {
  it("captures console output and errors", async () => {
    const m = await runInFakeWorker(`console.log("a", {x:1}); console.error("bad"); throw new TypeError("boom");`);
    expect(m).toEqual([
      { type: "out", text: "a { x: 1 }" },
      { type: "err", text: "bad" },
      { type: "err", text: "TypeError: boom" },
      { type: "done" },
    ]);
  });
  it("supports top-level await", async () => {
    const m = await runInFakeWorker(`await Promise.resolve(); console.log(42);`);
    expect(m[0]).toEqual({ type: "out", text: "42" });
  });
});

import { afterEach, vi } from "vitest";
import { runCode } from "./index";

describe("runCode java/cpp via /api/run", () => {
  const auth = { roomId: "r1", token: "t1" };
  const mockFetch = (status: number, body: unknown, ctype = "application/json") =>
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: status >= 200 && status < 300,
        status,
        headers: new Headers({ "content-type": ctype }),
        json: async () => {
          if (typeof body === "string") throw new Error("not json");
          return body;
        },
      }),
    );
  afterEach(() => vi.unstubAllGlobals());

  it("returns stdout on success and posts auth fields", async () => {
    mockFetch(200, { stdout: "hi\n", stderr: "", durationMs: 1200, timedOut: false, exitCode: 0 });
    const r = await runCode("java", "class Main{}", undefined, auth);
    expect(r).toEqual({ stdout: "hi\n", stderr: "", durationMs: 1200, timedOut: false });
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/run");
    expect(JSON.parse(init.body)).toEqual({ language: "java", code: "class Main{}", roomId: "r1", token: "t1" });
  });
  it("keeps compiler output in stderr on nonzero exit", async () => {
    mockFetch(200, { stdout: "", stderr: "error: boom", durationMs: 5, timedOut: false, exitCode: 1 });
    expect((await runCode("cpp", "x", undefined, auth)).stderr).toBe("error: boom");
  });
  it("adds an exit code line when stderr is empty", async () => {
    mockFetch(200, { stdout: "", stderr: "", durationMs: 5, timedOut: false, exitCode: 3 });
    expect((await runCode("cpp", "x", undefined, auth)).stderr).toContain("3");
  });
  it("maps 429 to a readable message", async () => {
    mockFetch(429, { error: "rate" });
    expect((await runCode("java", "x", undefined, auth)).stderr).toMatch(/Too many runs/);
  });
  it("explains a missing runner in dev (404)", async () => {
    mockFetch(404, "<html></html>", "text/html");
    expect((await runCode("java", "x", undefined, auth)).stderr).toMatch(/only on the deployed site/);
  });
  it("rejects oversize code without calling fetch", async () => {
    mockFetch(200, {});
    const r = await runCode("java", "a".repeat(20001), undefined, auth);
    expect(r.stderr).toMatch(/too long/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("never throws on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect((await runCode("java", "x", undefined, auth)).stderr).toMatch(/Could not reach/);
  });
});

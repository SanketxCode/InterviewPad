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

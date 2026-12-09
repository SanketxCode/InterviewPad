import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./runner.js", () => ({
  runCode: vi.fn(async () => ({ stdout: "ok", stderr: "", durationMs: 1, timedOut: false, exitCode: 0 })),
  RunnerNotReadyError: class extends Error {},
}));
import handler from "./handler.js";
import { resetRate } from "./rateLimit.js";

function call(body: unknown, method = "POST") {
  let status = 0;
  let json: any;
  const res: any = {
    setHeader() {},
    status(s: number) { status = s; return res; },
    json(j: unknown) { json = j; return res; },
  };
  return handler({ method, body } as any, res).then(() => ({ status, json }));
}
const good = { language: "java", code: "class A{}", roomId: "r1", token: "t1" };

beforeEach(() => {
  resetRate();
  process.env.BACKEND_URL = "http://backend.test";
  vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200 })));
});

describe("POST /api/run", () => {
  it("rejects bad language", async () => expect((await call({ ...good, language: "rust" })).status).toBe(400));
  it("rejects empty code", async () => expect((await call({ ...good, code: "  " })).status).toBe(400));
  it("rejects long code", async () => expect((await call({ ...good, code: "x".repeat(20_001) })).status).toBe(400));
  it("401 when backend refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 401 })));
    expect((await call(good)).status).toBe(401);
  });
  it("200 and sends token header", async () => {
    const r = await call(good);
    expect(r.status).toBe(200);
    expect((fetch as any).mock.calls[0][0]).toBe("http://backend.test/api/rooms/r1");
    expect((fetch as any).mock.calls[0][1].headers["X-Room-Token"]).toBe("t1");
  });
  it("429 after 12 runs/min", async () => {
    for (let i = 0; i < 12; i++) expect((await call(good)).status).toBe(200);
    expect((await call(good)).status).toBe(429);
  });
  it("405 on GET", async () => expect((await call(good, "GET")).status).toBe(405));
});

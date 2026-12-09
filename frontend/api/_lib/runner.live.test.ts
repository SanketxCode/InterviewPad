// Live tests against real Vercel Sandbox. Run: RUN_LIVE=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run api/_lib/runner.live
import { describe, it, expect } from "vitest";
import { Sandbox } from "@vercel/sandbox";
import { runCode } from "./runner.js";

const live = process.env.RUN_LIVE ? describe : describe.skip;

live("runner (live)", () => {
  it("java hello + latency", async () => {
    const t = Date.now();
    const r = await runCode("java", 'public class Hello { public static void main(String[] a){ System.out.println("hi"); } }');
    console.log("hello latency ms", Date.now() - t, "compile+run ms", r.durationMs);
    expect(r).toMatchObject({ stdout: "hi\n", exitCode: 0, timedOut: false });
  }, 90_000);

  it("java compile error", async () => {
    const r = await runCode("java", "public class Main { void x( }");
    expect(r.exitCode).not.toBe(0);
    expect(r.stderr).toMatch(/error/);
  }, 90_000);

  it("java Scanner with no stdin does not hang", async () => {
    const t = Date.now();
    const r = await runCode(
      "java",
      'import java.util.*; public class Main { public static void main(String[] a){ Scanner s=new Scanner(System.in); System.out.println(s.hasNext()); } }',
    );
    expect(r.timedOut).toBe(false);
    expect(r.stdout).toBe("false\n");
    expect(Date.now() - t).toBeLessThan(30_000);
  }, 90_000);

  it("cpp hello", async () => {
    const r = await runCode("cpp", '#include <iostream>\nint main(){ std::cout<<"hello\\n"; }');
    expect(r).toMatchObject({ stdout: "hello\n", exitCode: 0 });
  }, 90_000);

  it("cpp infinite loop times out", async () => {
    const t = Date.now();
    const r = await runCode("cpp", "int main(){ volatile int i=0; while(true){ i++; } }");
    expect(r.timedOut).toBe(true);
    expect(r.exitCode).toBe(124);
    expect(Date.now() - t).toBeLessThan(40_000);
  }, 90_000);

  it("network blocked (java)", async () => {
    const r = await runCode(
      "java",
      'public class Main { public static void main(String[] a) throws Exception { try { new java.net.URL("https://example.com").openStream().read(); System.out.println("REACHED"); } catch (Exception e) { System.out.println("blocked " + e.getClass().getSimpleName()); } } }',
    );
    expect(r.stdout).toMatch(/blocked/);
    expect(r.stdout).not.toMatch(/REACHED/);
  }, 90_000);

  it("network blocked (cpp curl)", async () => {
    const r = await runCode("cpp", '#include <cstdlib>\nint main(){ return system("curl -sS -m 5 https://example.com >/dev/null") ? 1 : 0; }');
    expect(r.exitCode).not.toBe(0);
  }, 90_000);

  it("output flood truncated", async () => {
    const r = await runCode("cpp", '#include <cstdio>\nint main(){ for(;;) putchar(\'a\'); }');
    expect(r.stdout.length).toBeLessThanOrEqual(100_000 + 30);
    expect(r.stdout.length).toBeGreaterThan(99_000);
  }, 90_000);

  it("no leaked sandboxes", async () => {
    const list = await Sandbox.list({});
    const names: string[] = [];
    for await (const s of list) names.push(s.name);
    console.log("sandboxes:", names);
    expect(names.filter((n) => n !== "interviewpad-runner")).toEqual([]);
  }, 60_000);
});

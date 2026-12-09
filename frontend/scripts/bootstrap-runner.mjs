// Idempotent: creates the base sandbox "interviewpad-runner" with JDK + g++, then stops it so a snapshot exists.
// Usage (from frontend/): node --env-file=.env.local scripts/bootstrap-runner.mjs
// Re-run whenever the base snapshot has expired (runner returns 503 "runner not ready").
import { Sandbox } from "@vercel/sandbox";

const NAME = "interviewpad-runner";
const DAY = 24 * 60 * 60 * 1000;

async function sh(sbx, cmd, args, opts = {}) {
  const r = await sbx.runCommand({ cmd, args, ...opts });
  const out = await r.stdout();
  const err = await r.stderr();
  if (r.exitCode !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.exitCode}): ${err || out}`);
  return (out + err).trim();
}

const sbx = await Sandbox.getOrCreate({
  name: NAME,
  persistent: true,
  timeout: 15 * 60_000,
  resources: { vcpus: 2 },
  snapshotExpiration: 30 * DAY,
  keepLastSnapshots: { count: 1 },
  onCreate: async (s) => {
    console.log("fresh sandbox: installing toolchains");
    await sh(s, "apt-get", ["update"], { sudo: true });
    await sh(s, "apt-get", ["install", "-y", "default-jdk-headless", "g++"], { sudo: true });
  },
});

console.log((await sh(sbx, "javac", ["-version"])));
console.log((await sh(sbx, "bash", ["-c", "g++ --version | head -1"])));
const r = await sbx.stop();
console.log("stopped; snapshot:", r?.snapshot?.id ?? "(none reported)");

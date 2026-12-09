const PER_MINUTE = 12;
const PER_HOUR = 200;
const hits = new Map<string, number[]>();

/** Returns null if allowed, else seconds to wait. Best-effort (per warm instance). */
export function checkRate(key: string, now = Date.now()): number | null {
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  const lastMin = arr.filter((t) => now - t < 60_000);
  if (lastMin.length >= PER_MINUTE) {
    hits.set(key, arr);
    return Math.max(1, Math.ceil((60_000 - (now - lastMin[0])) / 1000));
  }
  if (arr.length >= PER_HOUR) {
    hits.set(key, arr);
    return Math.max(1, Math.ceil((3_600_000 - (now - arr[0])) / 1000));
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 3_600_000) hits.delete(k);
  return null;
}

export function resetRate() {
  hits.clear();
}

import { API_BASE } from '../config'
// Tiny fetch helper for the interviewer-only tool panels (kept separate from src/api).
export async function toolsFetch<T>(path: string, token: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method: init?.method ?? "GET",
    headers: {
      "X-Room-Token": token,
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      /* ignore */
    }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

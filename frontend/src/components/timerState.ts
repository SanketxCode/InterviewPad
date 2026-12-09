export interface TimerState {
  action: 'start' | 'stop' | 'reset'
  startedAt: number
  durationSec: number
}

export const DEFAULT_TIMER: TimerState = { action: 'reset', startedAt: 0, durationSec: 45 * 60 }

export function remainingSec(t: TimerState, now: number): number {
  if (t.action !== 'start') return t.durationSec
  return Math.max(0, Math.ceil(t.durationSec - (now - t.startedAt) / 1000))
}

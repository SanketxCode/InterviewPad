import { useEffect, useState } from 'react'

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

const fmt = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

/**
 * Convention: "start" = countdown of durationSec from startedAt; "stop" = paused with durationSec
 * remaining; "reset" = idle at durationSec.
 */
export default function Timer(props: {
  state: TimerState
  interviewer: boolean
  onChange: (t: TimerState) => void
}) {
  const { state } = props
  const [now, setNow] = useState(() => Date.now())
  const [minutes, setMinutes] = useState(Math.round(state.durationSec / 60) || 45)

  useEffect(() => {
    if (state.action !== 'start') return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [state.action])

  const rem = remainingSec(state, state.action === 'start' ? now : 0)
  const running = state.action === 'start' && rem > 0
  const fullSec = Math.max(1, Math.round(minutes * 60))

  return (
    <div className={`timer ${running ? 'running' : ''} ${state.action === 'start' && rem === 0 ? 'done' : ''}`}>
      <span className="timer-display" aria-label="Time remaining">
        {fmt(rem)}
      </span>
      {props.interviewer && (
        <>
          {state.action !== 'start' && (
            <>
              <input
                className="timer-min"
                type="number"
                min={1}
                max={240}
                value={minutes}
                aria-label="Minutes"
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
              <span className="muted">min</span>
              <button
                className="btn small"
                onClick={() =>
                  props.onChange({
                    action: 'start',
                    startedAt: Date.now(),
                    // resume a paused timer, otherwise use the chosen duration
                    durationSec: state.action === 'stop' ? state.durationSec : fullSec,
                  })
                }
              >
                {state.action === 'stop' ? 'Resume' : 'Start'}
              </button>
            </>
          )}
          {state.action === 'start' && (
            <button
              className="btn small"
              onClick={() =>
                props.onChange({ action: 'stop', startedAt: Date.now(), durationSec: remainingSec(state, Date.now()) })
              }
            >
              Pause
            </button>
          )}
          <button
            className="btn small"
            onClick={() => props.onChange({ action: 'reset', startedAt: 0, durationSec: fullSec })}
          >
            Reset
          </button>
        </>
      )}
    </div>
  )
}

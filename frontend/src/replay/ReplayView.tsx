import { useEffect, useMemo, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { toolsFetch } from "../components/toolsApi";
import { Reconstructor, countAtTime, type ReplayItem } from "./reconstruct";
import styles from "./ReplayView.module.css";

const SPEEDS = [1, 2, 4, 8];

function fmtDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function ReplayView(props: { roomId: string; token: string; language?: string }) {
  const { roomId, token, language } = props;
  const [items, setItems] = useState<ReplayItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    toolsFetch<ReplayItem[]>(`/rooms/${roomId}/replay`, token)
      .then((r) => {
        if (!cancelled) setItems([...r].sort((a, b) => a.seq - b.seq));
      })
      .catch((e: Error & { status?: number }) => {
        if (cancelled) return;
        if (e.status === 401 || e.status === 403) {
          setError("Replay is only available to the interviewer. Check that you opened this page with the interviewer link.");
        } else {
          setError(`Could not load replay: ${e.message}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, token]);

  if (error) return <div className={`${styles.message} ${styles.error}`} role="alert">{error}</div>;
  if (!items) return <div className={styles.message}>Loading replay...</div>;
  if (items.length === 0) return <div className={styles.message}>No edits were recorded for this session.</div>;
  return <Player items={items} language={language} />;
}

function Player({ items, language }: { items: ReplayItem[]; language?: string }) {
  const start = items[0].ts;
  const total = Math.max(0, items[items.length - 1].ts - start);
  const recon = useMemo(() => new Reconstructor(items), [items]);
  useEffect(() => () => recon.destroy(), [recon]);

  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const elapsedRef = useRef(0);

  const count = countAtTime(items, start + elapsed);
  const text = useMemo(() => recon.textAt(count), [recon, count]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const next = Math.min(total, elapsedRef.current + (now - last) * speed);
      last = now;
      elapsedRef.current = next;
      setElapsed(next);
      if (next >= total) setPlaying(false);
    }, 50);
    return () => clearInterval(id);
  }, [playing, speed, total]);

  const seek = (ms: number) => {
    elapsedRef.current = ms;
    setElapsed(ms);
  };
  const togglePlay = () => {
    if (!playing && elapsedRef.current >= total) seek(0);
    setPlaying((p) => !p);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.editor}>
        <Editor
          height="100%"
          language={language ?? "javascript"}
          theme="vs-dark"
          value={text}
          options={{ readOnly: true, minimap: { enabled: false }, domReadOnly: true, scrollBeyondLastLine: false }}
        />
      </div>
      <div className={styles.controls}>
        <button type="button" onClick={togglePlay}>
          {playing ? "Pause" : "Play"}
        </button>
        <select aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
        <input
          className={styles.slider}
          type="range"
          aria-label="Replay timeline"
          min={0}
          max={total}
          step={Math.max(1, Math.floor(total / 1000))}
          value={elapsed}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            seek(total);
          }}
        >
          Jump to end
        </button>
        <span className={styles.info}>
          {fmtDuration(elapsed)} / {fmtDuration(total)} | event {count} / {items.length} |{" "}
          {new Date(start + elapsed).toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}

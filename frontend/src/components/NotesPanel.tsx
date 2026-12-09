import { useEffect, useRef, useState } from "react";
import { toolsFetch } from "./toolsApi";
import styles from "./ToolPanels.module.css";

type SaveState = "idle" | "saving" | "saved" | "error";

export default function NotesPanel(props: { roomId: string; token: string }) {
  const { roomId, token } = props;
  const [notes, setNotes] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef("");

  useEffect(() => {
    let cancelled = false;
    toolsFetch<{ notes: string }>(`/rooms/${roomId}/notes`, token)
      .then((r) => {
        if (cancelled) return;
        if (!dirty.current) setNotes(r.notes ?? "");
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(`Could not load notes: ${e.message}`);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, token]);

  const save = (text: string) => {
    setState("saving");
    toolsFetch(`/rooms/${roomId}/notes`, token, { method: "PUT", body: { notes: text } })
      .then(() => {
        if (latest.current === text) {
          dirty.current = false;
          setState("saved");
          setError(null);
        }
      })
      .catch((e: Error) => {
        setState("error");
        setError(`Could not save notes: ${e.message}`);
      });
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  const onChange = (text: string) => {
    setNotes(text);
    latest.current = text;
    dirty.current = true;
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(text), 800);
  };

  return (
    <div className={styles.panel}>
      <textarea
        className={styles.textarea}
        value={notes}
        disabled={!loaded}
        placeholder={loaded ? "Private interviewer notes (autosaved)" : "Loading notes..."}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className={styles.row}>
        {error ? (
          <span className={styles.error} role="alert">
            {error}
          </span>
        ) : (
          <span className={styles.status}>{state === "saving" ? "Saving..." : state === "saved" ? "Saved" : ""}</span>
        )}
      </div>
    </div>
  );
}

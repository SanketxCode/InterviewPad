import { useEffect, useRef, useState } from "react";
import { toolsFetch } from "./toolsApi";
import styles from "./ToolPanels.module.css";

type Recommendation = "STRONG_HIRE" | "HIRE" | "NO_HIRE" | "STRONG_NO_HIRE";
type Scorecard = {
  problemSolving: number;
  codeQuality: number;
  communication: number;
  testing: number;
  recommendation: Recommendation;
  comments: string;
};
type RatingKey = "problemSolving" | "codeQuality" | "communication" | "testing";

const RATINGS: { key: RatingKey; label: string }[] = [
  { key: "problemSolving", label: "Problem solving" },
  { key: "codeQuality", label: "Code quality" },
  { key: "communication", label: "Communication" },
  { key: "testing", label: "Testing" },
];
const RECS: { value: Recommendation; label: string }[] = [
  { value: "STRONG_HIRE", label: "Strong hire" },
  { value: "HIRE", label: "Hire" },
  { value: "NO_HIRE", label: "No hire" },
  { value: "STRONG_NO_HIRE", label: "Strong no hire" },
];
const EMPTY: Scorecard = {
  problemSolving: 3,
  codeQuality: 3,
  communication: 3,
  testing: 3,
  recommendation: "HIRE",
  comments: "",
};

function buildReport(roomId: string, s: Scorecard): string {
  const rec = RECS.find((r) => r.value === s.recommendation)?.label ?? s.recommendation;
  return [
    `Interview scorecard (room ${roomId})`,
    "",
    ...RATINGS.map((r) => `${r.label}: ${s[r.key]}/5`),
    "",
    `Recommendation: ${rec}`,
    "",
    "Comments:",
    s.comments.trim() || "(none)",
  ].join("\n");
}

export default function ScorecardPanel(props: { roomId: string; token: string }) {
  const { roomId, token } = props;
  const [card, setCard] = useState<Scorecard>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(EMPTY);
  const dirty = useRef(false);

  useEffect(() => {
    let cancelled = false;
    toolsFetch<Partial<Scorecard> | null>(`/rooms/${roomId}/scorecard`, token)
      .then((r) => {
        if (cancelled) return;
        if (r && !dirty.current) {
          const merged = { ...EMPTY, ...r, comments: r.comments ?? "" };
          latest.current = merged;
          setCard(merged);
        }
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(`Could not load scorecard: ${e.message}`);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, token]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const save = (value: Scorecard) => {
    setState("saving");
    toolsFetch(`/rooms/${roomId}/scorecard`, token, { method: "PUT", body: value })
      .then(() => {
        if (latest.current === value) {
          dirty.current = false;
          setState("saved");
          setError(null);
        }
      })
      .catch((e: Error) => {
        setState("idle");
        setError(`Could not save scorecard: ${e.message}`);
      });
  };

  const update = (patch: Partial<Scorecard>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    dirty.current = true;
    setCard(next);
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(next), 800);
  };

  const saveNow = () => {
    clearTimeout(timer.current);
    save(latest.current);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildReport(roomId, card));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy to clipboard");
    }
  };

  return (
    <div className={styles.panel}>
      {RATINGS.map(({ key, label }) => (
        <div className={styles.row} key={key}>
          <span id={`sc-${key}`}>{label}</span>
          <div className={styles.ratings} role="radiogroup" aria-labelledby={`sc-${key}`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={card[key] === n}
                disabled={!loaded}
                className={`${styles.rate} ${card[key] === n ? styles.rateOn : ""}`}
                onClick={() => update({ [key]: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className={styles.row}>
        <label htmlFor="sc-rec">Recommendation</label>
        <select
          id="sc-rec"
          value={card.recommendation}
          disabled={!loaded}
          onChange={(e) => update({ recommendation: e.target.value as Recommendation })}
        >
          {RECS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <textarea
        className={styles.textarea}
        value={card.comments}
        disabled={!loaded}
        placeholder="Comments"
        onChange={(e) => update({ comments: e.target.value })}
      />
      <div className={styles.row}>
        <span className={styles.actions}>
          <button type="button" onClick={saveNow} disabled={!loaded}>
            Save
          </button>
          <button type="button" onClick={copy}>
            {copied ? "Copied" : "Copy report"}
          </button>
        </span>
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

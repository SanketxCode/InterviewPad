import type { RunResult } from "../runner";
import styles from "./OutputPanel.module.css";

export default function OutputPanel(props: { result: RunResult | null; running: boolean; serverRun?: boolean; elapsed?: number }) {
  const { result, running } = props;
  if (running) {
    return (
      <div className={styles.panel} aria-live="polite">
        <div className={styles.empty}>
          {props.serverRun ? `Compiling and running... ${props.elapsed ?? 0}s` : "Running..."}
        </div>
      </div>
    );
  }
  if (!result) {
    return (
      <div className={styles.panel}>
        <div className={styles.empty}>Run the code to see output here.</div>
      </div>
    );
  }
  const noOutput = !result.stdout && !result.stderr;
  return (
    <div className={styles.panel} aria-live="polite">
      <div className={styles.meta}>
        Finished in {result.durationMs} ms
        {result.timedOut && <span className={styles.badge}> - timed out</span>}
      </div>
      {result.stdout && <pre className={styles.out}>{result.stdout}</pre>}
      {result.stderr && <pre className={styles.err}>{result.stderr}</pre>}
      {noOutput && <div className={styles.empty}>(no output)</div>}
    </div>
  );
}

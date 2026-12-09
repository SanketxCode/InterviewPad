import * as Y from "yjs";

export type ReplayItem = { seq: number; ts: number; kind: string; data: string };

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Build a fresh doc with the first `count` updates applied; returns the "code" text. */
export function reconstructText(items: ReplayItem[], count: number): string {
  const r = new Reconstructor(items);
  return r.textAt(count);
}

/** Number of events whose ts is <= t (items must be ordered by ts/seq). */
export function countAtTime(items: ReplayItem[], t: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].ts <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Progressive reconstruction: moving forward reuses the doc, moving backward rebuilds. */
export class Reconstructor {
  private doc = new Y.Doc();
  private applied = 0;
  private bytes: (Uint8Array | null)[];

  private items: ReplayItem[];

  constructor(items: ReplayItem[]) {
    this.items = items;
    this.bytes = items.map(() => null);
  }

  get count(): number {
    return this.applied;
  }

  textAt(count: number): string {
    const target = Math.max(0, Math.min(count, this.items.length));
    if (target < this.applied) {
      this.doc.destroy();
      this.doc = new Y.Doc();
      this.applied = 0;
    }
    while (this.applied < target) {
      const i = this.applied;
      const b = (this.bytes[i] ??= base64ToBytes(this.items[i].data));
      try {
        Y.applyUpdate(this.doc, b);
      } catch {
        /* skip a corrupt update */
      }
      this.applied++;
    }
    return this.doc.getText("code").toString();
  }

  destroy() {
    this.doc.destroy();
  }
}

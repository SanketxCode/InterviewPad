import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { Reconstructor, countAtTime, reconstructText, type ReplayItem } from "./reconstruct";

function makeItems(): ReplayItem[] {
  const doc = new Y.Doc();
  const items: ReplayItem[] = [];
  doc.on("update", (u: Uint8Array) => {
    items.push({ seq: items.length + 1, ts: 1000 + items.length * 500, kind: "update", data: btoa(String.fromCharCode(...u)) });
  });
  const t = doc.getText("code");
  t.insert(0, "hello");
  t.insert(5, " world");
  t.delete(0, 6);
  return items;
}

describe("replay reconstruction", () => {
  const items = makeItems();
  it("rebuilds text at each step", () => {
    expect(reconstructText(items, 0)).toBe("");
    expect(reconstructText(items, 1)).toBe("hello");
    expect(reconstructText(items, 2)).toBe("hello world");
    expect(reconstructText(items, 3)).toBe("world");
  });
  it("supports forward and backward seeking", () => {
    const r = new Reconstructor(items);
    expect(r.textAt(2)).toBe("hello world");
    expect(r.textAt(3)).toBe("world");
    expect(r.count).toBe(3);
    expect(r.textAt(1)).toBe("hello");
    expect(r.textAt(99)).toBe("world");
  });
  it("maps time to event count", () => {
    expect(countAtTime(items, 999)).toBe(0);
    expect(countAtTime(items, 1000)).toBe(1);
    expect(countAtTime(items, 1500)).toBe(2);
    expect(countAtTime(items, 9999)).toBe(3);
  });
});

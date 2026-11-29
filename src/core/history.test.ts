import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, canRedo, canUndo, commit, createHistory, endCoalescing, redo, undo } from "./history";

describe("history", () => {
  it("undoes and redoes", () => {
    let h = createHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    h = redo(h);
    expect(h.present).toBe(3);
    expect(canRedo(h)).toBe(false);
  });

  it("undo/redo at the ends is a no-op", () => {
    const h = createHistory("a");
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it("clears the redo stack on a new commit", () => {
    let h = commit(commit(createHistory(1), 2), 3);
    h = undo(h);
    h = commit(h, 4);
    expect(canRedo(h)).toBe(false);
    expect(undo(h).present).toBe(2);
  });

  it("ignores commits of the identical state", () => {
    const h = createHistory({ a: 1 });
    expect(commit(h, h.present)).toBe(h);
  });

  it("coalesces consecutive commits with the same key into one step", () => {
    let h = createHistory(0);
    h = commit(h, 1, "drag-1");
    h = commit(h, 2, "drag-1");
    h = commit(h, 3, "drag-1");
    expect(h.present).toBe(3);
    expect(undo(h).present).toBe(0);
  });

  it("starts a new step after endCoalescing or a different key", () => {
    let h = commit(commit(createHistory(0), 1, "drag"), 2, "drag");
    h = endCoalescing(h);
    h = commit(h, 3, "drag");
    expect(undo(h).present).toBe(2);

    let k = commit(createHistory(0), 1, "a");
    k = commit(k, 2, "b");
    expect(undo(k).present).toBe(1);
  });

  it("endCoalescing without an active key returns the same object", () => {
    const h = createHistory(0);
    expect(endCoalescing(h)).toBe(h);
  });

  it("undo breaks coalescing", () => {
    let h = commit(commit(createHistory(0), 1, "drag"), 2, "drag");
    h = commit(h, 3, "other");
    h = undo(h);
    h = commit(h, 9, "other");
    expect(undo(h).present).toBe(2);
  });

  it("caps the number of undo steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = commit(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(20);
  });
});

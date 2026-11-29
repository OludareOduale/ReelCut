/**
 * Generic undo/redo history of immutable snapshots.
 * Consecutive commits with the same `coalesceKey` (e.g. one trim-handle drag)
 * are merged into a single undo step until `endCoalescing` is called.
 */
export const HISTORY_LIMIT = 100;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Key of the edit currently being coalesced, if any. */
  coalesceKey: string | null;
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], coalesceKey: null };
}

export function commit<T>(h: History<T>, next: T, coalesceKey?: string): History<T> {
  if (next === h.present) return h;
  if (coalesceKey && coalesceKey === h.coalesceKey) {
    return { ...h, present: next, future: [] };
  }
  const past = [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], coalesceKey: coalesceKey ?? null };
}

/** Finish the current coalesced edit so the next commit starts a new undo step. */
export function endCoalescing<T>(h: History<T>): History<T> {
  return h.coalesceKey === null ? h : { ...h, coalesceKey: null };
}

export function canUndo<T>(h: History<T>): boolean {
  return h.past.length > 0;
}

export function canRedo<T>(h: History<T>): boolean {
  return h.future.length > 0;
}

export function undo<T>(h: History<T>): History<T> {
  if (!canUndo(h)) return h;
  const previous = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future], coalesceKey: null };
}

export function redo<T>(h: History<T>): History<T> {
  if (!canRedo(h)) return h;
  const [next, ...future] = h.future;
  return { past: [...h.past, h.present], present: next, future, coalesceKey: null };
}


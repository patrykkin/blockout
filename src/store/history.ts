/**
 * Undo/redo as a list of immutable snapshots. Pure — no React, no Zustand.
 * Snapshots share unchanged sub-objects (structural sharing), so memory stays small.
 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

/** Oldest steps are dropped beyond this. */
export const HISTORY_LIMIT = 200;

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** One undo step. Committing the same object is a no-op, so empty actions don't pollute undo. */
export function commit<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  const prev = h.past[h.past.length - 1];
  if (prev === undefined) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest };
}

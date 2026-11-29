import { useEffect, useState } from 'react';

/** A remembered per-viewer preference (localStorage, JSON), never scene data. Undefined when off or unreadable. */
export function loadPref<T>(key: string, valid: (v: unknown) => v is T): T | undefined {
  try {
    const raw = localStorage.getItem(`blockout.${key}`);
    const v: unknown = raw === null ? undefined : JSON.parse(raw);
    return valid(v) ? v : undefined;
  } catch {
    return undefined; // no storage (private mode) or bad JSON
  }
}

export function savePref(key: string, value: unknown) {
  try {
    localStorage.setItem(`blockout.${key}`, JSON.stringify(value));
  } catch {
    // no storage: the choice lasts this session only
  }
}

/** First start in this browser / desktop app: nothing of BLOCKOUT's is stored yet. False without storage (private mode would greet every start). */
export function isFirstRun(storage: Pick<Storage, 'length' | 'key'> | undefined = globalThis.localStorage): boolean {
  try {
    for (let i = 0; i < storage!.length; i++) if (storage!.key(i)?.startsWith('blockout.')) return false;
    return true;
  } catch {
    return false;
  }
}

/** Forget every remembered setting (keys `blockout.*`) except the `keep` keys. Returns how many were removed; 0 without storage. */
export function resetPrefs(keep: string[] = [], storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | undefined = globalThis.localStorage): number {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage!.length; i++) {
      const k = storage!.key(i);
      if (k?.startsWith('blockout.') && !keep.includes(k)) keys.push(k);
    }
    keys.forEach((k) => storage!.removeItem(k)); // after the loop: removing shifts the indexes
    return keys.length;
  } catch {
    return 0;
  }
}

/** useState remembered between sessions. */
export function useStoredState<T>(key: string, initial: T, valid: (v: unknown) => v is T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => loadPref(key, valid) ?? initial);
  useEffect(() => savePref(key, value), [key, value]);
  return [value, setValue];
}

export const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const isString = (v: unknown): v is string => typeof v === 'string';
export const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

import { describe, expect, it } from 'vitest';
import { isFirstRun, resetPrefs } from './storedState';

const storage = (keys: string[]) => ({ length: keys.length, key: (i: number) => keys[i] ?? null });

describe('isFirstRun', () => {
  it('true when nothing of BLOCKOUT is stored yet', () => {
    expect(isFirstRun(storage([]))).toBe(true);
    expect(isFirstRun(storage(['other-site']))).toBe(true);
  });

  it('false once anything of BLOCKOUT is stored (an earlier start)', () => {
    expect(isFirstRun(storage(['x', 'blockout.shotsOpen']))).toBe(false);
  });

  it('false without storage, so private mode does not greet on every start', () => {
    expect(isFirstRun(undefined)).toBe(false);
  });
});

describe('resetPrefs', () => {
  const live = (keys: string[]) => ({
    get length() {
      return keys.length;
    },
    key: (i: number) => keys[i] ?? null,
    removeItem: (k: string) => void keys.splice(keys.indexOf(k), 1),
  });

  it('removes every BLOCKOUT setting, keeps the listed keys and other sites', () => {
    const keys = ['blockout.autosave', 'other-site', 'blockout.draft', 'blockout.shortcuts', 'blockout.--inspector-w'];
    expect(resetPrefs(['blockout.draft'], live(keys))).toBe(3);
    expect(keys).toEqual(['other-site', 'blockout.draft']);
  });

  it('after a reset with nothing kept the next start is a first run again', () => {
    const keys = ['blockout.autosave', 'blockout.hints'];
    resetPrefs([], live(keys));
    expect(isFirstRun(live(keys))).toBe(true);
  });

  it('does nothing without storage', () => {
    expect(resetPrefs([], undefined)).toBe(0);
  });
});

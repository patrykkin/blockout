import type { DirHandle } from './projectFs';

/** Browser folder handles kept across reloads in IndexedDB (the desktop keeps paths in prefs instead). */
const DB = 'blockout';
const STORE = 'handles';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, fail) => {
      const r = f(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
  } finally {
    db.close();
  }
}

export async function keepHandle(key: string, dir: DirHandle): Promise<void> {
  await run('readwrite', (s) => s.put(dir, key)).catch(() => undefined); // no IndexedDB: the library is picked again after a reload
}

type Permission = { queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>; requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState> };
type Native = DirHandle & Permission & { isSameEntry?(other: DirHandle): Promise<boolean> };

/** Write access to a kept folder again (the browser asks after a reload; asking needs a click). */
export async function allowed(dir: DirHandle): Promise<boolean> {
  try {
    const mode = { mode: 'readwrite' as const };
    const d = dir as Native;
    if ((await d.queryPermission?.(mode)) === 'granted') return true;
    return (await d.requestPermission?.(mode)) === 'granted';
  } catch {
    return false; // asked without a click (app start)
  }
}

/** The kept folder once write access is granted again; null when none is kept or access is refused. */
export async function loadHandle(key: string): Promise<DirHandle | null> {
  try {
    const dir = (await run('readonly', (s) => s.get(key))) as DirHandle | undefined;
    return dir && (await allowed(dir)) ? dir : null;
  } catch {
    return null; // no IndexedDB: the folder is picked again from Project ▾
  }
}

const RECENT = 'recent';

/** Project folders opened in the browser before, newest first (5 kept). */
export async function recentHandles(): Promise<DirHandle[]> {
  try {
    return ((await run('readonly', (s) => s.get(RECENT))) as DirHandle[] | undefined) ?? [];
  } catch {
    return [];
  }
}

async function without(dir: DirHandle): Promise<DirHandle[]> {
  const keep: DirHandle[] = [];
  for (const d of await recentHandles()) if (!(await (d as Native).isSameEntry?.(dir))) keep.push(d);
  return keep;
}

export async function keepRecent(dir: DirHandle): Promise<void> {
  const list = [dir, ...(await without(dir))].slice(0, 5);
  await run('readwrite', (s) => s.put(list, RECENT)).catch(() => undefined);
}

export async function forgetRecent(dir: DirHandle): Promise<void> {
  const list = await without(dir);
  await run('readwrite', (s) => s.put(list, RECENT)).catch(() => undefined);
}

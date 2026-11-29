/**
 * Desktop (Tauri) backend for the project folder: the same DirHandle shape as the browser's
 * File System Access API, built on the fs + dialog plugins. Paths come from the OS dialog,
 * which also grants the app access to that folder (recursive) for this session.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import { mkdir, readDir, readFile, readTextFile, remove, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { DirHandle, FileHandle } from './projectFs';
import { loadPref, savePref } from '../ui/storedState';

function fileHandle(path: string, name: string): FileHandle {
  return {
    kind: 'file',
    name,
    getFile: async () => ({ text: () => readTextFile(path), arrayBuffer: async () => (await readFile(path)).buffer as ArrayBuffer }),
    createWritable: async () => {
      let buf = '';
      let bytes: Uint8Array | null = null; // an image (backdrop) is written whole, as bytes
      return {
        write: async (d) => void (typeof d === 'string' ? (buf += d) : (bytes = d)),
        close: () => (bytes ? writeFile(path, bytes) : writeTextFile(path, buf)),
      };
    },
  };
}

export function tauriDir(path: string, name: string): DirHandle {
  return {
    kind: 'directory',
    name,
    path,
    async *values() {
      for (const e of await readDir(path)) {
        const p = await join(path, e.name);
        if (e.isDirectory) yield tauriDir(p, e.name);
        else if (e.isFile) yield fileHandle(p, e.name);
      }
    },
    getFileHandle: async (n) => fileHandle(await join(path, n), n),
    getDirectoryHandle: async (n, opts) => {
      const p = await join(path, n);
      if (opts?.create) await mkdir(p, { recursive: true });
      return tauriDir(p, n);
    },
    removeEntry: async (n) => remove(await join(path, n)),
  };
}

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** Native folder picker (with a New folder button on macOS too). Rejects with AbortError on cancel, like showDirectoryPicker. */
export async function pickTauriFolder(title: string): Promise<DirHandle> {
  const path = await open({ directory: true, recursive: true, canCreateDirectories: true, title });
  if (!path) throw new DOMException('Folder picker cancelled', 'AbortError');
  return tauriDir(path, folderName(path));
}

const LAST_FOLDER = 'lastFolder';
const RECENT_FOLDERS = 'recentFolders';

/** An opened project folder: reopened on the next start and listed first under Recent (5 kept). */
export function rememberFolder(path: string) {
  savePref(LAST_FOLDER, path);
  savePref(RECENT_FOLDERS, [path, ...recentTauriFolders().filter((p) => p !== path)].slice(0, 5));
}

export function forgetFolder(path: string) {
  savePref(RECENT_FOLDERS, recentTauriFolders().filter((p) => p !== path));
}

/** Project folders opened before, newest first (their access is kept by the persisted-scope plugin). */
export function recentTauriFolders(): string[] {
  return loadPref(RECENT_FOLDERS, (v): v is string[] => Array.isArray(v) && v.every((p) => typeof p === 'string')) ?? [];
}

export const recentDir = (path: string) => tauriDir(path, folderName(path));

/** The folder picked last time (its access was kept by the persisted-scope plugin), or null. */
export function lastTauriFolder(): { dir: DirHandle; path: string } | null {
  const path = loadPref(LAST_FOLDER, (v): v is string => typeof v === 'string' && v.length > 0);
  return path ? { dir: tauriDir(path, folderName(path)), path } : null;
}

/** Native open dialog that shows only .blk scenes. Null when the user cancels. */
export async function openSceneWithDialog(): Promise<{ name: string; path: string; text: string } | null> {
  const path = await open({ title: 'Open scene', filters: [{ name: 'BLOCKOUT scene', extensions: ['blk'] }] });
  if (!path) return null;
  return { name: folderName(path), path, text: await readTextFile(path) };
}

/** A .blk the OS handed to the app (double-click / Open with): already allowed by the Rust side. */
export async function readScenePath(path: string): Promise<{ name: string; path: string; text: string }> {
  return { name: folderName(path), path, text: await readTextFile(path) };
}

/**
 * Desktop "Save as PDF" without the print dialog: ask where, then the window's engine prints the page
 * (print CSS) into that file: WebView2 on Windows, WebKit on macOS. Null when the user cancels.
 */
export async function savePdfWithDialog(name: string): Promise<string | null> {
  const path = await save({ defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (!path) return null;
  await invoke('print_to_pdf', { path });
  return path;
}

/** True where savePdfWithDialog works (the desktop app on Windows and macOS). */
export const canSavePdf = () => isTauri() && /Windows|Mac/.test(navigator.userAgent);

/** Native save dialog, then write. The chosen path, or null when the user cancels. */
export async function saveWithDialog(name: string, data: BlobPart): Promise<string | null> {
  const ext = name.split('.').pop() ?? '';
  const path = await save({ defaultPath: name, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
  if (!path) return null;
  await writeFile(path, new Uint8Array(await new Blob([data]).arrayBuffer()));
  return path;
}

export { folderName as baseName };

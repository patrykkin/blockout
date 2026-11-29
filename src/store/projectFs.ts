/**
 * Project folder I/O through the browser's File System Access API (Chrome / Edge).
 * Only the few handle methods we use are typed here, so tests can pass an in-memory folder
 * and the Tauri wrapper provides the same shape (tauriFs.ts).
 */
import { errorText } from './errors';
import type { Project, Scene } from '../model/types';
import { isTauri } from '@tauri-apps/api/core';
import { BlkError, parseProject, parseScene, serializeProject, serializeScene } from './blk';
import { pickTauriFolder } from './tauriFs';
import { HISTORY_DIR } from '../model/variants';

export interface FileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<{ text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer> }>;
  createWritable(): Promise<{ write(data: string | Uint8Array): Promise<void>; close(): Promise<void> }>;
}

export interface DirHandle {
  kind: 'directory';
  name: string;
  /** Full path on disk (desktop only; the browser never tells it). */
  path?: string;
  values(): AsyncIterable<FileHandle | DirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandle>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>;
  removeEntry(name: string): Promise<void>;
}

export const PROJECT_FILE = 'project.json';
export const PRESET_DIR = 'presets';
/** Archived scenes go here instead of being deleted; the app does not list them. */
export const ARCHIVE_DIR = '_archive';

export interface SceneEntry {
  /** Path inside the project folder, "/" separated, e.g. "act1/SC014.blk". */
  file: string;
  scene: Scene;
}

export interface FolderContents {
  project: Project | null;
  scenes: SceneEntry[];
  presets: SceneEntry[];
  /** Files that could not be read, with the reason; shown to the user, the rest still opens. */
  problems: string[];
}

export function canOpenFolders(): boolean {
  return isTauri() || (typeof window !== 'undefined' && 'showDirectoryPicker' in window);
}

/** Ask the user for a folder with write access. Rejects with AbortError when the picker is cancelled. */
export async function pickFolder(title = 'BLOCKOUT project folder'): Promise<DirHandle> {
  if (isTauri()) return pickTauriFolder(title);
  const w = window as unknown as { showDirectoryPicker(o: { mode: 'readwrite' }): Promise<DirHandle> };
  return w.showDirectoryPicker({ mode: 'readwrite' });
}

export interface LibraryEntry {
  /** Folder name inside the library. */
  folder: string;
  /** Project name from its project.json. */
  name: string;
}

/** Projects in a library folder: each subfolder with a project.json, by name. */
export async function listProjects(library: DirHandle): Promise<LibraryEntry[]> {
  const out: LibraryEntry[] = [];
  for await (const h of library.values()) {
    if (h.kind !== 'directory' || h.name.startsWith('.') || h.name === ARCHIVE_DIR) continue;
    try {
      out.push({ folder: h.name, name: parseProject(await (await (await h.getFileHandle(PROJECT_FILE)).getFile()).text()).name });
    } catch {
      // not a project folder (no or unreadable project.json): not listed
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Read project.json and every *.blk below the folder (presets/ holds location presets). */
export async function readFolder(dir: DirHandle): Promise<FolderContents> {
  const out: FolderContents = { project: null, scenes: [], presets: [], problems: [] };
  const walk = async (d: DirHandle, prefix: string, isPreset: boolean) => {
    for await (const h of d.values()) {
      const rel = prefix + h.name;
      if (h.kind === 'directory') {
        if (!h.name.startsWith('.') && rel !== ARCHIVE_DIR && rel !== HISTORY_DIR) await walk(h, `${rel}/`, isPreset || rel === PRESET_DIR);
        continue;
      }
      try {
        if (rel === PROJECT_FILE) out.project = parseProject(await (await h.getFile()).text());
        else if (h.name.toLowerCase().endsWith('.blk')) (isPreset ? out.presets : out.scenes).push({ file: rel, scene: parseScene(await (await h.getFile()).text()) });
      } catch (e) {
        out.problems.push(`${rel}: ${errorText(e)}`);
      }
    }
  };
  await walk(dir, '', false);
  return out;
}

/** Write a text file at a "/" separated path, creating folders on the way. */
export async function writeText(dir: DirHandle, path: string, text: string | Uint8Array): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop();
  if (!name) throw new BlkError(`Empty file path "${path}".`);
  let d = dir;
  for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

/** The entry at a "/" separated path, or null. Looks through listings, so it never creates anything. */
async function find(dir: DirHandle, path: string): Promise<FileHandle | DirHandle | null> {
  let d: DirHandle = dir;
  const parts = path.split('/');
  for (let i = 0; i < parts.length; i++) {
    let hit: FileHandle | DirHandle | null = null;
    for await (const h of d.values()) if (h.name === parts[i]) hit = h;
    if (!hit) return null;
    if (i === parts.length - 1) return hit;
    if (hit.kind !== 'directory') return null;
    d = hit;
  }
  return null;
}

/**
 * Move a file inside the project folder (rename, or into _archive). Writes the copy first and removes the
 * original only after that succeeded, so a failure never loses the file. Refuses to overwrite.
 */
export async function moveFile(dir: DirHandle, from: string, to: string): Promise<void> {
  const src = await find(dir, from);
  if (src?.kind !== 'file') throw new BlkError(`${from} is not in the project folder any more.`);
  if (await find(dir, to)) throw new BlkError(`${to} already exists. Pick another name.`);
  await writeText(dir, to, await (await src.getFile()).text());
  const parts = from.split('/');
  const name = parts.pop()!;
  let parent = dir;
  for (const p of parts) parent = await parent.getDirectoryHandle(p);
  await parent.removeEntry(name);
}

/** File names directly in a "/" separated folder; [] when it does not exist. */
export async function listFiles(dir: DirHandle, folder: string): Promise<string[]> {
  const d = await find(dir, folder);
  const out: string[] = [];
  if (d?.kind === 'directory') for await (const h of d.values()) if (h.kind === 'file') out.push(h.name);
  return out;
}

/** A file's bytes (a backdrop image). */
export async function readBytes(dir: DirHandle, path: string): Promise<ArrayBuffer> {
  const f = await find(dir, path);
  if (f?.kind !== 'file') throw new BlkError(`${path} is not in the project folder any more.`);
  return (await f.getFile()).arrayBuffer();
}

export async function readText(dir: DirHandle, path: string): Promise<string> {
  const f = await find(dir, path);
  if (f?.kind !== 'file') throw new BlkError(`${path} is not in the project folder any more.`);
  return (await f.getFile()).text();
}

/** Remove one file. Only used for the app's own history snapshots beyond the kept number. */
export async function removeFile(dir: DirHandle, path: string): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop()!;
  let parent = dir;
  for (const p of parts) parent = await parent.getDirectoryHandle(p);
  await parent.removeEntry(name);
}

export const writeProject =(dir: DirHandle, p: Project) => writeText(dir, PROJECT_FILE, serializeProject(p));
export const writeScene = (dir: DirHandle, file: string, s: Scene) => writeText(dir, file, serializeScene(s));

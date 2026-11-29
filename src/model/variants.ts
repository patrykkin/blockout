/**
 * Scene variants (A/B: the same scene blocked two ways) and version history snapshots.
 * A variant is a full copy of the scene in its own .blk file next to the original, so each file opens on its own
 * and diffs cleanly; `variantOf` ties the copies together. Pure — file I/O lives in the store.
 */
import type { Id, Scene, Transform, Vec2 } from './types';
import { frustum } from './camera';

/** The scene all variants of this one point at (the original's id). */
export const variantGroup = (s: Scene): Id => s.variantOf ?? s.id;

/** Label shown on the switcher: the stored one, else "A" for the original. */
export const variantLabel = (s: Scene): string => s.variantLabel ?? (s.variantOf ? '?' : 'A');

/** Scenes of the same group as `scene`, original first, then by label. */
export function variantsOf<E extends { scene: Scene }>(entries: E[], scene: Scene): E[] {
  const g = variantGroup(scene);
  return entries
    .filter((e) => variantGroup(e.scene) === g)
    .sort((a, b) => Number(!!a.scene.variantOf) - Number(!!b.scene.variantOf) || variantLabel(a.scene).localeCompare(variantLabel(b.scene), undefined, { numeric: true }));
}

/** First letter A–Z not yet starting a label in the group (then A2, B2…). */
export function nextVariantLetter(labels: string[]): string {
  const used = new Set(labels.map((l) => l.trim().split(/[\s·]/)[0]!.toUpperCase()));
  for (let round = 1; ; round++) {
    for (let c = 65; c <= 90; c++) {
      const l = String.fromCharCode(c) + (round > 1 ? round : '');
      if (!used.has(l)) return l;
    }
  }
}

/** A copy of `scene` as a new variant of its group, with its own id. */
export function makeVariant(scene: Scene, id: Id, label: string): Scene {
  return { ...scene, id, variantOf: variantGroup(scene), variantLabel: label };
}

/** File for a new variant next to `file`: "act1/SC014.blk" → "act1/SC014_B.blk" (a variant's own letter suffix is replaced). */
export function variantFileName(file: string, letter: string, taken: string[]): string {
  const base = file.replace(/\.blk$/i, '').replace(/_[A-Z]\d*$/, '');
  let name = `${base}_${letter}.blk`;
  for (let i = 2; taken.includes(name); i++) name = `${base}_${letter}-${i}.blk`;
  return name;
}

const close = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-3;
const sameSpot = (a: Transform, b?: Transform) => !!b && close(a.pos, b.pos) && Math.abs(a.rot - b.rot) < 1e-3;

/**
 * What `other` (a variant, posed) does differently from `current` on one level: actors that stand or face
 * elsewhere, cameras whose field of view (place, aim, lens) differs, and anything `current` does not have.
 */
export function variantDiff(other: Scene, current: Scene, levelId: Id) {
  return {
    actors: other.actors.filter((a) => a.transform.levelId === levelId && !sameSpot(a.transform, current.actors.find((x) => x.id === a.id)?.transform)),
    cameras: other.cameras.filter((c) => {
      const mine = current.cameras.find((x) => x.id === c.id);
      if (c.transform.levelId !== levelId) return false;
      if (!mine) return true;
      const b = frustum(current, mine);
      return !frustum(other, c).every((p, i) => close(p, b[i]!));
    }),
  };
}

/* ---------------- Version history ---------------- */

/**
 * Folder in the project the scene list skips (like _archive); one subfolder per scene id, so renames and moves keep it.
 * Not a dot folder: the desktop app's folder access does not reach hidden folders on macOS.
 */
export const HISTORY_DIR = '_history';
/** Unnamed snapshots kept per scene; named ones are never pruned. */
export const HISTORY_KEEP = 50;
/** Saving (or autosave) takes a snapshot at most this often per scene. */
export const SNAPSHOT_MS = 5 * 60_000;

export interface Snapshot {
  /** File name inside the scene's history folder. */
  file: string;
  /** Local time "2026-10-31 14:32:05". */
  time: string;
  name?: string;
}

/** A scene's folder inside _history/ (its id, safe as a file name). */
export const historySubfolder = (sceneId: Id) => sceneId.replace(/[^A-Za-z0-9_-]/g, '-');
export const historyFolder = (sceneId: Id) => `${HISTORY_DIR}/${historySubfolder(sceneId)}`;

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-10-31_14-32-05.blk", or "2026-10-31_14-32-05 before OTS change.blk" for a named version. Sorts by time. */
export function snapshotFileName(d: Date, name?: string): string {
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  const clean = name?.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  return clean ? `${stamp} ${clean.slice(0, 80)}.blk` : `${stamp}.blk`;
}

/** Snapshots from a history folder's file names, newest first; other files are ignored. */
export function parseSnapshots(files: string[]): Snapshot[] {
  const out: Snapshot[] = [];
  for (const file of files) {
    const m = /^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)-(\d\d)(?: (.+))?\.blk$/.exec(file);
    if (m) out.push({ file, time: `${m[1]} ${m[2]}:${m[3]}:${m[4]}`, ...(m[5] ? { name: m[5] } : {}) });
  }
  return out.sort((a, b) => b.file.localeCompare(a.file));
}

/** Unnamed snapshots beyond the newest `keep`: the ones to remove. */
export const snapshotsToPrune = (snaps: Snapshot[], keep = HISTORY_KEEP): Snapshot[] => snaps.filter((s) => !s.name).slice(keep);

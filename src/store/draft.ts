/**
 * Safety net for a scene with no file to autosave to (browser loose scene, desktop scene never saved): unsaved edits are
 * kept in localStorage as a draft and offered back on the next start. One draft (the open scene).
 */
import type { Scene } from '../model/types';
import { parseScene, serializeScene } from './blk';

/** Where the draft lives; a settings reset must leave it alone. */
export const DRAFT_KEY = 'blockout.draft';
const KEY = DRAFT_KEY;

export interface Draft {
  fileName: string;
  savedAt: string; // ISO time
  scene: Scene;
}

export function saveDraft(fileName: string, scene: Scene, now = new Date()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ fileName, savedAt: now.toISOString(), text: serializeScene(scene) }));
  } catch {
    // no storage (private mode, full): nothing to fall back on, the download still works
  }
}

/** The kept draft, or undefined when there is none or it no longer reads as a scene. */
export function loadDraft(): Draft | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const d = JSON.parse(raw) as { fileName: string; savedAt: string; text: string };
    return { fileName: d.fileName, savedAt: d.savedAt, scene: parseScene(d.text) };
  } catch {
    return undefined;
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // no storage: nothing kept
  }
}

/**
 * What the draft does on an autosave tick. A desktop file is written by autosave itself, so its draft goes;
 * a project scene is written to the project (a draft from an earlier loose scene is left alone).
 */
export function draftStep(o: { projectFile: boolean; filePath: boolean; unsaved: boolean; autosave: boolean }): 'keep' | 'clear' | 'none' {
  if (o.projectFile) return 'none';
  if (o.filePath || !o.unsaved) return 'clear';
  return o.autosave ? 'keep' : 'none';
}

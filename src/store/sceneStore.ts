import { create } from 'zustand';
import type { IconName } from '../ui/icons';

/** Rail tools that only exist while the game layer is shown. */
export const GAME_TOOLS: IconName[] = ['entry', 'exit', 'qte', 'choice', 'zone'];
import type { Id, Scene } from '../model/types';
import { commit, initHistory, redo, undo, type History } from './history';
import { parseScene } from './blk';
import { syncAttached } from '../model/camera';
import { isBool, loadPref, savePref } from '../ui/storedState';
import exampleText from '../../examples/SC14_kitchen-night.blk?raw';

interface SceneState {
  history: History<Scene>;
  fileName: string;
  /** Last load/save problem, shown in the UI until dismissed. */
  error: string | null;
  /** Short neutral status, e.g. which coverage preset G just applied. */
  notice: string | null;
  /** UI state, not part of the scene or undo. */
  selectedId: Id | null;
  /** Everything selected (Shift+click, marquee); `selectedId` is the last one picked and drives the inspector. */
  selectedIds: Id[];
  tool: IconName;
  /** Beat that new path keys go to. */
  activeBeatId: Id | null;
  /** Game layer visible (tools I/O/Q/D/Z, entry/exit, QTEs, zones). On by itself for scenes that have one. */
  showGame: boolean;
  /** Depth-of-field band of the selected camera on the plan (a viewer preference, remembered). */
  showDof: boolean;
  /** Focus distances in feet and inches (US crews); a viewer preference, data stays in metres. */
  imperial: boolean;
  /** Mouse wheel zooms (mice without a trackpad); off = wheel pans, pinch / Ctrl+wheel zooms. Viewer preference. */
  wheelZoom: boolean;
  /** Save edits by themselves every minute (project scenes, and loose files whose path is known). Viewer preference. */
  autosave: boolean;
  /** Right panel: everything, only the fields marked `core`, or hidden (wide screens). Viewer preference. */
  inspectorMode: InspectorMode;
  /** Focus on the plan: every side panel hidden (Ctrl+.). Not remembered. */
  focusMode: boolean;
  /** Desktop: where the loose file lives once opened or saved through a dialog; null = unknown (browser, new scene, project scene). */
  filePath: string | null;
  /** The scene as last loaded or saved to a loose file (project scenes track this in the project store). */
  saved: Scene;
  /** Object copied with ⌘C or the plan menu's Copy; ⌘V / Paste places a copy of it. */
  clipboard: Id | null;
  /** Object the plan should bring into view (shot list "Show on plan"); the plan clears it once done. */
  showOnPlan: Id | null;
  /** A question waiting for the user (e.g. discard unsaved changes?); `run` happens on yes. */
  /** A question in the bar under the top bar; `noCancel`: a note with one button (nothing to decline). */
  confirm: { message: string; yes: string; run: () => void; noCancel?: boolean } | null;
  /** Replace the scene (open file). Clears undo — a new file starts fresh. */
  load: (scene: Scene, fileName: string) => void;
  /** The open file changed on disk with no unsaved edits: show the disk version as one undo step (undo goes back past it). */
  reload: (scene: Scene) => void;
  /** Every scene edit goes through here: one call = one undo step. Return the same scene for no change. */
  apply: (recipe: (scene: Scene) => Scene) => void;
  undo: () => void;
  redo: () => void;
  setError: (error: string | null) => void;
  setNotice: (notice: string | null) => void;
  select: (id: Id | null) => void;
  setTool: (tool: IconName) => void;
  setActiveBeat: (id: Id | null) => void;
  setShowGame: (on: boolean) => void;
  setShowDof: (on: boolean) => void;
  setImperial: (on: boolean) => void;
  setWheelZoom: (on: boolean) => void;
  setAutosave: (on: boolean) => void;
  setInspectorMode: (mode: InspectorMode) => void;
  setFocusMode: (on: boolean) => void;
  setFilePath: (path: string | null) => void;
  markSaved: () => void;
  /** Shift+click: add to or remove from the selection. */
  toggleSelect: (id: Id) => void;
  selectMany: (ids: Id[]) => void;
  ask: (confirm: SceneState['confirm']) => void;
  setShowOnPlan: (id: Id | null) => void;
  setClipboard: (id: Id | null) => void;
}

const DOF_KEY = 'blockout.showDof';
// Off until asked for: the bands crowd the overhead, like the other View switches.
const storedDof = () => {
  try {
    return localStorage.getItem(DOF_KEY) === '1';
  } catch {
    return false;
  }
};

export type InspectorMode = 'full' | 'compact' | 'hidden';
const isInspectorMode = (v: unknown): v is InspectorMode => v === 'full' || v === 'compact' || v === 'hidden';

const firstScene = parseScene(exampleText);

export const useSceneStore = create<SceneState>()((set) => ({
  history: initHistory(firstScene),
  saved: firstScene,
  confirm: null,
  showOnPlan: null,
  clipboard: null,
  fileName: 'SC14_kitchen-night.blk',
  error: null,
  notice: null,
  selectedId: null,
  selectedIds: [],
  tool: 'select',
  activeBeatId: firstScene.beats[0]?.id ?? null,
  showGame: !!firstScene.game,
  showDof: storedDof(),
  imperial: loadPref('imperial', isBool) ?? false,
  // Macs mostly have trackpads (wheel = pan); elsewhere a mouse wheel is expected to zoom.
  wheelZoom: loadPref('wheelZoom', isBool) ?? !(typeof navigator !== 'undefined' && /Mac|iPad|iPhone/.test(navigator.platform)),
  autosave: loadPref('autosave', isBool) ?? true,
  inspectorMode: loadPref('inspectorMode', isInspectorMode) ?? 'full',
  focusMode: false,
  filePath: null,
  load: (scene, fileName) =>
    set((s) => ({
      filePath: null,
      history: initHistory(scene),
      saved: scene,
      confirm: null,
      fileName,
      error: null,
      notice: null,
      selectedId: null,
      selectedIds: [],
      activeBeatId: scene.beats[0]?.id ?? null,
      showGame: s.showGame || !!scene.game,
    })),
  // Selection and beat stay, as after undo.
  reload: (scene) => set((s) => ({ history: commit(s.history, scene), saved: scene })),
  // Attached cameras are re-placed after every edit, so the scene as placed always shows them with their actor.
  apply: (recipe) => set((s) => ({ history: commit(s.history, syncAttached(recipe(s.history.present))) })),
  undo: () => set((s) => ({ history: undo(s.history) })),
  redo: () => set((s) => ({ history: redo(s.history) })),
  setError: (error) => set({ error }),
  markSaved: () => set((s) => ({ saved: s.history.present })),
  ask: (confirm) => set({ confirm }),
  setShowOnPlan: (showOnPlan) => set({ showOnPlan }),
  setClipboard: (clipboard) => set({ clipboard }),
  setNotice: (notice) => set({ notice }),
  select: (selectedId) => set({ selectedId, selectedIds: selectedId ? [selectedId] : [] }),
  toggleSelect: (id) =>
    set((s) => {
      const selectedIds = s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id];
      return { selectedIds, selectedId: selectedIds.at(-1) ?? null };
    }),
  selectMany: (selectedIds) => set({ selectedIds, selectedId: selectedIds.at(-1) ?? null }),
  setTool: (tool) => set({ tool }),
  setActiveBeat: (activeBeatId) => set({ activeBeatId }),
  setWheelZoom: (wheelZoom) => {
    savePref('wheelZoom', wheelZoom);
    set({ wheelZoom });
  },
  setAutosave: (autosave) => {
    savePref('autosave', autosave);
    set({ autosave });
  },
  setFilePath: (filePath) => set({ filePath }),
  setInspectorMode: (inspectorMode) => {
    savePref('inspectorMode', inspectorMode);
    set({ inspectorMode });
  },
  setFocusMode: (focusMode) => set({ focusMode }),
  setImperial: (imperial) => {
    savePref('imperial', imperial);
    set({ imperial });
  },
  setShowDof: (showDof) => {
    try {
      localStorage.setItem(DOF_KEY, showDof ? '1' : '0');
    } catch {
      // not remembered
    }
    set({ showDof });
  },
  setShowGame: (showGame) => set((s) => ({ showGame, tool: !showGame && GAME_TOOLS.includes(s.tool) ? 'select' : s.tool })),
}));

/**
 * Run `next` (it replaces the open loose scene) only if nothing is lost: with unsaved edits the user is asked first.
 * Project scenes are saved instead (projectStore.saveCurrent), so this is for loose files.
 */
export function guardUnsaved(action: string, next: () => void) {
  const s = useSceneStore.getState();
  if (s.history.present === s.saved) return next();
  s.ask({ message: `${s.fileName} has unsaved changes. ${action} anyway and lose them?`, yes: `Discard and ${action.toLowerCase()}`, run: next });
}

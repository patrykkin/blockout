import { useEffect, useMemo, useState, type ChangeEvent, type MouseEvent } from 'react';
import { COMMANDS, TOOLS, commandForKey, keyOf, type Command } from './ui/commands';
import { CommandPalette, type PaletteItem } from './panels/CommandPalette';
import { OptionsDialog } from './panels/OptionsDialog';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { baseName, openSceneWithDialog, readScenePath, saveWithDialog } from './store/tauriFs';
import { ICONS, type IconName } from './ui/icons';

/** How often the open project folder is checked for outside changes. */
const DISK_CHECK_MS = 5_000;
import { DEG, fovH, fovV } from './model/optics';
import { QUICK_LENSES, SENSORS } from './model/defaults';
import { GAME_TOOLS, guardUnsaved, useSceneStore } from './store/sceneStore';
import { BlkError, parseScene, serializeScene } from './store/blk';
import { failText } from './store/errors';
import { clearDraft, draftStep, loadDraft, saveDraft } from './store/draft';
import { Plan } from './plan/Plan';
import { download } from './ui/download';
import { Splitter } from './ui/Splitter';
import { ShotList } from './panels/ShotList';
import { ActorInspector } from './panels/ActorInspector';
import { CameraInspector } from './panels/CameraInspector';
import { EnvInspector } from './panels/EnvInspector';
import { nextRig, setLens } from './model/camera';
import { facePartnerInBeat, poseAtBeat } from './model/playback';
import { copySelected, coverageKey, deleteSelected, pasteClipboard, projectRigs, quickLenses, rollSelected } from './store/actions';
import { GroupInspector } from './panels/GroupInspector';
import { PropInspector } from './panels/PropInspector';
import { ExtraInspector } from './panels/ExtraInspector';
import { LightInspector } from './panels/LightInspector';
import { ProjectPanel } from './panels/ProjectPanel';
import { VariantMenu, VariantTabs } from './panels/Variants';
import { ProjectMenu, SceneMenu } from './panels/ProjectMenus';
import { isDirty, looseChange, looseMiss, useProjectStore, type LooseMiss, type ProjectState } from './store/projectStore';
import type { Scene, Zone } from './model/types';
import { edgeKey } from './model/game';
import { ChoiceInspector, EdgeInspector, GameInspector, QteInspector, ZoneInspector } from './panels/GameInspector';
import { TOOL_HINTS, toolHint } from './ui/hints';
import { HintLayer } from './ui/HintLayer';
import { Tour } from './ui/Tour';
import { isBool, isFirstRun, useStoredState } from './ui/storedState';
import { Icon } from './ui/Icon';

/**
 * Phase-1 scaffold. Layout matches the phase-0 design (tool rail | plan | inspector, shot list below).
 * The plan canvas, store and shot list are the first things to build — see CLAUDE.md "Phase 1 order".
 */

/**
 * Top bar button: icon + label (label hides on narrow windows; it stays the accessible name). `pressed` makes it a toggle.
 * `text`: a shorter word on the button, the first word of the full name (Film → Film mode), so the command search finds it.
 */
function TopButton(p: { icon: IconName; label: string; text?: string; title: string; onClick: () => void; pressed?: boolean; disabled?: boolean; iconOnly?: boolean; className?: string; tour?: string }) {
  return (
    <button className={p.className ? `btn ${p.className}` : 'btn'} type="button" aria-label={p.label} aria-pressed={p.pressed} disabled={p.disabled} title={p.title} data-tour={p.tour} onClick={p.onClick}>
      <Icon name={p.icon} size={20} />
      {!p.iconOnly && <span className="btn-text">{p.text ?? p.label}</span>}
    </button>
  );
}

async function openFile(e: ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0];
  e.target.value = ''; // allow re-opening the same file
  if (file) await openSceneText(file.name, () => file.text());
}

/** Desktop: the native dialog lists only .blk files (the webview's file input also offers "All files"). */
async function openFileTauri(e: MouseEvent<HTMLLabelElement>) {
  if (!isTauri()) return; // browser: the label opens the hidden file input
  e.preventDefault();
  try {
    const picked = await openSceneWithDialog();
    if (picked) await openSceneText(picked.name, async () => picked.text, picked.path);
  } catch (err) {
    useSceneStore.getState().setError(failText('Could not open the file', err));
  }
}

/** A .blk opened from the file manager (double-click, Open with). */
async function openScenePath(path: string) {
  try {
    const f = await readScenePath(path);
    await openSceneText(f.name, async () => f.text, f.path);
  } catch (err) {
    useSceneStore.getState().setError(failText(`Could not open ${path}`, err));
  }
}

let started = false;
/** Desktop start: a double-clicked .blk wins; the last project folder still comes back (without its last scene). */
async function startUp() {
  if (started || !isTauri()) return;
  started = true; // once (React dev mode runs start-up effects twice)
  try {
    const file = await invoke<string | null>('startup_file').catch(() => null);
    await useProjectStore.getState().reopenLast(!file);
    await useProjectStore.getState().loadLibrary();
    if (file) await openScenePath(file);
  } finally {
    offerDraft(); // after the project's own scene loads, which would otherwise close the question
  }
}

async function openSceneText(name: string, read: () => Promise<string>, path: string | null = null) {
  const { load, setError, setFilePath } = useSceneStore.getState();
  let scene: Scene;
  try {
    scene = parseScene(await read());
  } catch (err) {
    setError(err instanceof BlkError ? `Could not open ${name}: ${err.message}` : failText(`Could not open ${name}`, err)); // a file-format error already says how to fix it
    return;
  }
  const open = () => {
    load(scene, name);
    setFilePath(path);
    useProjectStore.setState({ currentFile: null }); // a loose file is not part of the open project
  };
  // Never drop work: a project scene is written first, a loose file's edits need a yes.
  const project = useProjectStore.getState();
  if (project.currentFile) {
    if (await project.saveCurrent()) open();
  } else guardUnsaved(`Open ${name}`, open);
}

const AUTOSAVE_MS = 60_000;

/** First start (read before this start writes any preference): the tour opens with the Project panel, then a note on the sample scene. */
const FIRST_RUN = isFirstRun();
let welcomeNote = FIRST_RUN;

let draftOffered = false;

/** A scene with no file: keep unsaved edits as a draft (autosave on), drop it once saved. Not before or while the restore question is shown. */
function keepDraft() {
  const s = useSceneStore.getState();
  const p = useProjectStore.getState();
  if (!draftOffered || s.confirm) return;
  const step = draftStep({ projectFile: !!p.currentFile, filePath: !!s.filePath, unsaved: unsaved(p, s), autosave: s.autosave });
  if (step === 'keep') saveDraft(s.fileName, s.history.present);
  else if (step === 'clear') clearDraft();
}

/** Edits kept from a scene that had no file (browser, or a desktop scene never saved) come back on the next start. */
function offerDraft() {
  draftOffered = true;
  const d = loadDraft();
  if (!d) return;
  const when = new Date(d.savedAt).toLocaleString();
  useSceneStore.getState().ask({
    message: `Unsaved edits to ${d.fileName} were kept (${when}). Restore them? Otherwise they are dropped.`,
    yes: 'Restore',
    run: () => {
      const { saved, load } = useSceneStore.getState();
      load(d.scene, d.fileName);
      useSceneStore.setState({ saved }); // still unsaved: save it to keep a file
      useProjectStore.setState({ currentFile: null }); // a loose scene, never written over the open project's scene
    },
  });
}

/** Unsaved edits: against the project's copy for a project scene, else against the last load / save. */
const unsaved = (p: Pick<ProjectState, 'scenes' | 'currentFile'>, s: { history: { present: Scene }; saved: Scene }) =>
  p.currentFile ? isDirty(p, s.history.present) : s.history.present !== s.saved;

/** Save as: always asks where (desktop dialog / browser download); the editor then works on that file. */
async function saveFileAs() {
  const { history, fileName, setError, markSaved, setFilePath } = useSceneStore.getState();
  const text = serializeScene(history.present);
  const name = fileName.endsWith('.blk') ? fileName : `${fileName}.blk`;
  try {
    if (!isTauri()) {
      if (await download(name, text, 'application/json')) markSaved();
      return;
    }
    const path = await saveWithDialog(name, text);
    if (!path) return;
    useProjectStore.setState({ currentFile: null }); // a copy outside the project is a loose file now
    markSaved();
    setFilePath(path);
    useSceneStore.setState({ fileName: baseName(path) });
  } catch (err) {
    setError(failText(`Could not save ${name}`, err));
  }
}

/** Scene from the project folder → write its file; a loose file with a known path (desktop) → write it there; otherwise ask where (dialog / download). */
async function saveFile() {
  if (await useProjectStore.getState().saveCurrent()) return;
  const { history, fileName, filePath, setError, markSaved, setFilePath } = useSceneStore.getState();
  const text = serializeScene(history.present);
  const name = fileName.endsWith('.blk') ? fileName : `${fileName}.blk`;
  try {
    if (filePath) {
      await writeTextFile(filePath, text);
      markSaved();
      void useProjectStore.getState().snapshotLoose();
    } else if (isTauri()) {
      const path = await saveWithDialog(name, text);
      if (path) {
        markSaved();
        setFilePath(path);
        useSceneStore.setState({ fileName: baseName(path) });
        void useProjectStore.getState().snapshotLoose();
      }
    } else if (await download(name, text, 'application/json')) markSaved();
  } catch (err) {
    setError(failText(`Could not save ${fileName}`, err, isTauri() ? undefined : 'Check that the browser allows downloads from this page, then try again.'));
  }
}

let looseGone: LooseMiss | null = null;

/** Desktop, loose file: pick up changes made outside BLOCKOUT (another editor, a sync), like the project folder check. */
async function refreshLoose() {
  const path = useSceneStore.getState().filePath;
  if (!path || useProjectStore.getState().currentFile) return;
  let text: string | undefined;
  try {
    text = await readTextFile(path);
  } catch {
    // moved, deleted or mid-sync: the scene stays open, Save writes it back
  }
  const s = useSceneStore.getState();
  if (s.filePath !== path) return; // another file was opened while reading
  const { miss, report } = looseMiss(looseGone, path, text === undefined, Date.now());
  looseGone = miss;
  if (report) s.setNotice(`${s.fileName} can no longer be read (moved, deleted or its drive is offline) — it stays open, Save writes it back`);
  if (text === undefined) return;
  let disk;
  try {
    disk = parseScene(text);
  } catch {
    return; // half-written by a sync: the next round reads it again
  }
  const what = looseChange(disk, s.saved, s.history.present);
  if (what === 'saved') s.markSaved();
  else if (what === 'reload') {
    s.reload(disk);
    s.setNotice(`${s.fileName} changed outside BLOCKOUT and was reloaded`);
  } else if (what === 'ask') {
    // The disk version counts as saved now, so this asks once; until you choose, the next save overwrites it.
    useSceneStore.setState({ saved: disk });
    s.ask({
      message: `${s.fileName} changed outside BLOCKOUT while you have unsaved edits. Load the version on disk and drop your edits?`,
      yes: 'Load from disk',
      run: () => useSceneStore.getState().filePath === path && useSceneStore.getState().reload(disk), // one ⌘Z brings your edits back
    });
  }
}

/** Film | Game: switching only shows or hides (game data stays in the file); a project remembers its mode. */
function setGameMode(game: boolean) {
  const s = useSceneStore.getState();
  if (game === s.showGame) return;
  const id = s.selectedId ?? '';
  const g = s.history.present.game;
  const hidden = edgeKey(id) || g?.qtes.some((q) => q.id === id) || g?.choices?.some((c) => c.id === id) || s.history.present.environment.some((e) => e.kind === 'zone' && e.id === id);
  if (!game && hidden) s.select(null); // nothing hidden stays selected (Del)
  s.setShowGame(game);
  const p = useProjectStore.getState();
  if (p.project) void p.updateProject((pr) => ({ ...pr, layers: { ...pr.layers, game } }));
}

/** Why a command can't run right now (shown in the palette), or undefined when it can. */
function blocked(c: Command): string | undefined {
  const s = useSceneStore.getState();
  const id = s.selectedId;
  const isCam = s.history.present.cameras.some((x) => x.id === id);
  if (c.game && !s.showGame) return 'Game mode only';
  if (c.id.startsWith('lens.')) return !quickLenses()[Number(c.id.slice(5)) - 1] ? 'No lens in this slot' : isCam ? undefined : 'Select a camera first';
  if (c.id === 'rig') return isCam ? undefined : 'Select a camera first';
  if ((c.id === 'face' || c.id === 'delete' || c.id === 'copy') && !id) return 'Select something first';
  return undefined;
}

/** What each command does. `palette` is set by App (it owns the dialog). Returning false = not handled (the key does its normal thing). */
const RUN: Record<string, () => void | boolean> = {
  coverage: () => coverageKey(),
  face: () => {
    const s = useSceneStore.getState();
    const id = s.selectedId;
    if (id) s.apply((sc) => facePartnerInBeat(sc, id, s.activeBeatId));
  },
  rig: () => {
    const s = useSceneStore.getState();
    const id = s.selectedId;
    if (id) s.apply((sc) => nextRig(sc, id, projectRigs()));
  },
  rollTogether: () => rollSelected(),
  delete: () => deleteSelected(),
  deselect: () => useSceneStore.getState().select(null),
  undo: () => useSceneStore.getState().undo(),
  redo: () => useSceneStore.getState().redo(),
  copy: () => copySelected(),
  paste: () => pasteClipboard(),
  save: () => void saveFile(),
  saveAs: () => void saveFileAs(),
  open: () => document.querySelector<HTMLElement>('[data-tour="file"] label')?.click(), // same path as the Open button (dialog or file input)
  focusMode: () => {
    const s = useSceneStore.getState();
    s.setFocusMode(!s.focusMode);
  },
  film: () => setGameMode(false),
  game: () => setGameMode(true),
  autosave: () => {
    const s = useSceneStore.getState();
    s.setAutosave(!s.autosave);
  },
  palette: () => false,
  options: () => false,
};
for (const c of COMMANDS) {
  if (c.id.startsWith('tool.')) RUN[c.id] = () => useSceneStore.getState().setTool(c.id.slice(5) as IconName);
  if (c.id.startsWith('lens.')) {
    const i = Number(c.id.slice(5)) - 1;
    RUN[c.id] = () => {
      const s = useSceneStore.getState();
      const id = s.selectedId;
      const lens = quickLenses()[i];
      if (id && lens) s.apply((sc) => setLens(sc, id, lens));
    };
  }
}

function onKey(e: KeyboardEvent) {
  const s = useSceneStore.getState();
  if (e.key === 'Escape') s.select(null);
  const c = commandForKey(e, s.showGame);
  if (!c || c.id === 'deselect') return;
  const typing = !!(e.target as Element).closest('input, select, textarea');
  const mod = e.metaKey || e.ctrlKey;
  if (!mod && typing) return; // typing a name, not a shortcut
  if (!mod && document.querySelector('dialog[open]')) return; // a modal owns the keyboard
  // ⌘C / ⌘V copy plan objects, except while text is being edited or selected (then it's the normal text copy).
  if ((c.id === 'copy' || c.id === 'paste') && (typing || window.getSelection()?.toString())) return;
  if (blocked(c) || RUN[c.id]?.() === false) return;
  e.preventDefault();
}

export function App() {
  const mode = SENSORS[0]!.modes[0]!;
  const { history, saved, confirm, ask, fileName, error, notice, undo, redo, setError, tool, setTool, selectedId, selectedIds, showGame, setShowGame, autosave, setAutosave, inspectorMode, setInspectorMode, focusMode, setFocusMode } = useSceneStore();
  const scene = history.present;
  // Panels read the scene as it stands in the picked beat (shot sizes, focus distances); edits still go to the data.
  const activeBeatId = useSceneStore((s) => s.activeBeatId);
  const view = useMemo(() => poseAtBeat(scene, activeBeatId), [scene, activeBeatId]);
  const selectedActor = scene.actors.find((a) => a.id === selectedId);
  const selectedCamera = view.cameras.find((c) => c.id === selectedId);
  const selectedGroup = scene.groups.find((g) => g.id === selectedId);
  const selectedProp = scene.props.find((p) => p.id === selectedId);
  const selectedExtra = scene.extras.find((x) => x.id === selectedId);
  const selectedLight = scene.lights.find((l) => l.id === selectedId);
  const selectedEdge = edgeKey(selectedId ?? '');
  const selectedQte = scene.game?.qtes.find((q) => q.id === selectedId);
  const selectedChoice = scene.game?.choices?.find((c) => c.id === selectedId);
  const selectedZone = scene.environment.find((e): e is Zone => e.kind === 'zone' && e.id === selectedId);
  const projectState = useProjectStore();
  const lenses = projectState.project?.quickLenses ?? QUICK_LENSES;
  const dirty = unsaved(projectState, { history, saved });
  const [showProject, setShowProject] = useState(FIRST_RUN);
  const [touring, setTouring] = useState(FIRST_RUN);
  // Narrow screens (iPad portrait): the inspector is a sheet over the plan, opened by selecting something.
  const [inspectorOpen, setInspectorOpen] = useState(false);
  useEffect(() => setInspectorOpen(!!selectedId), [selectedId]);
  useEffect(() => void startUp(), []); // desktop: double-clicked .blk, else the last project and scene
  // macOS sends files opened while the app runs as an event.
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<string>('open-file', (e) => void openScenePath(e.payload));
    return () => void off.then((f) => f());
  }, []);
  // The shot list folds away (a drawer on narrow screens); the rail can show tool names.
  const [shotsOpen, setShotsOpen] = useStoredState('shotsOpen', true, isBool);
  const [railWide, setRailWide] = useStoredState('railWide', true, isBool);
  // Wide screens: the button hides / shows the panel; narrow: it opens / closes the sheet.
  const narrow = () => window.matchMedia('(max-width: 1100px) and (pointer: coarse), (max-width: 800px)').matches;
  const closeTour = () => {
    setTouring(false);
    if (!welcomeNote) return;
    welcomeNote = false; // once, after the first tour
    ask({ message: 'This is a sample scene to try things on. Start your own: New project in the Project panel (left).', yes: 'Got it', run: () => {}, noCancel: true });
  };
  const toggleInspector = () => {
    if (narrow()) setInspectorOpen(!inspectorOpen);
    else setInspectorMode(inspectorMode === 'hidden' ? 'full' : 'hidden');
  };
  // Panel toggles in the command search: set every render, so they read the current state.
  RUN.projectPanel = () => setShowProject(!showProject);
  RUN.shotList = () => setShotsOpen(!shotsOpen);
  RUN.inspector = toggleInspector;
  const projectGame = projectState.project?.layers.game;

  // Film | Game: a project remembers its mode (Game by default for game projects). Switching only shows or hides;
  // game data stays in the file.
  useEffect(() => {
    if (projectGame !== undefined) setShowGame(projectGame);
  }, [projectGame, setShowGame]);
  const selectedEnv = scene.environment.find(
    (e): e is Extract<typeof e, { kind: 'wall' | 'contour' | 'levelEdge' | 'door' | 'window' | 'gate' | 'object' | 'stairs' | 'ramp' | 'ladder' | 'note' }> =>
      e.id === selectedId && ['wall', 'contour', 'levelEdge', 'door', 'window', 'gate', 'object', 'stairs', 'ramp', 'ladder', 'note'].includes(e.kind),
  );

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // ⌘K: the command search (its list is built when it opens, so "can't run now" reasons are current).
  const [palette, setPalette] = useState<PaletteItem[] | null>(null);
  const [options, setOptions] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    RUN.options = () => setOptions(true);
    RUN.export = () => setExporting(true);
    RUN.tour = () => setTouring(true);
    RUN.palette = () => {
      const lenses = quickLenses();
      setPalette(
        COMMANDS.filter((c) => !c.game || useSceneStore.getState().showGame).map((c) => ({
          ...c,
          label: c.id.startsWith('lens.') ? `Lens ${lenses[Number(c.id.slice(5)) - 1] ?? '—'} mm` : c.label,
          blocked: blocked(c),
        })),
      );
    };
  }, []);

  // Outside changes (git pull, Perforce sync): check the project folder (and, on desktop, a loose file) when the window comes back and every few seconds while visible.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      void useProjectStore.getState().refreshFromDisk();
      if (isTauri()) void refreshLoose();
    };
    const id = setInterval(check, DISK_CHECK_MS);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Autosave: once a minute, write unsaved edits where the scene already has a file. Never opens a dialog.
  useEffect(() => {
    const id = setInterval(() => {
      const s = useSceneStore.getState();
      const p = useProjectStore.getState();
      if (s.autosave && unsaved(p, s) && (p.currentFile || s.filePath)) void saveFile();
      keepDraft();
    }, AUTOSAVE_MS);
    return () => clearInterval(id);
  }, []);

  // A scene with no file to autosave to: edits are kept as a draft and offered back on the next start (desktop: in startUp).
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && keepDraft();
    document.addEventListener('visibilitychange', hide);
    if (!isTauri()) offerDraft();
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  // Closing the tab with unsaved edits to a project scene asks first.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (unsaved(useProjectStore.getState(), useSceneStore.getState())) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  return (
    <div className={['shell', !shotsOpen && 'shots-closed', railWide && 'rail-wide', `insp-${inspectorMode}`, focusMode && 'focus'].filter(Boolean).join(' ')}>
      <header className="topbar">
        <span className="brand">BLOCKOUT</span>
        {/* Document: what is open and whether it is on disk. */}
        <span className="btn-group" role="group" aria-label="Project">
          <ProjectMenu />
          <SceneMenu />
        </span>
        <span className="doc" title={`${scene.name} · ${projectState.currentFile ?? fileName}`}>
          {!projectState.project && <span className="doc-name">{scene.name}</span>}
          <span className="doc-file mono">
            {projectState.currentFile ?? fileName}
            <span className={dirty ? 'doc-state dirty' : 'doc-state'}>{dirty ? '● Unsaved' : 'Saved'}</span>
          </span>
        </span>
        <span className="topbar-actions">
          <span className="btn-group" role="group" aria-label="File" data-tour="file">
            <label className="btn" title={`Open a .blk scene file (${keyOf('open')})`} aria-label="Open" onClick={(e) => void openFileTauri(e)}>
              <Icon name="open" size={20} />
              <span className="btn-text">Open</span>
              <input type="file" accept=".blk,application/json" className="visually-hidden" onChange={openFile} />
            </label>
            <TopButton icon="save" label="Save" title={`Save (${keyOf('save')})`} onClick={() => void saveFile()} />
            <TopButton icon="saveAs" label="Save as" title={`Save as a new file (${keyOf('saveAs')})`} onClick={() => void saveFileAs()} />
            <TopButton icon="autosave" label="Autosave" text="Auto" pressed={autosave} onClick={() => setAutosave(!autosave)} title="Autosave every minute: unsaved edits are written to the scene's file (project scenes, and files opened or saved once); a scene with no file yet is kept as a draft and offered back on the next start" />
            <TopButton icon="export" label="Export" onClick={() => setExporting(true)} title="Export: shot list, props, focus marks and light cues as CSV, XLSX, JSON or PDF; the overhead as an image (PNG, JPG, GIF)" />
          </span>
          <span className="btn-group" role="group" aria-label="Undo / redo">
            <TopButton icon="undo" label="Undo" iconOnly title={`Undo (${keyOf('undo')})`} onClick={undo} disabled={history.past.length === 0} />
            <TopButton icon="redo" label="Redo" iconOnly title={`Redo (${keyOf('redo')})`} onClick={redo} disabled={history.future.length === 0} />
          </span>
          <span className="btn-group" role="group" aria-label="Variants" data-tour="variants">
            <VariantTabs />
            <VariantMenu icon={<Icon name="versions" size={20} />} />
          </span>
          {notice && <span className="notice" title={notice}>{notice}</span>}
          {/* View: panels in screen order (left, bottom, right), the game layer, focus, help. */}
          <span className="btn-group push" role="group" aria-label="Panels">
            <TopButton icon="panelLeft" label="Project panel" text="Project" tour="project" pressed={showProject} onClick={() => setShowProject(!showProject)} title="Project panel (left): scene tree, new scene, settings" />
            <TopButton icon="panelBottom" label="Shot list" text="Shots" pressed={shotsOpen} onClick={() => setShotsOpen(!shotsOpen)} title="Shot list (bottom)" />
            <TopButton icon="panelRight" label="Inspector" pressed={inspectorMode !== 'hidden'} onClick={toggleInspector} title="Inspector (right)" />
          </span>
          <span className="btn-group" role="group" aria-label="Mode" data-tour="game">
            <TopButton icon="film" label="Film mode" text="Film" pressed={!showGame} onClick={() => setGameMode(false)} title="Film mode: cameras, actors, lights, shot list. No game tools or fields (game data stays in the file)" />
            <TopButton icon="game" label="Game mode" text="Game" className="game" pressed={showGame} onClick={() => setGameMode(true)} title="Game mode: Film mode plus entry/exit, trigger, QTEs, choices, branches, zones and the Graph (tools I O Q D Z)" />
          </span>
          <span className="btn-group" role="group" aria-label="View">
            <TopButton icon="focus" label="Focus mode" iconOnly pressed={focusMode} onClick={() => setFocusMode(!focusMode)} title={`Focus mode: only the overhead, every side panel hidden (${keyOf('focusMode')})`} />
            <TopButton icon="search" label="Command search" iconOnly onClick={() => RUN.palette?.()} title={`Command search (${keyOf('palette')}): find any tool or action by name`} />
            <TopButton icon="options" label="Options" iconOnly onClick={() => setOptions(true)} title="Options: shortcuts (this computer), new QTE / Choice values (this project), About and licences" />
            <TopButton icon="help" label="Tour" iconOnly onClick={() => setTouring(true)} title="Tour: a short tour of every part of BLOCKOUT" />
          </span>
        </span>
      </header>
      {confirm && (
        <div className="confirm-banner" role="alertdialog" aria-label="Confirm">
          <span>{confirm.message}</span>
          <button
            className="btn primary"
            type="button"
            autoFocus // Enter answers; the owner missed the subtle bar twice (2026-11-14)
            onClick={() => {
              ask(null);
              confirm.run();
            }}
          >
            {confirm.yes}
          </button>
          {!confirm.noCancel && (
            <button className="btn" type="button" onClick={() => ask(null)}>
              Cancel
            </button>
          )}
        </div>
      )}
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button className="btn" type="button" onClick={() => setError(null)}>Close</button>
        </div>
      )}

      <div className={showProject ? 'workspace with-project' : 'workspace'}>
        <nav className="rail" aria-label="Tools">
          {(showGame ? [...TOOLS, ...GAME_TOOLS] : TOOLS).map((t) => (
            <button key={t} className={GAME_TOOLS.includes(t) ? 'tool game' : 'tool'} aria-pressed={tool === t} aria-label={ICONS[t].label} title={toolHint(ICONS[t].label, keyOf(`tool.${t}`), TOOL_HINTS[t])} onClick={() => setTool(t)} type="button">
              <Icon name={t} />
              <span className="tool-name">{ICONS[t].label}</span>
            </button>
          ))}
          <button className="tool rail-toggle" type="button" aria-pressed={railWide} onClick={() => setRailWide(!railWide)} title={railWide ? 'Hide tool names' : 'Show tool names'}>
            {railWide ? '«' : '»'}
          </button>
        </nav>

        {showProject && <ProjectPanel />}
        {showProject && <Splitter className="at-project" cssVar="--project-w" label="Project panel width" axis="x" dir={1} initial={300} min={220} max={720} />}

        <main className="stage" aria-label="Scene overhead">
          <Plan />
        </main>

        <Splitter className="at-inspector" cssVar="--inspector-w" label="Inspector width" axis="x" dir={-1} initial={300} min={260} max={720} maxVw={25} />
        <aside className={inspectorOpen ? 'inspector open' : 'inspector'} aria-label="Inspector">
          <div className="insp-head" role="group" aria-label="Inspector size">
            <button className="beat" type="button" aria-pressed={inspectorMode === 'compact'} onClick={() => setInspectorMode(inspectorMode === 'compact' ? 'full' : 'compact')} title="Compact: only the most used fields of the selected object (e.g. camera: lens, rig, aim, height)">
              Compact
            </button>
            <button className="beat" type="button" onClick={() => (narrow() ? setInspectorOpen(false) : setInspectorMode('hidden'))} title="Hide the inspector (Inspector in the top bar brings it back)">
              Hide
            </button>
          </div>
          {selectedIds.length > 1 && (
            <section className="inspector-section">
              <div className="label">
                Selection · <span className="mono">{selectedIds.length}</span>
              </div>
              <div className="muted">
                G = coverage of the selected actors · Del = delete all · Shift+click adds or removes · drag on the floor = box (Shift adds). Fields below: last picked.
              </div>
            </section>
          )}
          {selectedActor && <ActorInspector actor={selectedActor} />}
          {selectedCamera && <CameraInspector scene={view} cam={selectedCamera} />}
          {selectedEnv && <EnvInspector scene={scene} e={selectedEnv} />}
          {selectedGroup && <GroupInspector scene={view} g={selectedGroup} />}
          {selectedProp && <PropInspector scene={scene} prop={selectedProp} />}
          {selectedExtra && <ExtraInspector scene={scene} extra={selectedExtra} />}
          {selectedLight && <LightInspector light={view.lights.find((l) => l.id === selectedLight.id) ?? selectedLight} raw={selectedLight} />}
          {showGame && selectedEdge && <EdgeInspector scene={scene} which={selectedEdge} />}
          {showGame && selectedQte && <QteInspector scene={scene} qte={selectedQte} />}
          {showGame && selectedChoice && <ChoiceInspector scene={scene} choice={selectedChoice} />}
          {showGame && selectedZone && <ZoneInspector zone={selectedZone} />}
          {showGame && !selectedId && <GameInspector scene={scene} levelId={scene.levels[0]?.id ?? ''} />}
          <div className="label">Optics · {SENSORS[0]!.label}</div>
          <table className="mono" style={{ marginTop: 12, borderSpacing: '12px 4px' }}>
            <thead>
              <tr className="label">
                <th>mm</th>
                <th>FOV H</th>
                <th>FOV V</th>
              </tr>
            </thead>
            <tbody>
              {lenses.map((f, i) => (
                <tr key={i}>
                  <td>{f}</td>
                  <td>{(fovH(mode.widthMm, f) * DEG).toFixed(1)}°</td>
                  <td>{(fovV(mode.heightMm, f) * DEG).toFixed(1)}°</td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      </div>

      <Splitter className="at-shotlist" cssVar="--shotlist-h" label="Shot list height" axis="y" dir={-1} initial={220} min={44} max={900} />
      <ShotList exporting={exporting} onExportClose={() => setExporting(false)} />
      <HintLayer />
      {options && <OptionsDialog onClose={() => setOptions(false)} dirty={dirty} />}
      {palette && <CommandPalette items={palette} onRun={(id) => RUN[id]?.()} onClose={() => setPalette(null)} />}
      {touring && <Tour onClose={closeTour} />}
    </div>
  );
}

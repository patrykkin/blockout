import { create } from 'zustand';
import type { Backdrop, Id, Project, ProjectType, Scene } from '../model/types';
import { backdropFile, upsertBackdrop } from '../model/backdrop';
import { firstScenePath, newProject, projectFolderName, sceneFileName, withOwnDefs } from '../model/project';
import { presetScene, sceneAsPreset, sceneFromPreset, type LocationPresetId } from '../model/locations';
import { withProjectFields } from '../model/shotlist';
import { VOCAB } from '../model/defaults';
import { guardUnsaved, useSceneStore } from './sceneStore';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { baseName, forgetFolder, lastTauriFolder, recentDir, rememberFolder, tauriDir } from './tauriFs';
import { allowed, forgetRecent, keepHandle, keepRecent, loadHandle } from './handleStore';
import { refiledPath, sceneFolder, unfiledScenes } from '../model/library';
import { loadPref, savePref } from '../ui/storedState';
import * as fs from './projectFs';
import { ARCHIVE_DIR, PRESET_DIR, canOpenFolders, pickFolder, readFolder, type DirHandle, type SceneEntry } from './projectFs';
import { parseScene, serializeProject, serializeScene } from './blk';
import { errorText, failText, fixHint } from './errors';
import { HISTORY_DIR, SNAPSHOT_MS, historyFolder, historySubfolder, makeVariant, nextVariantLetter, parseSnapshots, snapshotFileName, snapshotsToPrune, variantFileName, variantLabel, variantsOf, type Snapshot } from '../model/variants';

/* Writes in flight: the outside-change check skips a round while the app itself is writing. */
let writing = 0;
const tracked =
  <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
  async (...a: A): Promise<R> => {
    writing++;
    try {
      return await f(...a);
    } finally {
      writing--;
    }
  };
const writeProject = tracked(fs.writeProject);
const writeScene = tracked(fs.writeScene);
const moveFile = tracked(fs.moveFile);
const removeFile = tracked(fs.removeFile);

/** When each scene (by id) last got a history snapshot in this session. */
const lastSnapshot = new Map<string, number>();

/** Where the open scene's snapshots live: `folder` inside `dir`. */
interface HistoryHome {
  dir: DirHandle;
  folder: string;
}

/**
 * The open scene's history: _history/<id>/ in the project, or (desktop) in a _history/ folder next to a loose .blk file,
 * which Rust adds to the file access first (`allow_history`). Null for a browser loose scene (no folder to write to).
 */
async function historyHome(dir: DirHandle | null, currentFile: string | null): Promise<HistoryHome | null> {
  const { history, filePath } = useSceneStore.getState();
  if (dir && currentFile) return { dir, folder: historyFolder(history.present.id) };
  if (!filePath || !isTauri()) return null;
  const root = await invoke<string>('allow_history', { file: filePath });
  return { dir: tauriDir(root, HISTORY_DIR), folder: historySubfolder(history.present.id) };
}

/** Copy `scene` into its history folder, then drop unnamed snapshots beyond the kept number. */
async function snapshot({ dir, folder }: HistoryHome, scene: Scene, name?: string): Promise<void> {
  await writeScene(dir, `${folder}/${snapshotFileName(new Date(), name)}`, scene);
  lastSnapshot.set(scene.id, Date.now());
  for (const old of snapshotsToPrune(parseSnapshots(await fs.listFiles(dir, folder)))) await removeFile(dir, `${folder}/${old.file}`);
}
let refreshFailed = false;

const sameScene = (a: Scene, b: Scene) => a === b || serializeScene(a) === serializeScene(b);

/**
 * A loose file (desktop) read again from disk: what to do with it. `saved` is the scene as last loaded or saved,
 * `present` what is on screen. "saved": the disk already holds the screen (our own write landed).
 */
export function looseChange(disk: Scene, saved: Scene, present: Scene): 'none' | 'saved' | 'reload' | 'ask' {
  if (sameScene(disk, saved)) return 'none';
  if (sameScene(disk, present)) return 'saved';
  return present === saved ? 'reload' : 'ask';
}

/** How long a loose file must stay unreadable before it is reported: one failed read may be a sync writing it. */
export const LOOSE_MISS_MS = 3000;
export type LooseMiss = { path: string; since: number; told: boolean };

/** A loose file (desktop) that was read, or could not be: `report` is true once, when it has been unreadable for LOOSE_MISS_MS. */
export function looseMiss(prev: LooseMiss | null, path: string, failed: boolean, now: number): { miss: LooseMiss | null; report: boolean } {
  if (!failed) return { miss: null, report: false };
  const m = prev?.path === path ? prev : { path, since: now, told: false };
  const report = !m.told && now - m.since >= LOOSE_MISS_MS;
  return { miss: report ? { ...m, told: true } : m, report };
}

/** Fresh entries from disk, keeping the old objects where nothing changed (the open scene's "dirty" check compares objects). */
export function mergeEntries(old: SceneEntry[], fresh: SceneEntry[]) {
  const changed: string[] = [];
  const entries = fresh.map((e) => {
    const before = old.find((o) => o.file === e.file);
    if (before && sameScene(before.scene, e.scene)) return before;
    changed.push(e.file);
    return e;
  });
  const removed = old.filter((o) => !fresh.some((e) => e.file === o.file)).map((o) => o.file);
  return { entries, changed, removed };
}

export interface ProjectState {
  project: Project | null;
  dir: DirHandle | null;
  /** Scenes as last read from / written to disk; the open one may have newer edits in the scene store. */
  scenes: SceneEntry[];
  presets: SceneEntry[];
  /** File of the scene in the editor, null when it is not part of the project. */
  currentFile: string | null;
  /** Pick a folder; one without project.json becomes a project only after a yes. */
  openFolder: () => Promise<void>;
  /** Pick where, then make a new folder there named after the project, with project.json and optionally a first scene. */
  createProject: (name: string, type: ProjectType, firstScene: LocationPresetId | null) => Promise<void>;
  /**
   * Pick up changes made outside the app (git pull, Perforce sync, another editor): project.json, scenes, presets.
   * The open scene reloads when it has no unsaved edits; with edits the user chooses.
   */
  refreshFromDisk: () => Promise<void>;
  /** Folder holding every project (picked once; the desktop app remembers it). */
  library: DirHandle | null;
  /** Projects in the library, by name. */
  libraryProjects: fs.LibraryEntry[];
  /** Pick the library folder with the folder dialog; false when cancelled. */
  chooseLibrary: () => Promise<boolean>;
  /** List the library's projects again (desktop start: reopens the remembered library first). */
  loadLibrary: () => Promise<void>;
  /** Open a project of the library by its folder name. */
  openLibraryProject: (folder: string) => Promise<void>;
  /** Desktop: open a folder from the Recent list. */
  openRecent: (path: string) => Promise<void>;
  /** Browser: open a folder from the Recent list (asks for write access again after a reload). */
  openRecentHandle: (dir: DirHandle) => Promise<void>;
  /** Desktop start: reopen the folder picked last time and the scene that was open in it. */
  /** Desktop start: attach the last project folder and, unless `scene` is false (a file was double-clicked), its last scene. */
  reopenLast: (scene?: boolean) => Promise<void>;
  /** Attach an already-picked folder (also used by tests). */
  attachFolder: (dir: DirHandle, ask?: boolean) => Promise<void>;
  openScene: (file: string) => Promise<void>;
  /** Write the open scene to its file. False when the scene is not in the project. */
  saveCurrent: () => Promise<boolean>;
  /** Project settings are not scene edits: they are written to project.json at once, outside scene undo. */
  updateProject: (recipe: (p: Project) => Project) => Promise<void>;
  newScene: (name: string, path: Scene['path'], preset: Scene) => Promise<void>;
  saveAsPreset: (name: string) => Promise<void>;
  /** New display name for a project location preset (file name unchanged). */
  renamePreset: (file: string, name: string) => Promise<void>;
  /** Move a project location preset to _archive/presets/ (never deleted). */
  archivePreset: (file: string) => Promise<void>;
  /** Rename the open scene's file in its folder (".blk" added). Saves first. */
  renameScene: (name: string) => Promise<void>;
  /** Move the open scene's file to _archive/ (never deleted); the scene stays open as a loose file. */
  archiveScene: () => Promise<void>;
  /** Move the open scene's file to another folder of the project ("" = the project root); folders are created as needed. */
  moveScene: (folder: string) => Promise<void>;
  /** Save, then move every scene file into the folder its act / sequence asks for (names kept); files that cannot move are listed in an error. */
  fileAllScenes: () => Promise<void>;
  /** Save, then copy the open scene into a new variant file next to it (B, C…) and open that. */
  newVariant: () => Promise<void>;
  /** Variant file drawn as outlines on the plan (A/B compare), or null. */
  compareWith: string | null;
  setCompareWith: (file: string | null) => void;
  /** Move the open variant's file to _archive/ (never deleted) and open another variant of the scene. */
  archiveVariant: () => Promise<void>;
  /** The open scene's history snapshots, newest first. */
  listHistory: () => Promise<Snapshot[]>;
  /** Snapshot the open scene now under a name (named versions are never pruned). */
  nameVersion: (name: string) => Promise<void>;
  /** Bring a snapshot back into the editor as one undo step (save to keep it). */
  restoreVersion: (file: string) => Promise<void>;
  /** A snapshot drawn as outlines on the plan before restoring it (null = none). */
  preview: { file: string; scene: Scene } | null;
  previewVersion: (file: string | null) => Promise<void>;
  /** After a loose file is saved (desktop): keep a history snapshot next to it, at most every few minutes. */
  snapshotLoose: () => Promise<void>;
  /** Backdrop images read from the project folder, as data URLs by backdrop id ('' = could not be read). */
  backdropUrls: Record<Id, string>;
  /** Copy a picked image into backdrops/, add it to the project and start calibrating it. */
  addBackdrop: (image: File) => Promise<void>;
  /** Read a backdrop's image once (the plan asks when it needs to draw it). */
  loadBackdrop: (id: Id) => Promise<void>;
  /** The backdrop being lined up on the plan (two clicks set the scale, a drag moves it); null = none. */
  calibrating: Id | null;
  setCalibrating: (id: Id | null) => void;
}

/** Word lists for pickers: the open project's, else the shipped defaults. */
export const useVocab = () => useProjectStore((s) => s.project?.vocab) ?? VOCAB;

const fail = (what: string, e: unknown, fix?: string) => useSceneStore.getState().setError(failText(what, e, fix));

const RECENT_GONE = 'It may have been moved, renamed or deleted, so it was taken off the Recent list: open it again with Open a project folder elsewhere….';

const imageType = (file: string) => (/\.png$/i.test(file) ? 'image/png' : 'image/jpeg');

/** Bytes as a data URL: the plan's SVG, and the image exports made from it, can draw it without loading a file. */
const dataUrl = (blob: Blob) =>
  new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => bad(r.error);
    r.readAsDataURL(blob);
  });

const projectId = (folder: string) => folder.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project';

/** True when the editor holds edits not yet written to the scene's file. */
export function isDirty(s: Pick<ProjectState, 'scenes' | 'currentFile'>, present: Scene): boolean {
  return !!s.currentFile && s.scenes.find((e) => e.file === s.currentFile)?.scene !== present;
}

export const useProjectStore = create<ProjectState>()((set, get) => ({
  project: null,
  dir: null,
  scenes: [],
  presets: [],
  currentFile: null,
  compareWith: null,
  setCompareWith: (compareWith) => set({ compareWith }),
  backdropUrls: {},
  calibrating: null,
  setCalibrating: (calibrating) => set({ calibrating }),
  preview: null,
  library: null,
  libraryProjects: [],

  chooseLibrary: async () => {
    if (!canOpenFolders()) {
      await get().openFolder(); // shows how to get folder access in this browser
      return false;
    }
    // Folder dialogs show no title (browser, recent macOS), so the first pick says what to choose (UX test 2026-11-14). Cancel leaves it waiting.
    const message = isTauri() ? LIBRARY_HINT : `${LIBRARY_HINT}, then let the browser edit files in it`;
    if (!get().library) await new Promise<void>((ok) => useSceneStore.getState().ask({ message: `${message}.`, yes: 'Pick the library folder', run: ok }));
    try {
      const library = await pickFolder('BLOCKOUT library: the folder that holds all your projects');
      if (library.path) savePref(LIBRARY, library.path);
      else void keepHandle(LIBRARY, library);
      set({ library, libraryProjects: await fs.listProjects(library) });
      return true;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') fail('Could not open the library folder', e);
      return false;
    }
  },

  loadLibrary: async () => {
    const path = isTauri() ? loadPref(LIBRARY, (v): v is string => typeof v === 'string' && v.length > 0) : null;
    const library = get().library ?? (path ? tauriDir(path, baseName(path)) : isTauri() ? null : await loadHandle(LIBRARY));
    if (!library) return;
    try {
      set({ library, libraryProjects: await fs.listProjects(library) });
    } catch (e) {
      fail(`Could not read the library ${library.path ?? library.name}`, e, 'It may have been moved or renamed: pick it again under Project ▾ → Change library.');
    }
  },

  openLibraryProject: async (folder) => {
    const { library } = get();
    if (!library) return;
    try {
      await get().attachFolder(await library.getDirectoryHandle(folder));
    } catch (e) {
      fail(`Could not open ${folder}`, e);
      await get().loadLibrary();
    }
  },

  openFolder: async () => {
    if (!canOpenFolders()) {
      useSceneStore
        .getState()
        .setError('This browser cannot open folders. Use the desktop app (npm run tauri dev), Chrome or Edge — in Brave, turn on brave://flags/#file-system-access-api and restart Brave.');
      return;
    }
    try {
      await get().attachFolder(await pickFolder(), true);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') fail('Could not open the project folder', e);
    }
  },

  createProject: async (name, type, firstScene) => {
    if (!canOpenFolders()) return get().openFolder(); // shows the browser hint
    // New projects go into the library; the first one asks where the library is.
    if (!get().library) await get().loadLibrary(); // a kept browser library needs this click to be allowed again
    if (!get().library && !(await get().chooseLibrary())) return;
    const parent = get().library!;
    try {
      const taken: string[] = [];
      for await (const e of parent.values()) taken.push(e.name);
      const folder = projectFolderName(name, taken);
      const dir = await parent.getDirectoryHandle(folder, { create: true });
      const project = newProject(projectId(folder), name.trim() || folder, type);
      await writeProject(dir, project);
      await get().attachFolder(dir);
      if (get().dir === dir && firstScene) await get().newScene('Scene 1', firstScenePath(project), presetScene(firstScene));
      await get().loadLibrary();
    } catch (e) {
      fail(`Could not create the project in ${parent.name}`, e);
    }
  },

  refreshFromDisk: async () => {
    const before = get();
    const { dir, project } = before;
    if (!dir || !project || writing > 0) return;
    let c: fs.FolderContents;
    try {
      c = await readFolder(dir);
      refreshFailed = false;
    } catch (e) {
      if (!refreshFailed) fail(`Could not read the project folder ${dir.name}`, e, 'It may have been moved or renamed: open it again from the Project panel.');
      refreshFailed = true;
      return;
    }
    const now = get();
    // The app wrote or switched while reading: this read may be stale, the next round checks again.
    if (writing > 0 || now.dir !== dir || now.project !== project || now.scenes !== before.scenes || now.presets !== before.presets || now.currentFile !== before.currentFile) return;

    const scene = useSceneStore.getState();
    const present = scene.history.present;
    const { currentFile } = now;
    const { entries, changed, removed } = mergeEntries(now.scenes, c.scenes);
    const presets = mergeEntries(now.presets, c.presets);
    const nextProject = c.project && serializeProject(c.project) !== serializeProject(project) ? c.project : project;
    if (changed.length + removed.length + presets.changed.length + presets.removed.length === 0 && nextProject === project) return;

    let file = currentFile;
    const notes: string[] = [];
    let conflict: SceneEntry | undefined;
    if (currentFile && removed.includes(currentFile)) {
      file = null; // stays open as a loose scene: Save as writes it somewhere again
      notes.push(`${currentFile} was removed outside BLOCKOUT — it stays open, use Save as to keep it`);
    } else if (currentFile && changed.includes(currentFile)) {
      const disk = entries.find((e) => e.file === currentFile)!;
      if (sameScene(disk.scene, present)) {
        entries[entries.indexOf(disk)] = { file: currentFile, scene: present }; // disk already holds what is on screen
      } else if (!isDirty(now, present)) {
        scene.reload(withProjectFields(disk.scene, nextProject.customFields)); // one undo step: ⌘Z shows the version before
        notes.push(`${currentFile} changed outside BLOCKOUT and was reloaded`);
      } else conflict = disk;
    }
    set({ project: nextProject, scenes: entries, presets: presets.entries, currentFile: file });
    const others = changed.length + removed.length - (currentFile && (changed.includes(currentFile) || removed.includes(currentFile)) ? 1 : 0);
    if (others > 0) notes.push(`${others} scene file${others > 1 ? 's' : ''} changed on disk`);
    if (nextProject !== project) notes.push('project.json changed on disk');
    if (notes.length > 0) scene.setNotice(notes.join(' · '));
    if (c.problems.length > 0) scene.setError(`Skipped files that could not be read — ${c.problems.join(' · ')}`);
    if (conflict) {
      const theirs = conflict;
      // The disk version is now the saved one: until you choose, your edits count as unsaved and the next save overwrites it.
      scene.ask({
        message: `${theirs.file} changed outside BLOCKOUT (git pull, sync?) while you have unsaved edits. Load the version on disk and drop your edits?`,
        yes: 'Load from disk',
        run: () => {
          // One undo step, so the dropped edits are still one ⌘Z away.
          if (get().currentFile === theirs.file) useSceneStore.getState().reload(withProjectFields(theirs.scene, get().project?.customFields ?? []));
        },
      });
    }
  },

  openRecent: async (path) => {
    try {
      await get().attachFolder(recentDir(path));
    } catch (e) {
      forgetFolder(path);
      fail(`Could not open ${path}`, e, RECENT_GONE);
    }
  },

  openRecentHandle: async (dir) => {
    if (!(await allowed(dir))) {
      useSceneStore.getState().setError(`No write access to ${dir.name}. Click it again and choose Allow, or open it with Open project folder`);
      return;
    }
    try {
      await get().attachFolder(dir);
    } catch (e) {
      await forgetRecent(dir);
      fail(`Could not open ${dir.name}`, e, RECENT_GONE);
    }
  },

  reopenLast: async (scene = true) => {
    const last = isTauri() && !reopened ? lastTauriFolder() : null;
    if (!last) return;
    reopened = true; // once per start (React dev mode runs start-up effects twice)
    const shown = useSceneStore.getState().history; // to tell if the user opened something while the folder loads
    try {
      await get().attachFolder(last.dir);
    } catch (e) {
      useSceneStore
        .getState()
        .setError(`Could not reopen the last project ${last.path}: ${errorText(e)}. It may have been moved or renamed — open it again from the Project panel.`);
      return;
    }
    if (useSceneStore.getState().history !== shown) return; // never replace a file the user opened meanwhile
    const file = scene && loadPref(LAST_SCENE, (v): v is string => typeof v === 'string');
    if (file && get().scenes.some((e) => e.file === file)) await get().openScene(file);
  },

  attachFolder: async (dir, ask = false) => {
    const c = await readFolder(dir);
    let project = c.project;
    const scene = useSceneStore.getState();
    if (!project && ask) {
      // A wrong pick (Desktop, Documents) must not quietly get a project.json.
      scene.ask({ message: `${dir.name} is not a BLOCKOUT project yet (no project.json). Make it one?`, yes: 'Create project here', run: () => void get().attachFolder(dir).catch((e) => fail('Could not create the project', e)) });
      return;
    }
    // Switching projects never drops work: the open project scene is written first.
    if (get().currentFile && !(await get().saveCurrent())) return;
    if (!project) {
      project = newProject(projectId(dir.name), dir.name, 'film' as ProjectType);
      await writeProject(dir, project);
    }
    set({ project, dir, scenes: c.scenes, presets: c.presets, currentFile: null, backdropUrls: {}, calibrating: null });
    if (dir.path) rememberFolder(dir.path);
    else void keepRecent(dir);
    if (c.problems.length > 0) scene.setError(`Skipped files that could not be read — ${c.problems.join(' · ')}`);
    else scene.setNotice(c.project ? `Project ${project.name} · ${c.scenes.length} scenes` : `Created project.json in folder ${dir.name}`);
  },

  openScene: async (file) => {
    const entry = get().scenes.find((e) => e.file === file);
    if (!entry) return;
    // Switching scenes never drops work: a project scene is written first, a loose file's edits need a yes.
    if (!(await get().saveCurrent()) && get().currentFile) return;
    const open = () => {
      // The project's shared columns come along (a scene that lacked them is then saved with them).
      const project = get().project;
      const scene = withProjectFields(entry.scene, project?.customFields ?? []);
      useSceneStore.getState().load(project ? withOwnDefs(scene, project) : scene, file.split('/').pop() ?? file);
      set({ currentFile: file });
      // New scenes from one preset look alike: the notice shows the switch happened.
      useSceneStore.getState().setNotice(`Opened ${entry.scene.name} · ${file}`);
    };
    if (get().currentFile) open();
    else guardUnsaved('Open the scene', open);
  },

  saveCurrent: async () => {
    const { dir, currentFile } = get();
    if (!dir || !currentFile) return false;
    const present = useSceneStore.getState().history.present;
    if (!isDirty(get(), present)) return true;
    const before = get().scenes.find((e) => e.file === currentFile)?.scene;
    try {
      await writeScene(dir, currentFile, present);
      set((s) => ({ scenes: s.scenes.map((e) => (e.file === currentFile ? { file: e.file, scene: present } : e)) }));
      useSceneStore.getState().setNotice(`Saved ${currentFile}`);
    } catch (e) {
      fail(`Could not save ${currentFile}`, e);
      return false;
    }
    // The scene file is safe; a failed history copy only gets a message.
    if (Date.now() - (lastSnapshot.get(present.id) ?? 0) >= SNAPSHOT_MS) {
      await snapshot({ dir, folder: historyFolder(present.id) }, present).catch((e) => fail(`Saved, but could not write the history copy to ${HISTORY_DIR}/`, e));
    }
    // A new act / sequence files the scene in that folder and, for a template name, renames it (a folder or name picked by hand stays until then).
    const { project, scenes } = get();
    if (project && before && JSON.stringify(before.path) !== JSON.stringify(present.path)) {
      const to = refiledPath(project, currentFile, before, present, scenes.map((e) => e.file).filter((f) => f !== currentFile));
      if (to !== currentFile) {
        try {
          await moveFile(dir, currentFile, to);
          set((s) => ({ currentFile: to, scenes: s.scenes.map((e) => (e.file === currentFile ? { ...e, file: to } : e)) }));
          useSceneStore.setState({ fileName: to.split('/').pop()! });
          useSceneStore.getState().setNotice(`Moved to ${to}`);
        } catch (e) {
          fail(`Saved, but could not move ${currentFile} to ${to}`, e);
        }
      }
    }
    return true;
  },

  snapshotLoose: async () => {
    const { dir, currentFile } = get();
    const present = useSceneStore.getState().history.present;
    if (currentFile || Date.now() - (lastSnapshot.get(present.id) ?? 0) < SNAPSHOT_MS) return;
    try {
      const home = await historyHome(dir, currentFile);
      if (home) await snapshot(home, present);
    } catch (e) {
      fail(`Saved, but could not write the history copy to ${HISTORY_DIR}/ next to the file`, e);
    }
  },

  addBackdrop: async (image) => {
    const { dir, project } = get();
    if (!dir || !project) return;
    try {
      const bytes = new Uint8Array(await image.arrayBuffer());
      const size = await createImageBitmap(image); // also proves the file is an image the app can draw
      const taken = (project.backdrops ?? []).map((b) => b.file).concat((await fs.listFiles(dir, 'backdrops')).map((n) => `backdrops/${n}`));
      const file = backdropFile(image.name, taken);
      await fs.writeText(dir, file, bytes);
      let n = 1;
      while (project.backdrops?.some((b) => b.id === `bd${n}`)) n++;
      // Starts at 1 px = 1 cm with its corner on the plan's origin; calibrating sets the real scale.
      const b: Backdrop = { id: `bd${n}`, name: image.name.replace(/\.[^.]+$/, ''), file, widthPx: size.width, heightPx: size.height, metresPerPx: 0.01, x: 0, y: 0, rot: 0 };
      size.close();
      await get().updateProject((p) => upsertBackdrop(p, b));
      set({ backdropUrls: { ...get().backdropUrls, [b.id]: await dataUrl(new Blob([bytes as BlobPart], { type: image.type || imageType(file) })) }, calibrating: b.id });
    } catch (e) {
      fail(`Could not add the backdrop ${image.name}`, e, 'Use a PNG or JPG image (save a PDF page as an image first) and check the project folder can be written to.');
    }
  },

  loadBackdrop: async (id) => {
    const { dir, project, backdropUrls } = get();
    const b = project?.backdrops?.find((x) => x.id === id);
    if (!dir || !b || id in backdropUrls) return;
    set({ backdropUrls: { ...get().backdropUrls, [id]: '' } }); // asked once, also when it fails
    try {
      const url = await dataUrl(new Blob([await fs.readBytes(dir, b.file)], { type: imageType(b.file) }));
      set({ backdropUrls: { ...get().backdropUrls, [id]: url } });
    } catch (e) {
      fail(`Could not read the backdrop image ${b.file}`, e, `Put the image back in the project's backdrops/ folder (git / Perforce sync), or remove the backdrop in the Project panel.`);
    }
  },

  newVariant: async () => {
    const { dir, currentFile } = get();
    if (!dir || !currentFile || !(await get().saveCurrent())) return;
    const { scenes } = get();
    const present = useSceneStore.getState().history.present;
    const letter = nextVariantLetter(variantsOf(scenes, present).map((e) => variantLabel(e.scene)));
    let id = `${present.variantOf ?? present.id}-${letter.toLowerCase()}`;
    for (let i = 2; scenes.some((e) => e.scene.id === id); i++) id = `${present.variantOf ?? present.id}-${letter.toLowerCase()}${i}`;
    const scene = makeVariant(present, id, letter);
    const file = variantFileName(currentFile, letter, scenes.map((e) => e.file));
    try {
      await writeScene(dir, file, scene);
    } catch (e) {
      fail(`Could not create variant ${file}`, e);
      return;
    }
    set({ scenes: [...scenes, { file, scene }] });
    await get().openScene(file);
    useSceneStore.getState().setNotice(`Variant ${letter} · ${file} — a copy to block another way`);
  },

  archiveVariant: async () => {
    const { currentFile, scenes } = get();
    if (!currentFile) return;
    const present = useSceneStore.getState().history.present;
    const next = variantsOf(scenes, present).find((e) => e.file !== currentFile);
    if (!next) return; // the last one: that is archiving the scene (Project panel)
    await get().archiveScene();
    if (get().currentFile === null && !get().scenes.some((e) => e.file === currentFile)) {
      await get().openScene(next.file);
      useSceneStore.getState().setNotice(`Variant ${variantLabel(present)} moved to ${ARCHIVE_DIR}/ — move it back in Finder / Explorer to restore`);
    }
  },

  listHistory: async () => {
    const home = await historyHome(get().dir, get().currentFile);
    return home ? parseSnapshots(await fs.listFiles(home.dir, home.folder)) : [];
  },

  nameVersion: async (name) => {
    if (!name.trim()) return;
    try {
      const home = await historyHome(get().dir, get().currentFile);
      if (!home) return;
      await snapshot(home, useSceneStore.getState().history.present, name);
      useSceneStore.getState().setNotice(`Version "${name.trim()}" kept in ${HISTORY_DIR}/`);
    } catch (e) {
      fail(`Could not write the version to ${HISTORY_DIR}/`, e);
    }
  },

  previewVersion: async (file) => {
    if (!file) return set({ preview: null });
    try {
      const home = await historyHome(get().dir, get().currentFile);
      if (home) set({ preview: { file, scene: parseScene(await fs.readText(home.dir, `${home.folder}/${file}`)) } });
    } catch (e) {
      fail(`Could not read ${file}`, e);
    }
  },

  restoreVersion: async (file) => {
    const scene = useSceneStore.getState();
    const id = scene.history.present.id;
    try {
      const home = await historyHome(get().dir, get().currentFile);
      if (!home) return;
      const old = parseScene(await fs.readText(home.dir, `${home.folder}/${file}`));
      set({ preview: null });
      scene.apply(() => ({ ...old, id })); // one undo step: Ctrl+Z goes back to what was on screen
      scene.setNotice(`Restored ${file.replace(/\.blk$/, '')} — Ctrl+Z undoes, Save keeps it`);
    } catch (e) {
      fail(`Could not restore ${file}`, e);
    }
  },

  renameScene: async (name) => {
    const { dir, currentFile } = get();
    if (!dir || !currentFile) return;
    const base = name.trim().replace(/\.blk$/i, '');
    if (!base || /[\\/:*?"<>|]/.test(base) || base.startsWith('.')) {
      useSceneStore.getState().setError(`"${name}" can't be a file name: leave out / \\ : * ? " < > | and don't start with a dot.`);
      return;
    }
    const to = currentFile.replace(/[^/]*$/, `${base}.blk`);
    if (to === currentFile || !(await get().saveCurrent())) return;
    try {
      await moveFile(dir, currentFile, to);
      set((s) => ({ currentFile: to, scenes: s.scenes.map((e) => (e.file === currentFile ? { ...e, file: to } : e)) }));
      useSceneStore.setState({ fileName: `${base}.blk` });
      useSceneStore.getState().setNotice(`Renamed to ${to}`);
    } catch (e) {
      fail(`Could not rename ${currentFile}`, e);
    }
  },

  moveScene: async (folder) => {
    const { dir, currentFile } = get();
    if (!dir || !currentFile) return;
    const parts = folder.split(/[\\/]/).map((p) => p.trim()).filter(Boolean);
    if (parts.some((p) => /[:*?"<>|]/.test(p) || p.startsWith('.')) || [PRESET_DIR, ARCHIVE_DIR, HISTORY_DIR].includes(parts[0] ?? '')) {
      useSceneStore.getState().setError(`"${folder}" can't be a scene folder: leave out : * ? " < > |, dots in front, and ${PRESET_DIR}/, ${ARCHIVE_DIR}/ or ${HISTORY_DIR}/.`);
      return;
    }
    const to = [...parts, currentFile.split('/').pop()!].join('/');
    if (to === currentFile || !(await get().saveCurrent())) return;
    try {
      await moveFile(dir, currentFile, to);
      set((s) => ({ currentFile: to, scenes: s.scenes.map((e) => (e.file === currentFile ? { ...e, file: to } : e)) }));
      useSceneStore.getState().setNotice(`Moved to ${to}`);
    } catch (e) {
      fail(`Could not move ${currentFile}`, e);
    }
  },

  fileAllScenes: async () => {
    const { project, dir } = get();
    if (!project || !dir || (get().currentFile && !(await get().saveCurrent()))) return;
    const failed: string[] = [];
    let moved = 0;
    for (const e of unfiledScenes(project, get().scenes)) {
      const folder = sceneFolder(project, e.scene.path);
      const to = [folder, e.file.split('/').pop()!].filter(Boolean).join('/');
      try {
        await moveFile(dir, e.file, to);
        moved++;
        set((s) => ({ currentFile: s.currentFile === e.file ? to : s.currentFile, scenes: s.scenes.map((x) => (x.file === e.file ? { ...x, file: to } : x)) }));
      } catch (err) {
        failed.push(`${e.file} (${errorText(err)})`);
      }
    }
    if (failed.length > 0) useSceneStore.getState().setError(`Filed ${moved} scenes; could not move ${failed.join(' · ')}`);
    else useSceneStore.getState().setNotice(`Filed ${moved} scenes by sequence`);
  },

  archiveScene: async () => {
    const { dir, currentFile } = get();
    if (!dir || !currentFile || !(await get().saveCurrent())) return;
    const to = `${ARCHIVE_DIR}/${currentFile}`;
    try {
      await moveFile(dir, currentFile, to);
      set((s) => ({ currentFile: null, scenes: s.scenes.filter((e) => e.file !== currentFile) }));
      useSceneStore.getState().markSaved(); // its content is safe in the archive copy
      useSceneStore.getState().setNotice(`Moved to ${to} — move it back in Finder / Explorer to restore`);
    } catch (e) {
      fail(`Could not archive ${currentFile}`, e);
    }
  },

  updateProject: async (recipe) => {
    const { project, dir } = get();
    if (!project || !dir) return;
    const next = recipe(project);
    if (next === project) return;
    set({ project: next });
    // An edited own sensor / rig reaches the open scene's copy (one undo step); other scenes catch up when opened.
    const open = useSceneStore.getState();
    const synced = withOwnDefs(open.history.present, next);
    if (synced !== open.history.present) open.apply(() => synced);
    try {
      await writeProject(dir, next);
    } catch (e) {
      fail('Could not save project.json', e, `${fixHint(e)} Until then the change works in this session only.`);
    }
  },

  newScene: async (name, path, preset) => {
    const { project, dir, scenes } = get();
    if (!project || !dir) return;
    let n = scenes.length + 1;
    while (scenes.some((e) => e.scene.id === `sc${n}`)) n++;
    const scene = sceneFromPreset(preset, `sc${n}`, name, path);
    const folder = sceneFolder(project, path);
    const own = sceneFileName(
      project,
      scene,
      scenes.filter((e) => e.file.startsWith(folder ? `${folder}/` : '')).map((e) => e.file.split('/').pop()!),
    );
    const file = folder ? `${folder}/${own}` : own;
    try {
      await writeScene(dir, file, scene);
    } catch (e) {
      fail(`Could not create ${file}`, e);
      return;
    }
    set({ scenes: [...scenes, { file, scene }] });
    await get().openScene(file);
  },

  saveAsPreset: async (name) => {
    const { project, dir, presets } = get();
    if (!project || !dir) return;
    const scene = useSceneStore.getState().history.present;
    const id = `preset-${presets.length + 1}`;
    const preset = sceneAsPreset(scene, id, name);
    const file = `${PRESET_DIR}/${sceneFileName(
      project,
      preset,
      presets.map((e) => e.file.slice(PRESET_DIR.length + 1)),
    )}`;
    try {
      await writeScene(dir, file, preset);
      set({ presets: [...presets, { file, scene: preset }] });
      useSceneStore.getState().setNotice(`Saved location preset ${name}`);
    } catch (e) {
      fail(`Could not save preset ${file}`, e);
    }
  },

  renamePreset: async (file, name) => {
    const { dir, presets } = get();
    const entry = presets.find((e) => e.file === file);
    const clean = name.trim();
    if (!dir || !entry || !clean || clean === entry.scene.name) return;
    const scene = { ...entry.scene, name: clean };
    try {
      await writeScene(dir, file, scene);
      set((s) => ({ presets: s.presets.map((e) => (e.file === file ? { file, scene } : e)) }));
    } catch (e) {
      fail(`Could not rename preset ${file}`, e);
    }
  },

  archivePreset: async (file) => {
    const { dir } = get();
    if (!dir) return;
    const to = `${ARCHIVE_DIR}/${file}`;
    try {
      await moveFile(dir, file, to);
      set((s) => ({ presets: s.presets.filter((e) => e.file !== file) }));
      useSceneStore.getState().setNotice(`Moved to ${to} — move it back in Finder / Explorer to restore`);
    } catch (e) {
      fail(`Could not archive ${file}`, e);
    }
  },
}));

const LAST_SCENE = 'lastScene';
const LIBRARY = 'library';
const LIBRARY_HINT =
  'First pick your library: one folder that holds all your projects. In the next dialog make or pick a folder such as Documents/BLOCKOUT (New Folder, then Select)';
let reopened = false;
// Remember the open project scene (opened, created, renamed or moved) for reopenLast.
useProjectStore.subscribe((s, prev) => {
  if (s.currentFile && s.currentFile !== prev.currentFile) savePref(LAST_SCENE, s.currentFile);
});

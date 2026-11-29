import { beforeEach, describe, expect, it, vi } from 'vitest';

// The folder picker is the OS / browser dialog; tests hand it an in-memory folder.
const picked = vi.hoisted(() => ({ dir: null as unknown }));
vi.mock('./projectFs', async (orig) => ({ ...(await orig<typeof import('./projectFs')>()), canOpenFolders: () => true, pickFolder: async () => picked.dir }));
import { readFolder, writeText, type DirHandle, type FileHandle } from './projectFs';
import { isDirty, LOOSE_MISS_MS, looseChange, looseMiss, useProjectStore } from './projectStore';
import { useSceneStore } from './sceneStore';
import { BlkError, parseProject, parseScene, serializeProject, serializeScene } from './blk';
import { unfiledScenes } from '../model/library';
import { newProject } from '../model/project';
import { presetScene } from '../model/locations';
import { addActor } from '../model/actors';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const serializeScenePreset = (name: string) => serializeScene({ ...parseScene(example), name });

/** In-memory folder with the handle methods the app uses. */
function memDir(name: string, files: Record<string, string> = {}): DirHandle & { files: Record<string, string> } {
  const dir = (prefix: string, dname: string): DirHandle => ({
    kind: 'directory',
    name: dname,
    async *values() {
      const seen = new Set<string>();
      for (const path of Object.keys(files)) {
        if (!path.startsWith(prefix)) continue;
        const [head, ...rest] = path.slice(prefix.length).split('/');
        if (!head || seen.has(head)) continue;
        seen.add(head);
        yield rest.length > 0 ? dir(`${prefix}${head}/`, head) : file(`${prefix}${head}`, head);
      }
    },
    async getFileHandle(n) {
      return file(prefix + n, n);
    },
    async getDirectoryHandle(n) {
      return dir(`${prefix}${n}/`, n);
    },
    async removeEntry(n) {
      delete files[prefix + n];
    },
  });
  const file = (path: string, fname: string): FileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      // Bytes are kept as one character per byte, enough for the image copy test.
      return { text: async () => files[path] ?? '', arrayBuffer: async () => Uint8Array.from(files[path] ?? '', (c) => c.charCodeAt(0)).buffer as ArrayBuffer };
    },
    async createWritable() {
      let buf = '';
      return {
        write: async (d: string | Uint8Array) => void (buf += typeof d === 'string' ? d : String.fromCharCode(...d)),
        close: async () => void (files[path] = buf),
      };
    },
  });
  return Object.assign(dir('', name), { files });
}

describe('project.json', () => {
  it('round-trips and rejects broken files with a fix hint', () => {
    const p = newProject('p', 'Kitchen', 'film');
    expect(parseProject(serializeProject(p))).toEqual(p);
    const bd = { id: 'bd1', name: 'Kitchen', file: 'backdrops/kitchen.png', widthPx: 1000, heightPx: 500, metresPerPx: 0.01, x: 0, y: 0, rot: 0 };
    expect(parseProject(serializeProject({ ...p, backdrops: [bd] })).backdrops).toEqual([bd]);
    expect(() => parseProject(serializeProject({ ...p, backdrops: [{ ...bd, metresPerPx: 0 }] }))).toThrow(/backdrops/);
    expect(() => parseProject(serializeProject({ ...p, backdrops: [{ ...bd, file: '../outside.png' }] }))).toThrow(/backdrops/);
    expect(() => parseProject('{"schema":"blockout.scene"}')).toThrow(/not a BLOCKOUT project/);
    expect(() => parseProject(serializeProject({ ...p, quickLenses: [50] }))).toThrow(BlkError);
  });
});

describe('project folder', () => {
  beforeEach(() => {
    useProjectStore.setState({ project: null, dir: null, scenes: [], presets: [], currentFile: null, library: null, libraryProjects: [] });
    useSceneStore.getState().markSaved(); // edits left by an earlier test would make opening a scene ask first
    useSceneStore.getState().setError(null);
  });

  it('reads scenes in subfolders, presets apart, and reports unreadable files', async () => {
    const dir = memDir('Film', { 'act1/SC14.blk': example, 'presets/kuchnia.blk': example, 'broken.blk': '{', 'notes.txt': 'x' });
    const c = await readFolder(dir);
    expect(c.project).toBeNull();
    expect(c.scenes.map((e) => e.file)).toEqual(['act1/SC14.blk']);
    expect(c.presets.map((e) => e.file)).toEqual(['presets/kuchnia.blk']);
    expect(c.problems[0]).toMatch(/^broken\.blk: File is not valid JSON/);
  });

  it('creates project.json, opens, edits and saves a scene back to its file', async () => {
    const dir = memDir('Kitchen', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    expect(JSON.parse(dir.files['project.json']!).name).toBe('Kitchen');

    await useProjectStore.getState().openScene('SC14.blk');
    expect(useSceneStore.getState().fileName).toBe('SC14.blk');
    useSceneStore.getState().apply((s) => addActor(s, 'a9', { x: 1, y: 1 }, 'l0'));
    expect(isDirty(useProjectStore.getState(), useSceneStore.getState().history.present)).toBe(true);
    expect(await useProjectStore.getState().saveCurrent()).toBe(true);
    expect(JSON.parse(dir.files['SC14.blk']!).actors).toHaveLength(3);
    expect(isDirty(useProjectStore.getState(), useSceneStore.getState().history.present)).toBe(false);
  });

  it('renames the open scene (saving first) and refuses to overwrite or use a bad name', async () => {
    const dir = memDir('Kitchen', { 'act1/SC14.blk': example, 'act1/SC15.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('act1/SC14.blk');
    useSceneStore.getState().apply((s) => addActor(s, 'a9', { x: 1, y: 1 }, 'l0'));
    await useProjectStore.getState().renameScene('SC14_kitchen');
    expect(Object.keys(dir.files).filter((f) => f.endsWith('.blk')).sort()).toEqual(['act1/SC14_kitchen.blk', 'act1/SC15.blk']);
    expect(JSON.parse(dir.files['act1/SC14_kitchen.blk']!).actors).toHaveLength(3); // unsaved edit went with it
    expect(useProjectStore.getState().currentFile).toBe('act1/SC14_kitchen.blk');
    expect(useSceneStore.getState().fileName).toBe('SC14_kitchen.blk');

    await useProjectStore.getState().renameScene('SC15');
    expect(useSceneStore.getState().error).toMatch(/already exists/);
    expect(dir.files['act1/SC15.blk']).toBe(example);
    await useProjectStore.getState().renameScene('../x');
    expect(useSceneStore.getState().error).toMatch(/can't be a file name/);
  });

  it('opening a scene brings in the project columns', async () => {
    const dir = memDir('Kitchen', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().updateProject((p) => ({ ...p, customFields: [{ id: 'f1', label: 'Filter', appliesTo: ['camera'], type: 'text' }] }));
    await useProjectStore.getState().openScene('SC14.blk');
    expect(useSceneStore.getState().history.present.customFields?.map((f) => f.label)).toEqual(['Filter']);
    await useProjectStore.getState().saveCurrent(); // written with the column
    expect(JSON.parse(dir.files['SC14.blk']!).customFields).toHaveLength(1);
  });

  it('moves the open scene to another folder, refusing reserved ones', async () => {
    const dir = memDir('Kitchen', { 'act1/SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('act1/SC14.blk');
    await useProjectStore.getState().moveScene('act2/day');
    expect(Object.keys(dir.files).filter((f) => f.endsWith('.blk'))).toEqual(['act2/day/SC14.blk']);
    expect(useProjectStore.getState().currentFile).toBe('act2/day/SC14.blk');
    await useProjectStore.getState().moveScene('_archive');
    expect(useSceneStore.getState().error).toMatch(/can't be a scene folder/);
    await useProjectStore.getState().moveScene('../up');
    expect(useSceneStore.getState().error).toMatch(/can't be a scene folder/);
    await useProjectStore.getState().moveScene('');
    expect(useProjectStore.getState().currentFile).toBe('SC14.blk');
  });

  it('archives the open scene instead of deleting it, and the archive is not listed', async () => {
    const dir = memDir('Kitchen', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    await useProjectStore.getState().archiveScene();
    expect(dir.files['SC14.blk']).toBeUndefined();
    expect(dir.files['_archive/SC14.blk']).toBe(example);
    expect(useProjectStore.getState().scenes).toEqual([]);
    expect(useProjectStore.getState().currentFile).toBeNull();
    expect((await readFolder(dir)).scenes).toEqual([]);
  });

  it('new scene from a preset gets a path-coded file in its act folder and opens; switching saves the previous one', async () => {
    const dir = memDir('Film');
    await useProjectStore.getState().attachFolder(dir);
    useSceneStore.getState().markSaved(); // earlier tests edited the loose scene
    await useProjectStore.getState().newScene('SC 5 — Bar', { act: 1, scene: 5 }, presetScene('bar'));
    expect(Object.keys(dir.files)).toContain('A01/A01_SC005.blk');
    expect(useProjectStore.getState().currentFile).toBe('A01/A01_SC005.blk');

    useSceneStore.getState().apply((s) => addActor(s, 'a1', { x: 2, y: 2 }, 'l0'));
    await useProjectStore.getState().newScene('SC 6', { act: 1, scene: 6 }, presetScene('exterior'));
    expect(JSON.parse(dir.files['A01/A01_SC005.blk']!).actors).toHaveLength(1);

    await useProjectStore.getState().saveAsPreset('Mój plener');
    expect(Object.keys(dir.files)).toContain('presets/Moj-plener.blk');
  });

  it('renames a location preset in place and archives one instead of deleting it', async () => {
    const dir = memDir('Presets', { 'presets/bar.blk': serializeScenePreset('Bar'), 'presets/yard.blk': serializeScenePreset('Yard') });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().renamePreset('presets/bar.blk', '  Night bar ');
    expect(JSON.parse(dir.files['presets/bar.blk']!).name).toBe('Night bar');
    expect(useProjectStore.getState().presets.find((p) => p.file === 'presets/bar.blk')?.scene.name).toBe('Night bar');

    await useProjectStore.getState().archivePreset('presets/yard.blk');
    expect(dir.files['presets/yard.blk']).toBeUndefined();
    expect(JSON.parse(dir.files['_archive/presets/yard.blk']!).name).toBe('Yard');
    expect(useProjectStore.getState().presets.map((p) => p.file)).toEqual(['presets/bar.blk']);
  });

  it('asks before a loose scene with unsaved edits is replaced', async () => {
    const dir = memDir('Ask');
    useSceneStore.getState().apply((s) => addActor(s, 'a7', { x: 1, y: 1 }, 'l0'));
    const edited = useSceneStore.getState().history.present;
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().newScene('SC 1', { act: 1, scene: 1 }, presetScene('bar'));
    const { confirm } = useSceneStore.getState();
    expect(confirm?.message).toMatch(/has unsaved changes\. Open the scene anyway/);
    expect(useSceneStore.getState().history.present).toBe(edited);
    confirm!.run();
    expect(useSceneStore.getState().history.present.name).toBe('SC 1');
    expect(useProjectStore.getState().currentFile).toBe('A01/A01_SC001.blk');
  });

  it('writes nested paths', async () => {
    const dir = memDir('X');
    await writeText(dir, 'a/b/c.txt', 'hi');
    expect(dir.files['a/b/c.txt']).toBe('hi');
  });

  it('asks before making a plain folder a project', async () => {
    const dir = memDir('Desktop', { 'notes.txt': 'x' });
    await useProjectStore.getState().attachFolder(dir, true);
    expect(dir.files['project.json']).toBeUndefined();
    expect(useSceneStore.getState().confirm?.message).toMatch(/Desktop is not a BLOCKOUT project yet/);
    useSceneStore.getState().confirm!.run();
    await vi.waitFor(() => expect(dir.files['project.json']).toBeDefined());
    useSceneStore.getState().ask(null);
  });

  it('new project makes its own folder (unique name) with project.json and a first scene', async () => {
    const parent = memDir('Work', { 'Untitled project/project.json': '{}' });
    picked.dir = parent;
    const created = useProjectStore.getState().createProject('', 'tv', 'bar');
    // the browser's dialog has no title: first say what to pick
    const hint = await vi.waitFor(() => {
      const c = useSceneStore.getState().confirm;
      expect(c?.yes).toBe('Pick the library folder');
      return c!;
    });
    hint.run();
    await created;
    expect(JSON.parse(parent.files['Untitled project 2/project.json']!)).toMatchObject({ name: 'Untitled project 2', type: 'tv' });
    expect(Object.keys(parent.files)).toContain('Untitled project 2/S01_E01_A1/S01_E01_A1_SC001.blk');
    expect(useProjectStore.getState().currentFile).toBe('S01_E01_A1/S01_E01_A1_SC001.blk');
    expect(useProjectStore.getState().library).toBe(parent); // the folder picked for it is the library from now on
  });

  it('lists the library projects by name and opens one without a folder dialog', async () => {
    const lib = memDir('Films', {
      'b/project.json': serializeProject(newProject('b', 'Beta', 'film')),
      'a/project.json': serializeProject(newProject('a', 'Alpha', 'film')),
      'notes/readme.txt': 'x',
    });
    picked.dir = null;
    useProjectStore.setState({ library: lib });
    await useProjectStore.getState().loadLibrary();
    expect(useProjectStore.getState().libraryProjects).toEqual([
      { folder: 'a', name: 'Alpha' },
      { folder: 'b', name: 'Beta' },
    ]);
    await useProjectStore.getState().openLibraryProject('b');
    expect(useProjectStore.getState().project?.name).toBe('Beta');
  });

  it('new project goes into the library without asking again', async () => {
    const lib = memDir('Films');
    picked.dir = null; // a dialog would fail the test
    useProjectStore.setState({ library: lib });
    await useProjectStore.getState().createProject('Harbour', 'film', null);
    expect(JSON.parse(lib.files['Harbour/project.json']!)).toMatchObject({ name: 'Harbour' });
    expect(useProjectStore.getState().libraryProjects.map((e) => e.name)).toEqual(['Harbour']);
  });

  it('files a scene in its sequence folder, and moves it there when the sequence changes', async () => {
    const dir = memDir('GB', { 'project.json': serializeProject(newProject('gb', 'Harbour', 'film')) });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().newScene('Lobby', { act: 1, seq: 10, scene: 10 }, presetScene('bar'));
    const first = useProjectStore.getState().currentFile!;
    expect(first.startsWith('A01_SQ010/')).toBe(true);
    useSceneStore.getState().apply((s) => ({ ...s, path: { ...s.path, seq: 20 } }));
    await useProjectStore.getState().saveCurrent();
    const moved = useProjectStore.getState().currentFile!;
    expect(moved).toBe('A01_SQ020/A01_SQ020_SC010.blk'); // folder and template name follow the new sequence
    expect(dir.files[moved]).toBeDefined();
    expect(dir.files[first]).toBeUndefined();
  });

  it('files every scene of an old project in its sequence folder, keeping names, and reports what it could not move', async () => {
    const p = newProject('gb', 'Harbour', 'film');
    const at = (path: Record<string, number>) => serializeScene({ ...parseScene(example), path });
    const dir = memDir('Old', {
      'project.json': serializeProject(p),
      'SC14.blk': at({ act: 1, seq: 10, scene: 14 }),
      'SC15.blk': at({ act: 1, seq: 20, scene: 15 }),
      'A01_SQ010/SC16.blk': at({ act: 1, seq: 10, scene: 16 }),
      'A01_SQ020/SC15.blk': at({ act: 1, seq: 20, scene: 99 }),
    });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    expect(unfiledScenes(p, useProjectStore.getState().scenes).map((e) => e.file).sort()).toEqual(['SC14.blk', 'SC15.blk']);
    await useProjectStore.getState().fileAllScenes();
    expect(dir.files['A01_SQ010/SC14.blk']).toBeDefined();
    expect(dir.files['SC14.blk']).toBeUndefined();
    expect(dir.files['SC15.blk']).toBeDefined(); // A01_SQ020/SC15.blk is taken: left where it was
    expect(useProjectStore.getState().currentFile).toBe('A01_SQ010/SC14.blk');
    expect(useSceneStore.getState().error).toContain('SC15.blk');
  });

  it('picks up outside changes: other scenes, project.json, and reloads the open scene when it has no edits', async () => {
    const dir = memDir('Pull', { 'SC14.blk': example, 'SC15.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    const store = () => useProjectStore.getState();

    await store().refreshFromDisk(); // nothing changed: nothing happens, objects kept
    const kept = store().scenes;
    await store().refreshFromDisk();
    expect(store().scenes).toBe(kept);

    dir.files['SC15.blk'] = serializeScene({ ...parseScene(example), name: 'Pulled' });
    dir.files['SC16.blk'] = example;
    dir.files['project.json'] = serializeProject({ ...JSON.parse(dir.files['project.json']!), name: 'Renamed upstream' });
    await store().refreshFromDisk();
    expect(store().scenes.find((e) => e.file === 'SC15.blk')?.scene.name).toBe('Pulled');
    expect(store().scenes.map((e) => e.file).sort()).toEqual(['SC14.blk', 'SC15.blk', 'SC16.blk']);
    expect(store().project?.name).toBe('Renamed upstream');
    expect(useSceneStore.getState().notice).toMatch(/2 scene files changed on disk · project\.json changed/);

    dir.files['SC14.blk'] = serializeScene({ ...parseScene(example), name: 'SC14 v2' });
    await store().refreshFromDisk();
    expect(useSceneStore.getState().history.present.name).toBe('SC14 v2');
    expect(isDirty(store(), useSceneStore.getState().history.present)).toBe(false);
    useSceneStore.getState().undo(); // the reload is one undo step: the version before is one ⌘Z away
    expect(useSceneStore.getState().history.present.name).not.toBe('SC14 v2');
  });

  it('own saves are not outside changes; with unsaved edits it asks once, and Cancel keeps your edits', async () => {
    const dir = memDir('Conflict', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    useSceneStore.getState().apply((s) => addActor(s, 'a9', { x: 1, y: 1 }, 'l0'));
    await useProjectStore.getState().saveCurrent();
    useSceneStore.getState().setNotice(null);
    await useProjectStore.getState().refreshFromDisk();
    expect(useSceneStore.getState().notice).toBeNull();

    useSceneStore.getState().apply((s) => addActor(s, 'a10', { x: 2, y: 1 }, 'l0')); // unsaved edit
    dir.files['SC14.blk'] = serializeScene({ ...parseScene(example), name: 'Theirs' });
    await useProjectStore.getState().refreshFromDisk();
    expect(useSceneStore.getState().confirm?.message).toMatch(/SC14\.blk changed outside BLOCKOUT .* unsaved edits/);
    useSceneStore.getState().ask(null); // Cancel
    await useProjectStore.getState().refreshFromDisk();
    expect(useSceneStore.getState().confirm).toBeNull(); // not asked again
    expect(useSceneStore.getState().history.present.actors.some((a) => a.id === 'a10')).toBe(true);
    expect(await useProjectStore.getState().saveCurrent()).toBe(true); // yours overwrites
    expect(JSON.parse(dir.files['SC14.blk']!).name).not.toBe('Theirs');

    useSceneStore.getState().apply((s) => addActor(s, 'a11', { x: 3, y: 1 }, 'l0'));
    dir.files['SC14.blk'] = serializeScene({ ...parseScene(example), name: 'Theirs again' });
    await useProjectStore.getState().refreshFromDisk();
    useSceneStore.getState().confirm!.run(); // Load from disk
    expect(useSceneStore.getState().history.present.name).toBe('Theirs again');
    useSceneStore.getState().ask(null);
  });

  it('a removed open scene stays open as a loose scene', async () => {
    const dir = memDir('Gone', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    delete dir.files['SC14.blk'];
    await useProjectStore.getState().refreshFromDisk();
    expect(useProjectStore.getState().currentFile).toBeNull();
    expect(useSceneStore.getState().notice).toMatch(/SC14\.blk was removed outside BLOCKOUT/);
  });

  it('a variant is a copy in its own file next to the original, opened at once', async () => {
    const dir = memDir('Var', { 'act1/SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('act1/SC14.blk');
    await useProjectStore.getState().newVariant();
    expect(useProjectStore.getState().currentFile).toBe('act1/SC14_B.blk');
    const b = parseScene(dir.files['act1/SC14_B.blk']!);
    expect(b.variantOf).toBe(parseScene(example).id);
    expect(b.variantLabel).toBe('B');
    expect(b.id).not.toBe(parseScene(example).id);
    // From B, the next one is C and still points at the original.
    await useProjectStore.getState().newVariant();
    expect(useProjectStore.getState().currentFile).toBe('act1/SC14_C.blk');
    expect(parseScene(dir.files['act1/SC14_C.blk']!).variantOf).toBe(parseScene(example).id);
    expect((await readFolder(dir)).scenes).toHaveLength(3);
  });

  it('saving keeps history snapshots (not listed as scenes), named versions, and restore is one undo step', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2030, 0, 1, 10, 0, 0)); // later than any snapshot an earlier test took
      const dir = memDir('Hist', { 'SC14.blk': example });
      await useProjectStore.getState().attachFolder(dir);
      await useProjectStore.getState().openScene('SC14.blk');
      useSceneStore.getState().apply((s) => addActor(s, 'a9', { x: 1, y: 1 }, 'l0'));
      await useProjectStore.getState().saveCurrent();
      const id = parseScene(example).id;
      expect(Object.keys(dir.files)).toContain(`_history/${id}/2030-01-01_10-00-00.blk`);

      // Within the snapshot interval a save writes no new copy; a named version always does.
      vi.setSystemTime(new Date(2030, 0, 1, 10, 1, 0));
      useSceneStore.getState().apply((s) => addActor(s, 'a10', { x: 2, y: 1 }, 'l0'));
      await useProjectStore.getState().saveCurrent();
      await useProjectStore.getState().nameVersion('two actors more');
      const list = await useProjectStore.getState().listHistory();
      expect(list.map((v) => v.name ?? v.time)).toEqual(['two actors more', '2030-01-01 10:00:00']);
      expect((await readFolder(dir)).scenes.map((e) => e.file)).toEqual(['SC14.blk']);

      await useProjectStore.getState().previewVersion(list[1]!.file); // outlines on the plan, the editor unchanged
      expect(useProjectStore.getState().preview?.scene.actors).toHaveLength(3);
      expect(useSceneStore.getState().history.present.actors).toHaveLength(4);
      await useProjectStore.getState().restoreVersion(list[1]!.file);
      expect(useProjectStore.getState().preview).toBeNull();
      expect(useSceneStore.getState().history.present.actors).toHaveLength(3);
      useSceneStore.getState().undo();
      expect(useSceneStore.getState().history.present.actors).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('archiving a variant moves its file to _archive and opens another variant; the last one stays', async () => {
    const dir = memDir('Arch', { 'SC14.blk': example });
    await useProjectStore.getState().attachFolder(dir);
    await useProjectStore.getState().openScene('SC14.blk');
    await useProjectStore.getState().archiveVariant(); // only one: nothing happens
    expect(useProjectStore.getState().currentFile).toBe('SC14.blk');
    await useProjectStore.getState().newVariant();
    await useProjectStore.getState().archiveVariant();
    expect(dir.files['SC14_B.blk']).toBeUndefined();
    expect(dir.files['_archive/SC14_B.blk']).toBeDefined();
    expect(useProjectStore.getState().currentFile).toBe('SC14.blk');
    expect(useProjectStore.getState().scenes.map((e) => e.file)).toEqual(['SC14.blk']);
  });
});

describe('loose file changed on disk (desktop)', () => {
  const a = parseScene(example);
  const b = { ...a, name: 'Edited elsewhere' };
  const mine = { ...a, name: 'My edit' };

  it('does nothing when the disk holds what was loaded or saved', () => {
    expect(looseChange(parseScene(example), a, mine)).toBe('none');
  });

  it('reloads with no unsaved edits, asks with them', () => {
    expect(looseChange(b, a, a)).toBe('reload');
    expect(looseChange(b, a, mine)).toBe('ask');
  });

  it('counts the disk as saved when it already holds what is on screen (own write in flight)', () => {
    expect(looseChange(parseScene(serializeScene(mine)), a, mine)).toBe('saved');
  });
});

describe('loose file gone from disk (desktop)', () => {
  it('one failed read is not reported: a sync may be writing the file', () => {
    expect(looseMiss(null, '/a.blk', true, 1000)).toEqual({ miss: { path: '/a.blk', since: 1000, told: false }, report: false });
  });

  it('still unreadable after the wait: reported once', () => {
    const first = looseMiss(null, '/a.blk', true, 1000).miss;
    const second = looseMiss(first, '/a.blk', true, 1000 + LOOSE_MISS_MS);
    expect(second.report).toBe(true);
    expect(looseMiss(second.miss, '/a.blk', true, 99000).report).toBe(false);
  });

  it('a read that works, or another file, starts over', () => {
    const first = looseMiss(null, '/a.blk', true, 1000).miss;
    expect(looseMiss(first, '/a.blk', false, 5000)).toEqual({ miss: null, report: false });
    expect(looseMiss(first, '/b.blk', true, 9000)).toEqual({ miss: { path: '/b.blk', since: 9000, told: false }, report: false });
  });
});
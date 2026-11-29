import { describe, expect, it, vi } from 'vitest';
import example from '../../examples/SC14_kitchen-night.blk?raw';

// Desktop start with a remembered folder: Tauri fs plugin and localStorage stand-ins.
const disk: Record<string, string> = { '/films/kitchen/act1/SC14.blk': example };
const prefs = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => prefs.get(k) ?? null, setItem: (k: string, v: string) => void prefs.set(k, v) });
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('@tauri-apps/api/path', () => ({ join: async (...p: string[]) => p.join('/') }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: async () => '/films/kitchen', save: vi.fn() }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (p: string) => disk[p] ?? '',
  writeTextFile: async (p: string, d: string) => void (disk[p] = d),
  writeFile: vi.fn(),
  mkdir: async () => {},
  remove: async (p: string) => void delete disk[p],
  readDir: async (dir: string) => {
    const names = new Set(Object.keys(disk).filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1).split('/')[0]!));
    if (names.size === 0) throw new Error('forbidden path');
    return [...names].map((name) => {
      const isFile = `${dir}/${name}` in disk;
      return { name, isFile, isDirectory: !isFile, isSymlink: false };
    });
  },
}));

const { useProjectStore } = await import('./projectStore');
const { useSceneStore } = await import('./sceneStore');

describe('reopen the last project on start', () => {
  it('remembers the picked folder and open scene, and brings both back once', async () => {
    await useProjectStore.getState().openFolder(); // the dialog "picks" /films/kitchen (no project.json yet: asks first)
    expect(prefs.has('blockout.lastFolder')).toBe(false);
    useSceneStore.getState().confirm!.run();
    await vi.waitFor(() => expect(JSON.parse(prefs.get('blockout.lastFolder')!)).toBe('/films/kitchen'));
    expect(JSON.parse(prefs.get('blockout.recentFolders')!)).toEqual(['/films/kitchen']);
    await useProjectStore.getState().openScene('act1/SC14.blk');
    expect(JSON.parse(prefs.get('blockout.lastScene')!)).toBe('act1/SC14.blk');

    useProjectStore.setState({ project: null, dir: null, scenes: [], currentFile: null }); // a fresh start
    await useProjectStore.getState().reopenLast();
    expect(useProjectStore.getState().project?.name).toBe('kitchen');
    expect(useProjectStore.getState().currentFile).toBe('act1/SC14.blk');
    expect(useSceneStore.getState().fileName).toBe('SC14.blk');

    useProjectStore.setState({ project: null });
    await useProjectStore.getState().reopenLast(); // second start-up effect: nothing happens
    expect(useProjectStore.getState().project).toBeNull();
  });
});

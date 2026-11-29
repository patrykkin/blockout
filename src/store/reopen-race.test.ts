import { describe, expect, it, vi } from 'vitest';
import example from '../../examples/SC14_kitchen-night.blk?raw';

// Desktop start with a remembered folder: Tauri fs plugin and localStorage stand-ins.
const disk: Record<string, string> = { '/films/kitchen/project.json': '', '/films/kitchen/act1/SC14.blk': example };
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
  it('does not replace a file the user opened while the last project was still loading', async () => {
    prefs.set('blockout.lastFolder', JSON.stringify('/films/kitchen'));
    prefs.set('blockout.lastScene', JSON.stringify('act1/SC14.blk'));
    const starting = useProjectStore.getState().reopenLast(); // reads the folder (async)
    const loose = { ...JSON.parse(example), name: 'Loose' };
    useSceneStore.getState().load(loose, 'loose.blk'); // the user opens a file meanwhile
    await starting;
    expect(useProjectStore.getState().dir?.path).toBe('/films/kitchen'); // the project is still attached
    expect(useSceneStore.getState().fileName).toBe('loose.blk'); // but the opened file stays on screen
  });
});

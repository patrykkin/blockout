import { describe, expect, it, vi } from 'vitest';

// In-memory stand-in for the Tauri fs plugin, keyed by absolute path.
const disk: Record<string, string> = {};
vi.mock('@tauri-apps/api/path', () => ({ join: async (...p: string[]) => p.join('/') }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: async (p: string) => disk[p] ?? '',
  writeTextFile: async (p: string, d: string) => void (disk[p] = d),
  writeFile: vi.fn(),
  mkdir: async () => {},
  remove: async (p: string) => void delete disk[p],
  readDir: async (dir: string) => {
    const names = new Set(Object.keys(disk).filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1).split('/')[0]!));
    return [...names].map((name) => {
      const isFile = `${dir}/${name}` in disk;
      return { name, isFile, isDirectory: !isFile, isSymlink: false };
    });
  },
}));

const { tauriDir } = await import('./tauriFs');
const { readFolder, writeText } = await import('./projectFs');

describe('tauri folder backend', () => {
  it('reads and writes nested files through the DirHandle shape', async () => {
    const dir = tauriDir('/p', 'p');
    await writeText(dir, 'act1/notes.blk', '{');
    expect(disk['/p/act1/notes.blk']).toBe('{');
    const c = await readFolder(dir);
    expect(c.problems[0]).toMatch(/^act1\/notes\.blk:/);
  });
});

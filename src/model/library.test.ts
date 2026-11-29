import { describe, expect, it } from 'vitest';
import { refiledPath, sceneFolder, unfiledScenes } from './library';
import { presetScene } from './locations';
import { newProject } from './project';

describe('scene folders', () => {
  it('files a film scene under its act and sequence', () => {
    expect(sceneFolder(newProject('gb', 'Harbour', 'film'), { act: 1, seq: 10, scene: 10 })).toBe('A01_SQ010');
  });

  it('leaves out levels the scene has no value for', () => {
    expect(sceneFolder(newProject('gb', 'Harbour', 'film'), { seq: 10, scene: 10 })).toBe('SQ010');
    expect(sceneFolder(newProject('gb', 'Harbour', 'film'), { scene: 10 })).toBe('');
  });

  it('uses the cinematic as the scene level of a game', () => {
    expect(sceneFolder(newProject('g', 'Game', 'game'), { act: 1, level: 2, cin: 5 })).toBe('A01_L02');
  });
});

describe('refiling a scene after its path changed', () => {
  const gb = newProject('gb', 'Harbour', 'film');
  const scene = (path: Record<string, number>) => ({ ...presetScene('bar'), path });

  it('moves a template-named file and renames it for the new sequence', () => {
    expect(refiledPath(gb, 'A01_SQ010/A01_SQ010_SC010.blk', scene({ act: 1, seq: 10, scene: 10 }), scene({ act: 1, seq: 20, scene: 10 }), [])).toBe('A01_SQ020/A01_SQ020_SC010.blk');
  });

  it('keeps a name picked by hand, and only changes the folder', () => {
    expect(refiledPath(gb, 'A01_SQ010/lobby-take2.blk', scene({ act: 1, seq: 10, scene: 10 }), scene({ act: 1, seq: 20, scene: 10 }), [])).toBe('A01_SQ020/lobby-take2.blk');
  });

  it('never takes the name of another file in the new folder', () => {
    expect(refiledPath(gb, 'A01_SQ010/A01_SQ010_SC010.blk', scene({ act: 1, seq: 10, scene: 10 }), scene({ act: 1, seq: 20, scene: 10 }), ['A01_SQ020/A01_SQ020_SC010.blk'])).toBe('A01_SQ020/A01_SQ020_SC010-2.blk');
  });

  it('treats a numbered duplicate (-2) as template-named too', () => {
    expect(refiledPath(gb, 'A01_SQ010/A01_SQ010_SC010-2.blk', scene({ act: 1, seq: 10, scene: 10 }), scene({ act: 1, seq: 20, scene: 10 }), [])).toBe('A01_SQ020/A01_SQ020_SC010.blk');
  });
});

describe('unfiled scenes', () => {
  it('lists the files that are not in their sequence folder', () => {
    const gb = newProject('gb', 'Harbour', 'film');
    const at = (file: string, path: Record<string, number>) => ({ file, scene: { ...presetScene('bar'), path } });
    const scenes = [at('SC14.blk', { act: 1, seq: 10, scene: 14 }), at('A01_SQ010/SC16.blk', { act: 1, seq: 10, scene: 16 }), at('Notes.blk', {})];
    expect(unfiledScenes(gb, scenes).map((e) => e.file)).toEqual(['SC14.blk']);
  });
});

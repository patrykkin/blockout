import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, draftStep, loadDraft, saveDraft } from './draft';
import { parseScene, serializeScene } from './blk';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
});

describe('browser draft', () => {
  beforeEach(() => mem.clear());
  const scene = parseScene(example);

  it('keeps the scene and gives it back', () => {
    expect(loadDraft()).toBeUndefined();
    saveDraft('SC14.blk', scene, new Date('2026-11-01T10:00:00Z'));
    expect(loadDraft()).toEqual({ fileName: 'SC14.blk', savedAt: '2026-11-01T10:00:00.000Z', scene: parseScene(serializeScene(scene)) });
    clearDraft();
    expect(loadDraft()).toBeUndefined();
  });

  it('ignores a draft that no longer reads', () => {
    mem.set('blockout.draft', '{"fileName":"x","savedAt":"","text":"not json"}');
    expect(loadDraft()).toBeUndefined();
  });
});

describe('draftStep', () => {
  const base = { projectFile: false, filePath: false, unsaved: true, autosave: true };

  it('keeps unsaved edits of a scene with no file (browser, or a desktop scene never saved)', () => {
    expect(draftStep(base)).toBe('keep');
  });

  it('clears the draft once the scene is saved, or written to its desktop file by autosave', () => {
    expect(draftStep({ ...base, unsaved: false })).toBe('clear');
    expect(draftStep({ ...base, filePath: true })).toBe('clear');
  });

  it('leaves the draft alone for a project scene, or with autosave off', () => {
    expect(draftStep({ ...base, projectFile: true })).toBe('none');
    expect(draftStep({ ...base, autosave: false })).toBe('none');
  });
});

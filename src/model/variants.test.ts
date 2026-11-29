import { describe, expect, it } from 'vitest';
import { parseScene } from '../store/blk';
import example from '../../examples/SC14_kitchen-night.blk?raw';
import { newProject, projectTree } from './project';
import { variantDiff, makeVariant, nextVariantLetter, parseSnapshots, snapshotFileName, snapshotsToPrune, variantFileName, variantLabel, variantsOf } from './variants';

const scene = parseScene(example);

describe('variants', () => {
  it('a variant copies the scene with its own id and points at the original', () => {
    const b = makeVariant(scene, 'sc14-b', 'B');
    expect(b.id).toBe('sc14-b');
    expect(b.variantOf).toBe(scene.id);
    expect(b.cameras).toBe(scene.cameras);
    // A variant of a variant still points at the original.
    expect(makeVariant(b, 'sc14-c', 'C').variantOf).toBe(scene.id);
    expect(variantLabel(scene)).toBe('A');
    expect(variantLabel(b)).toBe('B');
  });

  it('lists the group original first, then by label, and leaves other scenes out', () => {
    const b = makeVariant(scene, 'b', 'B · handheld');
    const c = makeVariant(scene, 'c', 'C');
    const other = { ...scene, id: 'other' };
    const list = variantsOf([{ scene: c }, { scene: other }, { scene: b }, { scene }], b);
    expect(list.map((e) => e.scene.id)).toEqual([scene.id, 'b', 'c']);
  });

  it('next letter skips used ones, labels with a note included', () => {
    expect(nextVariantLetter(['A'])).toBe('B');
    expect(nextVariantLetter(['A', 'B · handheld', 'd'])).toBe('C');
    expect(nextVariantLetter(Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)))).toBe('A2');
  });

  it('variant file sits next to the original with a letter suffix, unique', () => {
    expect(variantFileName('act1/SC014.blk', 'B', [])).toBe('act1/SC014_B.blk');
    expect(variantFileName('act1/SC014_B.blk', 'C', [])).toBe('act1/SC014_C.blk');
    expect(variantFileName('SC014.blk', 'B', ['SC014_B.blk'])).toBe('SC014_B-2.blk');
  });

  it('compare shows only what the other variant does differently', () => {
    const lid = scene.actors[0]!.transform.levelId;
    expect(variantDiff(scene, scene, lid)).toEqual({ actors: [], cameras: [] });
    const cam = scene.cameras[0]!;
    const other = {
      ...scene,
      actors: scene.actors.map((a, i) => (i === 0 ? { ...a, transform: { ...a.transform, rot: a.transform.rot + 1 } } : a)),
      cameras: scene.cameras.map((c) => (c.id === cam.id ? { ...c, lens: { ...c.lens, focal: c.lens.focal * 2 } } : c)),
    };
    const d = variantDiff(other, scene, lid);
    expect(d.actors.map((a) => a.id)).toEqual([scene.actors[0]!.id]);
    expect(d.cameras.map((c) => c.id)).toEqual([cam.id]);
  });

  it('the project tree lists the original before its variants', () => {
    const tree = projectTree(newProject('p', 'P', 'film'), [{ file: 'SC14_B.blk', scene: { ...scene, path: {} } }, { file: 'SC14.blk', scene: { ...scene, path: {} } }]);
    expect(tree.files).toEqual(['SC14.blk', 'SC14_B.blk']);
  });
});

describe('version history', () => {
  it('snapshot names sort by time and carry a cleaned name', () => {
    const d = new Date(2026, 9, 31, 14, 3, 5);
    expect(snapshotFileName(d)).toBe('2026-10-31_14-03-05.blk');
    expect(snapshotFileName(d, ' before: OTS/change. ')).toBe('2026-10-31_14-03-05 before OTSchange.blk');
    expect(snapshotFileName(d, '  ')).toBe('2026-10-31_14-03-05.blk');
  });

  it('parses newest first, ignores stray files, and prunes only unnamed beyond the limit', () => {
    const snaps = parseSnapshots(['2026-10-31_14-03-05.blk', 'notes.txt', '2026-10-31_15-00-00 good take.blk', '2026-10-30_09-00-00.blk']);
    expect(snaps.map((s) => s.time)).toEqual(['2026-10-31 15:00:00', '2026-10-31 14:03:05', '2026-10-30 09:00:00']);
    expect(snaps[0]!.name).toBe('good take');
    expect(snapshotsToPrune(snaps, 1).map((s) => s.file)).toEqual(['2026-10-30_09-00-00.blk']);
  });
});

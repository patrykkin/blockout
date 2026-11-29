import { describe, expect, it } from 'vitest';
import {
  gameSheet,
  viewRows,
  addCustomColumn,
  camerasInBeat,
  changeColumn,
  departmentSections,
  formatCell,
  presetColumns,
  removeCustomColumn,
  setCameraCustom,
  setCustomColumnType,
  shareColumn,
  unshareColumn,
  withProjectFields,
  focusList,
  lightCueList,
  moveText,
  rowDiff,
  propColumns,
  propList,
  projectPropColumns,
  projectPropList,
  propResets,
  shotColumns,
  shotList,
  toCSV,
  toJSON,
} from './shotlist';
import { colName, crc32, toXLSX, zipStore } from './xlsx';
import { setTransform } from './scene';
import { addFocusMark } from './focus';
import { setPathKey } from './actors';
import { setLightCue } from './lights';
import { newProject } from './project';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('shot list', () => {
  it('has one row per camera with setup labels from the scene number', () => {
    const rows = shotList(scene);
    expect(rows.map((r) => r.cells.setup)).toEqual(['14A', '14B', '14C']);
    expect(rows[1]!.cells).toMatchObject({ note: 'OTS on MARA', target: 'MARA', shotSize: 'MS', focal: 50, rig: 'Easyrig', axis: 'OK' });
    expect(rows[0]!.cells.target).toBe('Mara + Jonas');
    expect(rows[0]!.cells.beats).toBe('B2 B3 B4');
    expect(rows[0]!.cells.name).toBe('');
    expect(shotList(scene, scene.cameras, newProject('p', 'P', 'film'))[2]!.cells.name).toBe('A01_SQ003_SC014_C');
  });

  it('updates instantly when an actor moves (derived, never stored)', () => {
    const moved = setTransform(scene, 'mara', { pos: { x: 3.1, y: 1 } });
    expect(shotList(moved)[1]!.cells.distance).not.toBe(shotList(scene)[1]!.cells.distance);
    const crossed = setTransform(scene, 'cB', { pos: { x: 5.8, y: 1 } });
    expect(shotList(crossed)[1]!.cells.axis).toBe('WRONG SIDE');
  });

  it('filters cameras by beat through their group', () => {
    expect(camerasInBeat(scene, 'b1')).toHaveLength(0); // all three belong to g1 (beats 2–4)
    expect(camerasInBeat(scene, 'b2')).toHaveLength(3);
  });

  it('formats numbers by column digits only for display', () => {
    expect(formatCell(31.2768, { id: 'fovH', label: '', digits: 1 })).toBe('31.3');
    expect(formatCell('MS', { id: 'shotSize', label: '' })).toBe('MS');
  });

  it('presets pick columns; "all" includes custom ones', () => {
    expect(presetColumns(scene, 'operator')[0]).toBe('setup');
    const s = addCustomColumn(scene, 'f1', 'Filtr');
    expect(presetColumns(s, 'all')).toContain('c:f1');
  });

  it('department sections: one per picked preset, in preset order, with that preset\'s columns', () => {
    const sections = departmentSections(scene, ['gaffer', 'operator', 'nope']);
    expect(sections.map((x) => x.heading)).toEqual(['Operator', 'Gaffer']);
    expect(sections[0]!.columns.map((c) => c.id)).toEqual(presetColumns(scene, 'operator'));
    expect(sections[1]!.columns[0]).toMatchObject({ id: 'setup', label: expect.any(String) });
  });
});

describe('custom columns', () => {
  it('adds a column, stores values per camera, removes both without orphans', () => {
    let s = addCustomColumn(scene, 'f1', 'Filtr');
    expect(shotColumns(s).at(-1)).toMatchObject({ id: 'c:f1', label: 'Filtr', custom: true });
    s = setCameraCustom(s, 'cB', 'f1', 'ND 0.6');
    expect(shotList(s)[1]!.cells['c:f1']).toBe('ND 0.6');
    expect('custom' in setCameraCustom(s, 'cB', 'f1', '').cameras[1]!).toBe(false);
    s = removeCustomColumn(s, 'f1');
    expect('customFields' in s).toBe(false);
    expect('custom' in s.cameras[1]!).toBe(false);
  });

  it('converts values when the column type changes', () => {
    let s = addCustomColumn(scene, 'f1', 'Stop');
    s = setCameraCustom(setCameraCustom(s, 'cA', 'f1', '2,8'), 'cB', 'f1', 'wide');
    s = setCustomColumnType(s, 'f1', 'number');
    expect(shotList(s)[0]!.cells['c:f1']).toBe(2.8); // a number: sorts and exports as one
    expect(s.cameras[1]!.custom).toBeUndefined(); // "wide" is not a number
    s = setCameraCustom(s, 'cB', 'f1', 'x');
    expect(s.cameras[1]!.custom).toBeUndefined();

    s = setCustomColumnType(s, 'f1', 'boolean');
    expect(shotList(s)[0]!.cells['c:f1']).toBe(''); // 2.8 is not a yes-word: cleared
    expect(shotList(setCameraCustom(s, 'cA', 'f1', 'tak'))[0]!.cells['c:f1']).toBe('yes');
  });

  it('turns typed text into list options', () => {
    let s = addCustomColumn(scene, 'f1', 'Filter');
    s = setCameraCustom(setCameraCustom(s, 'cA', 'f1', 'ND 0.6'), 'cB', 'f1', 'Pola');
    s = setCustomColumnType(s, 'f1', 'enum');
    expect(s.customFields![0]!.options).toEqual(['ND 0.6', 'Pola']);
    expect(setCameraCustom(s, 'cC', 'f1', 'Black Pro-Mist').cameras[2]!.custom).toBeUndefined();
    expect(setCameraCustom(s, 'cC', 'f1', 'Pola').cameras[2]!.custom).toEqual({ f1: 'Pola' });
  });
});

describe('project columns', () => {
  it('shares a scene column with the project and brings it into other scenes', () => {
    const s = setCustomColumnType(addCustomColumn(scene, 'f1', 'Filter'), 'f1', 'enum', ['ND', 'Pola']);
    const p = shareColumn(newProject('p', 'P', 'film'), s, 'f1');
    expect(p.customFields).toEqual([s.customFields![0]]);
    const other = withProjectFields(scene, p.customFields);
    expect(shotColumns(other).at(-1)).toMatchObject({ id: 'c:f1', label: 'Filter' });
    expect(withProjectFields(other, p.customFields)).toBe(other); // nothing new
    expect(withProjectFields(scene, [])).toBe(scene); // no project columns: untouched, not "edited"
    expect(withProjectFields(addCustomColumn(scene, 'f1', 'Old'), p.customFields).customFields).toEqual(p.customFields);
    expect(unshareColumn(p, 'f1').customFields).toEqual([]);
  });
});

describe('exports', () => {
  const cols = shotColumns(scene).filter((c) => ['setup', 'note', 'focal'].includes(c.id));
  const rows = shotList(scene);

  it('writes CSV with BOM, header and quoted cells', () => {
    const csv = toCSV([{ id: 'x', cells: { setup: '1A', note: 'a, "b"', focal: 50 } }], cols);
    expect(csv.startsWith('﻿Setup,Description,Focal mm\r\n')).toBe(true);
    expect(csv).toContain('1A,"a, ""b""",50');
  });

  it('neutralises spreadsheet formulas in CSV text, not in numbers', () => {
    const csv = toCSV([{ id: 'x', cells: { setup: '=HYPERLINK("x")', note: '@cmd', focal: -5 } }], cols);
    expect(csv).toContain(`"'=HYPERLINK(""x"")",'@cmd,-5`);
  });

  it('writes JSON with column ids', () => {
    const j = JSON.parse(toJSON(scene, rows, cols));
    expect(j.rows[0]).toEqual({ setup: '14A', note: 'Master', focal: 24 });
  });

  it('writes a valid stored ZIP / XLSX', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
    expect(colName(0)).toBe('A');
    expect(colName(26)).toBe('AA');
    const zip = zipStore([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]);
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const x = toXLSX('SC 14', ['Setup', 'mm'], [['14A', 24]]);
    const text = new TextDecoder().decode(x);
    expect(text).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">14A</t></is></c><c r="B2"><v>24</v></c>');
    const eocd = new DataView(x.buffer, x.length - 22);
    expect(eocd.getUint32(0, true)).toBe(0x06054b50);
    expect(eocd.getUint16(10, true)).toBe(6); // 6 parts in the workbook
  });

  it('keeps XLSX valid with illegal sheet-name and control characters', () => {
    const text = new TextDecoder().decode(toXLSX('Kitchen: night [1/2]?', ['A'], [['a\u0007b']]));
    expect(text).toContain('<sheet name="Kitchen  night  1 2  "');
    expect(text).toContain('>ab</t>');
    expect(new TextDecoder().decode(toXLSX('', ['A'], []))).toContain('<sheet name="Sheet1"');
  });
});

describe('prop list and focus sheet', () => {
  it('lists hero props with holder and continuity per beat', () => {
    expect(propColumns(scene).map((c) => c.label).slice(-4)).toEqual(['B1', 'B2', 'B3', 'B4']);
    const [mug] = propList(scene);
    expect(mug!.cells).toMatchObject({ name: 'Mug', kind: 'hero', holder: 'JONAS · Right hand', 's:b1': 'full', 's:b3': 'full', 's:b4': 'empty' });
  });

  it('warns when a setup leaves a hero prop in another state than the next one starts in', () => {
    // All three setups cover B2–B4: each ends with the mug empty (B4) and the next starts it full (B2).
    expect(propResets(scene, scene.props[0]!.id)).toEqual([
      { after: '14A', before: '14B', from: 'empty', to: 'full' },
      { after: '14B', before: '14C', from: 'empty', to: 'full' },
    ]);
  });

  it('project prop list: one row per prop per scene, states in one cell', () => {
    const other = { ...scene, id: 's2', name: 'SC 15' };
    const rows = projectPropList([scene, other]);
    expect(rows.map((r) => r.cells.scene)).toEqual([...scene.props.map(() => scene.name), ...scene.props.map(() => 'SC 15')]);
    expect(rows[0]!.cells.states).toContain('B4 empty');
    expect(projectPropColumns(scene).some((c) => c.id.startsWith('s:'))).toBe(false);
  });

  it('shot list carries focus and DOF; focus sheet lists marks per setup', () => {
    const cells = shotList(scene)[1]!.cells; // cB, manual focus 2.74 m
    expect(cells.focus).toBe(2.74);
    expect(cells.dofNear).toBeLessThan(2.74);
    expect(cells.dofFar).toBeGreaterThan(2.74);
    const s = addFocusMark(scene, 'cC', { x: 5.2, y: 3.45 }, 'b3');
    expect(focusList(s)).toEqual([{ id: 'cC|m1', cells: { setup: '14C', mark: 'm1', beat: 'B3', distance: expect.closeTo(3, 3), distanceFt: `9' 10"`, note: '', focal: 50, tStop: 2 } }]);
  });
});

describe('shot list view', () => {
  const cols = [{ id: 'setup', label: 'Setup' }, { id: 'focal', label: 'Focal' }, { id: 'note', label: 'Note' }];
  const rows = [
    { id: 'a', cells: { setup: '14A10', focal: 50, note: 'OTS on Mara' } },
    { id: 'b', cells: { setup: '14A2', focal: 24, note: '' } },
    { id: 'c', cells: { setup: '14A3', focal: 85, note: 'Master' } },
  ];
  const ids = (r: { id: string }[]) => r.map((x) => x.id);

  it('sorts numbers, natural text, empty last', () => {
    expect(ids(viewRows(rows, cols, '', { col: 'focal', dir: -1 }))).toEqual(['c', 'a', 'b']);
    expect(ids(viewRows(rows, cols, '', { col: 'setup', dir: 1 }))).toEqual(['b', 'c', 'a']);
    expect(ids(viewRows(rows, cols, '', { col: 'note', dir: -1 }))).toEqual(['a', 'c', 'b']);
    expect(ids(viewRows(rows, cols, '', null))).toEqual(['a', 'b', 'c']);
  });

  it('filters on any shown cell, any case', () => {
    expect(ids(viewRows(rows, cols, 'mara', null))).toEqual(['a']);
    expect(ids(viewRows(rows, cols, '85', null))).toEqual(['c']);
  });
});

describe('game sheet', () => {
  it('lists player, steps, entry/exit, QTEs and open warnings', async () => {
    const { addQte, addZone, placeEdge } = await import('./game');
    expect(gameSheet(scene)).toEqual([]);
    let s = addZone(placeEdge(scene, 'entry', { x: 0, y: 0 }, 'l0'), 'z1', 'l0', { x: 2, y: 2 });
    s = addQte(s, 'b3', { x: 1, y: 1 }, 'l0').scene;
    const rows = gameSheet(s).map((r) => r.cells);
    expect(rows.map((r) => r.section)).toEqual(['Player', 'Trigger', 'Entry', 'Exit', 'QTE', 'Warning']);
    expect(rows[1]).toMatchObject({ item: 'Step 1 · Volume', detail: 'Enter z1, once' });
    expect(rows[4]).toMatchObject({ item: 'q1', beat: 'B3' });
    expect(rows[5]!.detail).toBe('No player character set.');
  });
});

describe('camera move text', () => {
  it('names the keyed beats, travel and pan', () => {
    const cam = scene.cameras.find((c) => c.id === 'cA')!;
    expect(moveText(scene, cam)).toBe('static');
    let s = setPathKey(scene, 'cA', 'b2', cam.transform.pos);
    s = setPathKey(s, 'cA', 'b3', { x: cam.transform.pos.x + 2, y: cam.transform.pos.y }, cam.transform.rot + Math.PI / 4);
    const moved = s.cameras.find((c) => c.id === 'cA')!;
    expect(moveText(s, moved)).toMatch(/^move · B2→B3 · 2\.0 m · pan 45°$/);
  });
});

describe('light cue sheet', () => {
  it('lists each light preset, then cues and moves in beat order with only what changes', () => {
    let s = setLightCue(scene, 'lp1', 'b3', { on: false, note: 'Mara kills the lamp' });
    s = setLightCue(s, 'lw1', 'b2', { intensity: 0.5, colorTempK: 3200 });
    s = setPathKey(s, 'lw1', 'b4', { x: 1, y: 1 });
    const rows = lightCueList(s).map((r) => [r.cells.beat, r.id.split('|')[0], r.cells.change, r.cells.note]);
    expect(rows).toEqual([
      ['Preset', 'lp1', 'on · 100 % · 2700 K', ''],
      ['Preset', 'lw1', 'on · 100 % · 2000 K', ''],
      ['B2', 'lw1', '50 % · 3200 K', ''],
      ['B3', 'lp1', 'off', 'Mara kills the lamp'],
      ['B4', 'lw1', 'moves', ''],
    ]);
    expect(lightCueList(s)[2]!.cells).toMatchObject({ time: 1.5, scene: scene.name });
  });
});

describe('shot list diff between variants', () => {
  it('finds setups added, removed and the cells that changed', () => {
    const cols = shotColumns(scene);
    let b: Scene = { ...scene, cameras: scene.cameras.filter((c) => c.id !== 'cC').map((c) => (c.id === 'cB' ? { ...c, lens: { ...c.lens, focal: 85 } } : c)) };
    b = { ...b, cameras: [...b.cameras, { ...scene.cameras[0]!, id: 'cD' }] };
    const d = rowDiff(shotList(scene), shotList(b), cols);
    expect([...d.added]).toEqual(['cD']);
    expect(d.removed.map((r) => r.id)).toEqual(['cC']);
    expect(d.changed.get('cB')?.get('focal')).toBe('50');
    expect(d.changed.has('cA')).toBe(false);
  });

  it('exports the diff as a "vs B" column, gone setups appended', () => {
    const cols = shotColumns(scene).filter((c) => ['setup', 'focal'].includes(c.id));
    let b: Scene = { ...scene, cameras: scene.cameras.filter((c) => c.id !== 'cC').map((c) => (c.id === 'cB' ? { ...c, lens: { ...c.lens, focal: 85 } } : c)) };
    b = { ...b, cameras: [...b.cameras, { ...scene.cameras[0]!, id: 'cD' }] };
    const out = changeColumn(shotList(b), shotList(scene), cols, 'A');
    expect(out.columns.map((c) => c.label)).toEqual(['Setup', 'Focal mm', 'vs A']);
    expect(out.rows.map((r) => r.cells.change)).toEqual(['', 'Focal mm: 50 → 85', 'New', 'Gone']);
    expect(out.rows.at(-1)!.cells.setup).toBe('14C'); // the gone setup keeps its old values
  });
});

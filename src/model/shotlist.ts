/**
 * Shot list: one row per camera setup, DERIVED from the scene on every render (never stored).
 * Columns are plain value functions, so the table, CSV, XLSX, JSON and PDF all share them.
 */
import type { Camera, CustomFieldDef, Id, Project, Scene, SceneEdge, Transition } from './types';
import { cameraFov, cameraRot, moveStats, rigOf, sensorModeOf, sensorOf, shotInfo } from './camera';
import { groupActive, wrongSideCameras } from './groups';
import { setupLabelOf, setupPlace } from './setups';
import { DEG } from './optics';
import { SLOT_LABEL, propTransform, stateAt } from './props';
import { cameraDof, feetInches, focusDistanceOf, markDistance } from './focus';
import { shotName } from './project';
import { beatSpans } from './timeline';
import { TRANSITION_KINDS, TRIGGER_KINDS, choiceLabel, gameWarnings, qteLabel } from './game';

export type Cell = string | number;

export interface ShotColumn {
  id: string;
  label: string;
  /** Decimal places shown for numbers; numbers stay numbers in CSV/XLSX/JSON. */
  digits?: number;
  /** Custom column: value typed by the user, editable in the table. */
  custom?: boolean;
  /** Custom column's definition (type, list options), for the table's editor. */
  field?: CustomFieldDef;
}

export interface ShotRow {
  id: Id;
  cells: Record<string, Cell>;
}

export const BUILTIN_COLUMNS: ShotColumn[] = [
  { id: 'setup', label: 'Setup' },
  { id: 'name', label: 'Name' },
  { id: 'sceneName', label: 'Scene' },
  { id: 'camera', label: 'Camera' },
  { id: 'note', label: 'Description' },
  { id: 'group', label: 'Group' },
  { id: 'target', label: 'Target' },
  { id: 'shotSize', label: 'Size' },
  { id: 'focal', label: 'Focal mm' },
  { id: 'lens', label: 'Lens' },
  { id: 'squeeze', label: 'Squeeze' },
  { id: 'sensor', label: 'Sensor' },
  { id: 'aspect', label: 'Aspect' },
  { id: 'fovH', label: 'FOV H °', digits: 1 },
  { id: 'fovV', label: 'FOV V °', digits: 1 },
  { id: 'distance', label: 'Distance m', digits: 2 },
  { id: 'frameWidth', label: 'Frame m', digits: 2 },
  { id: 'height', label: 'Height m', digits: 2 },
  { id: 'tilt', label: 'Tilt °', digits: 1 },
  { id: 'tStop', label: 'T-stop', digits: 1 },
  { id: 'focus', label: 'Focus m', digits: 2 },
  { id: 'dofNear', label: 'DOF near m', digits: 2 },
  { id: 'dofFar', label: 'DOF far m', digits: 2 },
  { id: 'rig', label: 'Rig' },
  { id: 'crew', label: 'Crew' },
  { id: 'setupMin', label: 'Setup min' },
  { id: 'move', label: 'Move' },
  { id: 'beats', label: 'Beats' },
  { id: 'axis', label: '180° axis' },
  { id: 'posX', label: 'X m', digits: 2 },
  { id: 'posY', label: 'Y m', digits: 2 },
  { id: 'facing', label: 'Facing °', digits: 0 },
];

/** Export presets = column sets per department. "all" = every column incl. custom ones. */
export const EXPORT_PRESETS: Record<string, { label: string; columns: string[] | 'all' }> = {
  operator: { label: 'Operator', columns: ['setup', 'note', 'target', 'shotSize', 'focal', 'height', 'tilt', 'rig', 'move'] },
  firstAD: { label: '1st AD', columns: ['setup', 'note', 'shotSize', 'beats', 'rig', 'crew', 'setupMin'] },
  gaffer: { label: 'Gaffer', columns: ['setup', 'note', 'posX', 'posY', 'facing', 'height', 'tStop'] },
  cinematics: {
    label: 'Cinematics',
    columns: ['setup', 'name', 'camera', 'note', 'target', 'focal', 'sensor', 'fovH', 'distance', 'height', 'tilt', 'move', 'beats'],
  },
  focusPuller: { label: 'Focus puller (1st AC)', columns: ['setup', 'note', 'target', 'focal', 'tStop', 'distance', 'focus', 'dofNear', 'dofFar'] },
  mocap: { label: 'Mocap', columns: ['setup', 'name', 'camera', 'posX', 'posY', 'facing', 'height', 'focal', 'sensor'] },
  all: { label: 'All', columns: 'all' },
};

/** Default columns of the shot-list table. */
export const DEFAULT_TABLE_COLUMNS = ['setup', 'name', 'note', 'target', 'shotSize', 'focal', 'height', 'rig', 'beats', 'axis'];

export function shotColumns(scene: Scene): ShotColumn[] {
  return [...BUILTIN_COLUMNS, ...(scene.customFields ?? []).map((f) => ({ id: `c:${f.id}`, label: f.label, custom: true, field: f }))];
}

export function presetColumns(scene: Scene, preset: string): string[] {
  const p = EXPORT_PRESETS[preset];
  return !p || p.columns === 'all' ? shotColumns(scene).map((c) => c.id) : p.columns;
}

/** "PDF per department": one table per picked preset (in EXPORT_PRESETS order), headed by the department. */
export function departmentSections(scene: Scene, presets: string[]): Array<{ heading: string; columns: ShotColumn[] }> {
  const all = shotColumns(scene);
  return Object.entries(EXPORT_PRESETS)
    .filter(([k]) => presets.includes(k))
    .map(([k, p]) => ({ heading: p.label, columns: presetColumns(scene, k).flatMap((id) => all.filter((c) => c.id === id)) }));
}

function targetName(scene: Scene, cam: Camera): string {
  const t = cam.target;
  if (t.kind === 'actor') return scene.actors.find((a) => a.id === t.id)?.name ?? '?';
  if (t.kind === 'group') return scene.groups.find((g) => g.id === t.id)?.name ?? '?';
  if (t.kind === 'point') return `point ${t.p.x.toFixed(1)}, ${t.p.y.toFixed(1)}`;
  return '—';
}

function beatsLabel(scene: Scene, cam: Camera): string {
  const g = scene.groups.find((x) => x.id === cam.groupId);
  if (!g || g.beatIds.length === 0) return 'all';
  return [...scene.beats]
    .filter((b) => g.beatIds.includes(b.id))
    .sort((a, b) => a.index - b.index)
    .map((b) => `B${b.index}`)
    .join(' ');
}

/** Cameras shown for a beat: ungrouped ones always, grouped ones while their group is active. Null = all. */
export function camerasInBeat(scene: Scene, beatId: Id | null): Camera[] {
  return scene.cameras.filter((c) => {
    const g = scene.groups.find((x) => x.id === c.groupId);
    return !g || groupActive(g, beatId);
  });
}

/** All rows of the shot list. Setup labels follow camera order: 14A, 14B…; names come from the project template. */
export function shotList(scene: Scene, cameras: Camera[] = scene.cameras, project?: Project | null): ShotRow[] {
  const wrong = wrongSideCameras(scene, null);
  return cameras.map((cam) => {
    const { index, letter } = setupPlace(scene, cam);
    const fov = cameraFov(cam, scene);
    const info = shotInfo(scene, cam);
    const rig = rigOf(cam, scene);
    const sensor = sensorOf(cam, scene);
    const dof = cameraDof(scene, cam);
    const facing = (((cameraRot(scene, cam) * DEG) % 360) + 360) % 360;
    const cells: Record<string, Cell> = {
      setup: setupLabelOf(scene, cam),
      name: project ? shotName(project, scene, index, letter ?? undefined) : '',
      sceneName: scene.name,
      camera: cam.id,
      note: cam.note ?? '',
      group: scene.groups.find((g) => g.id === cam.groupId)?.name ?? '',
      target: targetName(scene, cam),
      shotSize: info?.size ?? '',
      focal: cam.lens.focal,
      lens: cam.lens.kind === 'zoom' ? `Zoom ${cam.lens.min}–${cam.lens.max}` : 'Prime',
      squeeze: cam.lens.squeeze,
      sensor: `${sensor.id === cam.sensorId ? sensor.label : cam.sensorId} · ${sensorModeOf(cam, scene).label}`,
      aspect: scene.aspect ? `${scene.aspect.toFixed(2)}:1` : 'sensor',
      fovH: fov.h * DEG,
      fovV: fov.v * DEG,
      distance: info?.distance ?? '',
      frameWidth: info?.frameWidth ?? '',
      height: cam.height,
      tilt: cam.tilt * DEG,
      tStop: cam.tStop,
      focus: focusDistanceOf(scene, cam) ?? '',
      dofNear: dof?.near ?? '',
      // Past the hyperfocal distance everything to infinity is sharp.
      dofFar: dof ? (Number.isFinite(dof.far) ? dof.far : '∞') : '',
      rig: rig?.label ?? cam.rig.rigId,
      crew: rig?.crew ?? '',
      setupMin: rig?.setupMinutes ?? '',
      move: moveText(scene, cam),
      beats: beatsLabel(scene, cam),
      axis: !cam.groupId || !scene.groups.find((g) => g.id === cam.groupId)?.axis ? '—' : wrong.has(cam.id) ? 'WRONG SIDE' : 'OK',
      posX: cam.transform.pos.x,
      posY: cam.transform.pos.y,
      facing: Math.round(facing) % 360,
    };
    for (const f of scene.customFields ?? []) cells[`c:${f.id}`] = customCell(cam.custom?.[f.id]);
    return { id: cam.id, cells };
  });
}

/** Display text for a cell: numbers rounded to the column's digits. */
export function formatCell(v: Cell, col: ShotColumn): string {
  return typeof v === 'number' && col.digits !== undefined ? v.toFixed(col.digits) : String(v);
}

/**
 * Table view only (exports keep setup order): rows whose shown cells contain `text` (any case),
 * sorted by one column. Numbers sort as numbers, text naturally (A2 before A10); empty cells go last either way.
 */
export function viewRows(rows: ShotRow[], cols: ShotColumn[], text: string, sort: { col: string; dir: 1 | -1 } | null): ShotRow[] {
  const q = text.trim().toLowerCase();
  const out = q ? rows.filter((r) => cols.some((c) => formatCell(r.cells[c.id] ?? '', c).toLowerCase().includes(q))) : rows.slice();
  if (!sort) return out;
  const empty = (v: Cell | undefined) => v === undefined || v === '';
  return out.sort((a, b) => {
    const x = a.cells[sort.col];
    const y = b.cells[sort.col];
    if (empty(x) || empty(y)) return Number(empty(x)) - Number(empty(y));
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return d * sort.dir;
  });
}

export interface RowDiff {
  /** Rows only in the current list. */
  added: Set<string>;
  /** Row id → column id → the other list's value, for every cell that differs. */
  changed: Map<string, Map<string, string>>;
  /** Rows only in the other list, in its order. */
  removed: ShotRow[];
}

/** What changed from `before` (another variant) to `after`, matched by row id, compared as displayed. */
export function rowDiff(before: ShotRow[], after: ShotRow[], cols: ShotColumn[]): RowDiff {
  const old = new Map(before.map((r) => [r.id, r]));
  const now = new Set(after.map((r) => r.id));
  const added = new Set<string>();
  const changed = new Map<string, Map<string, string>>();
  for (const r of after) {
    const o = old.get(r.id);
    if (!o) {
      added.add(r.id);
      continue;
    }
    const cells = new Map<string, string>();
    for (const c of cols) {
      const was = formatCell(o.cells[c.id] ?? '', c);
      if (was !== formatCell(r.cells[c.id] ?? '', c)) cells.set(c.id, was);
    }
    if (cells.size) changed.set(r.id, cells);
  }
  return { added, changed, removed: before.filter((r) => !now.has(r.id)) };
}

/**
 * The diff for an export: a "vs <label>" column ("New", "Gone", or "Focal mm: 50 → 85; …") after `cols`,
 * with the setups only in the other variant appended (their old values, marked "Gone").
 */
export function changeColumn(rows: ShotRow[], other: ShotRow[], cols: ShotColumn[], label: string): { columns: ShotColumn[]; rows: ShotRow[] } {
  const d = rowDiff(other, rows, cols);
  const text = (r: ShotRow) => {
    if (d.added.has(r.id)) return 'New';
    const was = d.changed.get(r.id);
    return was ? cols.filter((c) => was.has(c.id)).map((c) => `${c.label}: ${was.get(c.id) || '—'} → ${formatCell(r.cells[c.id] ?? '', c) || '—'}`).join('; ') : '';
  };
  return {
    columns: [...cols, { id: 'change', label: `vs ${label}` }],
    rows: [...rows.map((r) => ({ ...r, cells: { ...r.cells, change: text(r) } })), ...d.removed.map((r) => ({ ...r, id: `gone:${r.id}`, cells: { ...r.cells, change: 'Gone' } }))],
  };
}

/* ---------------- Prop list and focus marks (same columns/rows shape, same exports) ---------------- */

/** Prop list columns; one continuity column per beat (`s:<beatId>`). */
export function propColumns(scene: Scene): ShotColumn[] {
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  return [
    { id: 'name', label: 'Prop' },
    { id: 'kind', label: 'Type' },
    { id: 'category', label: 'Category' },
    { id: 'quantity', label: 'Quantity' },
    { id: 'holder', label: 'Held by' },
    { id: 'posX', label: 'X m', digits: 2 },
    { id: 'posY', label: 'Y m', digits: 2 },
    ...beats.map((b) => ({ id: `s:${b.id}`, label: `B${b.index}` })),
  ];
}

/** Hero props first (they matter for continuity), then set dressing. */
export function propList(scene: Scene): ShotRow[] {
  const props = [...scene.props].sort((a, b) => Number(b.hero) - Number(a.hero));
  return props.map((p) => {
    const t = propTransform(scene, p);
    const holder = p.attachedTo ? scene.actors.find((a) => a.id === p.attachedTo!.actorId) : undefined;
    const cells: Record<string, Cell> = {
      name: p.name,
      kind: p.hero ? 'hero' : 'dressing',
      category: p.category ?? '',
      quantity: p.quantity ?? 1,
      holder: holder && p.attachedTo ? `${holder.name} · ${SLOT_LABEL[p.attachedTo.slot]}` : '',
      posX: t?.pos.x ?? '',
      posY: t?.pos.y ?? '',
    };
    for (const b of scene.beats) cells[`s:${b.id}`] = stateAt(scene, p, b.id) ?? '';
    return { id: p.id, cells };
  });
}

/**
 * Continuity: a hero prop ends one setup in a different state than the next setup starts it in
 * (14A runs to B4 and leaves the mug empty, 14B starts at B2 with it full) — props must reset between them.
 */
export function propResets(scene: Scene, propId: Id): Array<{ after: string; before: string; from: string; to: string }> {
  const p = scene.props.find((x) => x.id === propId);
  if (!p?.hero || !p.states) return [];
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const span = (cam: Camera) => {
    const g = scene.groups.find((x) => x.id === cam.groupId);
    const own = g && g.beatIds.length > 0 ? beats.filter((b) => g.beatIds.includes(b.id)) : beats;
    return { first: own[0]?.id ?? null, last: own.at(-1)?.id ?? null };
  };
  const out: Array<{ after: string; before: string; from: string; to: string }> = [];
  scene.cameras.slice(1).forEach((cam, i) => {
    const from = stateAt(scene, p, span(scene.cameras[i]!).last);
    const to = stateAt(scene, p, span(cam).first);
    const sameTake = !!cam.setup && cam.setup === scene.cameras[i]!.setup; // A and B cam roll at once: nothing to reset
    if (from && to && from !== to && !sameTake) out.push({ after: setupLabelOf(scene, scene.cameras[i]!), before: setupLabelOf(scene, cam), from, to });
  });
  return out;
}

/** Prop list over many scenes: beats differ per scene, so states go in one "B1 full · B4 empty" cell. */
export function projectPropColumns(scene: Scene): ShotColumn[] {
  return [{ id: 'scene', label: 'Scene' }, ...propColumns(scene).filter((c) => !c.id.startsWith('s:')), { id: 'states', label: 'States' }];
}

export function projectPropList(scenes: Scene[]): ShotRow[] {
  return scenes.flatMap((s) => {
    const beats = [...s.beats].sort((a, b) => a.index - b.index);
    return propList(s).map((r) => ({
      id: `${s.id}|${r.id}`,
      cells: {
        ...r.cells,
        scene: s.name,
        states: beats
          .filter((b) => r.cells[`s:${b.id}`])
          .map((b) => `B${b.index} ${r.cells[`s:${b.id}`]}`)
          .join(' · '),
      },
    }));
  });
}

export const FOCUS_COLUMNS: ShotColumn[] = [
  { id: 'setup', label: 'Setup' },
  { id: 'mark', label: 'Mark' },
  { id: 'beat', label: 'Beat' },
  { id: 'distance', label: 'Distance m', digits: 2 },
  { id: 'distanceFt', label: 'Distance ft-in' },
  { id: 'note', label: 'Note' },
  { id: 'focal', label: 'Focal mm' },
  { id: 'tStop', label: 'T-stop', digits: 1 },
];

/** Focus puller's sheet: every mark of the given cameras, distance measured live from the camera. */
export function focusList(scene: Scene, cameras: Camera[] = scene.cameras): ShotRow[] {
  return cameras.flatMap((cam) => {
    const setup = setupLabelOf(scene, cam);
    return (cam.focusMarks ?? []).map((m) => {
      const beat = scene.beats.find((b) => b.id === m.beatId);
      const cells: Record<string, Cell> = {
        setup,
        mark: m.id,
        beat: beat ? `B${beat.index}` : '',
        distance: markDistance(cam, m),
        distanceFt: feetInches(markDistance(cam, m)),
        note: m.note ?? '',
        focal: cam.lens.focal,
        tStop: cam.tStop,
      };
      return { id: `${cam.id}|${m.id}`, cells };
    });
  });
}

/** "dolly · B2→B4 · 2.3 m · pan 40°": the keyed beats, travel and turn, derived from the move keys. */
export function moveText(scene: Scene, cam: Camera): string {
  const keys = cam.move?.path ?? [];
  if (!keys.length) return cam.move?.type ?? 'static';
  const idx = keys.map((k) => scene.beats.find((b) => b.id === k.beatId)?.index).filter((i): i is number => i !== undefined);
  const span = idx.length ? (idx.length === 1 ? `B${idx[0]}` : `B${Math.min(...idx)}→B${Math.max(...idx)}`) : '';
  const length = moveStats(scene, cam).length;
  let pan = 0;
  let rot = cameraRot(scene, cam);
  for (const k of keys) {
    if (k.rot === undefined) continue;
    pan += Math.abs(Math.atan2(Math.sin(k.rot - rot), Math.cos(k.rot - rot)));
    rot = k.rot;
  }
  const parts = [cam.move?.type && cam.move.type !== 'static' ? cam.move.type : 'move', span];
  if (length >= 0.05) parts.push(`${length.toFixed(1)} m`);
  if (pan * DEG >= 1) parts.push(`pan ${Math.round(pan * DEG)}°`);
  return parts.filter(Boolean).join(' · ');
}

/* ---------------- Light cues ---------------- */

export const CUE_COLUMNS: ShotColumn[] = [
  { id: 'beat', label: 'Beat' },
  { id: 'time', label: 'Time s', digits: 1 },
  { id: 'light', label: 'Light' },
  { id: 'change', label: 'Change' },
  { id: 'note', label: 'Note' },
];

/**
 * Gaffer's cue sheet: each light's preset state, then every beat where a light is cued or moves, in beat order.
 * Only what the cue sets is listed; the rest holds from before.
 */
export function lightCueList(scene: Scene): ShotRow[] {
  const name = (l: Scene['lights'][number]) => (l.label ? `${l.label} (${l.id})` : l.id);
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const preset: ShotRow[] = scene.lights.map((l) => ({
    id: `${l.id}|preset`,
    cells: { scene: scene.name, beat: 'Preset', time: '', light: name(l), change: [l.on === false ? 'off' : 'on', pct(l.intensity ?? 1), `${l.colorTempK ?? 5600} K`].join(' · '), note: '' },
  }));
  const cues = beatSpans(scene).flatMap((b) =>
    scene.lights.flatMap((l) => {
      const c = l.cues?.find((x) => x.beatId === b.id);
      const moves = l.path?.some((k) => k.beatId === b.id);
      if (!c && !moves) return [];
      const change = [
        c?.on === undefined ? '' : c.on ? 'on' : 'off',
        c?.intensity === undefined ? '' : pct(c.intensity),
        c?.colorTempK === undefined ? '' : `${c.colorTempK} K`,
        moves ? 'moves' : '',
      ].filter(Boolean);
      return [{ id: `${l.id}|${b.id}`, cells: { scene: scene.name, beat: `B${b.index}`, time: b.start, light: name(l), change: change.join(' · '), note: c?.note ?? '' } }];
    }),
  );
  return [...preset, ...cues];
}

/* ---------------- Game sheet ---------------- */

export const GAME_COLUMNS: ShotColumn[] = [
  { id: 'section', label: 'Section' },
  { id: 'item', label: 'Item' },
  { id: 'beat', label: 'Beat' },
  { id: 'detail', label: 'Detail' },
  { id: 'note', label: 'Note' },
];

/**
 * Game designer's hand-off: player, trigger steps in order, entry and exit (state + transition),
 * QTEs, branches and every open warning. Empty when the scene has no game layer.
 */
export function gameSheet(scene: Scene): ShotRow[] {
  const g = scene.game;
  if (!g) return [];
  const name = (id?: Id) => {
    if (!id) return '';
    const o = [...scene.actors, ...scene.props, ...scene.environment].find((x) => x.id === id);
    return o && 'name' in o ? o.name : o && 'label' in o && o.label ? o.label : id;
  };
  const beat = (id?: Id) => {
    const b = scene.beats.find((x) => x.id === id);
    return b ? `B${b.index}` : '';
  };
  const label = <T extends string>(list: Array<[T, string]>, v: T) => list.find(([k]) => k === v)?.[1] ?? v;
  const transition = (t: Transition) => `${label(TRANSITION_KINDS, t.kind)}${t.duration ? ` ${t.duration} s` : ''}${t.kind === 'fade' && t.fadeColor ? ` to ${t.fadeColor}` : ''}`;
  const edge = (e: SceneEdge) => `${e.characterState}${e.weaponDrawn ? ', weapon drawn' : ''} · ${transition(e.transition)}`;
  const rows: ShotRow[] = [];
  const row = (section: string, item: string, beatLabel: string, detail: string, note = '') =>
    rows.push({ id: `${rows.length}`, cells: { section, item, beat: beatLabel, detail, note } });

  row('Player', name(g.playerActorId) || '—', '', '');
  g.trigger.forEach((t, i) => {
    const detail =
      t.kind === 'volume'
        ? `Enter ${name(t.zoneId)}${t.actorId ? ` (${name(t.actorId)})` : ''}${t.once ? ', once' : ''}${t.showPrompt ? ', prompt' : ''}`
        : t.kind === 'input'
          ? `${t.mode === 'hold' ? `Hold ${t.button}${t.holdSeconds ? ` ${t.holdSeconds} s` : ''}` : `Tap ${t.button}`}${t.onEarlyRelease ? `, early release: ${t.onEarlyRelease}` : ''}`
          : t.kind === 'lookAt'
            ? `Look at ${name(t.targetId)} within ${t.angleDeg}° for ${t.seconds} s`
            : `Event ${t.event}`;
    row('Trigger', `Step ${i + 1} · ${label(TRIGGER_KINDS, t.kind)}`, '', detail);
  });
  row('Entry', 'Entry', '', edge(g.entry));
  row('Exit', 'Exit', '', edge(g.exit), [g.exit.then, g.exit.checkpoint && `checkpoint ${g.exit.checkpoint}`].filter(Boolean).join(' · '));
  if (g.skippableFromBeatId) row('Skip', 'Skippable from', beat(g.skippableFromBeatId), '');
  for (const q of g.qtes) {
    const success = [q.success.goToBeatId && `go to ${beat(q.success.goToBeatId)}`, q.success.note].filter(Boolean).join(', ');
    const failure = [q.failure.checkpoint && `checkpoint ${q.failure.checkpoint}`, q.failure.transition && transition(q.failure.transition), q.failure.note].filter(Boolean).join(', ');
    row(
      'QTE',
      q.id,
      beat(q.beatId),
      `${qteLabel(q)} at ${q.at} s · window ${q.windowSeconds} s${q.timeScale !== 1 ? ` · time ×${q.timeScale}` : ''}`,
      [success && `success: ${success}`, failure && `failure: ${failure}`].filter(Boolean).join(' · '),
    );
  }
  for (const c of g.choices ?? []) {
    row(
      'Choice',
      c.id,
      beat(c.beatId),
      `${choiceLabel(c)} at ${c.at} s · window ${c.windowSeconds} s${c.timeScale !== 1 ? ` · time ×${c.timeScale}` : ''}`,
      [c.defaultOption && `time out: ${c.defaultOption}`, c.goToBeatId && `other options go to ${beat(c.goToBeatId)}`].filter(Boolean).join(' · '),
    );
  }
  for (const b of g.branches ?? []) {
    const from = [b.fromQteId && `from ${b.fromQteId} ${b.outcome === 'success' ? '✓' : '✗'}`, b.fromChoiceId && `from ${b.fromChoiceId}${b.option ? ` "${b.option}"` : ''}`, b.rejoinBeatId && `rejoins ${beat(b.rejoinBeatId)}`];
    row('Branch', b.label, b.beatIds.map(beat).filter(Boolean).join(', '), from.filter(Boolean).join(' · '));
    if (b.exit) row('Exit', `Exit · ${b.label}`, '', edge(b.exit), [b.exit.then, b.exit.checkpoint && `checkpoint ${b.exit.checkpoint}`].filter(Boolean).join(' · '));
  }
  for (const w of gameWarnings(scene)) row('Warning', '', '', w);
  return rows;
}

/* ---------------- Custom columns ---------------- */

export function addCustomColumn(scene: Scene, id: Id, label: string): Scene {
  const field: CustomFieldDef = { id, label, appliesTo: ['camera'], type: 'text' };
  return { ...scene, customFields: [...(scene.customFields ?? []), field] };
}

/* Project columns: the project holds the definitions shared by all its scenes; each scene keeps a copy (and its values). */

/** Bring the project's column definitions into a scene (new ones added, changed ones replaced). Same scene if nothing changes. */
export function withProjectFields(scene: Scene, fields: CustomFieldDef[]): Scene {
  const before = scene.customFields ?? [];
  let customFields = before;
  for (const f of fields) {
    const i = customFields.findIndex((x) => x.id === f.id);
    if (i < 0) customFields = [...customFields, f];
    else if (JSON.stringify(customFields[i]) !== JSON.stringify(f)) customFields = customFields.map((x, j) => (j === i ? f : x));
  }
  return customFields === before ? scene : { ...scene, customFields };
}

/** Copy a scene column's definition into the project (add or replace). */
export function shareColumn(project: Project, scene: Scene, id: Id): Project {
  const f = scene.customFields?.find((x) => x.id === id);
  if (!f) return project;
  const has = project.customFields.some((x) => x.id === id);
  return { ...project, customFields: has ? project.customFields.map((x) => (x.id === id ? f : x)) : [...project.customFields, f] };
}

export function unshareColumn(project: Project, id: Id): Project {
  return project.customFields.some((x) => x.id === id) ? { ...project, customFields: project.customFields.filter((x) => x.id !== id) } : project;
}

/** Removes the column and its values from every camera, so no orphan data stays in the file. */
export function removeCustomColumn(scene: Scene, id: Id): Scene {
  const customFields = (scene.customFields ?? []).filter((f) => f.id !== id);
  const cameras = scene.cameras.map((c) => {
    if (!c.custom || !(id in c.custom)) return c;
    const { [id]: _gone, ...custom } = c.custom;
    const { custom: _old, ...rest } = c;
    return Object.keys(custom).length > 0 ? { ...rest, custom } : rest;
  });
  const { customFields: _f, ...base } = scene;
  return customFields.length > 0 ? { ...base, customFields, cameras } : { ...base, cameras };
}

/** Numbers stay numbers (sort and export as numbers), yes/no reads "yes" or blank. */
function customCell(v: string | number | boolean | undefined): Cell {
  if (v === undefined || v === false) return '';
  return v === true ? 'yes' : v;
}

type CustomValue = string | number | boolean;

/** A raw value as this field stores it; undefined = blank (or not valid for the type: a word in a number column). */
function coerce(f: CustomFieldDef | undefined, raw: CustomValue): CustomValue | undefined {
  const text = String(raw).trim();
  if (!f || f.type === 'text') return text || undefined;
  if (f.type === 'number') {
    const n = typeof raw === 'number' ? raw : Number(text.replace(',', '.'));
    return text !== '' && Number.isFinite(n) ? n : undefined;
  }
  if (f.type === 'boolean') return raw === true || /^(true|yes|y|1|x|tak)$/i.test(text) || undefined;
  return f.options?.includes(text) ? text : undefined;
}

/**
 * Change a custom column's type; values convert where they can and blank where they can't.
 * A new list takes `options`, or the distinct values already typed in that column.
 */
export function setCustomColumnType(scene: Scene, id: Id, type: CustomFieldDef['type'], options?: string[]): Scene {
  const old = scene.customFields?.find((f) => f.id === id);
  if (!old) return scene;
  const typed = [...new Set(scene.cameras.flatMap((c) => (c.custom?.[id] === undefined ? [] : [String(c.custom[id])])))];
  const field: CustomFieldDef = { ...old, type };
  if (type === 'enum') field.options = (options ?? old.options ?? typed).map((o) => o.trim()).filter(Boolean);
  else delete field.options;
  let s: Scene = { ...scene, customFields: scene.customFields!.map((f) => (f.id === id ? field : f)) };
  for (const c of scene.cameras) if (c.custom?.[id] !== undefined) s = setCameraCustom(s, c.id, id, c.custom[id]);
  return s;
}

/** Store a typed value; blank or invalid for the column's type clears it. */
export function setCameraCustom(scene: Scene, cameraId: Id, fieldId: Id, raw: CustomValue): Scene {
  const value = coerce(scene.customFields?.find((f) => f.id === fieldId), raw);
  return {
    ...scene,
    cameras: scene.cameras.map((c) => {
      if (c.id !== cameraId) return c;
      const { [fieldId]: _old, ...others } = c.custom ?? {};
      const custom = value === undefined ? others : { ...others, [fieldId]: value };
      const { custom: _c, ...rest } = c;
      return Object.keys(custom).length > 0 ? { ...rest, custom } : rest;
    }),
  };
}

/* ---------------- Text exports ---------------- */

function csvCell(v: Cell): string {
  // A leading ' stops spreadsheets running text like =HYPERLINK(...) as a formula (CSV injection).
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel shows Polish characters correctly. */
export function toCSV(rows: ShotRow[], cols: ShotColumn[]): string {
  const lines = [cols.map((c) => csvCell(c.label)), ...rows.map((r) => cols.map((c) => csvCell(r.cells[c.id] ?? '')))];
  return '﻿' + lines.map((l) => l.join(',')).join('\r\n') + '\r\n';
}

export function toJSON(scene: Scene, rows: ShotRow[], cols: ShotColumn[]): string {
  const out = {
    scene: { id: scene.id, name: scene.name },
    columns: cols.map((c) => ({ id: c.id, label: c.label })),
    rows: rows.map((r) => Object.fromEntries(cols.map((c) => [c.id, r.cells[c.id] ?? '']))),
  };
  return JSON.stringify(out, null, 2) + '\n';
}

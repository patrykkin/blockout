/**
 * Game layer: how a cinematic starts (trigger steps), where the player enters and leaves
 * (state + transition), QTEs inside it and the branches they lead to.
 * Entry and exit are addressed on the plan by the reserved ids GAME_ENTRY / GAME_EXIT; a branch's own exit by `GAME_EXIT:<branch id>`.
 */
import { beatSpans } from './timeline';
import type { Choice, GameExit, GameLayer, Id, MomentDefaults, QTE, Scene, SceneEdge, Transform, Transition, TriggerStep, Vec2, Zone } from './types';
import { VOCAB } from './defaults';

/** Exit outcome that hands the player straight to the next scene of the project. */
export const NEXT_SCENE = 'NEXT SCENE';

export const GAME_ENTRY = 'game:entry';
export const GAME_EXIT = 'game:exit';
/** 'exit:<branch id>' = that branch's own exit. */
export type EdgeKey = 'entry' | 'exit' | `exit:${string}`;

/** Plan id of a branch's own exit. */
export const branchExitId = (branchId: Id) => `${GAME_EXIT}:${branchId}`;

/** The entry or exit an edge key names (undefined: no game layer, or the branch has no own exit). */
export function edgeOf(g: GameLayer | undefined, k: EdgeKey): SceneEdge | GameExit | undefined {
  if (!g) return undefined;
  return k === 'entry' ? g.entry : k === 'exit' ? g.exit : g.branches?.find((b) => b.id === k.slice(5))?.exit;
}

export const TRIGGER_KINDS: Array<[TriggerStep['kind'], string]> = [
  ['volume', 'Volume'],
  ['input', 'Input'],
  ['lookAt', 'Look-at'],
  ['script', 'Script event'],
];
export const TRANSITION_KINDS: Array<[Transition['kind'], string]> = [
  ['seamless', 'Seamless'],
  ['cut', 'Cut'],
  ['fade', 'Fade'],
  ['matchCut', 'Match cut'],
];
export const QTE_MODES: Array<[QTE['input']['mode'], string]> = [
  ['press', 'Press'],
  ['mash', 'Mash'],
  ['hold', 'Hold'],
  ['direction', 'Direction'],
];

/** "Press", or "Press · Dodge" with an action name: how a QTE reads on the plan, timeline, graph and sheet. */
export function qteLabel(q: QTE): string {
  const mode = QTE_MODES.find(([m]) => m === q.input.mode)?.[1] ?? q.input.mode;
  return q.input.action ? `${mode} · ${q.input.action}` : mode;
}

export const ZONE_TYPES: Array<[Zone['zoneType'], string]> = [
  ['trigger', 'Trigger'],
  ['gameplay', 'Gameplay'],
  ['noGo', 'No-go'],
  ['water', 'Water'],
  ['void', 'Void'],
];

const edge = (pos: Vec2, levelId: Id, rot = 0): SceneEdge => ({
  pos,
  rot,
  levelId,
  characterState: VOCAB.characterStates[0] ?? 'IDLE',
  transition: { kind: 'cut' },
});

const withGame = (scene: Scene, fn: (g: GameLayer) => GameLayer): Scene => (scene.game ? { ...scene, game: fn(scene.game) } : scene);

/** Create the game layer if the scene has none: entry at `at`, exit 2 m to the right. */
export function ensureGame(scene: Scene, levelId: Id, at: Vec2 = { x: 0, y: 0 }): Scene {
  if (scene.game) return scene;
  return {
    ...scene,
    game: {
      trigger: [],
      entry: edge(at, levelId),
      exit: { ...edge({ x: at.x + 2, y: at.y }, levelId), then: VOCAB.exitOutcomes.at(-1) ?? '' },
      qtes: [],
    },
  };
}

export function updateGame(scene: Scene, patch: Partial<Omit<GameLayer, 'entry' | 'exit' | 'trigger' | 'qtes'>>): Scene {
  return withGame(scene, (g) => {
    const next = { ...g, ...patch };
    for (const k of Object.keys(patch) as Array<keyof typeof patch>) if (patch[k] === undefined) delete next[k];
    return next;
  });
}

export function updateEdge(scene: Scene, which: EdgeKey, patch: Partial<GameExit>): Scene {
  if (which === 'entry' || which === 'exit') return withGame(scene, (g) => ({ ...g, [which]: { ...g[which], ...patch } }));
  const id = which.slice(5);
  return withGame(scene, (g) => ({ ...g, branches: g.branches?.map((b) => (b.id === id && b.exit ? { ...b, exit: { ...b.exit, ...patch } } : b)) }));
}

/** Give a branch its own exit: a copy of the scene's exit, 1.5 m below it (then dragged into place). */
export function addBranchExit(scene: Scene, branchId: Id): Scene {
  const g = scene.game;
  if (!g) return scene;
  const exit = { ...g.exit, pos: { x: g.exit.pos.x, y: g.exit.pos.y + 1.5 } };
  delete exit.checkpoint;
  return withGame(scene, (x) => ({ ...x, branches: x.branches?.map((b) => (b.id === branchId ? { ...b, exit } : b)) }));
}

export function removeBranchExit(scene: Scene, branchId: Id): Scene {
  return withGame(scene, (g) => ({
    ...g,
    branches: g.branches?.map((b) => {
      if (b.id !== branchId || !b.exit) return b;
      const { exit, ...rest } = b;
      return rest;
    }),
  }));
}

/** I / O tool: put the entry or exit here (creates the game layer on first use). */
export function placeEdge(scene: Scene, which: EdgeKey, pos: Vec2, levelId: Id): Scene {
  return updateEdge(ensureGame(scene, levelId, pos), which, { pos, levelId });
}

export function edgeKey(id: Id): EdgeKey | null {
  if (id.startsWith(`${GAME_EXIT}:`)) return `exit:${id.slice(GAME_EXIT.length + 1)}`;
  return id === GAME_ENTRY ? 'entry' : id === GAME_EXIT ? 'exit' : null;
}

/** Entry/exit as a plan transform, so the generic move and rotate gestures work on them. */
export function edgeTransform(scene: Scene, id: Id): Transform | undefined {
  const k = edgeKey(id);
  const e = k && edgeOf(scene.game, k);
  return e ? { pos: e.pos, rot: e.rot, levelId: e.levelId } : undefined;
}

/* ---------------- Trigger steps (executed in order) ---------------- */

/** A new step of `kind` filled from what the scene already has (first trigger zone, first actor…). */
export function defaultStep(scene: Scene, kind: TriggerStep['kind']): TriggerStep {
  if (kind === 'volume') {
    const zone = scene.environment.find((e) => e.kind === 'zone' && e.zoneType === 'trigger');
    return { kind, zoneId: zone?.id ?? '', actorId: scene.game?.playerActorId, once: true };
  }
  if (kind === 'input') return { kind, button: '✕ / A', mode: 'tap' };
  if (kind === 'lookAt') return { kind, targetId: scene.props[0]?.id ?? scene.actors[0]?.id ?? '', angleDeg: 15, seconds: 1 };
  return { kind, event: 'OnCinematicStart' };
}

const setSteps = (scene: Scene, fn: (t: TriggerStep[]) => TriggerStep[]) => withGame(scene, (g) => ({ ...g, trigger: fn(g.trigger) }));

export const addTriggerStep = (scene: Scene, step: TriggerStep) => setSteps(scene, (t) => [...t, step]);
export const replaceTriggerStep = (scene: Scene, i: number, step: TriggerStep) => setSteps(scene, (t) => t.map((s, j) => (j === i ? step : s)));
export const removeTriggerStep = (scene: Scene, i: number) => setSteps(scene, (t) => t.filter((_, j) => j !== i));

export function moveTriggerStep(scene: Scene, i: number, d: -1 | 1): Scene {
  const t = scene.game?.trigger ?? [];
  const j = i + d;
  if (j < 0 || j >= t.length) return scene;
  return setSteps(scene, (list) => {
    const next = list.slice();
    [next[i], next[j]] = [next[j]!, next[i]!];
    return next;
  });
}

/* ---------------- Trigger zones ---------------- */

/** Z tool: a size × size square zone centred on `c`. The first trigger zone also becomes a volume step. */
export function addZone(scene: Scene, id: Id, levelId: Id, c: Vec2, size = 2, zoneType: Zone['zoneType'] = 'trigger'): Scene {
  const h = size / 2;
  const polygon = [
    { x: c.x - h, y: c.y - h },
    { x: c.x + h, y: c.y - h },
    { x: c.x + h, y: c.y + h },
    { x: c.x - h, y: c.y + h },
  ];
  return addZonePolygon(scene, id, levelId, polygon, zoneType);
}

/** Zone with a drawn outline (3+ corners; a repeated closing point is dropped). */
export function addZonePolygon(scene: Scene, id: Id, levelId: Id, points: Vec2[], zoneType: Zone['zoneType'] = 'trigger'): Scene {
  const last = points.at(-1);
  const polygon = points.length > 1 && last && last.x === points[0]!.x && last.y === points[0]!.y ? points.slice(0, -1) : points;
  if (polygon.length < 3) return scene;
  const c = { x: polygon.reduce((a, p) => a + p.x, 0) / polygon.length, y: polygon.reduce((a, p) => a + p.y, 0) / polygon.length };
  const zone: Zone = { kind: 'zone', id, levelId, zoneType, polygon };
  const s = { ...scene, environment: [...scene.environment, zone] };
  const firstTrigger = zoneType === 'trigger' && !(scene.game?.trigger ?? []).some((t) => t.kind === 'volume');
  if (!firstTrigger) return s;
  const g = ensureGame(s, levelId, c);
  return addTriggerStep(g, { kind: 'volume', zoneId: id, actorId: g.game?.playerActorId, once: true });
}

/* ---------------- QTEs ---------------- */

/** Built-in starting values for a new QTE / Choice (a project can set its own: `Project.momentDefaults`). */
export const MOMENT_DEFAULTS = { qte: { mode: 'press', windowSeconds: 1, timeScale: 1 }, choice: { windowSeconds: 5, timeScale: 1 } } as const;
// A hand-edited project.json may hold anything: only positive numbers and known modes are taken.
const pos0 = (v: unknown, d: number) => (typeof v === 'number' && v > 0 ? v : d);

export function addQte(scene: Scene, beatId: Id, pos: Vec2, levelId: Id, at = 0, defaults?: MomentDefaults['qte']): { scene: Scene; id: Id } {
  const s = ensureGame(scene, levelId, pos);
  const used = new Set(s.game!.qtes.map((q) => q.id));
  let n = 1;
  while (used.has(`q${n}`)) n++;
  const id = `q${n}`;
  const qte: QTE = {
    id,
    beatId,
    at,
    input: { mode: QTE_MODES.some(([m]) => m === defaults?.mode) ? defaults!.mode! : MOMENT_DEFAULTS.qte.mode },
    windowSeconds: pos0(defaults?.windowSeconds, MOMENT_DEFAULTS.qte.windowSeconds),
    timeScale: pos0(defaults?.timeScale, MOMENT_DEFAULTS.qte.timeScale),
    success: {},
    failure: {},
    pos,
  };
  return { scene: withGame(s, (g) => ({ ...g, qtes: [...g.qtes, qte] })), id };
}

/* ---------------- Choices (dialogue decisions) ---------------- */

export function addChoice(scene: Scene, beatId: Id, pos: Vec2, levelId: Id, at = 0, defaults?: MomentDefaults['choice']): { scene: Scene; id: Id } {
  const s = ensureGame(scene, levelId, pos);
  const used = new Set((s.game!.choices ?? []).map((c) => c.id));
  let n = 1;
  while (used.has(`ch${n}`)) n++;
  const id = `ch${n}`;
  const choice: Choice = {
    id,
    beatId,
    at,
    windowSeconds: pos0(defaults?.windowSeconds, MOMENT_DEFAULTS.choice.windowSeconds),
    timeScale: pos0(defaults?.timeScale, MOMENT_DEFAULTS.choice.timeScale),
    options: ['Option 1', 'Option 2'],
    defaultOption: 'Option 1',
    pos,
  };
  return { scene: withGame(s, (g) => ({ ...g, choices: [...(g.choices ?? []), choice] })), id };
}

/** Undefined in the patch clears that field (default option, go-to beat). */
export function updateChoice(scene: Scene, id: Id, patch: Partial<Omit<Choice, 'id'>>): Scene {
  return withGame(scene, (g) => ({
    ...g,
    choices: g.choices?.map((c) => {
      if (c.id !== id) return c;
      const next = { ...c, ...patch };
      for (const k of Object.keys(patch) as Array<keyof typeof patch>) if (patch[k] === undefined) delete next[k];
      return next;
    }),
  }));
}

/**
 * Options typed as "Lie / Truth" (slash or comma between them; blanks and repeats dropped). Branches on a renamed
 * option keep it by position; a default that is gone falls back to the first option.
 */
export function setChoiceOptions(scene: Scene, id: Id, text: string): Scene {
  const c = scene.game?.choices?.find((x) => x.id === id);
  const options = [...new Set(text.split(/[/,]/).map((o) => o.trim()).filter(Boolean))];
  if (!c || options.length === 0) return scene;
  const renamed = (o?: string) => (o === undefined || options.includes(o) ? o : options[c.options.indexOf(o)]);
  const def = renamed(c.defaultOption);
  const s = updateChoice(scene, id, { options, defaultOption: def && options.includes(def) ? def : options[0] });
  return withGame(s, (g) => ({
    ...g,
    branches: g.branches?.map((b) => {
      if (b.fromChoiceId !== id || !b.option || options.includes(b.option)) return b;
      const option = renamed(b.option);
      if (option) return { ...b, option };
      const { option: _o, ...rest } = b;
      return rest;
    }),
  }));
}

/** QTE or Choice marker dragged on the plan. */
export function moveMoment(scene: Scene, id: Id, pos: Vec2): Scene {
  return scene.game?.choices?.some((c) => c.id === id) ? updateChoice(scene, id, { pos }) : moveQte(scene, id, pos);
}

/** "Lie / Truth" with the default option marked ⏱ (taken when time runs out). */
export const choiceLabel = (c: Choice, options = c.options) => options.map((o) => (o === c.defaultOption ? `${o} ⏱` : o)).join(' / ');

export function updateQte(scene: Scene, id: Id, patch: Partial<Omit<QTE, 'id'>>): Scene {
  return withGame(scene, (g) => ({ ...g, qtes: g.qtes.map((q) => (q.id === id ? { ...q, ...patch } : q)) }));
}

export function moveQte(scene: Scene, id: Id, pos: Vec2): Scene {
  return updateQte(scene, id, { pos });
}

/* ---------------- Branches ---------------- */

export function addBranch(scene: Scene, label?: string): { scene: Scene; id: Id } {
  const list = scene.game?.branches ?? [];
  let n = list.length + 1;
  while (list.some((b) => b.id === `br${n}`)) n++;
  const id = `br${n}`;
  return { scene: withGame(scene, (g) => ({ ...g, branches: [...list, { id, label: label ?? `Branch ${n}`, beatIds: [] }] })), id };
}

type Branch = NonNullable<GameLayer['branches']>[number];

export function updateBranch(scene: Scene, id: Id, patch: Partial<Omit<Branch, 'id'>>): Scene {
  return withGame(scene, (g) => ({
    ...g,
    branches: (g.branches ?? []).map((b) => {
      if (b.id !== id) return b;
      const next = { ...b, ...patch };
      for (const k of Object.keys(patch) as Array<keyof typeof patch>) if (patch[k] === undefined) delete next[k];
      return next;
    }),
  }));
}

export function removeBranch(scene: Scene, id: Id): Scene {
  return withGame(scene, (g) => ({ ...g, branches: (g.branches ?? []).filter((b) => b.id !== id) }));
}

/* ---------------- Flow graph ---------------- */

export interface GraphNode {
  id: string;
  kind: 'trigger' | 'entry' | 'beat' | 'qte' | 'choice' | 'checkpoint' | 'exit';
  /** What happens here, short: "✕ / A tap", "In · RUN", "QTE Press · Dodge". */
  title: string;
  detail: string;
  col: number;
  row: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: 'flow' | 'branch' | 'success' | 'failure';
  label?: string;
}

/**
 * The game scene as a designer's flow chart (derived, never stored), left to right: trigger steps → entry → beats
 * (each QTE its own decision node after its beat: ✓ to its jump or the next beat, ✗ to its checkpoint) → exit.
 * Row 0 is the main line; each branch gets its own row, from its QTE (else the main beat before it) back to the next
 * main beat (else the exit); checkpoints sit on the row below. Columns follow beat order, like the timeline.
 */
export function branchGraph(scene: Scene): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const g = scene.game;
  if (!g) return { nodes: [], edges: [] };
  const name = (id: Id) =>
    scene.actors.find((o) => o.id === id)?.name ?? scene.props.find((o) => o.id === id)?.name ?? scene.environment.find((o) => o.id === id)?.label ?? (id || '?');
  const step = (t: TriggerStep): [string, string] =>
    t.kind === 'volume'
      ? ['Enter zone', `${t.zoneId ? name(t.zoneId) : 'no zone'}${t.once ? ' · once' : ''}`]
      : t.kind === 'input'
        ? [`${t.button} ${t.mode}`, t.mode === 'hold' ? `${t.holdSeconds ?? 1} s` : '']
        : t.kind === 'lookAt'
          ? [`Look at ${name(t.targetId)}`, `${t.angleDeg}° · ${t.seconds} s`]
          : ['Script', t.event];
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const seconds = new Map(beatSpans(scene).map((b) => [b.id, b.duration]));
  // QTEs and choices of a beat, in time order: each is its own node after the beat.
  const momentsOf = (beatId: Id) => [...g.qtes, ...(g.choices ?? [])].filter((m) => m.beatId === beatId).sort((a, b) => a.at - b.at);
  const branches = (g.branches ?? []).filter((b) => b.beatIds.some((id) => beats.some((x) => x.id === id)));
  const rowOf = new Map<string, number>();
  branches.forEach((b, k) => b.beatIds.forEach((id) => rowOf.has(id) || rowOf.set(id, k + 1)));
  const main = beats.filter((b) => !rowOf.has(b.id));

  const T = g.trigger.length;
  const nodes: GraphNode[] = g.trigger.map((t, i) => ({ id: `t${i}`, kind: 'trigger', title: step(t)[0], detail: step(t)[1], col: i, row: 0 }));
  nodes.push({ id: 'entry', kind: 'entry', title: `In · ${g.entry.characterState}`, detail: `${g.entry.transition.kind}${g.entry.weaponDrawn ? ' · weapon drawn' : ''}`, col: T, row: 0 });
  let col = T + 1;
  for (const b of beats) {
    const row = rowOf.get(b.id) ?? 0;
    nodes.push({ id: b.id, kind: 'beat', title: `B${b.index} · ${(seconds.get(b.id) ?? 0).toFixed(1)} s`, detail: b.label, col: col++, row });
    for (const m of momentsOf(b.id))
      nodes.push({
        id: m.id,
        kind: 'options' in m ? 'choice' : 'qte',
        title: 'options' in m ? `Choice · ${m.options.length} options` : `QTE ${qteLabel(m)}`,
        detail: `${'options' in m ? `${choiceLabel(m)} · ` : ''}${m.windowSeconds} s${m.timeScale !== 1 ? ` · slow ×${m.timeScale}` : ''}`,
        col: col++,
        row,
      });
  }
  nodes.push({ id: 'exit', kind: 'exit', title: `Out · ${g.exit.then}`, detail: `${g.exit.characterState} · ${g.exit.transition.kind}`, col, row: 0 });
  // A branch with its own exit ends in its own Out node, after its last item, on its row.
  branches.forEach((b, k) => {
    const last = nodes.filter((n) => n.row === k + 1).at(-1);
    if (!b.exit || !last) return;
    nodes.push({ id: `exit:${b.id}`, kind: 'exit', title: `Out · ${b.exit.then}`, detail: `${b.exit.characterState} · ${b.exit.transition.kind}`, col: last.col + 1, row: k + 1 });
  });
  const colOf = (id: string) => nodes.find((n) => n.id === id)!.col;

  const edges: GraphEdge[] = [];
  const qte = (id: string) => g.qtes.find((q) => q.id === id);
  const choice = (id: string) => g.choices?.find((c) => c.id === id);
  const beatIds = new Set(beats.map((b) => b.id));
  // A choice stays on the main line by the options no branch takes.
  const untaken = (c: Choice) => c.options.filter((o) => !branches.some((b) => b.fromChoiceId === c.id && b.option === o));
  // Along a line: a QTE leaves by ✓ (to its jump, else on), a choice by its untaken options; everything else by `kind`. The first edge may carry a label.
  const line = (ids: string[], kind: 'flow' | 'branch', label?: string) =>
    ids.slice(0, -1).forEach((from, i) => {
      const q = i > 0 || kind === 'flow' ? qte(from) : undefined;
      const c = i > 0 || kind === 'flow' ? choice(from) : undefined;
      const jump = q ? q.success.goToBeatId : c?.goToBeatId;
      const to = (q || c) && jump && beatIds.has(jump) ? jump : ids[i + 1]!;
      // A QTE's main line is ✓, unless a ✓ branch takes success: then the main line is the ✗ path (or nothing left).
      const qb = q ? branches.filter((b) => b.fromQteId === q.id) : [];
      const own = c ? choiceLabel(c, untaken(c)) : q ? (!qb.some((b) => b.outcome === 'success') ? '✓' : !qb.some((b) => b.outcome !== 'success') ? '✗' : undefined) : undefined;
      edges.push({ from, to, kind: own === '✗' ? 'failure' : q || c ? 'success' : kind, ...(i === 0 && label ? { label } : own ? { label: own } : {}) });
    });
  const seq = (bs: typeof beats) => bs.flatMap((b) => [b.id, ...momentsOf(b.id).map((m) => m.id)]);
  line([...nodes.filter((n) => n.kind === 'trigger').map((n) => n.id), 'entry', ...seq(main), 'exit'], 'flow');
  for (const br of branches) {
    const own = beats.filter((b) => br.beatIds.includes(b.id));
    const first = colOf(own[0]!.id);
    const last = colOf(own.at(-1)!.id);
    const src = (br.fromChoiceId && choice(br.fromChoiceId)) || (br.fromQteId && qte(br.fromQteId)) || undefined;
    const from = src && beatIds.has(src.beatId) ? src.id : (main.filter((b) => colOf(b.id) < first).at(-1)?.id ?? 'entry');
    const rejoin = br.rejoinBeatId && main.some((b) => b.id === br.rejoinBeatId) ? br.rejoinBeatId : undefined;
    const to = nodes.some((n) => n.id === `exit:${br.id}`) ? `exit:${br.id}` : (rejoin ?? main.find((b) => colOf(b.id) > last)?.id ?? 'exit');
    const c = from === br.fromChoiceId ? choice(from) : undefined;
    const outcome = from === br.fromQteId ? (br.outcome === 'success' ? '✓' : '✗') : undefined;
    line([from, ...seq(own), to], 'branch', c && br.option ? `${choiceLabel(c, [br.option])} · ${br.label}` : outcome ? `${outcome} ${br.label}` : br.label);
  }
  for (const q of g.qtes) {
    const cp = q.failure.checkpoint?.trim();
    if (!cp || !beatIds.has(q.beatId)) continue;
    const id = `cp:${cp}`;
    if (!nodes.some((n) => n.id === id)) nodes.push({ id, kind: 'checkpoint', title: `↺ ${cp}`, detail: q.failure.transition?.kind ?? '', col: colOf(q.id), row: branches.length + 1 });
    edges.push({ from: q.id, to: id, kind: 'failure', label: '✗' });
  }
  return { nodes, edges };
}

/* ---------------- References and checks ---------------- */

/**
 * Drop game references to a deleted object: a QTE or Choice goes (and branches stop pointing at it),
 * steps that watch a deleted zone or look at a deleted target go, a deleted player is unset.
 */
export function forgetInGame(scene: Scene, id: Id): Scene {
  if (scene.props.some((p) => p.game?.triggerId === id))
    scene = { ...scene, props: scene.props.map((p) => (p.game?.triggerId === id ? { ...p, game: mergeGameFields(p.game, { triggerId: undefined }) } : p)) };
  const g = scene.game;
  if (!g) return scene;
  const k = edgeKey(id);
  if (k?.startsWith('exit:')) return removeBranchExit(scene, k.slice(5));
  const trigger = g.trigger.filter((t) => !(t.kind === 'volume' && t.zoneId === id) && !(t.kind === 'lookAt' && t.targetId === id));
  const steps = trigger.map((t) => (t.kind === 'volume' && t.actorId === id ? { ...t, actorId: undefined } : t));
  const next: GameLayer = {
    ...g,
    trigger: steps,
    qtes: g.qtes.filter((q) => q.id !== id),
    choices: g.choices?.filter((c) => c.id !== id),
    branches: g.branches?.map((b) =>
      b.fromQteId === id ? (({ fromQteId: _q, ...rest }) => rest)(b) : b.fromChoiceId === id ? (({ fromChoiceId: _c, option: _o, ...rest }) => rest)(b) : b,
    ),
  };
  if (g.playerActorId === id) delete next.playerActorId;
  if (!g.branches) delete next.branches;
  if (!g.choices) delete next.choices;
  return { ...scene, game: next };
}

/** Merge game flags of a prop or extra; unset / false fields are dropped, and an empty object becomes undefined (keeps .blk diffs small). */
export function mergeGameFields<T extends object>(old: T | undefined, patch: Partial<T>): T | undefined {
  const merged = Object.fromEntries(Object.entries({ ...old, ...patch }).filter(([, v]) => v !== undefined && v !== false && v !== ''));
  return Object.keys(merged).length > 0 ? (merged as T) : undefined;
}

/** Problems a game designer must fix before handing the scene on. Empty = consistent. */
export function gameWarnings(scene: Scene): string[] {
  const g = scene.game;
  if (!g) return [];
  const out: string[] = [];
  const zone = (id: Id) => scene.environment.some((e) => e.kind === 'zone' && e.id === id);
  const target = (id: Id) => [...scene.actors, ...scene.props, ...scene.environment].some((o) => o.id === id);
  const beat = (id?: Id) => !id || scene.beats.some((b) => b.id === id);
  if (g.trigger.length === 0) out.push('No trigger steps: nothing starts this cinematic.');
  g.trigger.forEach((t, i) => {
    if (t.kind === 'volume' && !zone(t.zoneId)) out.push(`Step ${i + 1}: volume has no zone. Draw one with Z.`);
    if (t.kind === 'lookAt' && !target(t.targetId)) out.push(`Step ${i + 1}: look-at has no target.`);
    if (t.kind === 'input' && !t.button.trim()) out.push(`Step ${i + 1}: input has no button.`);
    if (t.kind === 'script' && !t.event.trim()) out.push(`Step ${i + 1}: script step has no event name.`);
  });
  if (!g.playerActorId) out.push('No player character set.');
  for (const q of g.qtes) {
    if (!beat(q.beatId)) out.push(`${q.id}: its beat no longer exists.`);
    if (!beat(q.success.goToBeatId)) out.push(`${q.id}: success goes to a missing beat.`);
  }
  for (const c of g.choices ?? []) {
    if (!beat(c.beatId)) out.push(`${c.id}: its beat no longer exists.`);
    if (c.options.length < 2) out.push(`${c.id}: a choice needs at least two options.`);
    if (c.defaultOption !== undefined && !c.options.includes(c.defaultOption)) out.push(`${c.id}: default option "${c.defaultOption}" is not one of its options.`);
    if (!beat(c.goToBeatId)) out.push(`${c.id}: its options go to a missing beat.`);
  }
  if (!beat(g.skippableFromBeatId)) out.push('Skippable-from beat no longer exists.');
  for (const b of g.branches ?? []) {
    if (b.fromQteId && !g.qtes.some((q) => q.id === b.fromQteId)) out.push(`${b.label}: its QTE no longer exists.`);
    const c = b.fromChoiceId ? g.choices?.find((x) => x.id === b.fromChoiceId) : undefined;
    if (b.fromChoiceId && !c) out.push(`${b.label}: its choice no longer exists.`);
    if (c && (!b.option || !c.options.includes(b.option))) out.push(`${b.label}: pick which option of ${c.id} leads into it.`);
    if (b.beatIds.length === 0) out.push(`${b.label}: no beats.`);
    if (!beat(b.rejoinBeatId)) out.push(`${b.label}: rejoins a missing beat.`);
  }
  return out;
}

/* ---------------- Entry / exit guides on the plan ---------------- */

export interface Cubic {
  from: Vec2;
  c1: Vec2;
  c2: Vec2;
  to: Vec2;
}

/** Metres of straight lead-in before the entry and lead-out after the exit. */
export const EDGE_LEAD = 1.2;

const ahead = (p: Vec2, rot: number, d: number): Vec2 => ({ x: p.x + Math.cos(rot) * d, y: p.y + Math.sin(rot) * d });

/**
 * Dashed guides showing which way the player comes in and goes out:
 * a straight lead into the entry along its facing, then a curve to where the player starts;
 * a curve from where the player ends into the exit, then a straight lead out along its facing.
 * `start` / `end` are the player's first and last beat positions (no curve without a player).
 */
/**
 * Cross-scene continuity: when a scene's exit leads straight into the next scene ("NEXT SCENE"),
 * the next scene's entry must pick the player up in the same state, weapon and transition.
 */
export function edgeMismatches(prev: Scene, next: Scene): string[] {
  const exit = prev.game?.exit;
  const entry = next.game?.entry;
  if (!exit || !entry || exit.then !== NEXT_SCENE) return [];
  const out: string[] = [];
  if (exit.characterState !== entry.characterState) out.push(`State: exit ${exit.characterState}, entry ${entry.characterState}`);
  if (!!exit.weaponDrawn !== !!entry.weaponDrawn) out.push(`Weapon: ${exit.weaponDrawn ? 'drawn' : 'holstered'} at exit, ${entry.weaponDrawn ? 'drawn' : 'holstered'} at entry`);
  if (exit.transition.kind !== entry.transition.kind) out.push(`Transition: exit ${exit.transition.kind}, entry ${entry.transition.kind}`);
  return out;
}

export function edgeGuides(scene: Scene, start?: Vec2, end?: Vec2): { entry?: { lead: [Vec2, Vec2]; curve?: Cubic }; exit?: { lead: [Vec2, Vec2]; curve?: Cubic } } {
  const g = scene.game;
  if (!g) return {};
  const curve = (from: Vec2, fromRot: number | null, to: Vec2, toRot: number | null): Cubic | undefined => {
    const d = Math.hypot(to.x - from.x, to.y - from.y);
    if (d < 0.3) return undefined;
    const dir = Math.atan2(to.y - from.y, to.x - from.x);
    return { from, c1: ahead(from, fromRot ?? dir, d / 3), c2: ahead(to, (toRot ?? dir) + Math.PI, d / 3), to };
  };
  const { entry, exit } = g;
  return {
    entry: { lead: [ahead(entry.pos, entry.rot, -EDGE_LEAD), entry.pos], curve: start && curve(entry.pos, entry.rot, start, null) },
    exit: { lead: [exit.pos, ahead(exit.pos, exit.rot, EDGE_LEAD)], curve: end && curve(end, null, exit.pos, exit.rot) },
  };
}

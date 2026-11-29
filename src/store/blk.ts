import type { Project, QTE, Scene } from '../model/types';
import { cameraRot } from '../model/camera';

/** A load error with a message the user can act on. */
export class BlkError extends Error {}

const LIST_FIELDS = ['levels', 'beats', 'environment', 'actors', 'extras', 'props', 'cameras', 'lights', 'groups'] as const;

/**
 * Parse a `.blk` file. Checks the envelope (schema, version, required lists) and every object's id and the
 * fields the app reads without a fallback — so a broken file fails early with a message naming the object,
 * instead of crashing the plan later.
 */
export function parseScene(text: string): Scene {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new BlkError(`File is not valid JSON (${(e as Error).message}). It may be truncated or hand-edited — fix the syntax or open a backup.`);
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new BlkError('File does not contain a scene object. Open a .blk file saved by BLOCKOUT.');
  }
  const d = data as Record<string, unknown>;
  if (d.schema !== 'blockout.scene') {
    throw new BlkError(`Not a BLOCKOUT scene (schema is ${JSON.stringify(d.schema)}, expected "blockout.scene"). Open a .blk scene file, not a project file.`);
  }
  if (d.version !== 1) {
    throw new BlkError(`Scene version ${JSON.stringify(d.version)} is not supported (this app reads version 1). Update BLOCKOUT or re-save the scene.`);
  }
  for (const key of ['id', 'name'] as const) {
    if (typeof d[key] !== 'string') throw new BlkError(`Scene field "${key}" is missing or not text. Add it to the file, e.g. "${key}": "sc01".`);
  }
  for (const key of LIST_FIELDS) {
    if (!Array.isArray(d[key])) throw new BlkError(`Scene field "${key}" is missing or not a list. Add "${key}": [] to the file.`);
  }
  checkItems(d);
  checkOwnDefs(d);
  return upgrade(data as Scene);
}

/** Older files: a QTE named its button ("□ / X"); it now has only an input type, the old text becomes its action name. */
function upgrade(scene: Scene): Scene {
  const g = scene.game;
  if (!g?.qtes?.some((q) => 'button' in q.input)) return scene;
  const qtes = g.qtes.map((q) => {
    if (!('button' in q.input)) return q;
    const { button, ...input } = q.input as QTE['input'] & { button?: unknown };
    const old = typeof button === 'string' ? button.trim() : '';
    return { ...q, input: input.action || !old ? input : { ...input, action: old } };
  });
  return { ...scene, game: { ...g, qtes } };
}

/** The project's own sensors and rigs a scene carries (optics read them without a fallback). */
function checkOwnDefs(d: Record<string, unknown>) {
  const num = (x: unknown) => typeof x === 'number' && x > 0;
  const sensors = d.sensors as Array<{ id?: unknown; modes?: Array<{ widthMm?: unknown; heightMm?: unknown }> }> | undefined;
  if (sensors !== undefined && (!Array.isArray(sensors) || sensors.some((x) => typeof x?.id !== 'string' || !Array.isArray(x.modes) || x.modes.length === 0 || x.modes.some((m) => !num(m?.widthMm) || !num(m?.heightMm))))) {
    throw new BlkError('Scene field "sensors" must list sensors with an "id" and "modes" with "widthMm" and "heightMm" above 0. Fix the entry or remove "sensors" to fall back to the shipped ones.');
  }
  const rigs = d.rigs as Array<{ id?: unknown; heightMin?: unknown; heightMax?: unknown }> | undefined;
  if (rigs !== undefined && (!Array.isArray(rigs) || rigs.some((r) => typeof r?.id !== 'string' || typeof r.heightMin !== 'number' || typeof r.heightMax !== 'number'))) {
    throw new BlkError('Scene field "rigs" must list rigs with an "id", "heightMin" and "heightMax" in metres. Fix the entry or remove "rigs".');
  }
}

/* Field checks per object: the fields the plan, shot list and exports read without a fallback. */
type FieldType = 'string' | 'number' | 'array' | 'object' | 'boolean';
type Check = [path: string, type: FieldType];
const TRANSFORM: Check[] = [
  ['transform.pos.x', 'number'],
  ['transform.pos.y', 'number'],
  ['transform.rot', 'number'],
  ['transform.levelId', 'string'],
];
const ITEMS: Record<(typeof LIST_FIELDS)[number], { label: string; checks: Check[] }> = {
  levels: { label: 'Level', checks: [['name', 'string'], ['elevation', 'number']] },
  beats: { label: 'Beat', checks: [['index', 'number'], ['label', 'string']] },
  environment: { label: 'Environment object', checks: [['kind', 'string'], ['levelId', 'string']] },
  actors: { label: 'Actor', checks: [['name', 'string'], ...TRANSFORM] },
  extras: { label: 'Extra', checks: [['kind', 'string'], ['levelId', 'string']] },
  props: { label: 'Prop', checks: [['name', 'string'], ['hero', 'boolean']] },
  cameras: {
    label: 'Camera',
    checks: [...TRANSFORM, ['height', 'number'], ['target.kind', 'string'], ['sensorId', 'string'], ['sensorModeId', 'string'], ['lens.focal', 'number'], ['lens.squeeze', 'number'], ['tStop', 'number'], ['rig', 'object']],
  },
  lights: { label: 'Light', checks: [['kind', 'string'], ...TRANSFORM] },
  groups: { label: 'Coverage group', checks: [['name', 'string'], ['members', 'array'], ['beatIds', 'array']] },
};
const OPENING: Check[] = [['wallId', 'string'], ['segment', 'number'], ['offset', 'number'], ['width', 'number']];
const ENV_KINDS: Record<string, Check[]> = {
  wall: [['points', 'array'], ['thickness', 'number'], ['height', 'number']],
  door: OPENING,
  window: OPENING,
  gate: OPENING,
  stairs: [...TRANSFORM, ['width', 'number'], ['length', 'number'], ['steps', 'number'], ['toLevelId', 'string']],
  ramp: [...TRANSFORM, ['width', 'number'], ['length', 'number'], ['toLevelId', 'string']],
  ladder: [...TRANSFORM, ['toLevelId', 'string']],
  object: [...TRANSFORM, ['size.w', 'number'], ['size.d', 'number'], ['size.h', 'number']],
  zone: [['zoneType', 'string'], ['polygon', 'array']],
  contour: [['points', 'array'], ['elevation', 'number']],
  levelEdge: [['points', 'array']],
};

function typeOf(v: unknown): FieldType | 'other' {
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isFinite(v) ? 'number' : 'other';
  if (typeof v === 'string' || typeof v === 'boolean') return typeof v as FieldType;
  return typeof v === 'object' && v !== null ? 'object' : 'other';
}

const at = (o: unknown, path: string) => path.split('.').reduce<unknown>((v, k) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[k] : undefined), o);

/** Every object has a unique text id and the fields it needs; the message names the object and the field. */
function checkItems(d: Record<string, unknown>) {
  const seen = new Set<string>();
  for (const key of LIST_FIELDS) {
    const { label, checks } = ITEMS[key];
    (d[key] as unknown[]).forEach((item, i) => {
      const id = at(item, 'id');
      if (typeof id !== 'string' || id === '') throw new BlkError(`${label} number ${i + 1} in "${key}" has no "id". Give it a unique text id, e.g. "id": "${key.charAt(0)}${i + 1}".`);
      if (seen.has(id)) throw new BlkError(`Id "${id}" is used twice (second time by a ${label.toLowerCase()} in "${key}"). Every object needs its own id — rename one of them.`);
      seen.add(id);
      let all = checks;
      if (key === 'environment') {
        const kind = at(item, 'kind');
        const extra = typeof kind === 'string' ? ENV_KINDS[kind] : undefined;
        if (!extra) throw new BlkError(`Environment object ${id}: unknown kind ${JSON.stringify(kind)}. Use one of: ${Object.keys(ENV_KINDS).join(', ')}.`);
        all = [...checks, ...extra];
      }
      for (const [path, type] of all) {
        if (typeOf(at(item, path)) !== type) {
          throw new BlkError(`${label} ${id}: field "${path}" is missing or not ${type === 'array' ? 'a list' : type === 'object' ? 'an object' : `a ${type}`}. Fix it in the file or re-save the scene from BLOCKOUT.`);
        }
      }
    });
  }
}

/**
 * Stable, pretty JSON so scenes diff well in git and Perforce.
 * An aimed camera's stored facing is refreshed, so tools reading the file (UE, scripts) get where it really looks.
 */
export function serializeScene(scene: Scene): string {
  const cameras = scene.cameras.map((c) => {
    const rot = cameraRot(scene, c);
    // Unchanged within 0.0001 rad keeps the stored value; a refreshed one is rounded so it diffs cleanly.
    if (Math.abs(rot - c.transform.rot) < 1e-4) return c;
    return { ...c, transform: { ...c.transform, rot: Math.round(rot * 1e4) / 1e4 } };
  });
  return JSON.stringify({ ...scene, cameras }, null, 2) + '\n';
}

/**
 * Parse `project.json`. Like scenes, only the envelope and the fields the app relies on are checked;
 * missing optional lists fall back to empty so an older or hand-made project still opens.
 */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new BlkError(`project.json is not valid JSON (${(e as Error).message}). Fix the syntax or restore it from git/Perforce.`);
  }
  const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  if (d.schema !== 'blockout.project') {
    throw new BlkError(`project.json is not a BLOCKOUT project (schema is ${JSON.stringify(d.schema)}, expected "blockout.project").`);
  }
  if (d.version !== 1) {
    throw new BlkError(`Project version ${JSON.stringify(d.version)} is not supported (this app reads version 1). Update BLOCKOUT.`);
  }
  for (const key of ['id', 'name', 'namingTemplate'] as const) {
    if (typeof d[key] !== 'string') throw new BlkError(`project.json field "${key}" is missing or not text. Add it, e.g. "${key}": "…".`);
  }
  if (!Array.isArray(d.hierarchy) || d.hierarchy.some((l) => typeof (l as { key?: unknown }).key !== 'string')) {
    throw new BlkError('project.json field "hierarchy" must be a list of levels with a text "key", e.g. [{ "key": "scene", "label": "Scene" }].');
  }
  if (!Array.isArray(d.quickLenses) || d.quickLenses.length !== 8 || d.quickLenses.some((f) => typeof f !== 'number' || f <= 0)) {
    throw new BlkError('project.json field "quickLenses" must be 8 focal lengths in mm, e.g. [18, 24, 32, 40, 50, 65, 85, 100].');
  }
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const backdrops = d.backdrops as Array<Record<string, unknown>> | undefined;
  if (
    backdrops !== undefined &&
    (!Array.isArray(backdrops) ||
      backdrops.some(
        (b) =>
          typeof b?.id !== 'string' ||
          typeof b.name !== 'string' ||
          // Only a file inside the project's backdrops/ folder: a project from elsewhere must not point outside it.
          typeof b.file !== 'string' ||
          !/^backdrops\/[^/\\]+$/.test(b.file) ||
          b.file.includes('..') ||
          ![b.widthPx, b.heightPx, b.metresPerPx].every((v) => num(v) && (v as number) > 0) ||
          ![b.x, b.y, b.rot].every(num),
      ))
  ) {
    throw new BlkError('project.json field "backdrops" must list images with an "id", a "name", a "file" inside backdrops/, sizes and a scale above 0, and a position. Fix the entry or remove "backdrops".');
  }
  const project = data as Project;
  // JSON has no Infinity: the last shot size ("EWS", no upper bound) is written as null.
  for (const z of project.vocab?.shotSizes ?? []) if (z.maxFrameWidth === null) z.maxFrameWidth = Number.POSITIVE_INFINITY;
  return project;
}

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2) + '\n';
}

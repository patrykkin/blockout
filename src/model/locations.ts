/**
 * Location presets: a starting set (levels, walls, furniture, lights) for a new scene.
 * Built-in ones are generated here; any scene saved as a preset works the same way.
 */
import type { EnvObject, Id, Light, Opening, PlacedObject, Scene, Vec2, Wall } from './types';
import { LOCATION_PRESETS } from './defaults';

export type LocationPresetId = (typeof LOCATION_PRESETS)[number]['id'];

const L0 = 'l0';

function room(id: Id, w: number, d: number, x = 0, y = 0, type: Wall['type'] = 'full', levelId = L0): Wall {
  const points: Vec2[] = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + d },
    { x, y: y + d },
    { x, y },
  ];
  return { kind: 'wall', id, levelId, points, thickness: 0.15, height: 2.7, type };
}

function opening(kind: Opening['kind'], id: Id, wallId: Id, segment: number, offset: number, width: number, levelId = L0): Opening {
  const o: Opening = { kind, id, levelId, wallId, segment, offset, width };
  if (kind === 'door') Object.assign(o, { hinge: 'left', swing: 'in', state: 'closed' });
  if (kind === 'window') o.sillHeight = 0.9;
  return o;
}

function obj(id: Id, libraryId: string, x: number, y: number, w: number, d: number, h: number, rot = 0, levelId = L0): PlacedObject {
  return { kind: 'object', id, levelId, libraryId, transform: { pos: { x, y }, rot, levelId }, size: { w, d, h } };
}

function light(id: Id, kind: Light['kind'], label: string, x: number, y: number, colorTempK: number, rot = 0, levelId = L0): Light {
  return { id, kind, label, transform: { pos: { x, y }, rot, levelId }, colorTempK };
}

interface Preset {
  levels?: Scene['levels'];
  environment: EnvObject[];
  lights: Light[];
}

function build(id: LocationPresetId): Preset {
  switch (id) {
    case 'kitchen-night':
      return {
        environment: [
          room('w1', 5, 4),
          opening('door', 'd1', 'w1', 3, 0.5, 0.9),
          opening('window', 'win1', 'w1', 1, 1.4, 1.2),
          obj('o1', 'counter', 2.5, 0.35, 3, 0.6, 0.9),
          obj('o2', 'table', 2.5, 2.4, 1.4, 0.9, 0.75),
        ],
        lights: [light('lt1', 'practical', 'Lamp over table', 2.5, 2.4, 2700), light('lt2', 'window', 'Streetlight outside window', 5.6, 2, 2000, Math.PI)],
      };
    case 'living-room':
      return {
        environment: [
          room('w1', 6, 5),
          opening('door', 'd1', 'w1', 3, 0.6, 0.9),
          opening('window', 'win1', 'w1', 0, 1.5, 1.4),
          opening('window', 'win2', 'w1', 0, 3.6, 1.4),
          obj('o1', 'sofa', 3, 4.3, 2.2, 0.9, 0.8),
          obj('o2', 'table', 3, 3.1, 1.1, 0.6, 0.45),
          obj('o3', 'armchair', 1.2, 2.6, 0.9, 0.9, 0.8, Math.PI / 2),
        ],
        lights: [light('lt1', 'practical', 'Floor lamp', 5.3, 4.4, 2700), light('lt2', 'window', 'Window', 3, -0.6, 5600, Math.PI / 2)],
      };
    case 'office':
      return {
        environment: [
          room('w1', 8, 6),
          opening('door', 'd1', 'w1', 3, 0.6, 0.9),
          opening('window', 'win1', 'w1', 1, 1, 1.6),
          opening('window', 'win2', 'w1', 1, 3.4, 1.6),
          obj('o1', 'desk', 2.2, 1.6, 1.6, 0.8, 0.75),
          obj('o2', 'desk', 5.6, 1.6, 1.6, 0.8, 0.75),
          obj('o3', 'desk', 2.2, 4.2, 1.6, 0.8, 0.75),
          obj('o4', 'desk', 5.6, 4.2, 1.6, 0.8, 0.75),
        ],
        lights: [light('lt1', 'led', 'Ceiling fluorescents', 4, 3, 4300), light('lt2', 'window', 'Windows', 8.6, 3, 5600, Math.PI)],
      };
    case 'corridor':
      return {
        environment: [
          room('w1', 12, 2),
          opening('door', 'd1', 'w1', 0, 2, 0.9),
          opening('door', 'd2', 'w1', 0, 7, 0.9),
          opening('door', 'd3', 'w1', 2, 4.5, 0.9),
          opening('door', 'd4', 'w1', 1, 0.55, 0.9),
        ],
        lights: [light('lt1', 'led', 'Ceiling light', 3, 1, 4000), light('lt2', 'led', 'Ceiling light', 9, 1, 4000)],
      };
    case 'stairwell':
      return {
        levels: [
          { id: 'l0', name: 'Ground floor', elevation: 0 },
          { id: 'l1', name: 'First floor', elevation: 3 },
        ],
        environment: [
          room('w1', 3, 6),
          opening('door', 'd1', 'w1', 3, 0.4, 0.9),
          room('w2', 3, 6, 0, 0, 'full', 'l1'),
          opening('door', 'd2', 'w2', 3, 0.4, 0.9, 'l1'),
          { kind: 'stairs', id: 's1', levelId: L0, transform: { pos: { x: 1.5, y: 3.5 }, rot: -Math.PI / 2, levelId: L0 }, width: 1.2, length: 4.2, steps: 18, toLevelId: 'l1' },
        ],
        lights: [light('lt1', 'practical', 'Wall sconce', 2.9, 1, 3000)],
      };
    case 'warehouse': {
      const columns: EnvObject[] = [];
      for (let x = 6; x < 30; x += 6) for (let y = 6; y < 20; y += 6) columns.push(obj(`c${x}-${y}`, 'column', x, y, 0.5, 0.5, 8));
      return {
        environment: [
          { ...room('w1', 30, 20), height: 9 },
          opening('gate', 'g1', 'w1', 0, 4, 5),
          opening('door', 'd1', 'w1', 2, 3, 1),
          ...columns,
          obj('o1', 'crate-high', 22, 4, 2.4, 1.2, 2),
          obj('o2', 'crate-low', 10, 15, 1.2, 1.2, 0.8),
        ],
        lights: [light('lt1', 'led', 'Hall lights', 15, 10, 4000), light('lt2', 'sun', 'Sun through gate', 6.5, -3, 5600, Math.PI / 2)],
      };
    }
    case 'car-interior':
      return {
        environment: [
          { ...room('w1', 4.4, 1.8, 0, 0, 'glass'), thickness: 0.06, height: 1.45 },
          obj('o1', 'seat', 2.4, 0.5, 0.55, 0.55, 1.2),
          obj('o2', 'seat', 2.4, 1.3, 0.55, 0.55, 1.2),
          obj('o3', 'seat-bench', 1.2, 0.9, 0.6, 1.4, 1.1),
          obj('o4', 'dashboard', 3.4, 0.9, 0.5, 1.6, 0.9),
        ],
        lights: [light('lt1', 'practical', 'Dashboard', 3.3, 0.9, 6500, Math.PI)],
      };
    case 'bar':
      return {
        environment: [
          room('w1', 10, 7),
          opening('door', 'd1', 'w1', 2, 1, 1),
          opening('window', 'win1', 'w1', 2, 4, 2.5),
          obj('o1', 'bar-counter', 5, 1.4, 6, 0.7, 1.1),
          obj('o2', 'table', 2, 4.5, 0.8, 0.8, 0.75),
          obj('o3', 'table', 5, 4.5, 0.8, 0.8, 0.75),
          obj('o4', 'table', 8, 4.5, 0.8, 0.8, 0.75),
        ],
        lights: [light('lt1', 'practical', 'Lamps over bar', 5, 1.4, 2400), light('lt2', 'window', 'Neon outside window', 5, 7.6, 3200, -Math.PI / 2)],
      };
    case 'street-night':
      return {
        environment: [
          { kind: 'contour', id: 'k1', levelId: L0, points: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }], elevation: 0.15, label: 'Sidewalk' },
          { kind: 'contour', id: 'k2', levelId: L0, points: [{ x: 0, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 13 }, { x: 0, y: 13 }, { x: 0, y: 10 }], elevation: 0.15, label: 'Sidewalk' },
          obj('o1', 'car', 12, 4.2, 4.4, 1.8, 1.45),
        ],
        lights: [light('lt1', 'practical', 'Sodium streetlight', 6, 2.6, 2000), light('lt2', 'practical', 'Sodium streetlight', 22, 10.4, 2000)],
      };
    case 'exterior':
      return { environment: [], lights: [light('lt1', 'sun', 'Sun', 0, 0, 5600, Math.PI / 4)] };
  }
}

/** A built-in preset as a scene, so built-in and user presets go through the same `sceneFromPreset`. */
export function presetScene(id: LocationPresetId): Scene {
  const p = build(id);
  return {
    schema: 'blockout.scene',
    version: 1,
    id: `preset-${id}`,
    name: LOCATION_PRESETS.find((x) => x.id === id)!.label,
    path: {},
    locationPresetId: id,
    levels: p.levels ?? [{ id: L0, name: 'Ground floor', elevation: 0 }],
    beats: [],
    environment: p.environment,
    actors: [],
    extras: [],
    props: [],
    cameras: [],
    lights: p.lights,
    groups: [],
  };
}

/** New scene on a preset's location: its levels, structure and lights; no people, cameras or beats from it. */
export function sceneFromPreset(preset: Scene, id: Id, name: string, path: Scene['path']): Scene {
  const scene: Scene = {
    schema: 'blockout.scene',
    version: 1,
    id,
    name,
    path,
    levels: preset.levels,
    beats: [{ id: 'b1', index: 1, label: 'Beat 1' }],
    environment: preset.environment,
    actors: [],
    extras: [],
    props: [],
    cameras: [],
    lights: preset.lights,
    groups: [],
  };
  if (preset.locationPresetId) scene.locationPresetId = preset.locationPresetId;
  return scene;
}

/** Strip a scene down to a reusable location (what "save as preset" writes). */
export function sceneAsPreset(scene: Scene, id: Id, name: string): Scene {
  return { ...sceneFromPreset(scene, id, name, {}), beats: [] };
}

/**
 * Shipped defaults. Everything here is editable per project — treat as starting values.
 * Sensor dimensions: verify against the manufacturer's current spec sheet before relying on them.
 */
import type { HierarchyLevel, LensSet, ProjectType, RigDef, SensorDef, Vocabularies } from './types';
import { DEFAULT_SHOT_SIZES } from './optics';

export const SENSORS: SensorDef[] = [
  {
    id: 'alexa35',
    label: 'ARRI ALEXA 35',
    modes: [
      { id: 'og32', label: '4.6K 3:2 Open Gate', widthMm: 27.99, heightMm: 19.22 },
      { id: '46k169', label: '4.6K 16:9', widthMm: 27.99, heightMm: 15.75 },
      { id: '4k169', label: '4K 16:9', widthMm: 24.88, heightMm: 14.0 },
      { id: '33k65', label: '3.3K 6:5 (anamorphic)', widthMm: 20.22, heightMm: 16.85 },
    ],
  },
  {
    id: 'alexaMiniLF',
    label: 'ARRI ALEXA Mini LF',
    modes: [
      { id: 'og', label: '4.5K LF Open Gate', widthMm: 36.7, heightMm: 25.54 },
      { id: 'lf239', label: '4.5K LF 2.39:1', widthMm: 36.7, heightMm: 15.31 },
      { id: 'lfuhd', label: '3.8K LF 16:9 UHD', widthMm: 31.68, heightMm: 17.82 },
    ],
  },
  {
    id: 'raptorVV',
    label: 'RED V-RAPTOR 8K VV',
    modes: [
      { id: '8k17x9', label: '8K 17:9', widthMm: 40.96, heightMm: 21.6 },
      { id: '8k24', label: '8K 2.4:1', widthMm: 40.96, heightMm: 17.28 },
      { id: '6k17x9', label: '6K 17:9 (S35)', widthMm: 30.72, heightMm: 16.2 },
    ],
  },
  {
    id: 'ueCine',
    label: 'Unreal CineCamera',
    // UE CineCameraSettings filmback presets (BaseEngine.ini, UE5), same names as the editor's Filmback dropdown.
    // Ids 'default' and 's35' predate this list and stay for older files. Checked against a BaseEngine.ini dump.
    modes: [
      { id: 'default', label: '16:9 Digital Film', widthMm: 23.76, heightMm: 13.365 },
      { id: 'ue169film', label: '16:9 Film', widthMm: 24, heightMm: 13.5 },
      { id: 'ue169dslr', label: '16:9 DSLR', widthMm: 36, heightMm: 20.25 },
      { id: 'ueS8', label: 'Super 8mm', widthMm: 5.79, heightMm: 4.01 },
      { id: 'ueS16', label: 'Super 16mm', widthMm: 12.52, heightMm: 7.58 },
      { id: 's35', label: 'Super 35mm', widthMm: 24.89, heightMm: 18.66 },
      { id: 'ue35academy', label: '35mm Academy', widthMm: 21.946, heightMm: 16.002 },
      { id: 'ue35full', label: '35mm Full Aperture', widthMm: 24.892, heightMm: 18.9121 },
      { id: 'ue35vista', label: '35mm VistaVision', widthMm: 37.719, heightMm: 25.146 },
      { id: 'ueImax70', label: 'IMAX 70mm', widthMm: 70.41, heightMm: 56.63 },
      { id: 'ueApsc', label: 'APS-C (Canon)', widthMm: 22.2, heightMm: 14.8 },
      { id: 'ueFullFrame', label: 'Full Frame DSLR', widthMm: 36, heightMm: 24 },
      { id: 'ueMft', label: 'Micro Four Thirds', widthMm: 17.3, heightMm: 13 },
    ],
  },
];

/** Delivery aspect ratios (width / height) offered for a scene. */
export const ASPECTS: Array<[number, string]> = [
  [2.39, '2.39:1 Scope'],
  [2.2, '2.20:1 70 mm'],
  [2, '2:1 Univisium'],
  [1.9, '1.90:1 DCI full / IMAX digital'],
  [1.85, '1.85:1 Flat'],
  [16 / 9, '16:9 (1.78:1) TV'],
  [1.66, '1.66:1'],
  [4 / 3, '4:3 (1.33:1)'],
  [1, '1:1 Square'],
  [4 / 5, '4:5 Social'],
  [9 / 16, '9:16 Vertical'],
];

export const QUICK_LENSES = [18, 24, 32, 40, 50, 65, 85, 100];

/** Coverage group colours (`CoverageGroup.color` holds the id; the colour is the `--grp-<id>` token). Kept clear of the role colours. */
export const GROUP_COLORS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'moss', label: 'Moss' },
  { id: 'rose', label: 'Rose' },
  { id: 'sky', label: 'Sky' },
  { id: 'sand', label: 'Sand' },
  { id: 'slate', label: 'Slate' },
];

export const LENS_SETS: LensSet[] = [
  { id: 'default-primes', label: 'Primes (default)', focals: [14, 18, 21, 24, 28, 32, 35, 40, 50, 65, 75, 85, 100, 135, 150, 200], squeeze: 1, minTStop: 1.5 },
  { id: 'anamorphic-2x', label: 'Anamorphic 2×', focals: [32, 40, 50, 75, 100, 135], squeeze: 2, minTStop: 2.3 },
];

export const RIGS: RigDef[] = [
  { id: 'sticks', label: 'Sticks', heightMin: 0.6, heightMax: 2.0, crew: 1, setupMinutes: 5, attachTo: 'ground' },
  { id: 'hihat', label: 'Hi-hat / low mode', heightMin: 0.1, heightMax: 0.4, crew: 1, setupMinutes: 5, attachTo: 'ground' },
  { id: 'slider', label: 'Slider', heightMin: 0.3, heightMax: 1.8, trackLength: 1.2, crew: 1, setupMinutes: 10, attachTo: 'track' },
  { id: 'dolly', label: 'Dolly + track', heightMin: 0.5, heightMax: 2.2, trackLength: 6, crew: 2, setupMinutes: 25, attachTo: 'track' },
  { id: 'doorway', label: 'Doorway dolly', heightMin: 0.5, heightMax: 1.9, crew: 2, setupMinutes: 10, attachTo: 'ground' },
  { id: 'handheld', label: 'Handheld', heightMin: 0.4, heightMax: 1.9, crew: 1, setupMinutes: 2, attachTo: 'ground' },
  { id: 'easyrig', label: 'Easyrig', heightMin: 0.6, heightMax: 1.8, crew: 1, setupMinutes: 5, attachTo: 'ground' },
  { id: 'steadicam', label: 'Steadicam', heightMin: 0.4, heightMax: 1.9, crew: 2, setupMinutes: 20, attachTo: 'ground' },
  { id: 'gimbal', label: 'Gimbal', heightMin: 0.2, heightMax: 2.0, crew: 1, setupMinutes: 10, attachTo: 'ground' },
  { id: 'jib', label: 'Jib', heightMin: 0.3, heightMax: 4.5, reach: 2.4, crew: 2, setupMinutes: 30, attachTo: 'ground' },
  { id: 'technocrane', label: 'Technocrane', heightMin: 0.3, heightMax: 9, reach: 9, reachMin: 3, crew: 4, setupMinutes: 90, attachTo: 'ground' },
  { id: 'carcrane', label: 'Car crane (Russian Arm)', heightMin: 0.3, heightMax: 4, reach: 4.5, crew: 4, setupMinutes: 90, attachTo: 'vehicle' },
  { id: 'carmount', label: 'Car mount', heightMin: 0.5, heightMax: 2, crew: 2, setupMinutes: 40, attachTo: 'vehicle' },
  { id: 'drone', label: 'Cinema drone', heightMin: 1, heightMax: 120, crew: 2, setupMinutes: 20, attachTo: 'air' },
  { id: 'fpv', label: 'FPV drone', heightMin: 0.3, heightMax: 60, crew: 2, setupMinutes: 15, attachTo: 'air' },
  { id: 'cablecam', label: 'Cable cam', heightMin: 2, heightMax: 40, crew: 3, setupMinutes: 180, attachTo: 'cable' },
  { id: 'overhead', label: 'Overhead / ceiling', heightMin: 2.5, heightMax: 8, crew: 2, setupMinutes: 45, attachTo: 'ceiling' },
  { id: 'moco', label: 'Motion control', heightMin: 0.2, heightMax: 3, trackLength: 6, crew: 3, setupMinutes: 120, attachTo: 'track' },
  { id: 'bodyrig', label: 'Body rig / snorricam', heightMin: 1, heightMax: 2, crew: 1, setupMinutes: 30, attachTo: 'actor' },
  { id: 'underwater', label: 'Underwater housing', heightMin: -5, heightMax: 1, crew: 2, setupMinutes: 40, attachTo: 'ground' },
  { id: 'vcam', label: 'Virtual camera (VCU operator)', heightMin: 0, heightMax: 3, crew: 1, setupMinutes: 5, attachTo: 'virtual' },
];

/** Common props: picking one fills name, category and plan footprint (metres). Categories match VOCAB.propCategories. */
export const PROP_LIBRARY: Array<{ id: string; label: string; category: string; size: { w: number; d: number } }> = [
  { id: 'pistol', label: 'Pistol', category: 'Weapon', size: { w: 0.2, d: 0.14 } },
  { id: 'rifle', label: 'Rifle', category: 'Weapon', size: { w: 0.95, d: 0.25 } },
  { id: 'knife', label: 'Knife', category: 'Weapon', size: { w: 0.25, d: 0.04 } },
  { id: 'phone', label: 'Phone', category: 'Electronics', size: { w: 0.15, d: 0.08 } },
  { id: 'laptop', label: 'Laptop', category: 'Electronics', size: { w: 0.33, d: 0.23 } },
  { id: 'mug', label: 'Mug', category: 'Tableware', size: { w: 0.09, d: 0.09 } },
  { id: 'glass', label: 'Glass', category: 'Tableware', size: { w: 0.08, d: 0.08 } },
  { id: 'bottle', label: 'Bottle', category: 'Tableware', size: { w: 0.08, d: 0.08 } },
  { id: 'plate', label: 'Plate', category: 'Tableware', size: { w: 0.27, d: 0.27 } },
  { id: 'letter', label: 'Letter', category: 'Documents', size: { w: 0.21, d: 0.3 } },
  { id: 'book', label: 'Book', category: 'Documents', size: { w: 0.16, d: 0.24 } },
  { id: 'briefcase', label: 'Briefcase', category: 'Other', size: { w: 0.45, d: 0.12 } },
  { id: 'bag', label: 'Bag', category: 'Other', size: { w: 0.4, d: 0.2 } },
  { id: 'bicycle', label: 'Bicycle', category: 'Vehicle', size: { w: 1.75, d: 0.6 } },
  { id: 'car', label: 'Car', category: 'Vehicle', size: { w: 4.5, d: 1.8 } },
];

export const VOCAB: Vocabularies = {
  shotTypes: ['SINGLE', 'OTS', '2-SHOT', '3-SHOT', '4-SHOT', 'MASTER', 'INSERT', 'POV', 'CUTAWAY'],
  shotSizes: DEFAULT_SHOT_SIZES,
  characterStates: ['IDLE', 'WALK', 'RUN', 'SPRINT', 'COMBAT', 'COVER', 'STEALTH', 'CLIMB', 'VEHICLE', 'SWIM'],
  exitOutcomes: ['IDLE', 'EXPLORATION', 'COMBAT', 'CHASE', 'NEXT SCENE'],
  propCategories: ['Weapon', 'Electronics', 'Tableware', 'Documents', 'Vehicle', 'Other'],
  extraBehaviors: ['standing', 'walking', 'running', 'fleeing', 'sitting', 'patrol'],
};

export const HIERARCHIES: Record<ProjectType, { levels: HierarchyLevel[]; template: string }> = {
  film: {
    levels: [
      { key: 'act', label: 'Act', prefix: 'A', pad: 2 },
      { key: 'seq', label: 'Sequence', prefix: 'SQ', pad: 3 },
      { key: 'scene', label: 'Scene', prefix: 'SC', pad: 3 },
      { key: 'setup', label: 'Setup' },
      { key: 'take', label: 'Take', prefix: 'T', pad: 2 },
    ],
    template: '{act}_{seq}_{scene}_{setup}',
  },
  tv: {
    levels: [
      { key: 'season', label: 'Season', prefix: 'S', pad: 2 },
      { key: 'episode', label: 'Episode', prefix: 'E', pad: 2 },
      { key: 'act', label: 'Act', prefix: 'A', pad: 1 },
      { key: 'scene', label: 'Scene', prefix: 'SC', pad: 3 },
      { key: 'setup', label: 'Setup' },
    ],
    template: '{season}{episode}_{scene}_{setup}',
  },
  commercial: {
    levels: [
      { key: 'spot', label: 'Spot / version' },
      { key: 'scene', label: 'Scene', prefix: 'SC', pad: 2 },
      { key: 'setup', label: 'Setup' },
    ],
    template: '{spot}_{scene}_{setup}',
  },
  game: {
    levels: [
      { key: 'act', label: 'Act / Chapter', prefix: 'A', pad: 2 },
      { key: 'level', label: 'Level', prefix: 'L', pad: 2 },
      { key: 'sublevel', label: 'Sub-level', prefix: 'SL', pad: 2 },
      { key: 'quest', label: 'Quest', prefix: 'Q', pad: 2 },
      { key: 'cin', label: 'Cinematic', prefix: 'CIN', pad: 3 },
      { key: 'shot', label: 'Shot', prefix: 'SH', pad: 3 },
    ],
    template: '{act}_{level}_{sublevel}_{quest}_{cin}_{shot}',
  },
};

export const LOCATION_PRESETS = [
  { id: 'kitchen-night', label: 'Kitchen, night' },
  { id: 'living-room', label: 'Living room' },
  { id: 'office', label: 'Office' },
  { id: 'corridor', label: 'Corridor' },
  { id: 'stairwell', label: 'Stairwell' },
  { id: 'warehouse', label: 'Warehouse' },
  { id: 'car-interior', label: 'Car interior' },
  { id: 'bar', label: 'Bar' },
  { id: 'street-night', label: 'Street, night' },
  { id: 'exterior', label: 'Exterior / open ground' },
] as const;

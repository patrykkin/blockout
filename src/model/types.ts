/**
 * BLOCKOUT data model — the single source of truth.
 *
 * Units: metres for distance, radians for angles in data (degrees only in UI),
 * millimetres for sensor and focal length, seconds for time.
 * Coordinates: plan space, x to the right, y down (screen-like), z = elevation from Level.
 *
 * Shot list, coverage matrix, exports and (later) the 3D view are all DERIVED from this.
 * Never store derived values (FOV, shot size, setup labels) — compute them.
 */

export type Id = string;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Transform {
  pos: Vec2;
  /** Rotation in radians, 0 = facing +x, clockwise positive (y down). */
  rot: number;
  levelId: Id;
}

/* ------------------------------------------------------------------ */
/* Project & hierarchy                                                 */
/* ------------------------------------------------------------------ */

export type ProjectType = 'film' | 'tv' | 'commercial' | 'game';

/** One level of the project tree, e.g. Act, Level, Sub-level, Quest. Fully editable per project. */
export interface HierarchyLevel {
  key: string; // used in naming templates: {act}, {level}, {quest}
  label: string; // shown in UI, e.g. "Act", "Level"
  pad?: number; // zero padding for numeric values in names
  prefix?: string; // e.g. "A" -> A02
}

export interface CustomFieldDef {
  id: Id;
  label: string;
  appliesTo: Array<'scene' | 'camera' | 'actor' | 'prop' | 'extra'>;
  type: 'text' | 'number' | 'boolean' | 'enum';
  options?: string[];
}

export type CustomValues = Record<Id, string | number | boolean>;

/** Editable vocabularies — the app ships defaults but never locks the dictionary. */
export interface Vocabularies {
  shotTypes: string[];
  shotSizes: ShotSizeDef[];
  characterStates: string[];
  exitOutcomes: string[];
  propCategories: string[];
  extraBehaviors: string[];
}

export interface ShotSizeDef {
  code: string; // ECU, CU, MCU...
  /** Upper bound of horizontal frame width at subject, metres. */
  maxFrameWidth: number;
}

export interface Project {
  schema: 'blockout.project';
  version: 1;
  id: Id;
  name: string;
  type: ProjectType;
  hierarchy: HierarchyLevel[];
  /** e.g. "{act}_{level}_{sublevel}_{quest}_{cin}_{shot}" */
  namingTemplate: string;
  sensors: SensorDef[];
  lensSets: LensSet[];
  /** 8 focal lengths bound to keys 1–8. */
  quickLenses: number[];
  rigs: RigDef[];
  vocab: Vocabularies;
  customFields: CustomFieldDef[];
  /** Layers switched on for this project, e.g. the game layer. */
  layers: { game: boolean; lighting: boolean; extras: boolean };
  /** Unused (shortcuts are per machine now); kept so older files still type-check. */
  shortcuts?: Record<string, string>;
  /** How a new QTE / Choice starts in this project (Options). Missing = built-in defaults. */
  momentDefaults?: MomentDefaults;
  /** Images to trace over (an architect's floor plan), set up once and picked per level in scenes. */
  backdrops?: Backdrop[];
}

/** An image under the plan. It is placed by its top-left corner; `rot` turns it around that corner. */
export interface Backdrop {
  id: Id;
  name: string;
  /** Path in the project folder, e.g. "backdrops/kitchen.png". The scene file never holds the image. */
  file: string;
  widthPx: number;
  heightPx: number;
  /** Scale: metres on the plan per image pixel (set by calibrating two points). */
  metresPerPx: number;
  /** Plan position of the image's top-left corner, metres. */
  x: number;
  y: number;
  rot: number; // radians
}

/** Starting values for a new QTE / Choice. */
export interface MomentDefaults {
  qte?: { mode?: QTE['input']['mode']; windowSeconds?: number; timeScale?: number };
  choice?: { windowSeconds?: number; timeScale?: number };
}

/* ------------------------------------------------------------------ */
/* Optics                                                              */
/* ------------------------------------------------------------------ */

export interface SensorMode {
  id: Id;
  label: string; // "4.6K 3:2 Open Gate"
  widthMm: number;
  heightMm: number;
}

export interface SensorDef {
  id: Id;
  label: string; // "ARRI ALEXA 35"
  modes: SensorMode[];
}

export interface LensSet {
  id: Id;
  label: string; // "Cooke S4/i"
  focals: number[]; // mm
  squeeze: number; // 1 for spherical, 1.3 / 1.5 / 1.8 / 2 for anamorphic
  minTStop?: number;
}

export type Lens =
  | { kind: 'prime'; focal: number; setId?: Id; squeeze: number }
  | { kind: 'zoom'; min: number; max: number; focal: number; squeeze: number };

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export interface Level {
  id: Id;
  name: string; // "Hall", "Mezzanine"
  elevation: number; // metres
  /** The project backdrop drawn under this level, and how see-through (0–1). */
  backdrop?: { id: Id; opacity: number };
}

export interface Beat {
  id: Id;
  index: number;
  label: string;
  start?: number; // seconds from scene start
  duration?: number;
}

export interface Scene {
  schema: 'blockout.scene';
  version: 1;
  id: Id;
  name: string; // "SC 14 — Kitchen, night"
  path: Record<string, string | number>;
  locationPresetId?: Id;
  /** Delivery aspect ratio (width / height, e.g. 2.39). Frames are cropped from the sensor to it; unset = full sensor. */
  aspect?: number;
  /** A camera whose setup is shot first: Best order starts there. Unset (or a deleted camera) = the master first. */
  firstSetup?: Id;
  levels: Level[];
  beats: Beat[];
  environment: EnvObject[];
  actors: Actor[];
  extras: ExtraGroup[];
  props: Prop[];
  cameras: Camera[];
  lights: Light[];
  groups: CoverageGroup[];
  game?: GameLayer;
  /** Id of the scene this file is a variant of (its own file next to it); unset on the original. */
  variantOf?: Id;
  /** Variant label, e.g. "B · handheld"; the original reads "A" when unset. */
  variantLabel?: string;
  notes?: string;
  custom?: CustomValues;
  /** Custom shot-list columns (values live in `Camera.custom`). Moves to the project in phase 1 step 8. */
  customFields?: CustomFieldDef[];
  /** Copies of the project's own sensors / rigs that this scene's cameras use, so the file works on its own. */
  sensors?: SensorDef[];
  rigs?: RigDef[];
}

/* ---------------- Environment ---------------- */

interface EnvBase {
  id: Id;
  levelId: Id;
  locked?: boolean;
  label?: string;
}

export type WallType = 'full' | 'half' | 'glass';

export interface Wall extends EnvBase {
  kind: 'wall';
  points: Vec2[]; // polyline
  thickness: number;
  height: number;
  type: WallType;
}

export interface Opening extends EnvBase {
  kind: 'door' | 'window' | 'gate';
  wallId: Id;
  segment: number; // index of wall segment
  offset: number; // metres from segment start
  width: number;
  /** Doors: hinge side and swing direction. */
  hinge?: 'left' | 'right';
  swing?: 'in' | 'out';
  state?: 'open' | 'closed' | 'ajar';
  sillHeight?: number; // windows
}

export interface Stairs extends EnvBase {
  kind: 'stairs';
  transform: Transform;
  width: number;
  length: number;
  steps: number;
  toLevelId: Id;
  spiral?: { radius: number; turnDeg: number; clockwise: boolean };
}

export interface Ramp extends EnvBase {
  kind: 'ramp';
  transform: Transform;
  width: number;
  length: number;
  toLevelId: Id;
}

export interface Ladder extends EnvBase {
  kind: 'ladder';
  transform: Transform;
  toLevelId: Id;
}

export interface PlacedObject extends EnvBase {
  kind: 'object';
  /** Library item: table, sofa, crate-low, crate-high, column, car, tree... */
  libraryId: string;
  transform: Transform;
  size: { w: number; d: number; h: number };
  cover?: 'none' | 'low' | 'high';
}

export interface Zone extends EnvBase {
  kind: 'zone';
  zoneType: 'void' | 'water' | 'gameplay' | 'trigger' | 'noGo';
  polygon: Vec2[];
}

export interface Contour extends EnvBase {
  kind: 'contour';
  points: Vec2[];
  elevation: number;
}

/** Where this level's floor stops above a lower one (balcony, mezzanine, pit edge). Ticks hang toward the lower side:
 * right of the drawing direction, or left when `flip`. */
export interface LevelEdge extends EnvBase {
  kind: 'levelEdge';
  points: Vec2[];
  flip?: boolean;
}

/** A text note on the plan (for the crew: "hide the cable here"); in every beat, not in the shot list or exports. */
export interface Note extends EnvBase {
  kind: 'note';
  transform: Transform;
  text: string;
}

export type EnvObject = Wall | Opening | Stairs | Ramp | Ladder | PlacedObject | Zone | Contour | LevelEdge | Note;

/* ---------------- People ---------------- */

export interface PathKey {
  beatId: Id;
  pos: Vec2;
  rot?: number;
  speed?: number; // m/s
  /** Signed sagitta (m) of the segment arriving at this key from the previous key; + = bulges left of travel. Absent = straight. */
  bend?: number;
}

export interface Actor {
  id: Id;
  name: string;
  transform: Transform;
  eyeHeight?: number; // metres, default 1.6
  role: 'principal' | 'standIn';
  standInFor?: Id;
  isPlayer?: boolean; // game: the character the player controls
  path?: PathKey[];
  custom?: CustomValues;
}

export interface ExtraGroup {
  id: Id;
  label: string;
  kind: 'single' | 'area';
  transform?: Transform; // single extra
  area?: Vec2[]; // crowd polygon
  levelId: Id;
  count?: number;
  density?: number; // people per m²
  behavior: string; // from vocab.extraBehaviors
  flow?: number; // movement direction, radians
  path?: PathKey[];
  startBeatId?: Id;
  game?: { npcType?: 'crowd' | 'patrol' | 'spawn'; loop?: boolean };
}

export interface Prop {
  id: Id;
  name: string;
  hero: boolean;
  category?: string;
  transform?: Transform;
  attachedTo?: { actorId: Id; slot: 'handR' | 'handL' | 'belt' | 'pocket' | 'back' };
  /** Hand-overs: from this beat on held by someone else, or put down (null). Unset beats keep the holder before them. */
  holders?: Record<Id, { actorId: Id; slot: 'handR' | 'handL' | 'belt' | 'pocket' | 'back' } | null>;
  /** State per beat: e.g. { b1: "full", b4: "empty" }. */
  states?: Record<Id, string>;
  quantity?: number;
  /** Footprint on the plan, metres (unset = just the badge). */
  size?: { w: number; d: number };
  /** Set dressing pinned in place: selectable, not draggable. */
  locked?: boolean;
  game?: { interactable?: boolean; pickup?: boolean; triggerId?: Id };
  custom?: CustomValues;
}

/* ---------------- Cameras & rigs ---------------- */

export type CameraTarget =
  | { kind: 'none' }
  | { kind: 'actor'; id: Id }
  | { kind: 'group'; id: Id }
  | { kind: 'point'; p: Vec2 };

export interface RigDef {
  id: Id;
  label: string;
  heightMin: number;
  heightMax: number;
  reach?: number; // jib/crane arm, metres
  reachMin?: number; // telescopic minimum
  trackLength?: number; // dolly / slider / mo-co
  crew: number;
  setupMinutes: number;
  attachTo?: 'ground' | 'track' | 'vehicle' | 'actor' | 'cable' | 'air' | 'ceiling' | 'virtual';
}

export interface RigMount {
  rigId: Id;
  /** Rig placement on plan when it differs from the camera (crane base, track start). */
  base?: Transform;
  params?: Record<string, number | string>;
}

export interface CameraMove {
  type: string; // "static", "push-in", "track R", "boom up"...
  path?: PathKey[];
  speed?: number;
  /** Follow cameras: keep the offset in plan space (default) or in the subject's walking frame ("walk": a leading camera stays in front round corners). */
  frame?: 'walk';
}

export interface FocusMark {
  id: Id;
  beatId?: Id;
  pos: Vec2;
  distance: number; // metres from sensor plane, computed at creation
  note?: string;
}

export interface Camera {
  id: Id;
  transform: Transform;
  height: number; // lens height from level floor, metres
  tilt: number; // radians, negative = down
  roll: number;
  target: CameraTarget;
  sensorId: Id;
  sensorModeId: Id;
  lens: Lens;
  tStop: number;
  focusDistance?: number;
  focusMarks?: FocusMark[];
  rig: RigMount;
  move?: CameraMove;
  /** Rides with an actor (a body-mounted rig): `offset` in the actor's frame (x = where they face), `rot` = facing minus theirs. `transform` is kept where this puts it. */
  attach?: CameraAttach;
  groupId?: Id;
  /** Cameras with the same key roll together: one setup shot on A, B, C cam. Unset = a setup of its own. */
  setup?: Id;
  note?: string;
  custom?: CustomValues;
}

export interface CameraAttach {
  actorId: Id;
  offset: Vec2;
  rot: number;
}

export interface Light {
  id: Id;
  kind: 'practical' | 'window' | 'fresnel' | 'led' | 'sun' | 'custom';
  transform: Transform;
  label?: string;
  colorTempK?: number;
  intensity?: number;
  /** False = off as placed (until a cue switches it on). */
  on?: boolean;
  /** Where it stands / points per beat (like an actor's path). */
  path?: PathKey[];
  /** Changes from a beat on: switch, level, colour, and a note for the gaffer. */
  cues?: LightCue[];
}

/** A lighting change that holds from its beat until the next cue changes the same thing. */
export interface LightCue {
  beatId: Id;
  on?: boolean;
  intensity?: number;
  colorTempK?: number;
  /** "Lightning flash", "door opens — hall spill". */
  note?: string;
}

/** A pair with an axis or a group of 3+ with a circle; active in its beats. */
export interface CoverageGroup {
  id: Id;
  name: string;
  members: Id[];
  axis?: [Id, Id];
  beatIds: Id[];
  color?: string;
}

/* ---------------- Game layer ---------------- */

export interface Transition {
  kind: 'seamless' | 'cut' | 'fade' | 'matchCut';
  duration?: number;
  curve?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
  fadeColor?: 'black' | 'white';
}

export type TriggerStep =
  | { kind: 'volume'; zoneId: Id; actorId?: Id; once: boolean; showPrompt?: boolean }
  | {
      kind: 'input';
      button: string; // "✕ / A"
      mode: 'tap' | 'hold';
      holdSeconds?: number;
      onEarlyRelease?: 'cancel' | 'continue';
    }
  | { kind: 'lookAt'; targetId: Id; angleDeg: number; seconds: number }
  | { kind: 'script'; event: string };

export interface SceneEdge {
  pos: Vec2;
  rot: number;
  levelId: Id;
  characterState: string; // from vocab.characterStates: "BIEG", "WALKA"...
  weaponDrawn?: boolean;
  transition: Transition;
}

export interface QTE {
  id: Id;
  beatId: Id;
  at: number; // seconds
  /** Input type only; the game owns the button bindings. `action` names it for the designer ("Dodge"). */
  input: { mode: 'press' | 'mash' | 'hold' | 'direction'; action?: string };
  windowSeconds: number;
  timeScale: number; // 0.5 = slow motion
  success: { goToBeatId?: Id; note?: string };
  failure: { checkpoint?: string; transition?: Transition; note?: string };
  pos?: Vec2; // marker on the plan
}

export type GameExit = SceneEdge & { then: string; checkpoint?: string };

/** A player decision in dialogue: one of `options`, no failure. Options without a branch stay on the main line. */
export interface Choice {
  id: Id;
  beatId: Id;
  at: number; // seconds into the beat
  windowSeconds: number;
  timeScale: number; // 0.5 = slow motion while choosing
  options: string[]; // ["Lie", "Truth"]
  /** Taken when the window runs out (one of `options`). */
  defaultOption?: string;
  /** Where the options without a branch go; else the next beat. */
  goToBeatId?: Id;
  pos?: Vec2; // marker on the plan
}

export interface GameLayer {
  playerActorId?: Id;
  trigger: TriggerStep[]; // executed in order
  entry: SceneEdge;
  exit: GameExit;
  qtes: QTE[];
  choices?: Choice[];
  skippableFromBeatId?: Id;
  /**
   * A branch with its own `exit` ends the scene there (e.g. the QTE-fail path); without one it rejoins the main line
   * at `rejoinBeatId`, else at the next main beat. It starts at a QTE (`fromQteId`, taken on `outcome`: missing = failure)
   * or at one `option` of a Choice (`fromChoiceId`).
   */
  branches?: Array<{ id: Id; label: string; fromQteId?: Id; outcome?: 'success' | 'failure'; fromChoiceId?: Id; option?: string; beatIds: Id[]; rejoinBeatId?: Id; exit?: GameExit }>;
}

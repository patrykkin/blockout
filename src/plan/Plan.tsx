import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { camLetters } from '../model/setups';
import type { Camera, ExtraGroup, Id, PathKey, Scene, Transform, Vec2, Wall } from '../model/types';
import { DEG } from '../model/optics';
import { behindWedge, occluders, standingReach, sweptViews, visibleFrustum } from '../model/sight';
import { findTransform, idsInRect, newId, openingSpan, sceneBounds, type TransformPatch } from '../model/scene';
import { addActor, addCrowd, addExtra, crowdCount, removePathKey, setPathKey } from '../model/actors';
import { addCamera, aimCamera, aimPoint, cameraFov, cameraRot, frustum, shotInfo, syncAttached } from '../model/camera';
import { addContour, addFlight, addLevelEdge, addNote, addWall, isLine, constrainAngle, extendShape, insertShapePoint, openEndNear, removeShapePoint, resizeOpening, setShapePoint, slideOpening, snapPoint, translateShape } from '../model/walls';
import { groupActive, groupAxis, wrongSideCameras } from '../model/groups';
import { centroid } from '../model/coverage';
import { addProp, giveProp, holderAt, propTransform, stateAt } from '../model/props';
import { addLight, lightStateAt } from '../model/lights';
import { cameraDof, feetInches, focusDistanceOf, focusPullAt, markDistance, moveFocusMark, removeFocusMark } from '../model/focus';
import { useSceneStore } from '../store/sceneStore';
import { addBeat, deleteBeat, moveBeat, renameBeat, setBeatTiming } from '../model/beats';
import { triggerMarks } from '../model/triggers';
import { GAME_ENTRY, GAME_EXIT, qteLabel, addChoice, addQte, addZone, addZonePolygon, branchExitId, choiceLabel, edgeGuides, moveMoment, placeEdge, updateChoice, updateQte, type Cubic } from '../model/game';
import { actorPoseAt, beatIndex, bendPathAt, straightenPathAt, keyedBeats, momentSpot, moveManyInBeat, moversByBeat, ghostsAt, poseAt, setTransformInBeat, takeSamples, turnCameraInBeat } from '../model/playback';
import { isBool, useStoredState } from '../ui/storedState';
import { beatSpans, beatTimeAt, qteTimeScaleAt, setBeatDuration, setBeatStart, totalSeconds } from '../model/timeline';
import { SPEEDS, Timeline } from './Timeline';
import { VariantGhost } from './VariantGhost';
import { ViewMenu, type ViewItem } from './ViewMenu';
import { useProjectStore } from '../store/projectStore';
import { variantLabel, variantsOf } from '../model/variants';
import { blurOnEnter, decimalKeys, parseDecimal } from '../panels/fields';
import { fitBounds, pinchView, zoomAt, type ViewBox } from './view';
import { ICONS, type IconName } from '../ui/icons';
import { keyOf } from '../ui/commands';
import { SelectionBar } from './SelectionBar';
import { Dimensions } from './Dimensions';
import { BackdropFilters, BackdropImage, BackdropPick, CalibrationBar, CalibrationMarks } from './Backdrop';
import { calibrateBackdrop, rotateBackdrop, setLevelBackdrop, upsertBackdrop } from '../model/backdrop';
import { parseLength, pointAtDistance } from '../model/dimensions';
import { planPointer } from '../store/actions';
import { ContextMenu, type MenuTarget } from './ContextMenu';
import { TOOL_HINTS } from '../ui/hints';
import { arcPoint } from '../model/arc';
import { BendHandles, EnvMark, PathMark, VertexHandles, fmtElev, groupStyle, place } from './marks';

/** One pointer interaction. Edits are previewed while dragging and committed once on release = one undo step. */
type Gesture =
  | { kind: 'pan'; client: Vec2; vb: ViewBox; scale: number }
  | { kind: 'move'; id: Id; grab: Vec2; patch?: TransformPatch }
  | { kind: 'rotate'; id: Id; patch?: TransformPatch }
  | { kind: 'key'; actorId: Id; beatId: Id; grab: Vec2; pos?: Vec2 }
  | { kind: 'bend'; id: Id; beatId: Id; grab: Vec2; p?: Vec2 }
  | { kind: 'aim'; camId: Id; grab: Vec2; p?: Vec2 }
  | { kind: 'newCam'; id: Id; actorId: Id; levelId: Id; from: Vec2; to?: Vec2 }
  | { kind: 'translate'; id: Id; start: Vec2; d?: Vec2 }
  | { kind: 'vertex'; id: Id; index: number; pos?: Vec2 }
  | { kind: 'insert'; id: Id; segment: number; at: Vec2; pos?: Vec2 }
  | { kind: 'slide'; id: Id; p?: Vec2 }
  | { kind: 'oend'; id: Id; end: 0 | 1; p?: Vec2 }
  | { kind: 'mark'; camId: Id; markId: Id; grab: Vec2; p?: Vec2 }
  | { kind: 'qte'; id: Id; grab: Vec2; p?: Vec2 }
  // add: Shift held (adds to the selection); click: what a click without dragging selects (a frustum's camera, or nothing).
  | { kind: 'marquee'; from: Vec2; to?: Vec2; add: boolean; click: Id | null }
  | { kind: 'group'; ids: Id[]; hit: Id; start: Vec2; d?: Vec2 };

/** The quick bar closes after this long without being used. */
const BAR_IDLE_MS = 4000;
/** Widest the right-click menu gets (px); it opens left of the pointer near the right edge. */
const MENU_W = 360;
/** Gap between the pointer and the right-click menu, so the menu doesn't cover the object it is about. */
const MENU_GAP = 24;
/** Share of the plan's height under the beat bar and timeline: Zoom to fit keeps the scene above them. */
const DOCK_SHARE = 0.25;
/** A prop let go this close to an actor's centre is handed to them. */
const DROP_ON_ACTOR = 0.45;
/** Drag shorter than this from an actor is a click, not a new camera. */
const MIN_CAMERA_DRAG = 0.3;
const SNAP_STEP = 0.1; // metres
/** A drag shorter than this (screen px) on the floor is a click, not a selection box. */
const MARQUEE_MIN_PX = 4;
/** C adds a camera on two floor clicks / taps this close in time (ms) and place (screen px). */
const DOUBLE_MS = 400;
const DOUBLE_PX = 12;
/** Clicking this close to the first point closes the outline. */
const CLOSE_DIST = 0.25;

/** The scene as the gesture would leave it. Used both for the live preview and for the commit. */
/** The scene with the gesture in progress applied. With a beat picked, moving and turning actors keys that beat (auto-key). */
function preview(scene: Scene, g: Gesture | null, beatId: Id | null): Scene {
  if (!g || g.kind === 'pan' || g.kind === 'marquee') return scene;
  if (g.kind === 'key') return g.pos ? setPathKey(scene, g.actorId, g.beatId, g.pos) : scene;
  if (g.kind === 'bend') return g.p ? bendPathAt(scene, g.id, g.beatId, g.p) : scene;
  if (g.kind === 'aim') return g.p ? aimCamera(scene, g.camId, { kind: 'point', p: g.p }) : scene;
  if (g.kind === 'translate') return g.d ? translateShape(scene, g.id, g.d) : scene;
  if (g.kind === 'group') return g.d && (g.d.x || g.d.y) ? moveManyInBeat(scene, g.ids, g.d, beatId) : scene; // jitter under the snap step is a click
  if (g.kind === 'vertex') return g.pos ? setShapePoint(scene, g.id, g.index, g.pos) : scene;
  // A click on a mid handle inserts the corner where it is; a drag places it.
  if (g.kind === 'insert') return insertShapePoint(scene, g.id, g.segment, g.pos ?? g.at);
  if (g.kind === 'slide') return g.p ? slideOpening(scene, g.id, g.p) : scene;
  if (g.kind === 'oend') return g.p ? resizeOpening(scene, g.id, g.end, g.p) : scene;
  if (g.kind === 'mark') return g.p ? moveFocusMark(scene, g.camId, g.markId, g.p) : scene;
  if (g.kind === 'qte') return g.p ? moveMoment(scene, g.id, g.p) : scene;
  if (g.kind === 'newCam') {
    const far = g.to && Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) >= MIN_CAMERA_DRAG;
    return far ? addCamera(scene, g.id, g.to!, g.levelId, { kind: 'actor', id: g.actorId }) : scene;
  }
  if (!g.patch) return scene;
  // Rotating an aimed camera by hand breaks its aim.
  if (g.kind === 'rotate' && g.patch.rot !== undefined && scene.cameras.some((c) => c.id === g.id)) return turnCameraInBeat(scene, g.id, g.patch.rot, beatId);
  return setTransformInBeat(scene, g.id, g.patch, beatId);
}

const ROTATE_SNAP = 15 / DEG;
/** Plan labels stay this many screen pixels tall, within the world-size limits below (metres). */
const LABEL_PX = 11;
const LABEL_MIN = 0.12;
const LABEL_MAX = 0.5;

/** Props are hexagons — no other plan object has that shape — with the category drawn inside hero props. */
const hexagon = (r: number) =>
  Array.from({ length: 6 }, (_, i) => `${(r * Math.cos((i * Math.PI) / 3 + Math.PI / 6)).toFixed(3)},${(r * Math.sin((i * Math.PI) / 3 + Math.PI / 6)).toFixed(3)}`).join(' ');
const HEX_HERO = hexagon(0.17);
const HEX_DRESSING = hexagon(0.09);
const GLYPH_SCALE = 0.0095; // 24-unit icon grid → about 0.23 m
const PROP_GLYPHS: Record<string, IconName> = {
  Weapon: 'propWeapon',
  Electronics: 'propElectronics',
  Tableware: 'propTableware',
  Documents: 'propDocuments',
  Vehicle: 'propVehicle',
};
const propGlyph = (category?: string): IconName => (category && PROP_GLYPHS[category]) || 'prop';

/** Crowd area: outline, head count and behaviour at its centre, flow arrow when it moves one way. */
function CrowdMark({ x, area, cls }: { x: ExtraGroup; area: Vec2[]; cls: string }) {
  const c = { x: area.reduce((s, p) => s + p.x, 0) / area.length, y: area.reduce((s, p) => s + p.y, 0) / area.length };
  const f = x.flow;
  const tip = f === undefined ? null : { x: c.x + Math.cos(f) * 1.2, y: c.y + Math.sin(f) * 1.2 };
  return (
    <g data-id={x.id} className={cls}>
      <polygon points={area.map((q) => `${q.x},${q.y}`).join(' ')} />
      {tip && f !== undefined && (
        <path
          className="crowd-flow"
          d={`M${c.x} ${c.y}L${tip.x} ${tip.y}M${tip.x - Math.cos(f - 0.5) * 0.3} ${tip.y - Math.sin(f - 0.5) * 0.3}L${tip.x} ${tip.y}L${tip.x - Math.cos(f + 0.5) * 0.3} ${tip.y - Math.sin(f + 0.5) * 0.3}`}
        />
      )}
      <text className="label crowd-label" x={c.x} y={c.y - 0.15}>
        {x.label} · {crowdCount(x)} · {x.behavior}
      </text>
    </g>
  );
}

/** Playback speed: seconds per beat. */

const cubicD = (c: Cubic) => `M${c.from.x} ${c.from.y}C${c.c1.x} ${c.c1.y} ${c.c2.x} ${c.c2.y} ${c.to.x} ${c.to.y}`;

/** Small arrowhead at `p` pointing along `rot`. */
function Arrow({ p, rot, className }: { p: Vec2; rot: number; className: string }) {
  return <path className={className} d="M0 0L-0.16 -0.07L-0.16 0.07Z" transform={`translate(${p.x} ${p.y}) rotate(${rot * DEG})`} />;
}
const HANDLE_DIST = 0.6; // metres from the object centre
/** A second finger this soon after the first turns the first finger's tap into the start of a pinch. */
const TAP_UNDO_MS = 250;
const TOUCH_HIT_PX = 26; // radius = half of the 52 px touch target
const LONG_PRESS_MS = 500;
const CREW_MARGIN_M = 0.5; // the crew-safe zone keeps this far off every camera's view (and round the camera itself)
const BAR_GAP_M = 0.5; // the selection bar floats this far above the object (clear of the rotate handle)
const LONG_PRESS_SLOP = 8; // px a finger may wander and still count as holding still

/** Ring sector between two distances inside the camera's horizontal FOV (the DOF band on the frustum). */
function bandPath(c: Vec2, rot: number, half: number, r1: number, r2: number): string {
  const at = (r: number, a: number) => `${c.x + Math.cos(a) * r} ${c.y + Math.sin(a) * r}`;
  const a1 = rot - half;
  const a2 = rot + half;
  const big = half * 2 > Math.PI ? 1 : 0;
  return `M${at(r1, a1)}A${r1} ${r1} 0 ${big} 1 ${at(r1, a2)}L${at(r2, a2)}A${r2} ${r2} 0 ${big} 0 ${at(r2, a1)}Z`;
}

/** What the long-press menu calls the object under the finger. */
function objectTitle(scene: Scene, id: Id): string {
  if (id === GAME_ENTRY) return 'Entry';
  if (id === GAME_EXIT) return 'Exit';
  if (id.startsWith(`${GAME_EXIT}:`)) return `Exit · ${scene.game?.branches?.find((b) => branchExitId(b.id) === id)?.label ?? ''}`;
  const named = [...scene.actors, ...scene.props, ...scene.groups].find((o) => o.id === id);
  if (named) return named.name;
  const cam = scene.cameras.find((c) => c.id === id);
  if (cam) return `Camera · ${cam.lens.focal} mm`;
  const light = scene.lights.find((l) => l.id === id);
  if (light) return light.label ?? 'Light';
  if (scene.extras.some((x) => x.id === id)) return 'Extra';
  if (scene.game?.qtes.some((q) => q.id === id)) return 'QTE';
  if (scene.game?.choices?.some((c) => c.id === id)) return 'Choice';
  const kind = scene.environment.find((e) => e.id === id)?.kind;
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : id;
}

function toWorld(svg: SVGSVGElement, clientX: number, clientY: number): Vec2 {
  const m = svg.getScreenCTM();
  if (!m) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

/** The cue note of a light in the beat shown (its own cue's note only). */
function lightCueNote(scene: Scene, id: Id, i: number): string | undefined {
  const l = scene.lights.find((x) => x.id === id);
  return l && lightStateAt(scene, l, i).note;
}

const HINT_SHOW_MS = 4000;

/** Lets the plan-image export step the playhead (GIF frames); set while the plan is on screen. `null` = back to editing. */
export const planPlayback: { seek?: (sec: number | null) => void } = {};

export function Plan() {
  const svgRef = useRef<SVGSVGElement>(null);
  const { history, fileName, imperial, wheelZoom, setWheelZoom, selectedId, selectedIds, select, toggleSelect, selectMany, apply, tool, setTool, activeBeatId, setActiveBeat, showGame, showDof, setShowDof } = useSceneStore();
  const scene = history.present;
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const activeBeat = beats.find((b) => b.id === activeBeatId);
  const [levelId, setLevelId] = useState(scene.levels[0]?.id ?? '');
  const level = scene.levels.find((l) => l.id === levelId) ?? scene.levels[0];
  const lid = level?.id ?? '';
  const [vb, setVb] = useState(() => fitBounds(sceneBounds(scene, lid), 1, DOCK_SHARE));
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [snap, setSnap] = useState(true);
  // W tool: points placed so far (not in the scene yet, so not in undo) and what they become.
  const [drawMode, setDrawMode] = useState<'wall' | 'contour' | 'levelEdge'>('wall');
  const [flightKind, setFlightKind] = useState<'stairs' | 'ramp' | 'ladder'>('stairs');
  const [actorMode, setActorMode] = useState<'actor' | 'crowd'>('actor');
  const crowdDraw = tool === 'actor' && actorMode === 'crowd';
  const [draft, setDraft] = useState<Vec2[]>([]);
  // Set when the draft continues an existing open wall (its first point is that wall's end).
  const [extend, setExtend] = useState<{ id: Id; atStart: boolean } | null>(null);
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  // A length typed while drawing an outline ("4.2"): Enter puts the next point that far along the pointer's direction.
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (draft.length === 0) setTyped('');
  }, [draft.length]);
  const [px, setPx] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([e]) => e && setPx({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  const sp = (q: Vec2) => (snap ? snapPoint(q, SNAP_STEP) : q);
  // On-screen Shift / Alt for touch, where there is no keyboard: they stay on until tapped again.
  const [shiftLatch, setShiftLatch] = useState(false);
  const [altLatch, setAltLatch] = useState(false);
  // Touch: fingers currently down (client px), and the two-finger pinch / pan in progress.
  const touches = useRef(new Map<number, Vec2>());
  const firstTouch = useRef<{ at: number; scene: Scene | null; draft: number }>({ at: 0, scene: null, draft: 0 });
  // Once an Apple Pencil has touched the plan, the Pencil draws and places and a finger only pans, zooms and picks.
  const penSeen = useRef(false);
  // Long-press (finger or Pencil held on an object) opens a menu: the touch stand-in for right-click and tooltips.
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  // Quick bar over the selection (lens, rig, coverage…): opened by double-click, closes itself after BAR_IDLE_MS unused.
  const [barOpen, setBarOpen] = useState(false);
  const [barHover, setBarHover] = useState(false);
  useEffect(() => setBarOpen(false), [selectedId]);
  useEffect(() => {
    if (!barOpen) setBarHover(false); // a closed bar never got its pointerleave
  }, [barOpen]);
  useEffect(() => {
    if (!barOpen || barHover) return;
    const t = window.setTimeout(() => setBarOpen(false), BAR_IDLE_MS);
    return () => clearTimeout(t);
  }, [barOpen, barHover, history.present]); // an edit from the bar restarts the wait
  // Right-click / long-press menu: where it opened (plan px), the plan point under it, and what it is about.
  const [menu, setMenu] = useState<{ x: number; y: number; p: Vec2; title: string; target: MenuTarget; touch: boolean } | null>(null);
  useEffect(() => setMenu(null), [tool]);
  const closeMenu = useCallback(() => setMenu(null), []);
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  const [pinch, setPinch] = useState<{ ids: [number, number]; dist: number; world: Vec2; vb: ViewBox; m: DOMMatrix } | null>(null);
  // Playback / scrub position in seconds from scene start, shown instead of the plan positions; null = editing.
  const [playSec, setPlaySec] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // A QTE / Choice at `at` seconds into a beat; its plan marker goes next to the player (else the middle of the plan).
  const addMoment = (kind: 'qte' | 'choice', beatId: Id, at: number) => {
    const start = spans.find((b) => b.id === beatId)?.start ?? 0;
    const b = sceneBounds(scene, lid);
    const spot = momentSpot(scene, beatTimeAt(spans, start + at), b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : { x: 0, y: 0 });
    const d = useProjectStore.getState().project?.momentDefaults;
    const at1 = Math.round(at * 10) / 10;
    const r = kind === 'qte' ? addQte(scene, beatId, spot, lid, at1, d?.qte) : addChoice(scene, beatId, spot, lid, at1, d?.choice);
    apply(() => r.scene);
    select(r.id);
  };
  // Q / D (key or rail button) add one at the playhead right away (0 s of the active beat when stopped): no tool to stay in.
  useEffect(() => {
    if (tool !== 'qte' && tool !== 'choice') return;
    setTool('select');
    const span = playSec === null ? spans.find((b) => b.id === activeBeatId) : (spans.find((b) => playSec >= b.start && playSec < b.start + b.duration) ?? spans.at(-1));
    const beat = span ?? spans[0];
    if (beat) addMoment(tool, beat.id, playSec === null || !span ? 0 : Math.min(playSec - beat.start, beat.duration));
  }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ghosts (ghosting, a.k.a. onion skin): the beat before and after the picked one (remembered per viewer).
  const [ghosts, setGhosts] = useStoredState('plan.ghosts', false, isBool);
  const [safeZone, setSafeZone] = useStoredState('plan.safeZone', false, isBool);
  const [fullFov, setFullFov] = useStoredState('plan.fullFov', false, isBool);
  const [dims, setDims] = useStoredState('plan.dims', false, isBool);
  const lastFloorTap = useRef<{ t: number; x: number; y: number } | null>(null); // C: double-click / double-tap on the floor
  // A/B compare: another variant of this scene drawn as outlines (cycles through the variants, then off).
  const projectScenes = useProjectStore((s) => s.scenes);
  // Backdrop: the image this level is drawn over, or the one being lined up (two clicks set the scale, a drag moves it).
  const backdrops = useProjectStore((s) => s.project?.backdrops);
  const backdropUrls = useProjectStore((s) => s.backdropUrls);
  const calibratingId = useProjectStore((s) => s.calibrating);
  const calib = backdrops?.find((b) => b.id === calibratingId) ?? null;
  const [calibPts, setCalibPts] = useState<Vec2[]>([]);
  const [calibShift, setCalibShift] = useState<Vec2 | null>(null);
  const calibDown = useRef<Vec2 | null>(null);
  useEffect(() => {
    setCalibPts([]);
    // Lining up starts with the whole image in view (a new one sits at the origin, maybe far from the scene).
    // shortcut: ignores rotation, so a turned image may sit a little off-centre; Zoom to fit brings the scene back.
    if (calib) setVb(fitBounds({ minX: calib.x, minY: calib.y, maxX: calib.x + calib.widthPx * calib.metresPerPx, maxY: calib.y + calib.heightPx * calib.metresPerPx }, 1, DOCK_SHARE));
  }, [calibratingId]);
  const [showBackdrop, setShowBackdrop] = useStoredState('plan.backdrop', true, isBool);
  const backdrop = calib ?? (showBackdrop ? backdrops?.find((b) => b.id === level?.backdrop?.id) : undefined) ?? null;
  useEffect(() => {
    if (backdrop) void useProjectStore.getState().loadBackdrop(backdrop.id);
  }, [backdrop?.id]);
  const saveBackdrop = (b: NonNullable<typeof calib>) => void useProjectStore.getState().updateProject((pr) => upsertBackdrop(pr, b));
  const currentFile = useProjectStore((s) => s.currentFile);
  const otherVariants = currentFile ? variantsOf(projectScenes, scene).filter((e) => e.file !== currentFile) : [];
  const compareFile = useProjectStore((s) => s.compareWith);
  const setCompareWith = useProjectStore((s) => s.setCompareWith);
  const compare = otherVariants.find((e) => e.file === compareFile);
  const historyPreview = useProjectStore((s) => s.preview);
  // The tool hint shows for a few seconds after picking a tool, then fades (the tool's tooltip keeps it).
  const [hintShown, setHintShown] = useState(true);
  useEffect(() => {
    setHintShown(true);
    const t = setTimeout(() => setHintShown(false), HINT_SHOW_MS);
    return () => clearTimeout(t);
  }, [tool]);
  const lastBeat = Math.max(0, beats.length - 1);
  // Beats in seconds (typed timing, defaults for the rest): playback runs at that rhythm, the timeline shows it.
  const spans = useMemo(() => beatSpans(scene), [scene]);
  const total = totalSeconds(spans);
  // Continuous beat time (0 = first beat) for posing; the last beat holds while its seconds run.
  const playhead = playSec === null ? null : beatTimeAt(spans, playSec);
  const clockSec = useRef(0); // the running clock while playing
  const [speed, setSpeed] = useStoredState('plan.speed', 1, (v): v is number => SPEEDS.includes(v as number));

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      clockSec.current = Math.min(clockSec.current + ((now - prev) / 1000) * speed * qteTimeScaleAt(scene, spans, clockSec.current), total);
      prev = now;
      setPlaySec(clockSec.current);
      if (clockSec.current >= total) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, scene, spans, total, speed]);

  /** Timeline drag: pause and show the scene at that second (Stop or a beat chip goes back to editing). */
  const scrub = (sec: number) => {
    setPlaying(false);
    setPlaySec(sec);
  };
  useEffect(() => {
    planPlayback.seek = (sec) => {
      setPlaying(false);
      setPlaySec(sec);
    };
    return () => void (planPlayback.seek = undefined);
  }, []);

  // The active beat follows the playhead, so the shot list and beat chips show where playback is.
  const playBeat = playhead === null ? null : beats[Math.floor(playhead + 1e-6)];
  useEffect(() => {
    if (playBeat && playBeat.id !== useSceneStore.getState().activeBeatId) setActiveBeat(playBeat.id);
  }, [playBeat, setActiveBeat]);

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    const from = playSec ?? spans.find((b) => b.id === activeBeatId)?.start ?? 0;
    clockSec.current = from >= total ? 0 : from;
    setPlaySec(clockSec.current);
    setPlaying(true);
  };
  const stopPlay = () => {
    setPlaying(false);
    setPlaySec(null);
  };

  // Space = play / pause (not while typing or with a dialog open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.metaKey || e.ctrlKey) return;
      if ((e.target as Element).closest('input, select, textarea, button') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (beats.length >= 2) togglePlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Refit when another file is opened or the level changes.
  // Shot list "Show on plan" on another level: centre here once that level has been fitted.
  const centreAfter = useRef<Vec2 | null>(null);
  useEffect(() => {
    const fit = fitBounds(sceneBounds(useSceneStore.getState().history.present, lid), 1, DOCK_SHARE);
    const c = centreAfter.current;
    centreAfter.current = null;
    setVb(c ? { ...fit, x: c.x - fit.w / 2, y: c.y - fit.h / 2 } : fit);
  }, [scene.id, fileName, lid]);
  // Shot list "Show on plan": switch to its level and centre on it.
  const showOnPlan = useSceneStore((s) => s.showOnPlan);
  useEffect(() => {
    if (!showOnPlan) return;
    const s = useSceneStore.getState();
    const prop = s.history.present.props.find((x) => x.id === showOnPlan);
    const t = prop ? propTransform(s.history.present, prop, s.activeBeatId) : findTransform(s.history.present, showOnPlan);
    if (t && t.levelId !== lid) {
      centreAfter.current = t.pos;
      setLevelId(t.levelId);
    } else if (t) setVb((v) => ({ ...v, x: t.pos.x - v.w / 2, y: t.pos.y - v.h / 2 }));
    s.setShowOnPlan(null);
  }, [showOnPlan, lid]);

  // Leaving the W tool drops an unfinished outline.
  useEffect(() => setDraft([]), [tool, lid, actorMode]);

  const finishDraft = (points: Vec2[]) => {
    setDraft([]);
    if (tool === 'actor') {
      // A in crowd mode: an outline of 3+ corners becomes a crowd area (the closing click is not a corner).
      const pts = points.length > 3 && points[0] === points.at(-1) ? points.slice(0, -1) : points;
      if (pts.length < 3) return;
      const id = newId(scene, 'x');
      apply((s) => addCrowd(s, id, lid, pts));
      select(id);
      return;
    }
    if (tool === 'zone') {
      // Z: an outline of 3+ corners; fewer (a double-click on the floor) drops the quick 2 × 2 m square there.
      const id = newId(scene, 'z');
      if (points.length >= 3) apply((s) => addZonePolygon(s, id, lid, points));
      else if (points.length === 1) apply((s) => addZone(s, id, lid, points[0]!));
      else return;
      select(id);
      return;
    }
    if (points.length < 2) return;
    if (extend) {
      apply((s) => extendShape(s, extend.id, extend.atStart, points.slice(1)));
      select(extend.id);
      return;
    }
    const id = newId(scene, drawMode === 'wall' ? 'w' : drawMode === 'contour' ? 'k' : 'e');
    apply((s) => (drawMode === 'wall' ? addWall(s, id, lid, points) : drawMode === 'contour' ? addContour(s, id, lid, points) : addLevelEdge(s, id, lid, points)));
    select(id);
  };

  // While drawing, Enter/Esc/Backspace belong to the outline, not to the global shortcuts (capture runs first).
  useEffect(() => {
    if (draft.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const last = draft.at(-1)!;
      const length = parseLength(typed);
      // A typed length comes first: Enter places the point, Backspace edits it, Esc clears it.
      if (/^[0-9.,]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) setTyped(typed + e.key);
      else if (typed && e.key === 'Enter') {
        if (length) setDraft([...draft, pointAtDistance(last, cursor ?? last, length)]);
        setTyped('');
      } else if (typed && e.key === 'Backspace') setTyped(typed.slice(0, -1));
      else if (typed && e.key === 'Escape') setTyped('');
      else if (e.key === 'Enter') finishDraft(draft);
      else if (e.key === 'Escape') setDraft([]);
      else if (e.key === 'Backspace' || e.key === 'Delete') setDraft(draft.slice(0, -1));
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  });

  // Native listener: React's onWheel is passive and can't stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Pinch on a trackpad arrives as ctrl+wheel. With "wheel zooms" (a mouse), the plain wheel zooms and Shift+wheel pans.
      const wheelZoom = useSceneStore.getState().wheelZoom && !e.shiftKey;
      if (e.ctrlKey || e.metaKey || wheelZoom) {
        const p = toWorld(svg, e.clientX, e.clientY);
        // Mouse notches come in lines (deltaMode 1) or large pixel steps; keep one notch ≈ 10 %.
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        setVb((v) => zoomAt(v, p, Math.exp(dy * (wheelZoom && !e.ctrlKey ? 0.001 : 0.01))));
      } else {
        const scale = svg.getScreenCTM()?.a ?? 1;
        setVb((v) => ({ ...v, x: v.x + e.deltaX / scale, y: v.y + e.deltaY / scale }));
      }
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  /** Next draft point: snapped, and with Shift locked to 15° steps from the previous point. */
  const draftPoint = (p: Vec2, shift: boolean) => {
    const prev = draft.at(-1);
    return prev && shift ? constrainAngle(prev, sp(p), ROTATE_SNAP) : sp(p);
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      const fingers = touches.current;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) firstTouch.current = { at: e.timeStamp, scene, draft: draft.length };
      if (fingers.size === 2) {
        cancelPress();
        // Second finger: pinch zoom / two-finger pan. A tap the first finger made a moment ago was the start of
        // this gesture, not a placement, so take it back.
        const ft = firstTouch.current;
        if (e.timeStamp - ft.at < TAP_UNDO_MS) {
          if (useSceneStore.getState().history.present !== ft.scene) {
            useSceneStore.getState().undo();
            select(null);
          }
          setDraft((d) => d.slice(0, ft.draft));
        }
        setGesture(null);
        const [a, b] = [...fingers.entries()] as [[number, Vec2], [number, Vec2]];
        const svg = e.currentTarget;
        const mid = { x: (a[1].x + b[1].x) / 2, y: (a[1].y + b[1].y) / 2 };
        const m = svg.getScreenCTM();
        if (m) setPinch({ ids: [a[0], b[0]], dist: Math.hypot(a[1].x - b[1].x, a[1].y - b[1].y) || 1, world: toWorld(svg, mid.x, mid.y), vb, m });
      }
      if (fingers.size > 1) return;
    }
    if (e.button !== 0 && e.button !== 1) return;
    setMenu(null);
    if (e.pointerType === 'pen') penSeen.current = true;
    if (playhead !== null && e.button === 0) stopPlay(); // editing always happens on the plan positions
    const svg = e.currentTarget;
    const target = (e.target as Element).closest('[data-id], [data-handle], [data-key], [data-bend], [data-aim], [data-vertex], [data-mid], [data-oend], [data-mark], [data-qte], [data-frustum]');
    const p = toWorld(svg, e.clientX, e.clientY);
    if (calib && e.button === 0 && !e.altKey) {
      // Lining up a backdrop owns the left button (Alt+drag still pans): a click is a calibration point, a drag moves the image.
      calibDown.current = p;
      svg.setPointerCapture(e.pointerId);
      return;
    }
    // M works on actors and single extras alike.
    // Anything that can travel a path: actor, single extra or camera.
    const selectedActor = scene.actors.find((a) => a.id === selectedId) ?? scene.extras.find((x) => x.id === selectedId && x.transform) ?? scene.cameras.find((c) => c.id === selectedId);
    const keyRef = target?.getAttribute('data-key')?.split('|');
    const markRef = target?.getAttribute('data-mark')?.split('|');
    const bendRef = target?.getAttribute('data-bend')?.split('|');
    const qteId = target?.getAttribute('data-qte');
    let g: Gesture | null = null;
    // Creation tools only create on empty floor. A click on ANY object or handle selects / drags / rotates it
    // like V, so you never switch tools just to fix something else. Zones are floor-like areas: they don't
    // block placing things inside them (except with Z itself).
    const hitId = target?.getAttribute('data-id');
    const onZone = !!hitId && scene.environment.some((x) => x.id === hitId && x.kind === 'zone');
    const frustumOf = target?.getAttribute('data-frustum');
    // A camera's field of view is floor too: tools create inside it; with V a click selects that camera.
    const free = !target || !!frustumOf || (onZone && tool !== 'zone' && tool !== 'select');
    // With a Pencil in use, a finger on empty floor pans instead of creating.
    const fingerOnly = e.pointerType === 'touch' && penSeen.current;
    const create = free && !fingerOnly;

    cancelPress();
    // (Not while drawing an outline: every tap there is a point.)
    if (e.button === 0 && !free && draft.length === 0 && (e.pointerType === 'touch' || e.pointerType === 'pen') && (hitId || qteId || keyRef || markRef)) {
      const rect = svg.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const [refA = '', refB = ''] = keyRef ?? markRef ?? [];
      press.current = {
        x: e.clientX,
        y: e.clientY,
        timer: window.setTimeout(() => {
          press.current = null;
          setGesture(null); // holding still was not the start of a drag
          const menuAt = { ...at, p: sp(p), touch: true };
          if (keyRef) {
            const beat = scene.beats.find((b) => b.id === refB);
            setMenu({ ...menuAt, title: `Path key · B${beat?.index ?? '?'}`, target: { kind: 'key', actorId: refA, beatId: refB } });
          } else if (markRef) setMenu({ ...menuAt, title: 'Focus mark', target: { kind: 'mark', camId: refA, markId: refB } });
          else if (hitId ?? qteId) setMenu({ ...menuAt, title: objectTitle(scene, (hitId ?? qteId)!), target: { kind: 'object', id: (hitId ?? qteId)! } });
        }, LONG_PRESS_MS),
      };
    }

    // W: Shift+click an open wall's end to keep drawing it.
    const openEnd = e.button === 0 && tool === 'wall' && !fingerOnly && draft.length === 0 && (e.shiftKey || shiftLatch) ? openEndNear(scene, lid, p, CLOSE_DIST) : null;
    if (openEnd) {
      setExtend(openEnd);
      setDraft([openEnd.end]);
      return;
    }
    if (e.button === 0 && (tool === 'wall' || tool === 'zone' || crowdDraw) && !fingerOnly && (draft.length > 0 || create)) {
      // W / Z: click adds a point; click the first point to close, double-click or Enter to finish, Esc cancels.
      const q = draftPoint(p, e.shiftKey || shiftLatch);
      const first = draft[0];
      const last = draft.at(-1);
      if (first && draft.length >= 2 && Math.hypot(q.x - first.x, q.y - first.y) < CLOSE_DIST) finishDraft([...draft, first]);
      // Second click of a double-click lands on the same spot: don't add it twice (onDoubleClick then finishes).
      else if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 0.05) {
        if (!last) setExtend(null); // a fresh outline
        setDraft([...draft, q]);
      }
      return;
    }
    if (e.button === 0 && tool === 'actor' && create) {
      // A: click places an actor, Shift+click a background extra.
      const id = newId(scene, e.shiftKey || shiftLatch ? 'x' : 'a');
      apply((s) => (e.shiftKey || shiftLatch ? addExtra : addActor)(s, id, sp(p), lid));
      select(id);
      return;
    }
    const camFromActor = tool === 'camera' && shown.actors.find((a) => a.id === hitId); // where the actor stands in the picked beat
    if (e.button === 0 && camFromActor) {
      // C: drag out of an actor = camera aimed at that actor (1 gesture); a plain click just selects the actor.
      svg.setPointerCapture(e.pointerId);
      setGesture({ kind: 'newCam', id: newId(scene, 'c'), actorId: camFromActor.id, levelId: lid, from: camFromActor.transform.pos });
      return;
    }
    if (e.button === 0 && tool === 'camera' && create) {
      // C on empty floor: a double-click / double-tap adds an unaimed camera; one click or a drag selects like V.
      const prev = lastFloorTap.current;
      lastFloorTap.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (prev && e.timeStamp - prev.t < DOUBLE_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_PX) {
        lastFloorTap.current = null;
        const id = newId(scene, 'c');
        apply((s) => addCamera(s, id, sp(p), lid));
        select(id);
        return;
      }
    }
    if (e.button === 0 && tool === 'light' && create) {
      // L: click places a light; drag its dot to aim it.
      const id = newId(scene, 'lt');
      apply((s) => addLight(s, id, sp(p), lid));
      select(id);
      return;
    }
    if (e.button === 0 && tool === 'stairs' && create) {
      // S: click places stairs / ramp / ladder (bar below picks which), climbing toward +x; rotate with the handle.
      const id = newId(scene, flightKind === 'stairs' ? 'st' : flightKind === 'ramp' ? 'rp' : 'ld');
      apply((s) => addFlight(s, id, flightKind, sp(p), lid));
      select(id);
      return;
    }
    if (e.button === 0 && tool === 'note' && create) {
      // N: click places a note; its text is typed in the inspector.
      const id = newId(scene, 'n');
      apply((s) => addNote(s, id, sp(p), lid));
      select(id);
      return;
    }
    if (e.button === 0 && tool === 'prop' && create) {
      // P: click places a hero prop (tracked for continuity), Shift+click set dressing.
      const id = newId(scene, 'p');
      apply((s) => addProp(s, id, sp(p), lid, !(e.shiftKey || shiftLatch)));
      select(id);
      return;
    }
    if (e.button === 0 && (tool === 'entry' || tool === 'exit') && create) {
      // I / O: click puts the entry / exit point here (there is one of each), creating the game layer on first use.
      apply((s) => placeEdge(s, tool, sp(p), lid));
      select(tool === 'entry' ? GAME_ENTRY : GAME_EXIT);
      return;
    }
    if (e.button === 0 && tool === 'path' && selectedActor && activeBeatId && create) {
      // M: each click drops the selected actor's key for the active beat, then moves on to the next beat.
      const { id } = selectedActor;
      apply((s) => setPathKey(s, id, activeBeatId, sp(p)));
      const next = beats[beats.findIndex((b) => b.id === activeBeatId) + 1];
      if (next) setActiveBeat(next.id);
      return;
    }

    if (e.button === 0 && qteId) {
      select(qteId);
      const q = [...(scene.game?.qtes ?? []), ...(scene.game?.choices ?? [])].find((x) => x.id === qteId);
      if (q?.pos) g = { kind: 'qte', id: q.id, grab: { x: q.pos.x - p.x, y: q.pos.y - p.y } };
    } else if (e.button === 0 && markRef) {
      const [camId = '', markId = ''] = markRef;
      if (e.altKey || altLatch) {
        apply((s) => removeFocusMark(s, camId, markId)); // Alt+click removes a focus mark
        return;
      }
      const m = scene.cameras.find((c) => c.id === camId)?.focusMarks?.find((x) => x.id === markId);
      if (m) g = { kind: 'mark', camId, markId, grab: { x: m.pos.x - p.x, y: m.pos.y - p.y } };
    } else if (e.button === 0 && keyRef) {
      const [actorId = '', beatId = ''] = keyRef;
      if (e.altKey || altLatch) {
        apply((s) => removePathKey(s, actorId, beatId)); // Alt+click removes a key
        return;
      }
      select(actorId);
      setActiveBeat(beatId);
      const path = scene.actors.find((a) => a.id === actorId)?.path ?? scene.extras.find((x) => x.id === actorId)?.path ?? scene.cameras.find((c) => c.id === actorId)?.move?.path;
      const k = path?.find((x) => x.beatId === beatId);
      if (k) g = { kind: 'key', actorId, beatId, grab: { x: k.pos.x - p.x, y: k.pos.y - p.y } };
    } else if (e.button === 0 && bendRef) {
      const [id = '', beatId = ''] = bendRef;
      if (e.altKey || altLatch) {
        apply((s) => straightenPathAt(s, id, beatId)); // Alt+click straightens the segment
        return;
      }
      select(id);
      const path = scene.actors.find((a) => a.id === id)?.path ?? scene.extras.find((x) => x.id === id)?.path ?? scene.cameras.find((c) => c.id === id)?.move?.path ?? [];
      const k = path.findIndex((x) => x.beatId === beatId);
      // Grab offset from the handle, so a tap that jitters stays on the line instead of bending it.
      const m = k > 0 ? arcPoint(path[k - 1]!.pos, path[k]!.pos, path[k]!.bend ?? 0, 0.5) : p;
      g = { kind: 'bend', id, beatId, grab: { x: m.x - p.x, y: m.y - p.y } };
    } else if (e.button === 0 && target?.hasAttribute('data-vertex') && selectedId) {
      const index = Number(target.getAttribute('data-vertex'));
      if (e.altKey || altLatch) {
        apply((s) => removeShapePoint(s, selectedId, index)); // Alt+click removes a corner
        return;
      }
      g = { kind: 'vertex', id: selectedId, index };
    } else if (e.button === 0 && target?.hasAttribute('data-oend') && selectedId) {
      g = { kind: 'oend', id: selectedId, end: target.getAttribute('data-oend') === '1' ? 1 : 0 };
    } else if (e.button === 0 && target?.hasAttribute('data-mid') && selectedId) {
      g = { kind: 'insert', id: selectedId, segment: Number(target.getAttribute('data-mid')), at: sp(p) };
    } else if (e.button === 0 && target?.hasAttribute('data-aim') && selectedId) {
      const cam = scene.cameras.find((c) => c.id === selectedId);
      if (cam?.target.kind === 'point') g = { kind: 'aim', camId: cam.id, grab: { x: cam.target.p.x - p.x, y: cam.target.p.y - p.y } };
    } else if (e.button === 0 && (tool === 'select' || tool === 'camera') && (!target || frustumOf) && e.pointerType !== 'touch' && !(e.altKey || altLatch)) {
      // V (and C, which adds on double-click): drag on the floor (a field of view is floor too) draws a selection box, Shift adds to the selection.
      // A click without dragging selects the camera whose field of view it was in, or clears the selection.
      g = { kind: 'marquee', from: p, add: e.shiftKey || shiftLatch, click: frustumOf ?? null };
    } else if (e.button === 0 && frustumOf) {
      select(frustumOf); // click in the field of view selects the camera; dragging still pans the view
      g = { kind: 'pan', client: { x: e.clientX, y: e.clientY }, vb, scale: svg.getScreenCTM()?.a ?? 1 };
    } else if (e.button === 1 || !target) {
      if (e.button === 0) select(null);
      g = { kind: 'pan', client: { x: e.clientX, y: e.clientY }, vb, scale: svg.getScreenCTM()?.a ?? 1 };
    } else if (target.hasAttribute('data-handle') && selectedId) {
      g = { kind: 'rotate', id: selectedId };
    } else if (hitId && (e.shiftKey || shiftLatch)) {
      toggleSelect(hitId); // Shift+click: add to / remove from the selection, no drag
    } else if (hitId && selectedIds.length > 1 && selectedIds.includes(hitId)) {
      // Drag on a member of a multi-selection moves them all; a click without dragging picks just that one.
      g = { kind: 'group', ids: selectedIds, hit: hitId, start: p };
    } else if (hitId) {
      select(hitId);
      const envKind = scene.environment.find((x) => x.id === hitId)?.kind;
      const t = findTransform(shown, hitId); // where it stands in the picked beat
      const prop = scene.props.find((x) => x.id === hitId);
      if (target.hasAttribute('data-locked')) g = null;
      else if (prop && holderAt(scene, prop, activeBeatId)) g = null; // held: it goes where the actor goes
      else if (t) g = { kind: 'move', id: hitId, grab: { x: t.pos.x - p.x, y: t.pos.y - p.y } };
      else if (envKind === 'wall' || envKind === 'contour' || envKind === 'levelEdge' || envKind === 'zone' || scene.extras.some((x) => x.id === hitId && x.area)) g = { kind: 'translate', id: hitId, start: p };
      else if (envKind === 'door' || envKind === 'window' || envKind === 'gate') g = { kind: 'slide', id: hitId };
    }
    if (g) {
      svg.setPointerCapture(e.pointerId);
      setGesture(g);
    }
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      const a = touches.current.get(pinch.ids[0]);
      const b = touches.current.get(pinch.ids[1]);
      if (!a || !b) return;
      setVb(pinchView(pinch.vb, pinch.m, pinch.world, pinch.dist, Math.hypot(a.x - b.x, a.y - b.y), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      return;
    }
    if (e.pointerType === 'touch' && touches.current.size > 1) return; // leftover finger after a pinch does nothing
    if (calibDown.current && calib) {
      const q = toWorld(e.currentTarget, e.clientX, e.clientY);
      const d = { x: q.x - calibDown.current.x, y: q.y - calibDown.current.y };
      const k = e.currentTarget.getScreenCTM()?.a ?? 1; // screen px per metre
      if (calibShift || Math.hypot(d.x, d.y) * k > MARQUEE_MIN_PX) setCalibShift(d);
      return;
    }
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > LONG_PRESS_SLOP) cancelPress();
    const p = toWorld(e.currentTarget, e.clientX, e.clientY);
    if (e.pointerType === 'mouse') Object.assign(planPointer, { p: sp(p), levelId: lid }); // where ⌘V pastes
    if (!gesture) {
      if (draft.length > 0) setCursor(draftPoint(p, e.shiftKey || shiftLatch));
      return;
    }
    if (gesture.kind === 'pan') {
      const { vb: v0, client, scale } = gesture;
      setVb({ ...v0, x: v0.x - (e.clientX - client.x) / scale, y: v0.y - (e.clientY - client.y) / scale });
      return;
    }
    const grabbed = (grab: Vec2) => sp({ x: p.x + grab.x, y: p.y + grab.y });
    if (gesture.kind === 'move') setGesture({ ...gesture, patch: { pos: grabbed(gesture.grab) } });
    else if (gesture.kind === 'key') setGesture({ ...gesture, pos: grabbed(gesture.grab) });
    else if (gesture.kind === 'bend') setGesture({ ...gesture, p: { x: p.x + gesture.grab.x, y: p.y + gesture.grab.y } }); // unsnapped: the bend rounds itself to the centimetre
    else if (gesture.kind === 'aim' || gesture.kind === 'mark' || gesture.kind === 'qte') setGesture({ ...gesture, p: grabbed(gesture.grab) });
    else if (gesture.kind === 'newCam') setGesture({ ...gesture, to: sp(p) });
    else if (gesture.kind === 'marquee') setGesture({ ...gesture, to: p });
    else if (gesture.kind === 'translate' || gesture.kind === 'group') setGesture({ ...gesture, d: sp({ x: p.x - gesture.start.x, y: p.y - gesture.start.y }) });
    else if (gesture.kind === 'vertex' || gesture.kind === 'insert') setGesture({ ...gesture, pos: sp(p) });
    else if (gesture.kind === 'slide' || gesture.kind === 'oend') setGesture({ ...gesture, p: sp(p) });
    else {
      const c = findTransform(shown, gesture.id)?.pos; // turning does not move it, so the shown place is the centre
      if (!c) return;
      let rot = Math.atan2(p.y - c.y, p.x - c.x);
      if (e.shiftKey || shiftLatch) rot = Math.round(rot / ROTATE_SNAP) * ROTATE_SNAP;
      setGesture({ ...gesture, patch: { rot } });
    }
  };

  /** A finger lifts: the pinch ends, and the finger left on the glass does nothing until all are up. */
  const releaseTouch = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'touch') return false;
    const wasMulti = touches.current.size > 1 || pinch !== null;
    touches.current.delete(e.pointerId);
    if (touches.current.size === 0) setPinch(null);
    return wasMulti;
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    cancelPress();
    if (releaseTouch(e)) return;
    if (calibDown.current && calib) {
      const at = calibDown.current;
      calibDown.current = null;
      if (calibShift) {
        // A drag moved the image; points already clicked on it move along.
        saveBackdrop({ ...calib, x: calib.x + calibShift.x, y: calib.y + calibShift.y });
        setCalibPts(calibPts.map((q) => ({ x: q.x + calibShift.x, y: q.y + calibShift.y })));
        setCalibShift(null);
      } else setCalibPts(calibPts.length >= 2 ? [at] : [...calibPts, at]); // a third click starts over
      return;
    }
    const g = gesture;
    if (g?.kind === 'marquee') {
      const k = e.currentTarget.getScreenCTM()?.a ?? 1; // screen px per metre
      const dragged = !!g.to && Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) * k > MARQUEE_MIN_PX;
      if (dragged && g.to) {
        const ids = idsInRect(scene, lid, g.from, g.to);
        selectMany(g.add ? [...selectedIds, ...ids.filter((id) => !selectedIds.includes(id))] : ids);
      } else if (!g.add) select(g.click);
    }
    // A prop dropped on an actor goes into their hand (from this beat on).
    const at = g?.kind === 'move' && scene.props.some((x) => x.id === g.id) ? g.patch?.pos : undefined;
    const taker = at && scene.actors.find((a) => a.transform.levelId === lid && Math.hypot(a.transform.pos.x - at.x, a.transform.pos.y - at.y) < DROP_ON_ACTOR);
    if (g?.kind === 'move' && taker) apply((s) => giveProp(s, g.id, taker.id, activeBeatId));
    else if (preview(scene, g, activeBeatId) !== scene) {
      apply((s) => preview(s, g, activeBeatId));
      if (g?.kind === 'newCam') select(g.id);
    } else if (g?.kind === 'newCam') select(g.actorId); // click on an actor without dragging out a camera
    else if (g?.kind === 'group') select(g.hit);
    setGesture(null);
  };

  // Attached cameras ride with an actor while it is dragged as placed (posed beats place them in poseAt).
  const edited = syncAttached(preview(scene, gesture, activeBeatId));
  // Timeline dots: from the committed scene, so a drag does not re-pose every beat each frame.
  const movers = useMemo(() => moversByBeat(scene), [scene]);
  // Playing: the continuous beat time; stopped on a beat: everyone where they stand in it; no beat: as placed.
  const beatAt = beatIndex(scene, activeBeatId);
  const shown = playhead !== null ? poseAt(edited, playhead) : beatAt >= 0 ? poseAt(edited, beatAt) : edited;
  // The compared variant stands at the same moment (its saved state; switch to it to edit).
  const compareShown = compare && (playhead !== null ? poseAt(compare.scene, playhead) : beatAt >= 0 ? poseAt(compare.scene, beatAt) : compare.scene);
  const previewShown = historyPreview && (playhead !== null ? poseAt(historyPreview.scene, playhead) : beatAt >= 0 ? poseAt(historyPreview.scene, beatAt) : historyPreview.scene);
  const cls = (base: string, id: Id) => (selectedIds.includes(id) ? `${base} selected` : base);
  const onLevel = (t?: Transform) => t?.levelId === lid;

  // Grid drawn well past the viewBox: the SVG keeps aspect ratio, so the visible area is larger in one axis.
  const step = vb.w > 120 ? 5 : 1;
  const pad = Math.max(vb.w, vb.h);
  const grid: JSX.Element[] = [];
  for (let i = Math.floor((vb.x - pad) / step); i * step <= vb.x + vb.w + pad; i++) {
    grid.push(<line key={`x${i}`} className={(i * step) % 5 === 0 ? 'grid major' : 'grid'} x1={i * step} y1={vb.y - pad} x2={i * step} y2={vb.y + vb.h + pad} />);
  }
  for (let i = Math.floor((vb.y - pad) / step); i * step <= vb.y + vb.h + pad; i++) {
    grid.push(<line key={`y${i}`} className={(i * step) % 5 === 0 ? 'grid major' : 'grid'} x1={vb.x - pad} y1={i * step} x2={vb.x + vb.w + pad} y2={i * step} />);
  }

  const floor = sceneBounds(shown, lid);
  // Openings last, so a wall drawn later never covers its doors and windows.
  const isOpening = (k: string) => k === 'door' || k === 'window' || k === 'gate';
  const env = shown.environment.filter((e) => e.levelId === lid && (showGame || e.kind !== 'zone')).sort((a, b) => Number(isOpening(a.kind)) - Number(isOpening(b.kind)));
  const walls = new Map(env.flatMap((e) => (e.kind === 'wall' ? [[e.id, e as Wall] as const] : [])));
  const selEnv = env.find((e) => e.id === selectedId);
  const selCrowd = shown.extras.find((x) => x.id === selectedId && x.levelId === lid && x.area);
  // Width handles on the ends of the selected door / window / gate.
  const selOpening = selEnv && !selEnv.locked && (selEnv.kind === 'door' || selEnv.kind === 'window' || selEnv.kind === 'gate') ? selEnv : undefined;
  const selOpeningWall = selOpening && env.find((e) => e.kind === 'wall' && e.id === selOpening.wallId);
  const selOpeningSpan = selOpening && selOpeningWall?.kind === 'wall' ? openingSpan(selOpeningWall, selOpening) : null;
  const selCam = shown.cameras.find((c) => c.id === selectedId);
  // The selected mover's path (as edited, so a drag shows live) for its bend handles; same level rule as its path.
  const selMover = ((): { id: Id; kind: 'actor' | 'extra' | 'camera'; path?: PathKey[] } | undefined => {
    const a = edited.actors.find((x) => x.id === selectedId);
    if (a) return onLevel(a.transform) ? { id: a.id, kind: 'actor', path: a.path } : undefined;
    const x = edited.extras.find((e) => e.id === selectedId);
    if (x?.transform) return onLevel(x.transform) ? { id: x.id, kind: 'extra', path: x.path } : undefined;
    const c = edited.cameras.find((e) => e.id === selectedId);
    return c && onLevel(c.transform) ? { id: c.id, kind: 'camera', path: c.move?.path } : undefined;
  })();
  const selT = selectedId && !selEnv?.locked ? findTransform(shown, selectedId) : undefined;
  const sel = selT && selCam ? { ...selT, rot: cameraRot(shown, selCam) } : selT;
  const cams = shown.cameras.filter((c) => onLevel(c.transform));
  const letters = camLetters(shown);
  const sightWalls = useMemo(() => occluders(shown, lid), [shown.environment, lid]); // the frustum stops at full walls
  // Cut frustums are the slowest part of a big plan: each is redone only when its camera, its aim or the walls change.
  const frustumCache = useRef(new Map<Id, { cam: Camera; aim: string; walls: typeof sightWalls; aspect: Scene['aspect']; points: string }>());
  const frustumPoints = (c: Camera) => {
    const aim = JSON.stringify(aimPoint(shown, c));
    const hit = frustumCache.current.get(c.id);
    if (hit && hit.cam === c && hit.aim === aim && hit.walls === sightWalls && hit.aspect === shown.aspect) return hit.points;
    const points = visibleFrustum(shown, c, sightWalls).map((q) => `${q.x},${q.y}`).join(' ');
    frustumCache.current.set(c.id, { cam: c, aim, walls: sightWalls, aspect: shown.aspect, points });
    return points;
  };
  // Long views run to the floor's far corner (walls still stop them): the full field of view and the crew-safe zone.
  const reachOf = (c: Camera, f: NonNullable<typeof floor>) => {
    const p = c.transform.pos;
    return Math.hypot(Math.max(p.x - f.minX, f.maxX - p.x), Math.max(p.y - f.minY, f.maxY - p.y)) + 1;
  };
  const pts = (qs: Vec2[]) => qs.map((q) => `${q.x},${q.y}`).join(' ');
  const farViews = fullFov && floor ? cams.map((c) => ({ id: c.id, points: pts(visibleFrustum(shown, c, sightWalls, reachOf(c, floor))) })) : [];
  // Crew-safe zone: behind any of the selected cameras (or of every camera), minus what any of them sees
  // anywhere in the take (a moving or panning camera sweeps its view along its path), only as far as it sees
  // someone standing (a high camera looking down sees nobody past where its frame meets the floor).
  const safeCams = cams.filter((c) => selectedIds.includes(c.id));
  const take = safeZone && floor ? takeSamples(edited, 8) : [];
  const safe =
    safeZone && floor
      ? (safeCams.length ? safeCams : cams).map((c) => ({
          id: c.id,
          views: sweptViews(
            take
              .flatMap((t) => {
                const at = t.cameras.find((x) => x.id === c.id);
                return at && at.transform.levelId === c.transform.levelId ? [visibleFrustum(t, at, sightWalls, Math.min(reachOf(at, floor), standingReach(t, at)))] : [];
              })
              .filter((v, i, all) => i === 0 || pts(v) !== pts(all[i - 1]!)), // a still camera keeps its one exact view
          ).map(pts),
          behind: pts(behindWedge(shown, c, reachOf(c, floor))),
        }))
      : [];
  // DOF band and focus line of every camera, clipped to its frustum's reach. Focus follows beat marks
  // (pulling between them during playback); the selected camera's band is the bright one.
  const beatT = playhead ?? (activeBeatId ? beats.findIndex((b) => b.id === activeBeatId) : -1);
  const dofBands = !showDof
    ? []
    : cams.flatMap((c) => {
        const focus = beatT >= 0 ? focusPullAt(shown, c, beatT) : focusDistanceOf(shown, c);
        const dof = cameraDof(shown, c, focus);
        if (!dof || focus === null) return [];
        const fr = frustum(shown, c);
        const half = cameraFov(c, shown).h / 2;
        const reach = Math.max(Math.hypot(fr[1].x - fr[0].x, fr[1].y - fr[0].y) * Math.cos(half), focus * 1.25);
        return [{ c, rot: cameraRot(shown, c), half, dof, focus, reach }];
      });
  const elev = level?.elevation ?? 0;
  const draftLine = cursor && draft.length > 0 ? [...draft, cursor] : draft;
  // Dimensions: the actor being dragged, and where it stood before the drag (for a beat with no walk into it).
  const movingId = gesture?.kind === 'move' ? gesture.id : gesture?.kind === 'key' ? gesture.actorId : null;
  const movingFrom = dims && movingId ? (beatAt >= 0 ? poseAt(scene, beatAt) : scene).actors.find((a) => a.id === movingId)?.transform.pos : undefined;
  const moving = movingId && movingFrom ? { id: movingId, from: movingFrom } : null;
  const wrong = wrongSideCameras(shown, activeBeatId);
  const camCls = (base: string, id: Id) => cls(wrong.has(id) ? `${base} crossing` : base, id);
  const AXIS_EXT = 3; // metres the 180° line runs past each actor
  // Screen pixels per metre (the viewBox is fitted with "meet"), so labels can keep a readable size.
  const pxPerM = Math.min(px.w / vb.w, px.h / vb.h) || 1;
  const label = Math.min(LABEL_MAX, Math.max(LABEL_MIN, LABEL_PX / pxPerM));
  // Handle hit areas are 17 cm on the plan; under a finger they never get smaller than a 52 px target.
  // Selection bar just above the selected object (screen px in the plan; the viewBox is fitted with "meet").
  // Objects without a position (walls, groups) get it at the top right instead.
  const toScreen = (q: Vec2) => ({ x: (px.w - vb.w * pxPerM) / 2 + (q.x - vb.x) * pxPerM, y: (px.h - vb.h * pxPerM) / 2 + (q.y - vb.y) * pxPerM });
  const barAt = sel && onLevel(sel) ? toScreen(sel.pos) : null;
  const handleR = window.matchMedia?.('(pointer: coarse)').matches ? Math.max(0.17, TOUCH_HIT_PX / pxPerM) : 0.17;
  const game = shown.game;
  const player = game?.playerActorId ? edited.actors.find((a) => a.id === game.playerActorId) : undefined;
  const playerOnLevel = player && onLevel(player.transform);
  const guides = game
    ? edgeGuides(
        shown,
        playerOnLevel ? actorPoseAt(edited, player, 0).pos : undefined,
        playerOnLevel ? actorPoseAt(edited, player, lastBeat).pos : undefined,
      )
    : {};

  // Layers that most renders don't touch are memoised, so React skips them: walls stay put while something
  // is dragged or playback runs, and nothing in the scene changes while panning or zooming (500-object target).
  // The deps are exactly what each layer reads.
  const envLayer = useMemo(
    () => env.map((e) => <EnvMark key={e.id} e={e} walls={walls} levels={shown.levels} cls={cls} />),
    [shown.environment, shown.levels, lid, showGame, selectedIds],
  );
  const objectLayer = useMemo(
    () => (
      <>
        {shown.props.map((p) => {
          const t = propTransform(shown, p, activeBeatId);
          if (!t || !onLevel(t)) return null;
          const state = p.hero ? stateAt(shown, p, activeBeatId) : undefined;
          return (
            <g key={p.id} data-id={p.id} data-locked={p.locked || undefined} className={cls(p.hero ? 'prop hero' : 'prop', p.id)} transform={place(t)}>
              <rect className="hit" x={-Math.max(0.22, (p.size?.w ?? 0) / 2)} y={-Math.max(0.22, (p.size?.d ?? 0) / 2)} width={Math.max(0.44, p.size?.w ?? 0)} height={Math.max(0.44, p.size?.d ?? 0)} />
              {p.size && <rect className="prop-size" x={-p.size.w / 2} y={-p.size.d / 2} width={p.size.w} height={p.size.d} />}
              <polygon className="prop-badge" points={p.hero ? HEX_HERO : HEX_DRESSING} />
              {p.hero && <path className="prop-glyph" d={ICONS[propGlyph(p.category)].d} transform={`scale(${GLYPH_SCALE}) translate(-12 -12)`} />}
              {p.hero && (
                <text className="label prop-label" y={-0.24} transform={`rotate(${-t.rot * DEG})`}>
                  {p.name}
                  {state ? ` · ${state}` : ''}
                </text>
              )}
            </g>
          );
        })}

        {shown.lights.filter((l) => onLevel(l.transform)).map((l) => {
          const note = beatT >= 0 && Number.isInteger(beatT) ? lightCueNote(edited, l.id, beatT) : undefined;
          return (
            <g key={l.id}>
              <g data-id={l.id} className={cls(l.on === false ? 'light off' : 'light', l.id)} transform={place(l.transform)}>
                <circle className="hit" r={0.25} />
                <path className="beam" d="M0.12 -0.1L0.4 -0.2M0.12 0L0.45 0M0.12 0.1L0.4 0.2" />
                <circle r={0.08} />
              </g>
              {note && (
                <text className="label cue-note" x={l.transform.pos.x} y={l.transform.pos.y + 0.45}>
                  {note}
                </text>
              )}
            </g>
          );
        })}

        {shown.extras.map((x) =>
          x.levelId !== lid ? null : x.kind === 'single' && x.transform ? (
            <g key={x.id} data-id={x.id} className={cls('extra', x.id)} transform={place(x.transform)}>
              <circle className="hit" r={0.25} />
              <circle r={0.1} />
            </g>
          ) : x.area && x.area.length > 2 ? (
            <CrowdMark key={x.id} x={x} area={x.area} cls={cls('extra-area', x.id)} />
          ) : null,
        )}
      </>
    ),
    [shown, lid, selectedIds, activeBeatId],
  );

  // Plan drawing switches: in the View menu and on the right-click menu of the floor.
  const viewItems: ViewItem[] = [
    { label: 'Ghosts', on: ghosts, set: setGhosts, title: 'Where everything that moves stands in the beat before (faint, dashed) and after (brighter) the picked one (onion skin)' },
    { label: 'Depth of field', on: showDof, set: setShowDof, title: 'DOF bands of every camera (selected = bright); focus follows beat marks' },
    { label: 'Full field of view', on: fullFov, set: setFullFov, title: 'Each camera’s view past the subject, faint, out to the walls or the edge of the floor' },
    { label: 'Backdrop', on: showBackdrop, set: setShowBackdrop, title: 'The image this level is drawn over (picked next to the Level list; set up in the Project panel → Backdrops)' },
    { label: 'Dimensions', on: dims, set: setDims, title: 'Lengths in metres: every wall segment, the outline being drawn, how far a dragged actor walks, the distance between two selected actors' },
    { label: 'Crew-safe zone', on: safeZone, set: setSafeZone, title: 'Floor behind the cameras (only the selected ones, if any are selected) that none of them sees: where crew and kit can stand' },
    { label: 'Snap to grid · 0.1 m', on: snap, set: setSnap, title: 'Moves and new points land on the 10 cm grid' },
    { label: 'Mouse wheel zooms', on: wheelZoom, set: setWheelZoom, title: 'On: wheel zooms, Shift+wheel pans. Off: wheel pans, pinch or Ctrl+wheel zooms' },
  ];

  return (
    <>
      <svg
        ref={svgRef}
        className={`plan tool-${tool} ${elev > 0 ? 'lvl-up' : elev < 0 ? 'lvl-down' : ''} ${gesture?.kind === 'pan' ? 'panning' : ''} ${scene.actors.some((a) => a.id === selectedId) ? 'actor-selected' : ''} ${scene.cameras.some((c) => c.id === selectedId) ? 'camera-selected' : ''} ${playhead !== null ? 'playing' : ''}`}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        style={{ '--label': `${label}px`, '--label-s': `${label * 0.82}px` } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => (planPointer.p = null)}
        onPointerCancel={(e) => {
          releaseTouch(e);
          cancelPress();
          setGesture(null);
          calibDown.current = null;
          setCalibShift(null);
        }}
        // Double-click ends an open wall (no need to close the room). Pointer events report detail = 0, so use dblclick.
        onContextMenu={(e) => {
          e.preventDefault();
          // Touch has its own long-press menu; while drawing an outline the menu would get in the way.
          if ((e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch' || draft.length > 0) return;
          cancelPress();
          setGesture(null); // Ctrl+click on a Mac also pressed the object
          setBarOpen(false);
          const t = (e.target as Element).closest('[data-id], [data-key], [data-mark], [data-qte]');
          const keyRef = t?.getAttribute('data-key')?.split('|');
          const markRef = t?.getAttribute('data-mark')?.split('|');
          const hitId = t?.getAttribute('data-id') ?? t?.getAttribute('data-qte');
          const rect = e.currentTarget.getBoundingClientRect();
          const at = { x: e.clientX - rect.left, y: e.clientY - rect.top, p: sp(toWorld(e.currentTarget, e.clientX, e.clientY)), touch: false };
          if (keyRef) {
            const beat = scene.beats.find((b) => b.id === keyRef[1]);
            setMenu({ ...at, title: `Path key · B${beat?.index ?? '?'}`, target: { kind: 'key', actorId: keyRef[0] ?? '', beatId: keyRef[1] ?? '' } });
          } else if (markRef) setMenu({ ...at, title: 'Focus mark', target: { kind: 'mark', camId: markRef[0] ?? '', markId: markRef[1] ?? '' } });
          else if (hitId) {
            if (!selectedIds.includes(hitId)) select(hitId);
            setMenu({ ...at, title: objectTitle(scene, hitId), target: { kind: 'object', id: hitId } });
          } else setMenu({ ...at, title: 'Floor', target: { kind: 'floor' } });
        }}
        onDoubleClick={(e) => {
          if ((tool === 'wall' && draft.length >= 2) || (tool === 'zone' && draft.length >= 1) || (crowdDraw && draft.length >= 3)) finishDraft(draft);
          else if (draft.length === 0 && selectedId && (e.target as Element).closest('[data-id]')) setBarOpen(true);
        }}
      >
        <defs>
          <pattern id="hatch" patternUnits="userSpaceOnUse" width={0.1} height={0.1} patternTransform="rotate(45)">
            <rect className="hatch-bg" width={0.1} height={0.1} />
            <line className="hatch-line" x1={0} y1={0} x2={0} y2={0.1} />
          </pattern>
          {floor && safe.length > 0 && (
            <mask id="safe-mask" maskUnits="userSpaceOnUse" x={floor.minX - 0.5} y={floor.minY - 0.5} width={floor.maxX - floor.minX + 1} height={floor.maxY - floor.minY + 1}>
              {safe.map((s) => (
                <polygon key={`b-${s.id}`} fill="white" points={s.behind} />
              ))}
              {safe.flatMap((s) => s.views.map((v, i) => <polygon key={`v-${s.id}-${i}`} fill="black" stroke="black" strokeWidth={CREW_MARGIN_M * 2} strokeLinejoin="round" points={v} />))}
            </mask>
          )}
          <BackdropFilters />
        </defs>
        {floor && <rect className="floor" x={floor.minX - 0.5} y={floor.minY - 0.5} width={floor.maxX - floor.minX + 1} height={floor.maxY - floor.minY + 1} />}
        {backdrop && backdropUrls[backdrop.id] && <BackdropImage b={backdrop} url={backdropUrls[backdrop.id]!} opacity={calib ? 0.85 : (level?.backdrop?.opacity ?? 0.5)} shift={calibShift} />}
        {grid}
        {floor && safe.length > 0 && <rect className="safe-zone" mask="url(#safe-mask)" x={floor.minX - 0.5} y={floor.minY - 0.5} width={floor.maxX - floor.minX + 1} height={floor.maxY - floor.minY + 1} />}

        {envLayer}

        {shown.groups
          .filter((g) => groupActive(g, activeBeatId))
          .map((g) => {
            const axis = groupAxis(shown, g);
            if (axis) {
              const [a, b] = axis;
              const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
              const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
              const p1 = { x: a.x - d.x * AXIS_EXT, y: a.y - d.y * AXIS_EXT };
              const p2 = { x: b.x + d.x * AXIS_EXT, y: b.y + d.y * AXIS_EXT };
              return (
                <g key={g.id} data-id={g.id} className={cls('group', g.id)} style={groupStyle(g.color)}>
                  <line className="hit-line" x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} />
                  <line className="axis-line" x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} />
                  <text className="label group-label" x={p2.x} y={p2.y - 0.08}>
                    180° · {g.name}
                  </text>
                </g>
              );
            }
            const ps = shown.actors.filter((x) => g.members.includes(x.id) && onLevel(x.transform)).map((x) => x.transform.pos);
            if (ps.length < 2) return null;
            const c = centroid(ps);
            const r = Math.max(...ps.map((q) => Math.hypot(q.x - c.x, q.y - c.y))) + 0.6;
            return (
              <g key={g.id} data-id={g.id} className={cls('group', g.id)} style={groupStyle(g.color)}>
                <circle className="hit-line" cx={c.x} cy={c.y} r={r} />
                <circle className="axis-line" cx={c.x} cy={c.y} r={r} />
                <text className="label group-label" x={c.x} y={c.y - r - 0.08}>
                  {g.name}
                </text>
              </g>
            );
          })}

        {farViews.map((v) => (
          <polygon key={`far-${v.id}`} className="frustum-far" points={v.points} />
        ))}
        {cams.map((c) => (
          <polygon key={`fr-${c.id}`} data-frustum={c.id} className={camCls('frustum', c.id)} points={frustumPoints(c)} />
        ))}

        {dofBands.map(({ c, rot, half, dof, focus, reach }) => (
          <g key={`dof-${c.id}`} className={c.id === selectedId ? 'dof' : 'dof other'}>
            <path className="dof-band" d={bandPath(c.transform.pos, rot, half, Math.min(dof.near, reach), Math.min(dof.far, reach))} />
            {focus < reach && <path className="focus-arc" d={bandPath(c.transform.pos, rot, half, focus, focus)} />}
          </g>
        ))}

        {compareShown && <VariantGhost scene={compareShown} current={shown} levelId={lid} label={variantLabel(compare.scene)} />}
        {previewShown && <VariantGhost scene={previewShown} current={shown} levelId={lid} label={historyPreview.file.slice(11, 16).replace('-', ':')} />}
        {ghosts &&
          playhead === null &&
          ghostsAt(edited, activeBeatId)
            .filter((g) => g.levelId === lid)
            .map((g) => (
              <g key={`ghost-${g.id}-${g.when}`} className={`ghost ${g.kind} ${g.when}`} aria-hidden="true">
                <line className="ghost-line" x1={g.pos.x} y1={g.pos.y} x2={g.now.x} y2={g.now.y} />
                <g transform={`translate(${g.pos.x} ${g.pos.y}) rotate(${g.rot * DEG})`}>
                  {g.kind === 'camera' ? <rect x={-0.15} y={-0.1} width={0.3} height={0.2} /> : <circle r={g.kind === 'actor' ? 0.2 : 0.14} />}
                  <line x1={g.kind === 'camera' ? 0.15 : 0.2} y1={0} x2={0.32} y2={0} />
                </g>
                <text className="label ghost-label" x={g.pos.x} y={g.pos.y - 0.26}>
                  B{g.beat}
                </text>
              </g>
            ))}
        {objectLayer}

        {edited.actors.filter((a) => onLevel(a.transform)).map((a) => (
          <g key={`path-${a.id}`} className={a.id === selectedId ? 'path-of selected-path' : 'path-of'}>
            <PathMark actor={{ ...a, transform: findTransform(shown, a.id) ?? a.transform }} beats={beats} activeBeatId={activeBeatId} />
          </g>
        ))}
        {edited.extras.map((x) =>
          x.transform && x.path && onLevel(x.transform) ? (
            <g key={`path-${x.id}`} className={x.id === selectedId ? 'path-of selected-path extra-path' : 'path-of extra-path'}>
              <PathMark actor={{ id: x.id, name: x.label, transform: findTransform(shown, x.id) ?? x.transform, path: x.path }} beats={beats} activeBeatId={activeBeatId} />
            </g>
          ) : null,
        )}
        {edited.cameras.map((c) =>
          c.move?.path && onLevel(c.transform) ? (
            <g key={`path-${c.id}`} className={c.id === selectedId ? 'path-of selected-path cam-path' : 'path-of cam-path'}>
              <PathMark actor={{ id: c.id, name: c.move.type, transform: findTransform(shown, c.id) ?? c.transform, path: c.move.path }} beats={beats} activeBeatId={activeBeatId} />
            </g>
          ) : null,
        )}

        {/* Attached cameras: a thin line to the actor they ride with. */}
        {shown.cameras.map((c) => {
          const a = c.attach && shown.actors.find((x) => x.id === c.attach!.actorId);
          return a && onLevel(c.transform) ? <line key={`attach-${c.id}`} className="attach-line" x1={c.transform.pos.x} y1={c.transform.pos.y} x2={a.transform.pos.x} y2={a.transform.pos.y} /> : null;
        })}

        {shown.actors.filter((a) => onLevel(a.transform)).map((a) => (
          <g key={a.id} data-id={a.id} className={cls(a.role === 'standIn' ? 'actor stand-in' : 'actor', a.id)} transform={`translate(${a.transform.pos.x} ${a.transform.pos.y})`}>
            <g transform={`rotate(${a.transform.rot * DEG})`}>
              <circle className="hit" r={0.35} />
              <circle r={0.15} />
              {showGame && shown.game?.playerActorId === a.id && <circle className="player-ring" r={0.24} />}
              <path d="M0.15 -0.08L0.32 0L0.15 0.08Z" />
            </g>
            <text className="actor-initial">{a.name.trim().charAt(0).toUpperCase()}</text>
            <text className="label" y={0.45}>
              {a.name}
              {a.standInFor ? ` · SI ${shown.actors.find((p) => p.id === a.standInFor)?.name ?? '?'}` : ''}
            </text>
          </g>
        ))}

        {cams.map((c) => {
          const info = shotInfo(shown, c);
          return (
            <g key={c.id} data-id={c.id} className={camCls('camera', c.id)} transform={`translate(${c.transform.pos.x} ${c.transform.pos.y})`}>
              <g transform={`rotate(${cameraRot(shown, c) * DEG})`}>
                <rect className="hit" x={-0.4} y={-0.25} width={0.65} height={0.5} />
                <rect x={-0.3} y={-0.1} width={0.3} height={0.2} />
                <rect x={0} y={-0.06} width={0.12} height={0.12} />
              </g>
              <text className="label cam-label" y={0.3}>
                {letters.has(c.id) ? `${letters.get(c.id)} · ` : ''}
                {c.lens.focal}
                {info ? ` · ${info.size}` : ''}
              </text>
            </g>
          );
        })}

        {selCam?.target.kind === 'point' && onLevel(selCam.transform) && (
          <g data-aim className="aim-point" transform={`translate(${selCam.target.p.x} ${selCam.target.p.y})`}>
            <circle className="hit" r={0.2} />
            <path d="M-0.12 0H0.12M0 -0.12V0.12" />
          </g>
        )}

        {selCam &&
          onLevel(selCam.transform) &&
          (selCam.focusMarks ?? []).map((m) => (
            <g key={m.id} data-mark={`${selCam.id}|${m.id}`} className={m.beatId && m.beatId === activeBeatId ? 'focus-mark active' : 'focus-mark'} transform={`translate(${m.pos.x} ${m.pos.y})`}>
              <circle className="hit" r={0.2} />
              <path d="M-0.1 -0.1L0.1 0.1M-0.1 0.1L0.1 -0.1" />
              <text className="label" y={0.14}>
                {imperial ? feetInches(markDistance(selCam, m)) : markDistance(selCam, m).toFixed(2)}
                {m.beatId ? ` · B${shown.beats.find((b) => b.id === m.beatId)?.index ?? '?'}` : ''}
              </text>
            </g>
          ))}

        {selMover?.path && (
          <g className={`path-of selected-path${selMover.kind === 'camera' ? ' cam-path' : selMover.kind === 'extra' ? ' extra-path' : ''}`}>
            <BendHandles id={selMover.id} path={selMover.path} />
          </g>
        )}
        {sel && onLevel(sel) && selEnv?.kind !== 'note' && (
          <g>
            <line className="handle-arm" x1={sel.pos.x} y1={sel.pos.y} x2={sel.pos.x + Math.cos(sel.rot) * HANDLE_DIST} y2={sel.pos.y + Math.sin(sel.rot) * HANDLE_DIST} />
            <g data-handle="rotate" transform={`translate(${sel.pos.x + Math.cos(sel.rot) * HANDLE_DIST} ${sel.pos.y + Math.sin(sel.rot) * HANDLE_DIST})`}>
              <circle className="hit" r={handleR} />
              <circle className="handle" r={0.07} />
            </g>
          </g>
        )}

        {showGame && game && (
          <g className="game">
            {triggerMarks(shown).map((m) => {
              if (m.kind === 'volume') {
                const z = shown.environment.find((e) => e.id === m.zoneId);
                if (z?.kind !== 'zone' || z.levelId !== lid) return null;
                const c = z.polygon.reduce((a, q) => ({ x: a.x + q.x / z.polygon.length, y: a.y + q.y / z.polygon.length }), { x: 0, y: 0 });
                return (
                  <text key={`t${m.step}`} className="label game-label trigger-step" x={c.x} y={c.y + 0.3}>
                    STEP {m.step}
                  </text>
                );
              }
              if (m.levelId !== lid) return null;
              const d = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);
              const dir = Math.atan2(m.to.y - m.from.y, m.to.x - m.from.x);
              const ray = (a: number) => `${m.from.x + Math.cos(a) * d},${m.from.y + Math.sin(a) * d}`;
              return (
                <g key={`t${m.step}`} className="look-at">
                  <path className="look-cone" d={`M${m.from.x},${m.from.y} L${ray(dir - m.halfAngle)} A${d},${d} 0 ${m.halfAngle > Math.PI / 2 ? 1 : 0} 1 ${ray(dir + m.halfAngle)} Z`} />
                  <line x1={m.from.x} y1={m.from.y} x2={m.to.x} y2={m.to.y} />
                  <text className="label game-label" x={(m.from.x + m.to.x) / 2} y={(m.from.y + m.to.y) / 2 - 0.12}>
                    STEP {m.step} · LOOK {m.seconds} s
                  </text>
                </g>
              );
            })}
            {guides.entry && game.entry.levelId === lid && (
              <g className="edge-guide">
                <line x1={guides.entry.lead[0].x} y1={guides.entry.lead[0].y} x2={guides.entry.lead[1].x} y2={guides.entry.lead[1].y} />
                {guides.entry.curve && <path d={cubicD(guides.entry.curve)} />}
                <Arrow className="edge-arrow" p={guides.entry.lead[1]} rot={game.entry.rot} />
              </g>
            )}
            {guides.exit && game.exit.levelId === lid && (
              <g className="edge-guide">
                {guides.exit.curve && <path d={cubicD(guides.exit.curve)} />}
                <line x1={guides.exit.lead[0].x} y1={guides.exit.lead[0].y} x2={guides.exit.lead[1].x} y2={guides.exit.lead[1].y} />
                <Arrow className="edge-arrow" p={guides.exit.lead[1]} rot={game.exit.rot} />
              </g>
            )}
            {[
              { k: 'entry', id: GAME_ENTRY, e: game.entry, name: '' },
              { k: 'exit', id: GAME_EXIT, e: game.exit, name: '' },
              ...(game.branches ?? []).flatMap((b) => (b.exit ? [{ k: 'exit', id: branchExitId(b.id), e: b.exit, name: ` · ${b.label}` }] : [])),
            ].map(({ k, id, e, name }) => {
              if (e.levelId !== lid) return null;
              return (
                <g key={id} data-id={id} className={cls(`game-edge ${k}`, id)} transform={`translate(${e.pos.x} ${e.pos.y})`}>
                  <g transform={`rotate(${e.rot * DEG})`}>
                    <circle className="hit" r={0.35} />
                    {k === 'entry' ? <circle r={0.2} /> : <rect x={-0.2} y={-0.2} width={0.4} height={0.4} />}
                    <path d="M-0.08 -0.1L0.06 0L-0.08 0.1" />
                  </g>
                  <text className="label game-label" y={0.42}>
                    {k === 'entry' ? 'IN' : 'OUT'}{name} · {e.characterState}
                  </text>
                </g>
              );
            })}
            {game.qtes.map((q) =>
              q.pos ? (
                <g key={q.id} data-qte={q.id} className={cls(q.beatId === activeBeatId ? 'qte active' : 'qte', q.id)} transform={`translate(${q.pos.x} ${q.pos.y})`}>
                  <circle className="hit" r={0.3} />
                  <path d="M0 -0.18L0.18 0L0 0.18L-0.18 0Z" />
                  <text className="label game-label" y={0.36}>
                    {qteLabel(q)} · B{shown.beats.find((b) => b.id === q.beatId)?.index ?? '?'}
                  </text>
                </g>
              ) : null,
            )}
            {(game.choices ?? []).map((c) =>
              c.pos ? (
                <g key={c.id} data-qte={c.id} className={cls(c.beatId === activeBeatId ? 'qte active' : 'qte', c.id)} transform={`translate(${c.pos.x} ${c.pos.y})`}>
                  <circle className="hit" r={0.3} />
                  <path d="M0 0.18V0L-0.15 -0.15M0 0L0.15 -0.15" />
                  <text className="label game-label" y={0.36}>
                    {choiceLabel(c)} · B{shown.beats.find((b) => b.id === c.beatId)?.index ?? '?'}
                  </text>
                </g>
              ) : null,
            )}
          </g>
        )}

        {selEnv && !selEnv.locked && isLine(selEnv) && <VertexHandles points={selEnv.points} hitR={handleR} />}
        {selEnv && !selEnv.locked && selEnv.kind === 'zone' && <VertexHandles points={selEnv.polygon} hitR={handleR} ring />}
        {selCrowd?.area && <VertexHandles points={selCrowd.area} hitR={handleR} ring />}
        {selOpeningSpan &&
          [selOpeningSpan.start, selOpeningSpan.end].map((q, i) => (
            <g key={i} data-oend={i} transform={`translate(${q.x} ${q.y})`}>
              <circle className="hit" r={handleR} />
              <circle className="handle" r={0.07} />
            </g>
          ))}

        {gesture?.kind === 'marquee' && gesture.to && (
          <rect
            className="marquee"
            x={Math.min(gesture.from.x, gesture.to.x)}
            y={Math.min(gesture.from.y, gesture.to.y)}
            width={Math.abs(gesture.to.x - gesture.from.x)}
            height={Math.abs(gesture.to.y - gesture.from.y)}
          />
        )}

        {draftLine.length > 0 && (
          <g className="draft">
            <polyline points={draftLine.map((q) => `${q.x},${q.y}`).join(' ')} />
            {draft[0] && draft.length >= 2 && <circle className="draft-close" cx={draft[0].x} cy={draft[0].y} r={CLOSE_DIST} />}
          </g>
        )}
        {dims && <Dimensions shown={shown} edited={edited} levelId={lid} label={label} draftLine={draftLine} selectedIds={selectedIds} beatId={activeBeatId} moving={moving} />}
        {calib && <CalibrationMarks points={calibPts} r={label * 0.35} />}
        {typed && (
          <text className="label dim typed" x={(cursor ?? draft.at(-1))?.x} y={((cursor ?? draft.at(-1))?.y ?? 0) - label * 1.6}>
            {typed} m ↵
          </text>
        )}
      </svg>

      {menu ? (
        <ContextMenu
          // Touch: above the finger so it doesn't cover the menu; mouse: beside the pointer (clear of the object clicked), down or (low on the plan) up, kept on screen.
          style={
            menu.touch
              ? { left: menu.x, top: menu.y }
              : {
                  left: menu.x + MENU_GAP + MENU_W <= px.w ? menu.x + MENU_GAP : Math.max(menu.x - MENU_GAP - MENU_W, 8),
                  transform: 'none',
                  overflowY: 'auto',
                  ...(menu.y > px.h / 2 ? { bottom: px.h - menu.y, maxHeight: menu.y - 8 } : { top: menu.y, maxHeight: px.h - menu.y - 8 }),
                }
          }
          title={menu.title}
          target={menu.target}
          p={menu.p}
          levelId={lid}
          view={viewItems}
          onFit={() => setVb(fitBounds(sceneBounds(scene, lid), 1, DOCK_SHARE))}
          onCenter={(q) => setVb((v) => ({ ...v, x: q.x - v.w / 2, y: q.y - v.h / 2 }))}
          onAddMoment={addMoment}
          onClose={closeMenu}
        />
      ) : (
        selectedId &&
        barOpen &&
        (!gesture || gesture.kind === 'pan') && (
          <SelectionBar
            onHover={setBarHover}
            className={barAt ? 'anchored' : 'fixed'}
            style={barAt ? { left: Math.min(Math.max(barAt.x, 8), px.w - 8), top: Math.max(barAt.y - BAR_GAP_M * pxPerM, 64) } : undefined}
          />
        )
      )}
      <div className="plan-overlay">
        {scene.levels.length > 1 && (
          <select className="level-select mono" aria-label="Level" value={lid} onChange={(e) => setLevelId(e.target.value)}>
            {scene.levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} {fmtElev(l.elevation)} M
              </option>
            ))}
          </select>
        )}
        {/* Hidden while lining up: the image is then drawn at a fixed opacity, whatever the level picked. */}
        {!calib && (
          <BackdropPick
            backdrops={backdrops ?? []}
            picked={level?.backdrop}
            onPick={(id) => apply((s) => setLevelBackdrop(s, lid, id))}
            onOpacity={(v) => level?.backdrop && apply((s) => setLevelBackdrop(s, lid, level.backdrop!.id, v))}
          />
        )}
        <ViewMenu items={viewItems} />
        {compare && (
          <button type="button" className="beat compare-chip mono" aria-pressed onClick={() => setCompareWith(null)} title="Comparing with another variant (outlines). Click to stop; pick another in the top bar Variant menu">
            vs {variantLabel(compare.scene)} ×
          </button>
        )}
        {calib && (
          <CalibrationBar
            b={calib}
            points={calibPts}
            onLength={(m) => {
              saveBackdrop(calibrateBackdrop(calib, calibPts[0]!, calibPts[1]!, m));
              setCalibPts([]);
            }}
            onRotate={(rot) => saveBackdrop(rotateBackdrop(calib, rot))}
            onDone={() => {
              // A level with no backdrop yet is drawn over the one just lined up.
              if (!level?.backdrop) apply((s) => setLevelBackdrop(s, lid, calib.id));
              useProjectStore.getState().setCalibrating(null);
            }}
          />
        )}
        {/* Options of the active tool, only while they apply. */}
        <div className="beats tool-options" role="group" aria-label="Tool options">
          {draft.length >= 2 && (
            <button type="button" className="beat" onClick={() => finishDraft(draft)} title="Finish the outline (Enter or double-click)">
              Finish
            </button>
          )}
          {draft.length > 0 && (
            <button type="button" className="beat" onClick={() => setDraft([])} title="Drop the outline (Esc)">
              Cancel
            </button>
          )}
          {/* No keyboard on a tablet: these stand in for holding Shift / Alt (desktop has the real keys). */}
          <button type="button" className="beat touch-only" aria-pressed={shiftLatch} onClick={() => setShiftLatch(!shiftLatch)} title="Acts as Shift held: extra, set dressing, 15° steps">
            Shift
          </button>
          <button type="button" className="beat touch-only" aria-pressed={altLatch} onClick={() => setAltLatch(!altLatch)} title="Acts as Alt held: tap a path key or focus mark to remove it">
            Alt
          </button>
          {tool === 'actor' &&
            (['actor', 'crowd'] as const).map((k) => (
              <button key={k} type="button" className="beat" aria-pressed={actorMode === k} onClick={() => setActorMode(k)}>
                {k === 'actor' ? 'Actor' : 'Crowd area'}
              </button>
            ))}
          {tool === 'stairs' &&
            (['stairs', 'ramp', 'ladder'] as const).map((k) => (
              <button key={k} type="button" className="beat" aria-pressed={flightKind === k} onClick={() => setFlightKind(k)}>
                {k === 'stairs' ? 'Stairs' : k === 'ramp' ? 'Ramp' : 'Ladder'}
              </button>
            ))}
          {tool === 'wall' && (
            <>
              <button type="button" className="beat" aria-pressed={drawMode === 'wall'} onClick={() => setDrawMode('wall')}>
                Wall
              </button>
              <button type="button" className="beat" aria-pressed={drawMode === 'contour'} onClick={() => setDrawMode('contour')}>
                Contour
              </button>
              <button type="button" className="beat" aria-pressed={drawMode === 'levelEdge'} onClick={() => setDrawMode('levelEdge')} title="Level edge: where this floor drops to a lower one (balcony, mezzanine); ticks show the lower side">
                Level edge
              </button>
            </>
          )}
        </div>
      </div>
      {/* Bottom dock: tool hint (fades), the picked beat's fields, and the one beat bar (timeline). */}
      <div className="plan-dock">
        {TOOL_HINTS[tool] && (
          <div className={hintShown ? 'tool-hint' : 'tool-hint faded'} role="status">
            <span className="mono">{keyOf(`tool.${tool}`)}</span> {ICONS[tool].label} · {TOOL_HINTS[tool]}
          </div>
        )}
        {activeBeat && playhead === null && (
          <div className="beats beat-edit" role="group" aria-label={`Beat B${activeBeat.index}`}>
            <span className="beat-badge mono">B{activeBeat.index}</span>
            <input
              key={`${activeBeat.id}:${activeBeat.label}`}
              className="beat-label"
              defaultValue={activeBeat.label}
              aria-label={`Beat B${activeBeat.index} name`}
              onKeyDown={blurOnEnter}
              onBlur={(e) => {
                const label = e.target.value.trim();
                if (label && label !== activeBeat.label) apply((s) => renameBeat(s, activeBeat.id, label));
              }}
            />
            {(['start', 'duration'] as const).map((k) => (
              <label key={`${activeBeat.id}:${k}:${activeBeat[k] ?? ''}`} className="beat-time-field">
                <span className="label">{k === 'start' ? 'Start' : 'Length'}</span>
                <input
                  className="beat-time mono"
                  type="text"
                  inputMode="decimal"
                  placeholder={k === 'start' ? 'auto' : '1.5'}
                  defaultValue={activeBeat[k] ?? ''}
                  aria-label={`Beat B${activeBeat.index} ${k} in seconds`}
                  title={k === 'start' ? 'Start, seconds from scene start (empty = right after the beat before)' : "Length in seconds (or drag the beat's right edge on the timeline)"}
                  onKeyDown={decimalKeys(0.5)}
                  onBlur={(e) => {
                    const n = parseDecimal(e.target.value);
                    const v = e.target.value.trim() === '' ? undefined : Number.isFinite(n) && n >= 0 ? n : activeBeat[k];
                    if (v !== activeBeat[k]) apply((s) => setBeatTiming(s, activeBeat.id, { [k]: v }));
                  }}
                />
              </label>
            ))}
            <button type="button" className="beat" aria-label="Move beat earlier" title="Move beat earlier" disabled={beats[0]?.id === activeBeat.id} onClick={() => apply((s) => moveBeat(s, activeBeat.id, -1))}>
              ‹
            </button>
            <button type="button" className="beat" aria-label="Move beat later" title="Move beat later" disabled={beats.at(-1)?.id === activeBeat.id} onClick={() => apply((s) => moveBeat(s, activeBeat.id, 1))}>
              ›
            </button>
            <button
              type="button"
              className="beat"
              aria-label={`Delete beat B${activeBeat.index}`}
              title="Delete beat (its path keys, prop states and QTEs go too; undo brings them back)"
              disabled={beats.length < 2}
              onClick={() => {
                const i = beats.findIndex((b) => b.id === activeBeat.id);
                apply((s) => deleteBeat(s, activeBeat.id));
                setActiveBeat((beats[i + 1] ?? beats[i - 1])?.id ?? null);
              }}
            >
              ×
            </button>
          </div>
        )}
        <Timeline
          spans={spans}
          sec={playSec ?? spans.find((b) => b.id === activeBeatId)?.start ?? 0}
          activeBeatId={activeBeatId}
          keys={selectedId ? keyedBeats(edited, selectedId) : []}
          movers={movers}
          qtes={showGame ? [...(scene.game?.qtes ?? []), ...(scene.game?.choices ?? [])] : undefined}
          selectedId={selectedId}
          onQtePick={select}
          onQteAt={(id, at) => apply((s) => (s.game?.choices?.some((c) => c.id === id) ? updateChoice(s, id, { at }) : updateQte(s, id, { at })))}
          speed={speed}
          onSpeed={setSpeed}
          onScrub={scrub}
          onQteMenu={(id, cx, cy) => {
            const r = svgRef.current!.getBoundingClientRect();
            select(id);
            setMenu({ x: cx - r.left, y: cy - r.top, p: { x: 0, y: 0 }, title: objectTitle(scene, id), target: { kind: 'object', id }, touch: true });
          }}
          onBeatMenu={(id, cx, cy, at) => {
            const r = svgRef.current!.getBoundingClientRect();
            const b = beats.find((x) => x.id === id);
            // Opens above the pointer (the bar sits at the bottom of the plan).
            setMenu({ x: cx - r.left, y: cy - r.top, p: { x: 0, y: 0 }, title: `Beat B${b?.index ?? '?'}`, target: { kind: 'beat', beatId: id, at }, touch: true });
          }}
          onPick={(id) => {
            setActiveBeat(id);
            if (playing) setPlaySec(spans.find((b) => b.id === id)?.start ?? 0);
            else stopPlay();
          }}
          onDuration={(id, seconds) => apply((s) => setBeatDuration(s, id, seconds))}
          onStart={(id, seconds) => apply((s) => setBeatStart(s, id, seconds))}
          previewStart={(id, seconds) => beatSpans(setBeatStart(scene, id, seconds))}
          before={
            <>
              <button type="button" className="beat play" aria-pressed={playing} aria-label={playing ? 'Pause' : 'Play beats'} title={playing ? 'Pause (Space)' : 'Play the beats (Space): actors walk, cameras follow'} disabled={beats.length < 2} onClick={togglePlay}>
                {playing ? '❚❚' : '▶'}
              </button>
              {playhead !== null && (
                <button type="button" className="beat play" aria-label="Stop playback" title="Stop: back to editing the picked beat" onClick={stopPlay}>
                  ■
                </button>
              )}
            </>
          }
          after={
            <button
              type="button"
              className="beat mono"
              title="New beat"
              aria-label="New beat"
              onClick={() => {
                const { id } = addBeat(scene);
                apply((s) => addBeat(s).scene);
                setActiveBeat(id);
              }}
            >
              +
            </button>
          }
        />
      </div>
    </>
  );
}

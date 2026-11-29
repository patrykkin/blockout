import type { Id, Light, LightCue, Scene, Vec2 } from './types';

/** L tool: a fresnel at pos aimed along +x; type, colour and intensity are set in the inspector. */
export function addLight(scene: Scene, id: Id, pos: Vec2, levelId: Id): Scene {
  return { ...scene, lights: [...scene.lights, { id, kind: 'fresnel', transform: { pos, rot: 0, levelId } }] };
}

/** Edit a light's fields; an undefined value clears that optional field. */
export function updateLight(scene: Scene, id: Id, patch: Partial<Pick<Light, 'kind' | 'label' | 'colorTempK' | 'intensity'>>): Scene {
  return {
    ...scene,
    lights: scene.lights.map((l) => {
      if (l.id !== id) return l;
      const next: Light = { ...l, ...patch };
      for (const k of ['label', 'colorTempK', 'intensity'] as const) if (k in patch && patch[k] === undefined) delete next[k];
      return next;
    }),
  };
}

/** What a light does at one beat: switched on, level, colour, and the cue note when the change is in that beat. */
export interface LightState {
  on: boolean;
  intensity: number;
  colorTempK: number;
  note?: string;
}

const DEFAULT_K = 5600;
const order = (scene: Scene) => [...scene.beats].sort((a, b) => a.index - b.index).map((b) => b.id);

/** The light at beat number `i` (0-based, in play order): its placed values, changed by every cue up to that beat. */
function restState(scene: Scene, light: Light, i: number): LightState {
  const ids = order(scene);
  const st: LightState = { on: light.on !== false, intensity: light.intensity ?? 1, colorTempK: light.colorTempK ?? DEFAULT_K };
  for (const c of [...(light.cues ?? [])].sort((a, b) => ids.indexOf(a.beatId) - ids.indexOf(b.beatId))) {
    const at = ids.indexOf(c.beatId);
    if (at < 0 || at > i) continue;
    if (c.on !== undefined) st.on = c.on;
    if (c.intensity !== undefined) st.intensity = c.intensity;
    if (c.colorTempK !== undefined) st.colorTempK = c.colorTempK;
    st.note = at === i ? c.note : undefined;
  }
  return st;
}

/**
 * The light at beat time `t`: level and colour fade from one beat to the next during playback,
 * a switch happens when the next beat starts.
 */
export function lightStateAt(scene: Scene, light: Light, t: number): LightState {
  const last = Math.max(0, scene.beats.length - 1);
  const tt = Math.min(Math.max(t, 0), last);
  const i = Math.floor(tt);
  const f = tt - i;
  const a = restState(scene, light, i);
  if (f === 0 || i >= last) return a;
  const b = restState(scene, light, i + 1);
  const mix = (x: number, y: number) => x + (y - x) * f;
  return { on: a.on, intensity: mix(a.intensity, b.intensity), colorTempK: Math.round(mix(a.colorTempK, b.colorTempK)) };
}

/** Change a light's cue in one beat (undefined clears that part); a cue with nothing left is removed. */
export function setLightCue(scene: Scene, id: Id, beatId: Id, patch: Partial<Omit<LightCue, 'beatId'>>): Scene {
  return {
    ...scene,
    lights: scene.lights.map((l) => {
      if (l.id !== id) return l;
      const old = l.cues?.find((c) => c.beatId === beatId) ?? { beatId };
      const cue: LightCue = { ...old, ...patch };
      for (const k of ['on', 'intensity', 'colorTempK', 'note'] as const) if (cue[k] === undefined || cue[k] === '') delete cue[k];
      const rest = (l.cues ?? []).filter((c) => c.beatId !== beatId);
      const cues = Object.keys(cue).length > 1 ? [...rest, cue] : rest;
      const { cues: _old, ...base } = l;
      return cues.length > 0 ? { ...base, cues } : base;
    }),
  };
}

/**
 * Edit switch / level / colour with a beat picked: it becomes that beat's cue (auto-key), so the beats before keep
 * theirs. With no beat, or in the first beat without a cue of its own, the light as placed changes.
 */
export function editLightInBeat(scene: Scene, id: Id, patch: Partial<Pick<LightCue, 'on' | 'intensity' | 'colorTempK'>>, beatId: Id | null): Scene {
  const light = scene.lights.find((l) => l.id === id);
  const ids = order(scene);
  const i = beatId ? ids.indexOf(beatId) : -1;
  if (!light || i < 0 || (i === 0 && !light.cues?.some((c) => c.beatId === beatId))) {
    const { on, ...rest } = patch;
    const s = updateLight(scene, id, rest);
    if (on === undefined) return s;
    return { ...s, lights: s.lights.map((l) => (l.id !== id ? l : on ? (({ on: _x, ...r }) => r)(l) : { ...l, on: false })) };
  }
  return setLightCue(scene, id, beatId!, patch);
}

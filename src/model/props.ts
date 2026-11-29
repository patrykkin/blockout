import type { Id, Prop, Scene, Transform, Vec2 } from './types';

export type Slot = NonNullable<Prop['attachedTo']>['slot'];

/** Where a held prop sits relative to the actor, in the actor's frame (facing +x, right hand = +y). */
const SLOT_OFFSET: Record<Slot, Vec2> = {
  handR: { x: 0.05, y: 0.22 },
  handL: { x: 0.05, y: -0.22 },
  belt: { x: 0.12, y: 0 },
  pocket: { x: -0.02, y: 0.17 },
  back: { x: -0.2, y: 0 },
};

export const SLOT_LABEL: Record<Slot, string> = {
  handR: 'Right hand',
  handL: 'Left hand',
  belt: 'Pas',
  pocket: 'Pocket',
  back: 'Plecy',
};

function mapProp(scene: Scene, id: Id, fn: (p: Prop) => Prop): Scene {
  const i = scene.props.findIndex((p) => p.id === id);
  if (i < 0) return scene;
  const props = scene.props.slice();
  props[i] = fn(props[i]!);
  return { ...scene, props };
}

/** Hero props are tracked for continuity; set dressing is just furniture of the shot. */
export function addProp(scene: Scene, id: Id, pos: Vec2, levelId: Id, hero: boolean): Scene {
  const n = scene.props.filter((p) => p.hero === hero).length + 1;
  const prop: Prop = { id, name: hero ? `Prop ${n}` : `Dressing ${n}`, hero, transform: { pos, rot: 0, levelId } };
  return { ...scene, props: [...scene.props, prop] };
}

export function updateProp(scene: Scene, id: Id, patch: Partial<Pick<Prop, 'name' | 'hero' | 'category' | 'quantity' | 'locked' | 'game' | 'size'>>): Scene {
  return mapProp(scene, id, (p) => ({ ...p, ...patch }));
}

/** Pick a library item: category and footprint; the name too while it is still the automatic "Prop 3". */
export function propFromLibrary(scene: Scene, id: Id, item: { label: string; category: string; size: { w: number; d: number } }): Scene {
  return mapProp(scene, id, (p) => ({ ...p, category: item.category, size: { ...item.size }, ...(/^(Prop|Dressing) \d+$/.test(p.name) ? { name: item.label } : {}) }));
}

/** Lock (or unlock) every set-dressing prop at once; hero props stay movable. */
export function lockDressing(scene: Scene, locked: boolean): Scene {
  return {
    ...scene,
    props: scene.props.map((p) => {
      if (p.hero || !!p.locked === locked) return p;
      if (locked) return { ...p, locked: true };
      const { locked: _l, ...rest } = p;
      return rest;
    }),
  };
}

type Holder = NonNullable<Prop['attachedTo']>;

/** Who holds the prop in a beat: the scene-start holder, then the latest hand-over at or before the beat. Null beat = scene start. */
export function holderAt(scene: Scene, p: Prop, beatId: Id | null): Holder | null {
  let h: Holder | null = p.attachedTo ?? null;
  if (!beatId || !p.holders) return h;
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  for (const b of beats.slice(0, beats.findIndex((x) => x.id === beatId) + 1)) if (b.id in p.holders) h = p.holders[b.id] ?? null;
  return h;
}

function slotTransform(scene: Scene, h: Holder): Transform | undefined {
  const actor = scene.actors.find((a) => a.id === h.actorId);
  if (!actor) return undefined;
  const { pos, rot, levelId } = actor.transform;
  const o = SLOT_OFFSET[h.slot];
  return {
    pos: { x: pos.x + o.x * Math.cos(rot) - o.y * Math.sin(rot), y: pos.y + o.x * Math.sin(rot) + o.y * Math.cos(rot) },
    rot,
    levelId,
  };
}

/** Plan position in a beat: the holder's slot when held, else its own transform (a prop held from the start and put down stays at the first holder). */
export function propTransform(scene: Scene, p: Prop, beatId: Id | null = null): Transform | undefined {
  const h = holderAt(scene, p, beatId);
  if (h) return slotTransform(scene, h) ?? p.transform;
  return p.transform ?? (p.attachedTo ? slotTransform(scene, p.attachedTo) : undefined);
}

/** Drop a prop on an actor: before any beat / in the first beat it is held from the start, later it is a hand-over in that beat. */
export function giveProp(scene: Scene, id: Id, actorId: Id, beatId: Id | null, slot: Slot = 'handR'): Scene {
  const first = [...scene.beats].sort((a, b) => a.index - b.index)[0];
  if (!beatId || beatId === first?.id) return attachProp(scene, id, actorId, slot);
  return setHolderInBeat(scene, id, beatId, { actorId, slot });
}

/** Hand the prop over in a beat (or put it down: null); undefined removes the hand-over so the beat keeps the holder before it. */
export function setHolderInBeat(scene: Scene, id: Id, beatId: Id, holder: Holder | null | undefined): Scene {
  return mapProp(scene, id, (p) => {
    const { [beatId]: _old, ...others } = p.holders ?? {};
    const holders = holder === undefined ? others : { ...others, [beatId]: holder };
    const { holders: _h, ...rest } = p;
    return Object.keys(holders).length > 0 ? { ...rest, holders } : rest;
  });
}

/** Put the prop in an actor's hand/belt/…; it then follows the actor. */
export function attachProp(scene: Scene, id: Id, actorId: Id, slot: Slot): Scene {
  return mapProp(scene, id, (p) => {
    const { transform: _t, ...rest } = p;
    return { ...rest, attachedTo: { actorId, slot } };
  });
}

/** Drop the prop where it is now (at the actor's slot). */
export function detachProp(scene: Scene, id: Id): Scene {
  return mapProp(scene, id, (p) => {
    const t = propTransform(scene, p);
    const { attachedTo: _a, ...rest } = p;
    return t ? { ...rest, transform: t } : rest;
  });
}

/** Continuity state for one beat; empty text clears it. */
export function setPropState(scene: Scene, id: Id, beatId: Id, state: string): Scene {
  return mapProp(scene, id, (p) => {
    const { [beatId]: _old, ...others } = p.states ?? {};
    const states = state ? { ...others, [beatId]: state } : others;
    const { states: _s, ...rest } = p;
    return Object.keys(states).length > 0 ? { ...rest, states } : rest;
  });
}

/** State in a beat = the latest state set at or before it (a full mug stays full until someone drinks). */
export function stateAt(scene: Scene, p: Prop, beatId: Id | null): string | undefined {
  if (!p.states) return undefined;
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const upTo = beatId ? beats.findIndex((b) => b.id === beatId) : beats.length - 1;
  let state: string | undefined;
  for (const b of beats.slice(0, upTo + 1)) state = p.states[b.id] ?? state;
  return state;
}

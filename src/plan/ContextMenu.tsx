import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { Id, Opening, Scene, Vec2, WallType } from '../model/types';
import { addActor, partnerOf, removePathKey, setPathKey } from '../model/actors';
import { addCamera, aimCamera, cameraRot, moveCamera, setCameraRot } from '../model/camera';
import { attachCamera, detachCamera, poseAtBeat } from '../model/playback';
import { addBeat, deleteBeat, moveBeat } from '../model/beats';
import { quickCamera, updateGroup, type QuickShot } from '../model/groups';
import { GAME_ENTRY, GAME_EXIT, QTE_MODES, addBranch, addBranchExit, addZone, branchExitId, placeEdge, updateBranch, updateChoice, updateQte } from '../model/game';
import { addProp, giveProp, holderAt, propTransform, setPropState, stateAt, updateProp } from '../model/props';
import { addLight, editLightInBeat, setLightCue } from '../model/lights';
import { addMarkAtFocus, removeFocusMark } from '../model/focus';
import { addNote, addOpening, insertPointAt, slideOpening, updateEnv } from '../model/walls';
import { canDuplicate, duplicateAt, duplicatePrefix, findTransform, newId } from '../model/scene';
import { pasteClipboard } from '../store/actions';
import { setupLetters } from '../model/naming';
import { rollTogether, setupsOf, splitFromSetup } from '../model/setups';
import { shootFirst } from '../model/setupOrder';
import { useSceneStore } from '../store/sceneStore';
import { keyOf } from '../ui/commands';
import { SelectionBar } from './SelectionBar';
import type { ViewItem } from './ViewMenu';
import { useProjectStore } from '../store/projectStore';
import { variantLabel, variantsOf } from '../model/variants';

/** What was right-clicked (or long-pressed) on the plan. */
export type MenuTarget = { kind: 'object'; id: Id } | { kind: 'key'; actorId: Id; beatId: Id } | { kind: 'mark'; camId: Id; markId: Id } | { kind: 'beat'; beatId: Id; at?: number } | { kind: 'floor' };

/** Props this close to an actor are offered to them ("Take"). */
const NEAR_PROP = 1.5;
/** A duplicate lands this far right of the original, metres. */
const DUP_OFFSET = 0.5;

const QUICK_SHOTS: Array<{ shot: QuickShot; label: string }> = [
  { shot: 'master', label: 'Master' },
  { shot: 'ots', label: 'OTS' },
  { shot: 'single', label: 'Single' },
];
const WALL_TYPES: Array<{ type: WallType; label: string }> = [
  { type: 'full', label: 'Full' },
  { type: 'half', label: 'Half' },
  { type: 'glass', label: 'Glass' },
];
const OPENINGS: Array<{ kind: Opening['kind']; label: string; prefix: string }> = [
  { kind: 'door', label: 'Door', prefix: 'd' },
  { kind: 'window', label: 'Window', prefix: 'win' },
  { kind: 'gate', label: 'Gate', prefix: 'g' },
];

/** Close a menu on Esc or a press anywhere outside it (`onClose` should be stable). */
export function useDismiss(onClose: () => void) {
  useEffect(() => {
    const away = (e: Event) => !(e.target instanceof Element && e.target.closest('.menu')) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
}

/**
 * Right-click (long-press on touch) menu on the plan: what you can do with the thing under the pointer,
 * without switching tools. Built on the selection bar, so lens keys, rig, coverage and Delete come along.
 * Every item is one undo step.
 */
export function ContextMenu({
  style,
  title,
  target,
  p,
  levelId,
  view,
  onFit,
  onCenter,
  onAddMoment,
  onClose,
}: {
  style: CSSProperties;
  title: string;
  target: MenuTarget;
  /** Plan point under the pointer (snapped). */
  p: Vec2;
  levelId: Id;
  /** The plan's drawing switches (same as the View menu). */
  view: ViewItem[];
  onFit: () => void;
  onCenter: (p: Vec2) => void;
  /** Adds a QTE / Choice `at` seconds into a beat (Game mode, beat bar). */
  onAddMoment?: (kind: 'qte' | 'choice', beatId: Id, at: number) => void;
  onClose: () => void;
}) {
  const { history, apply, select, selectedId, selectedIds, activeBeatId, setActiveBeat, clipboard, setClipboard, showGame, setTool } = useSceneStore();
  const scene = history.present;
  const beat = scene.beats.find((b) => b.id === activeBeatId);
  const { scenes, currentFile, compareWith, setCompareWith } = useProjectStore();
  const otherVariants = currentFile ? variantsOf(scenes, scene).filter((e) => e.file !== currentFile) : [];

  useDismiss(onClose);

  /** Apply one edit and close; `pick` = the new object to select. */
  const run = (f: (s: Scene) => Scene, pick?: Id) => () => {
    apply(f);
    if (pick) select(pick);
    onClose();
  };
  /** `key` = its keyboard shortcut, shown on the button. */
  const btn = (label: string, onClick: () => void, extra: { title?: string; pressed?: boolean; disabled?: boolean; mono?: boolean; key?: string } = {}) => (
    <button key={label} className={extra.mono ? 'btn mono' : 'btn'} type="button" title={extra.title} aria-pressed={extra.pressed} disabled={extra.disabled} onClick={onClick}>
      {label}
      {extra.key && <kbd>{extra.key}</kbd>}
    </button>
  );
  const row = (label: string, items: ReactNode[]) =>
    items.length > 0 && (
      <div className="menu-row" key={label}>
        <span className="label">{label}</span>
        {items}
      </div>
    );
  const onLevel = <T extends { transform: { levelId: Id } }>(list: T[]) => list.filter((o) => o.transform.levelId === levelId);
  const copyItems = (id: Id) => {
    if (!canDuplicate(scene, id)) return [];
    const prop = scene.props.find((x) => x.id === id);
    const from = (prop ? propTransform(scene, prop, activeBeatId) : findTransform(scene, id))?.pos ?? p; // a held prop: where its holder stands
    const dupId = newId(scene, duplicatePrefix(scene, id));
    return [
      btn('Duplicate', run((s) => duplicateAt(s, id, dupId, { x: from.x + DUP_OFFSET, y: from.y }, levelId), dupId), { title: 'Copy next to it' }),
      btn('Copy', () => (setClipboard(id), onClose()), { title: `Paste: right-click empty floor, or ${keyOf('paste')}` }),
    ];
  };

  let rows: ReactNode[] = [];

  if (target.kind === 'beat') {
    const order = [...scene.beats].sort((a, b) => a.index - b.index);
    const i = order.findIndex((b) => b.id === target.beatId);
    const b = order[i];
    rows = b
      ? [
          row(`B${b.index} · ${b.label}`, [
            btn('Edit this beat', () => (setActiveBeat(b.id), onClose()), { disabled: b.id === activeBeatId, title: 'Pick it: moves and changes on the overhead are keyed in it' }),
            btn('Earlier', run((s) => moveBeat(s, b.id, -1)), { disabled: i === 0 }),
            btn('Later', run((s) => moveBeat(s, b.id, 1)), { disabled: i === order.length - 1 }),
          ]),
          ...(showGame && onAddMoment
            ? [
                row(`Game · ${(target.at ?? 0).toFixed(1)} s`, [
                  btn('Add QTE here', () => (onAddMoment('qte', b.id, target.at ?? 0), onClose()), { key: keyOf('tool.qte'), title: 'A quick-time event at this moment of the beat (Q adds one at the playhead)' }),
                  btn('Add Choice here', () => (onAddMoment('choice', b.id, target.at ?? 0), onClose()), { key: keyOf('tool.choice'), title: 'A dialogue choice at this moment of the beat (D adds one at the playhead)' }),
                ]),
              ]
            : []),
          row('Beats', [
            btn('New beat at the end', () => {
              const { id: nid } = addBeat(scene);
              apply((s) => addBeat(s).scene);
              setActiveBeat(nid);
              onClose();
            }),
            btn('Delete beat', () => {
              apply((s) => deleteBeat(s, b.id));
              if (b.id === activeBeatId) setActiveBeat((order[i + 1] ?? order[i - 1])?.id ?? null);
              onClose();
            }, { disabled: order.length < 2, title: 'Its path keys, cues, prop states and QTEs go too; undo brings them back' }),
          ]),
        ]
      : [];
  } else if (target.kind === 'key') {
    const b = scene.beats.find((x) => x.id === target.beatId);
    rows = [
      row('Path key', [
        btn('Remove key', run((s) => removePathKey(s, target.actorId, target.beatId))),
        btn(`Go to B${b?.index ?? '?'}`, () => (setActiveBeat(target.beatId), onClose()), { disabled: !b || b.id === activeBeatId }),
      ]),
    ];
  } else if (target.kind === 'mark') {
    const mark = scene.cameras.find((c) => c.id === target.camId)?.focusMarks?.find((m) => m.id === target.markId);
    const b = scene.beats.find((x) => x.id === mark?.beatId);
    rows = [
      row('Focus mark', [
        btn('Remove mark', run((s) => removeFocusMark(s, target.camId, target.markId))),
        ...(b ? [btn(`Go to B${b.index}`, () => (setActiveBeat(b.id), onClose()), { disabled: b.id === activeBeatId })] : []),
      ]),
    ];
  } else if (target.kind === 'floor') {
    const ids = { a: newId(scene, 'a'), c: newId(scene, 'c'), lt: newId(scene, 'lt'), p: newId(scene, 'p'), n: newId(scene, 'n'), z: newId(scene, 'z') };
    const mover = scene.actors.find((a) => a.id === selectedId) ?? scene.extras.find((x) => x.id === selectedId && x.transform);
    const cam = scene.cameras.find((c) => c.id === selectedId);
    rows = [
      row('Add here', [
        btn('Actor', run((s) => addActor(s, ids.a, p, levelId), ids.a), { key: keyOf('tool.actor') }),
        btn('Camera', run((s) => addCamera(s, ids.c, p, levelId), ids.c), { key: keyOf('tool.camera') }),
        btn('Light', run((s) => addLight(s, ids.lt, p, levelId), ids.lt), { key: keyOf('tool.light') }),
        btn('Prop', run((s) => addProp(s, ids.p, p, levelId, true), ids.p), { key: keyOf('tool.prop') }),
        btn('Note', run((s) => addNote(s, ids.n, p, levelId), ids.n), { key: keyOf('tool.note'), title: 'A text note for the crew; type it in the inspector' }),
        ...(clipboard && canDuplicate(scene, clipboard) ? [btn('Paste', () => (pasteClipboard({ p, levelId }), onClose()), { key: keyOf('paste'), title: 'A copy of what you copied, here' })] : []),
      ]),
      row(
        'Game · add here',
        showGame
          ? [
              btn('Entry', run((s) => placeEdge(s, 'entry', p, levelId), GAME_ENTRY), { key: keyOf('tool.entry'), title: 'Where the player comes in (there is one; this moves it)' }),
              btn('Exit', run((s) => placeEdge(s, 'exit', p, levelId), GAME_EXIT), { key: keyOf('tool.exit'), title: 'Where the player leaves (there is one; this moves it)' }),
              btn('Zone', run((s) => addZone(s, ids.z, levelId, p), ids.z), { key: keyOf('tool.zone'), title: '2 × 2 m zone; the first one becomes the trigger volume' }),
            ]
          : [],
      ),
      row('Selected', [
        ...(mover && beat ? [btn(`Key here · B${beat.index}`, run((s) => setPathKey(s, mover.id, beat.id, p)), { title: `${'name' in mover ? mover.name : mover.label} walks here in this beat` })] : []),
        ...(cam ? [btn('Aim here', run((s) => aimCamera(s, cam.id, { kind: 'point', p })), { title: 'Aim the selected camera at this point' })] : []),
      ]),
      row('Compare with', otherVariants.length > 0 ? [
        btn('Off', () => (setCompareWith(null), onClose()), { pressed: !otherVariants.some((e) => e.file === compareWith) }),
        ...otherVariants.map((e) => btn(variantLabel(e.scene), () => (setCompareWith(e.file), onClose()), { pressed: compareWith === e.file, mono: true, title: `Draw variant ${variantLabel(e.scene)} as outlines (${e.file})` })),
      ] : []),
      row('Show', view.map((v) => btn(v.label, () => (v.set(!v.on), onClose()), { pressed: v.on, title: v.title }))),
      row('View', [btn('Zoom to fit', () => (onFit(), onClose())), btn('Centre here', () => (onCenter(p), onClose()))]),
    ];
  } else {
    const id = target.id;
    const cam = scene.cameras.find((c) => c.id === id);
    const actor = scene.actors.find((a) => a.id === id);
    const prop = scene.props.find((x) => x.id === id);
    const env = scene.environment.find((e) => e.id === id);
    const light = scene.lights.find((l) => l.id === id);
    const qte = scene.game?.qtes.find((q) => q.id === id);
    const choice = scene.game?.choices?.find((c) => c.id === id);
    if (cam) {
      const groups = setupsOf(scene);
      const mine = groups.findIndex((g) => g.includes(cam));
      const together = scene.cameras.filter((c) => selectedIds.includes(c.id)).map((c) => c.id);
      // Where it stands and looks in the picked beat (it may travel between beats).
      const posed = poseAtBeat(scene, activeBeatId);
      const now = posed.cameras.find((c) => c.id === id)!;
      const path = cam.move?.path ?? [];
      const keyed = !!beat && path.some((k) => k.beatId === beat.id);
      rows = [
        row('Track', [
          ...onLevel(scene.actors).map((a) => btn(a.name, run((s) => aimCamera(s, id, { kind: 'actor', id: a.id })), { pressed: cam.target.kind === 'actor' && cam.target.id === a.id, title: `Keep ${a.name} in frame, also while the camera moves` })),
          ...scene.groups.map((g) => btn(g.name, run((s) => aimCamera(s, id, { kind: 'group', id: g.id })), { pressed: cam.target.kind === 'group' && cam.target.id === g.id })),
          btn('Free', run((s) => setCameraRot(s, id, cameraRot(posed, now))), { pressed: cam.target.kind === 'none', title: 'Stop tracking: the camera keeps its own facing (turn it per beat to pan)' }),
        ]),
        row(beat ? `Move · B${beat.index}` : 'Move', [
          ...(beat
            ? [
                btn(keyed ? 'Keyed' : 'Key here', run((s) => setPathKey(s, id, beat.id, now.transform.pos, cam.target.kind === 'none' ? now.transform.rot : undefined)), {
                  disabled: keyed,
                  title: 'Hold this place in this beat: the camera travels here from the beat before (moving it in a beat does this too)',
                }),
                ...(keyed ? [btn(`Remove key B${beat.index}`, run((s) => removePathKey(s, id, beat.id)), { title: 'This beat follows on from the keys around it' })] : []),
              ]
            : []),
          ...(path.length > 0 ? [btn('Static', run((s) => path.reduce((x, k) => removePathKey(x, id, k.beatId), s)), { title: `Clear all ${path.length} keys: the camera stays where it is placed` })] : []),
        ]),
        row('Attach to', [
          ...onLevel(scene.actors).map((a) =>
            btn(a.name, run((s) => attachCamera(cam.attach ? detachCamera(s, id, activeBeatId) : s, id, a.id, activeBeatId)), {
              pressed: cam.attach?.actorId === a.id,
              title: `Ride with ${a.name}: the camera moves and turns with them, keeping where it sits now`,
            }),
          ),
          ...(cam.attach ? [btn('Detach', run((s) => detachCamera(s, id, activeBeatId)), { title: 'The camera stays where it stands now' })] : []),
        ]),
        row('Camera', [btn('Focus mark', run((s) => addMarkAtFocus(s, id, activeBeatId ?? undefined)), { title: `Focus mark where it focuses${beat ? `, for B${beat.index}` : ''}` }), ...copyItems(id)]),
        row('Setup', [
          ...(groups.length > 1
            ? groups.map((g, i) => btn(setupLetters(i), run((s) => moveCamera(s, id, s.cameras.findIndex((c) => c.id === g[0]!.id))), { pressed: i === mine, mono: true, title: `Move to setup ${setupLetters(i)} (shot list order)` }))
            : []),
          ...(together.length > 1 ? [btn('Roll together', run((s) => rollTogether(s, together)), { title: `The ${together.length} selected cameras shoot at once: one setup on A, B, C cam` })] : []),
          ...(cam.setup ? [btn('Split', run((s) => splitFromSetup(s, id)), { title: 'This camera becomes a setup of its own' })] : []),
          btn('Shoot first', run((s) => shootFirst(s, id)), {
            pressed: groups[mine]?.some((c) => c.id === scene.firstSetup) ?? false,
            title: 'Shoot this setup first: it goes to the top, and Best order starts with it instead of the master. Again = unmark',
          }),
        ]),
      ];
    } else if (actor) {
      const near = scene.props.filter((x) => {
        const pos = propTransform(scene, x, activeBeatId);
        return pos && pos.levelId === levelId && holderAt(scene, x, activeBeatId)?.actorId !== id && Math.hypot(pos.pos.x - actor.transform.pos.x, pos.pos.y - actor.transform.pos.y) < NEAR_PROP;
      });
      const camId = newId(scene, 'c');
      const partner = partnerOf(scene, id);
      rows = [
        row(
          'New camera',
          QUICK_SHOTS.map(({ shot, label }) =>
            btn(label, run((s) => quickCamera(s, camId, id, shot), camId), { disabled: shot === 'ots' && !partner, title: shot === 'ots' && !partner ? 'Needs a partner on this level' : `${label} on ${actor.name}` }),
          ),
        ),
        row('Path', [btn('Draw path', () => (setTool('path'), onClose()), { key: keyOf('tool.path'), title: `Click the overhead: ${actor.name}'s key for the active beat, then the next beat` })]),
        row(
          'Add to group',
          scene.groups.filter((g) => !g.members.includes(id)).map((g) => btn(g.name, run((s) => updateGroup(s, g.id, { members: [...g.members, id] })), { title: `${actor.name} joins ${g.name} (its 180° line and coverage)` })),
        ),
        row('Take', near.map((x) => btn(x.name, run((s) => giveProp(s, x.id, id, activeBeatId)), { title: `${actor.name} holds it${beat ? ` from B${beat.index}` : ''}` }))),
        row('Actor', copyItems(id)),
      ];
    } else if (prop) {
      const states = [...new Set(Object.values(prop.states ?? {}).filter(Boolean))];
      const now = stateAt(scene, prop, activeBeatId);
      const holder = holderAt(scene, prop, activeBeatId)?.actorId;
      rows = [
        row(
          'Give to',
          onLevel(scene.actors).map((a) => btn(a.name, run((s) => giveProp(s, id, a.id, activeBeatId)), { pressed: holder === a.id, title: beat ? `From B${beat.index}` : undefined })),
        ),
        row(beat ? `State · B${beat.index}` : 'State', beat && prop.hero ? states.map((v) => btn(v, run((s) => setPropState(s, id, beat.id, v)), { pressed: now === v })) : []),
        row('Prop', [
          btn(prop.hero ? 'Make dressing' : 'Make hero', run((s) => updateProp(s, id, { hero: !prop.hero }))),
          btn(prop.locked ? 'Unlock' : 'Lock', run((s) => updateProp(s, id, { locked: !prop.locked }))),
          ...copyItems(id),
        ]),
      ];
    } else if (env) {
      const lock = btn(env.locked ? 'Unlock' : 'Lock', run((s) => updateEnv(s, id, { locked: !env.locked })));
      if (env.kind === 'wall') {
        rows = [
          row(
            'Insert here',
            OPENINGS.map(({ kind, label, prefix }) => {
              const oid = newId(scene, prefix);
              return btn(label, run((s) => slideOpening(addOpening(s, oid, id, kind), oid, p), oid));
            }),
          ),
          row('Type', WALL_TYPES.map(({ type, label }) => btn(label, run((s) => updateEnv(s, id, { type })), { pressed: env.type === type }))),
          row('Wall', [btn('Add corner', run((s) => insertPointAt(s, id, p)), { title: 'New corner here; drag it to bend the wall' }), lock]),
        ];
      } else if (env.kind === 'contour') rows = [row('Contour', [btn('Add corner', run((s) => insertPointAt(s, id, p))), lock])];
      else if (env.kind === 'levelEdge')
        rows = [row('Level edge', [btn('Add corner', run((s) => insertPointAt(s, id, p))), btn('Flip ticks', run((s) => updateEnv(s, id, { flip: env.flip ? undefined : true })), { title: 'Ticks to the other side (toward the lower level)' }), lock])];
      else rows = [row('Edit', [lock, ...copyItems(id)])];
    } else if (light) {
      const now = poseAtBeat(scene, activeBeatId).lights.find((l) => l.id === id)!;
      const on = now.on !== false;
      const cue = light.cues?.find((c) => c.beatId === activeBeatId);
      const key = light.path?.find((k) => k.beatId === activeBeatId);
      rows = [
        row(beat ? `Cue · B${beat.index}` : 'Light', [
          btn(on ? 'Switch off' : 'Switch on', run((s) => editLightInBeat(s, id, { on: !on }, activeBeatId)), { title: beat ? `From B${beat.index} on` : 'As placed' }),
          ...[0.25, 0.5, 1].map((v) => btn(`${v * 100}%`, run((s) => editLightInBeat(s, id, { intensity: v }, activeBeatId)), { pressed: Math.abs((now.intensity ?? 1) - v) < 1e-3, mono: true, title: 'Intensity' })),
          ...(beat && cue ? [btn('Remove cue', run((s) => setLightCue(s, id, beat.id, { on: undefined, intensity: undefined, colorTempK: undefined, note: undefined })))] : []),
        ]),
        row('Light', [...(beat && key ? [btn(`Remove move key B${beat.index}`, run((s) => removePathKey(s, id, beat.id)))] : []), ...copyItems(id)]),
      ];
    } else if (qte || choice) {
      const branches = (scene.game?.branches ?? []).filter((b) => b.fromQteId === id || b.fromChoiceId === id);
      const branchFor = (option?: string) => run((s) => {
        const r = addBranch(s, option);
        return updateBranch(r.scene, r.id, qte ? { fromQteId: id } : { fromChoiceId: id, option });
      });
      rows = [
        qte
          ? row('Input', QTE_MODES.map(([mode, label]) => btn(label, run((s) => updateQte(s, id, { input: { ...qte.input, mode } })), { pressed: qte.input.mode === mode })))
          : row('Default ⏱', choice!.options.map((o) => btn(o, run((s) => updateChoice(s, id, { defaultOption: o })), { pressed: choice!.defaultOption === o, title: 'Taken when time runs out' }))),
        row('Branch', [
          ...(qte
            ? [btn('+ Branch', branchFor(), { title: 'A branch the player takes when the QTE fails (pick its beats: nothing selected → Branches)' })]
            : choice!.options.filter((o) => !branches.some((b) => b.option === o)).map((o) => btn(`+ ${o}`, branchFor(o), { title: `A branch the player takes by choosing "${o}"` }))),
          ...branches.filter((b) => !b.exit).map((b) => btn(`Own exit · ${b.label}`, run((s) => addBranchExit(s, b.id), branchExitId(b.id)), { title: 'The branch ends the scene at its own exit instead of rejoining the main line' })),
        ]),
      ];
    } else rows = [row('Edit', copyItems(id))];
  }

  return <SelectionBar className="menu" style={style} title={title} only={target.kind !== 'object'} extra={<>{rows}</>} onDone={onClose} />;
}

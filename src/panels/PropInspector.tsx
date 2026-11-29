import type { Prop, Scene } from '../model/types';
import { mergeGameFields } from '../model/game';
import { SLOT_LABEL, attachProp, detachProp, holderAt, lockDressing, propFromLibrary, setHolderInBeat, setPropState, stateAt, updateProp, type Slot } from '../model/props';
import { PROP_LIBRARY } from '../model/defaults';
import { propResets } from '../model/shotlist';
import { useVocab } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { NumberField, blurOnEnter } from './fields';

/** Hero prop = tracked for continuity (state per beat, shown on the plan); set dressing = just there. */
export function PropInspector({ scene, prop }: { scene: Scene; prop: Prop }) {
  const { apply, activeBeatId, showGame } = useSceneStore();
  const vocab = useVocab();
  const game = (patch: NonNullable<Prop['game']>) => apply((s) => updateProp(s, prop.id, { game: mergeGameFields(prop.game, patch) }));
  const zones = scene.environment.filter((e) => e.kind === 'zone');
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const dressing = scene.props.filter((p) => !p.hero);
  const allLocked = dressing.every((p) => p.locked);
  const holder = prop.attachedTo ? `${prop.attachedTo.actorId}:${prop.attachedTo.slot}` : '';

  const holderOptions = scene.actors.map((a) =>
    (Object.keys(SLOT_LABEL) as Slot[]).map((slot) => (
      <option key={`${a.id}:${slot}`} value={`${a.id}:${slot}`}>
        {a.name} · {SLOT_LABEL[slot]}
      </option>
    )),
  );

  const onHolder = (v: string) => {
    if (!v) apply((s) => detachProp(s, prop.id));
    else {
      const [actorId = '', slot] = v.split(':');
      apply((s) => attachProp(s, prop.id, actorId, slot as Slot));
    }
  };

  return (
    <section className="inspector-section">
      <div className="label">
        {prop.hero ? 'Prop' : 'Dressing'} · <span className="mono">{prop.id}</span>
      </div>
      <label className="field core">
        <span className="label">Name</span>
        <input
          key={`${prop.id}:${prop.name}`}
          defaultValue={prop.name}
          onKeyDown={blurOnEnter}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== prop.name) apply((s) => updateProp(s, prop.id, { name }));
          }}
        />
      </label>
      <label className="check core">
        <input type="checkbox" checked={prop.hero} onChange={(e) => apply((s) => updateProp(s, prop.id, { hero: e.target.checked }))} />
        Hero (continuity per beat)
      </label>
      {!prop.hero && (
        <div className="two-col">
          <label className="check">
            <input type="checkbox" checked={!!prop.locked} onChange={(e) => apply((s) => updateProp(s, prop.id, { locked: e.target.checked || undefined }))} />
            Locked
          </label>
          <button type="button" className="btn" onClick={() => apply((s) => lockDressing(s, !allLocked))}>
            {allLocked ? 'Unlock' : 'Lock'} all dressing <span className="mono muted">&nbsp;{dressing.length}</span>
          </button>
        </div>
      )}
      <label className="field">
        <span className="label">From library</span>
        <select
          value=""
          onChange={(e) => {
            const item = PROP_LIBRARY.find((x) => x.id === e.target.value);
            if (item) apply((s) => propFromLibrary(s, prop.id, item));
          }}
        >
          <option value="">—</option>
          {PROP_LIBRARY.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label} · {x.category}
            </option>
          ))}
        </select>
      </label>
      <div className="two-col">
        <NumberField label="Width · m" value={prop.size?.w ?? 0} step={0.01} min={0} onCommit={(w) => apply((s) => updateProp(s, prop.id, { size: w > 0 ? { w, d: prop.size?.d || w } : undefined }))} />
        <NumberField label="Depth · m" value={prop.size?.d ?? 0} step={0.01} min={0} onCommit={(d) => apply((s) => updateProp(s, prop.id, { size: d > 0 ? { w: prop.size?.w || d, d } : undefined }))} />
      </div>
      <div className="two-col">
        <label className="field">
          <span className="label">Category</span>
          <select value={prop.category ?? ''} onChange={(e) => apply((s) => updateProp(s, prop.id, { category: e.target.value || undefined }))}>
            <option value="">—</option>
            {[...new Set([...vocab.propCategories, ...(prop.category ? [prop.category] : [])])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <NumberField label="Quantity" value={prop.quantity ?? 1} step={1} min={1} onCommit={(v) => apply((s) => updateProp(s, prop.id, { quantity: v === 1 ? undefined : Math.round(v) }))} />
      </div>
      <label className="field core">
        <span className="label">Held by · at scene start</span>
        <select value={holder} onChange={(e) => onHolder(e.target.value)}>
          <option value="">Nobody — lies on the set</option>
          {holderOptions}
        </select>
      </label>
      {beats.length > 1 && (
        <fieldset className="field">
          <legend className="label">Hand-overs · drag the prop onto an actor</legend>
          {beats.slice(1).map((b) => {
            const own = prop.holders && b.id in prop.holders ? prop.holders[b.id] : undefined;
            const value = own === undefined ? '' : own === null ? 'down' : `${own.actorId}:${own.slot}`;
            const before = holderAt(scene, prop, beats[beats.indexOf(b) - 1]!.id);
            return (
              <label key={b.id} className={b.id === activeBeatId ? 'state-row active' : 'state-row'}>
                <span className="mono">B{b.index}</span>
                <select
                  value={value}
                  aria-label={`Holder from B${b.index}`}
                  onChange={(e) => {
                    const v = e.target.value;
                    const [actorId = '', slot] = v.split(':');
                    apply((s) => setHolderInBeat(s, prop.id, b.id, v === '' ? undefined : v === 'down' ? null : { actorId, slot: slot as Slot }));
                  }}
                >
                  <option value="">As before{before ? ` (${scene.actors.find((a) => a.id === before.actorId)?.name ?? '?'})` : ''}</option>
                  <option value="down">Put down</option>
                  {holderOptions}
                </select>
              </label>
            );
          })}
        </fieldset>
      )}

      {prop.hero && beats.length > 0 && (
        <fieldset className="field">
          <legend className="label">State per beat · empty = as before</legend>
          {beats.map((b) => {
            const own = prop.states?.[b.id] ?? '';
            return (
              <label key={b.id} className={b.id === activeBeatId ? 'state-row active' : 'state-row'}>
                <span className="mono">B{b.index}</span>
                <input
                  key={`${prop.id}:${b.id}:${own}`}
                  defaultValue={own}
                  placeholder={stateAt(scene, prop, b.id) ?? '—'}
                  aria-label={`State in B${b.index}`}
                  onKeyDown={blurOnEnter}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== own) apply((s) => setPropState(s, prop.id, b.id, v));
                  }}
                />
              </label>
            );
          })}
        </fieldset>
      )}
      {showGame && (
        <div className="game-section">
          <span className="label">Game</span>
          <label className="check">
            <input type="checkbox" checked={!!prop.game?.interactable} onChange={(e) => game({ interactable: e.target.checked })} />
            Interactable
          </label>
          <label className="check">
            <input type="checkbox" checked={!!prop.game?.pickup} onChange={(e) => game({ pickup: e.target.checked })} />
            Pickup
          </label>
          <label className="field">
            <span className="label">Trigger zone</span>
            <select value={prop.game?.triggerId ?? ''} onChange={(e) => game({ triggerId: e.target.value || undefined })}>
              <option value="">—</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.id}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {propResets(scene, prop.id).map((r) => (
        <div key={r.after} className="warn">
          Reset after <span className="mono">{r.after}</span>: {r.from} → {r.to} for <span className="mono">{r.before}</span>
        </div>
      ))}
    </section>
  );
}

import type { Actor } from '../model/types';
import { setStandIn, updateActor } from '../model/actors';
import { facePartnerInBeat } from '../model/playback';
import { keyOf } from '../ui/commands';
import { useSceneStore } from '../store/sceneStore';
import { blurOnEnter, decimalKeys, parseDecimal } from './fields';

const DEFAULT_EYE = 1.6;

/** Fields commit on blur/Enter, so typing a name is one undo step, not one per letter. */
export function ActorInspector({ actor }: { actor: Actor }) {
  const apply = useSceneStore((s) => s.apply);
  const actors = useSceneStore((s) => s.history.present.actors);
  const eye = actor.eyeHeight ?? DEFAULT_EYE;

  return (
    <section className="inspector-section">
      <div className="label">Actor</div>
      <label className="field core">
        <span className="label">Name</span>
        {/* key resets the uncontrolled input after undo/redo */}
        <input
          key={`${actor.id}:${actor.name}`}
          defaultValue={actor.name}
          onKeyDown={blurOnEnter}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== actor.name) apply((s) => updateActor(s, actor.id, { name }));
          }}
        />
      </label>
      <label className="field">
        <span className="label">Eye height · m</span>
        <input
          key={`${actor.id}:${eye}`}
          className="mono"
          type="text"
          inputMode="decimal"
          defaultValue={eye}
          onKeyDown={decimalKeys(0.05)}
          onBlur={(e) => {
            const v = parseDecimal(e.target.value);
            if (Number.isFinite(v) && v > 0 && v !== eye) apply((s) => updateActor(s, actor.id, { eyeHeight: v }));
          }}
        />
      </label>
      <label className="field">
        <span className="label">Stand-in for</span>
        <select value={actor.standInFor ?? ''} onChange={(e) => apply((s) => setStandIn(s, actor.id, e.target.value || null))}>
          <option value="">Nobody — principal</option>
          {actors
            .filter((a) => a.id !== actor.id && a.role === 'principal')
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      </label>
      <button className="btn core" type="button" onClick={() => apply((s) => facePartnerInBeat(s, actor.id, useSceneStore.getState().activeBeatId))}>
        Face partner <span className="mono muted">&nbsp;{keyOf('face')}</span>
      </button>
      <div className="muted">
        Path keys: <span className="mono">{actor.path?.length ?? 0}</span> · tool M
      </div>
    </section>
  );
}

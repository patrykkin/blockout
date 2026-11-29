import type { CoverageGroup, Id, Scene } from '../model/types';
import { PRESETS, applyCoverage, axisFlips, updateGroup, wrongSideCameras } from '../model/groups';
import { useSceneStore } from '../store/sceneStore';
import { blurOnEnter } from './fields';
import { GROUP_COLORS } from '../model/defaults';
import { groupStyle } from '../plan/marks';

/** Coverage group: members, 180° axis (pairs) or circle (3+), active beats, presets. */
export function GroupInspector({ scene, g }: { scene: Scene; g: CoverageGroup }) {
  const { apply, activeBeatId } = useSceneStore();
  const edit = (patch: Partial<Omit<CoverageGroup, 'id'>>) => apply((s) => updateGroup(s, g.id, patch));
  const beatIndex = (id: Id) => scene.beats.find((b) => b.id === id)?.index ?? '?';
  const name = (id: Id) => scene.actors.find((a) => a.id === id)?.name ?? id;
  const pairs = g.members.flatMap((a, i) => g.members.slice(i + 1).map((b) => [a, b] as [Id, Id]));
  const cams = scene.cameras.filter((c) => c.groupId === g.id);
  const wrong = wrongSideCameras(scene, activeBeatId);
  const fits = PRESETS.filter((p) => g.members.length >= p.min && g.members.length <= p.max);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <section className="inspector-section">
      <div className="label">
        Coverage group · <span className="mono">{g.id}</span>
      </div>
      <label className="field core">
        <span className="label">Name</span>
        <input
          key={`${g.id}:${g.name}`}
          defaultValue={g.name}
          onKeyDown={blurOnEnter}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== g.name) edit({ name: v });
          }}
        />
      </label>

      <fieldset className="field core">
        <legend className="label">Members</legend>
        {scene.actors.map((a) => (
          <label key={a.id} className="check">
            <input type="checkbox" checked={g.members.includes(a.id)} onChange={() => edit({ members: toggle(g.members, a.id) })} />
            {a.name}
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span className="label">180° line</span>
        <select
          value={g.axis ? g.axis.join('|') : ''}
          onChange={(e) => edit({ axis: e.target.value ? (e.target.value.split('|') as [Id, Id]) : undefined })}
        >
          <option value="">None — circle (3+ people)</option>
          {pairs.map(([a, b]) => (
            <option key={`${a}|${b}`} value={`${a}|${b}`}>
              {name(a)} ↔ {name(b)}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="field">
        <legend className="label">Colour · axis on the overhead, Group in the shot list</legend>
        <div className="btn-row">
          <button type="button" className="btn" aria-pressed={!g.color} onClick={() => edit({ color: undefined })}>
            None
          </button>
          {GROUP_COLORS.map((c) => (
            <button key={c.id} type="button" className="btn" aria-pressed={g.color === c.id} style={groupStyle(c.id)} onClick={() => edit({ color: c.id })}>
              <span className="swatch" />
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend className="label">Active in beats · none = all</legend>
        <div className="btn-row">
          {[...scene.beats]
            .sort((a, b) => a.index - b.index)
            .map((b) => (
              <label key={b.id} className="check" title={b.label}>
                <input type="checkbox" checked={g.beatIds.includes(b.id)} onChange={() => edit({ beatIds: toggle(g.beatIds, b.id) })} />
                <span className="mono">B{b.index}</span>
              </label>
            ))}
        </div>
      </fieldset>

      <div className="muted">
        Cameras in group: <span className="mono">{cams.length}</span>
      </div>
      {cams
        .filter((c) => wrong.has(c.id))
        .map((c) => (
          <div key={c.id} className="warn">
            <span className="mono">{c.id}</span> is on the wrong side of the 180° line
          </div>
        ))}
      {axisFlips(scene, g.id).map((f) => (
        <div key={f.from} className="warn">
          Line crossed <span className="mono">B{beatIndex(f.from)} → B{beatIndex(f.to)}</span>: actors move so{' '}
          <span className="mono">{f.cameraIds.join(', ')}</span> {f.cameraIds.length > 1 ? 'end' : 'ends'} up on the other side — a cut there jumps
          the line
        </div>
      ))}

      {fits.length > 0 && (
        <div className="field core">
          <span className="label">Add coverage for this group</span>
          <div className="btn-row">
            {fits.map((p) => (
              <button key={p.kind} type="button" className="btn" onClick={() => apply((s) => applyCoverage(s, p.kind, g.members, activeBeatId))}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

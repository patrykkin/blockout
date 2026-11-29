import type { Camera, CameraTarget, Scene } from '../model/types';
import { MOVE_TYPES, aimCamera, aimPoint, cameraFov, cameraRot, moveStats, sensorModeOf, setCameraGroup, setCameraRig, setCameraSensor, setLens, setMoveType, setZoom, shotInfo, updateCamera } from '../model/camera';
import { setupLabelOf, splitFromSetup } from '../model/setups';
import { removePathKey } from '../model/actors';
import { attachCamera, detachCamera } from '../model/playback';
import { ASPECTS, QUICK_LENSES, RIGS, SENSORS } from '../model/defaults';
import { useProjectStore } from '../store/projectStore';
import { DEG } from '../model/optics';
import { useSceneStore } from '../store/sceneStore';
import { wrongSideCameras } from '../model/groups';
import { NumberField, Section, blurOnEnter, decimalKeys, parseDecimal } from './fields';
import { addMarkAtFocus, cameraDof, feetInches, focusDistanceOf, formatFocus, markDistance, marksFromPath, removeFocusMark, subjectSoft, updateFocusMark } from '../model/focus';

const SQUEEZES = [1, 1.3, 1.5, 1.8, 2];

/** Radians in data, degrees in the UI (one decimal, so 0.05 rad doesn't show as 2.8647889…). */
const toDeg = (rad: number) => Math.round(rad * DEG * 10) / 10;

const targetValue = (t: CameraTarget) => (t.kind === 'actor' || t.kind === 'group' ? `${t.kind}:${t.id}` : t.kind);

export function CameraInspector({ scene, cam }: { scene: Scene; cam: Camera }) {
  const { apply, activeBeatId, showDof, setShowDof, imperial, setImperial } = useSceneStore();
  const lenses = useProjectStore((s) => s.project?.quickLenses) ?? QUICK_LENSES;
  // Pickers list the project's sensors and rigs (plus the camera's own if the project dropped it; the scene carries own ones).
  const withOwn = <T extends { id: string }>(list: T[], shipped: T[], id: string) => (list.some((x) => x.id === id) ? list : [...shipped.filter((x) => x.id === id), ...list]);
  const sensors = withOwn(useProjectStore((s) => s.project?.sensors) ?? SENSORS, [...(scene.sensors ?? []), ...SENSORS], cam.sensorId);
  const rigs = withOwn(useProjectStore((s) => s.project?.rigs) ?? RIGS, [...(scene.rigs ?? []), ...RIGS], cam.rig.rigId);
  const fov = cameraFov(cam, scene);
  const zoom = cam.lens.kind === 'zoom' ? cam.lens : null;
  const group = scene.groups.find((g) => g.id === cam.groupId);
  const info = shotInfo(scene, cam);
  const focus = focusDistanceOf(scene, cam);
  const stats = moveStats(scene, cam);
  const dof = cameraDof(scene, cam);
  const t = cam.target;
  const aimedActor = t.kind === 'actor' ? scene.actors.find((a) => a.id === t.id) : undefined;
  const edit = (patch: Partial<Omit<Camera, 'id'>>) => apply((s) => updateCamera(s, cam.id, patch));

  const onTarget = (v: string) => {
    let target: CameraTarget = { kind: 'none' };
    if (v === 'point') {
      // Freeze the current aim (or 3 m ahead) as a point you can then drag on the plan.
      const rot = cameraRot(scene, cam);
      const p = aimPoint(scene, cam) ?? { x: cam.transform.pos.x + Math.cos(rot) * 3, y: cam.transform.pos.y + Math.sin(rot) * 3 };
      target = { kind: 'point', p };
    } else if (v !== 'none') {
      const [kind, id = ''] = v.split(':');
      target = kind === 'group' ? { kind: 'group', id } : { kind: 'actor', id };
    }
    apply((s) => aimCamera(s, cam.id, target));
  };

  return (
    <section className="inspector-section">
      <div className="label">
        Camera · <span className="mono">{cam.id}</span>
      </div>
      {showDof && subjectSoft(scene, cam) && <div className="warn">Target outside depth of field — adjust focus or stop</div>}
      {group && wrongSideCameras(scene, activeBeatId).has(cam.id) && (
        <div className="warn">Wrong side of the 180° line of group {group.name}</div>
      )}
      <label className="field">
        <span className="label">Note</span>
        <input
          key={`${cam.id}:${cam.note ?? ''}`}
          defaultValue={cam.note ?? ''}
          onKeyDown={blurOnEnter}
          onBlur={(e) => {
            const note = e.target.value.trim();
            if (note !== (cam.note ?? '')) edit({ note: note || undefined });
          }}
        />
      </label>

      <Section id="cam-lens" title="Lens · sensor">
        <div className="field core">
          <span className="label">Lens · mm · keys 1–8</span>
          <div className="lens-row" role="group" aria-label="Lens">
            {lenses.map((f, i) => (
              <button key={i} type="button" className="lens mono" aria-pressed={cam.lens.focal === f} onClick={() => apply((s) => setLens(s, cam.id, f))}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <NumberField label="Focal length · mm" value={cam.lens.focal} step={1} min={1} onCommit={(v) => apply((s) => setLens(s, cam.id, v))} />
        <label className="check">
          <input
            type="checkbox"
            checked={cam.lens.kind === 'zoom'}
            onChange={(e) => apply((s) => setZoom(s, cam.id, e.target.checked ? { min: Math.round(cam.lens.focal / 2), max: cam.lens.focal * 2 } : null))}
          />
          Zoom lens
        </label>
        {zoom && (
          <div className="two-col">
            <NumberField label="Zoom min · mm" value={zoom.min} step={1} min={1} onCommit={(min) => apply((s) => setZoom(s, cam.id, { min, max: zoom.max }))} />
            <NumberField label="Zoom max · mm" value={zoom.max} step={1} min={1} onCommit={(max) => apply((s) => setZoom(s, cam.id, { min: zoom.min, max }))} />
          </div>
        )}

        <label className="field">
          <span className="label">Squeeze</span>
          <select className="mono" value={cam.lens.squeeze} onChange={(e) => edit({ lens: { ...cam.lens, squeeze: Number(e.target.value) } })}>
            {SQUEEZES.map((q) => (
              <option key={q} value={q}>
                {q === 1 ? '1× spherical' : `${q}× anamorphic`}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="label">Sensor</span>
          <select
            value={cam.sensorId}
            onChange={(e) => {
              const sensor = sensors.find((x) => x.id === e.target.value)!;
              apply((s) => setCameraSensor(s, cam.id, sensor, sensor.modes[0]!.id));
            }}
          >
            {sensors.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="label">Recording mode</span>
          <select className="mono" value={sensorModeOf(cam, scene).id} onChange={(e) => edit({ sensorModeId: e.target.value })}>
            {(sensors.find((x) => x.id === cam.sensorId) ?? SENSORS[0]!).modes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.widthMm} × {m.heightMm} mm
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="label">Delivery aspect · whole scene</span>
          <select
            className="mono"
            value={scene.aspect ?? ''}
            onChange={(e) => apply((s) => (e.target.value ? { ...s, aspect: Number(e.target.value) } : (({ aspect: _a, ...rest }) => rest)(s)))}
          >
            <option value="">Full sensor</option>
            {ASPECTS.map(([a, l]) => (
              <option key={l} value={a}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <Section id="cam-rig" title="Rig · aim · group">
        <label className="field core">
          <span className="label">Rig · R next</span>
          <select value={cam.rig.rigId} onChange={(e) => apply((s) => setCameraRig(s, cam.id, rigs.find((r) => r.id === e.target.value)!))}>
            {rigs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field core">
          <span className="label">Target (auto-aim)</span>
          <select value={targetValue(cam.target)} onChange={(e) => onTarget(e.target.value)}>
            <option value="none">None — manual aim</option>
            {scene.actors.map((a) => (
              <option key={a.id} value={`actor:${a.id}`}>
                Actor: {a.name}
              </option>
            ))}
            {scene.groups.map((g) => (
              <option key={g.id} value={`group:${g.id}`}>
                Group: {g.name}
              </option>
            ))}
            <option value="point">Point on overhead</option>
          </select>
        </label>

        <label className="field">
          <span className="label">Coverage group (180° line)</span>
          <select
            value={cam.groupId ?? ''}
            onChange={(e) => apply((s) => setCameraGroup(s, cam.id, e.target.value || undefined))}
          >
            <option value="">None</option>
            {scene.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          <span className="label">Setup</span>
          <div className="btn-row">
            <span className="mono">{setupLabelOf(scene, cam)}</span>
            {cam.setup ? (
              <button type="button" className="btn" onClick={() => apply((s) => splitFromSetup(s, cam.id))} title="This camera becomes a setup of its own">
                Split
              </button>
            ) : (
              <span className="muted">select 2+ cameras, right-click → Roll together</span>
            )}
          </div>
        </div>

        <div className="two-col core">
          <NumberField label="Height · m" value={cam.height} step={0.05} onCommit={(v) => edit({ height: v })} />
          <NumberField label="T-stop" value={cam.tStop} step={0.1} min={0.7} onCommit={(v) => edit({ tStop: v })} />
        </div>
        <div className="two-col">
          <NumberField label="Tilt · ° (− = down)" value={toDeg(cam.tilt)} step={1} onCommit={(v) => edit({ tilt: v / DEG })} />
          <NumberField label="Roll · °" value={toDeg(cam.roll)} step={1} onCommit={(v) => edit({ roll: v / DEG })} />
        </div>

      </Section>

      <Section id="cam-move" title="Move">
        <label className="field" title="Attached: the camera rides with the actor (dragged, turned, walking its path), like a rig mounted on them. Move the camera to change where it sits.">
          <span className="label">Attached to</span>
          <select
            value={cam.attach?.actorId ?? ''}
            onChange={(e) => {
              const to = e.target.value;
              apply((s) => (to ? attachCamera(cam.attach ? detachCamera(s, cam.id, activeBeatId) : s, cam.id, to, activeBeatId) : detachCamera(s, cam.id, activeBeatId)));
            }}
          >
            <option value="">Nobody</option>
            {scene.actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Type</span>
          <select value={cam.move?.type ?? 'static'} onChange={(e) => apply((s) => setMoveType(s, cam.id, e.target.value))}>
            {[...new Set([...MOVE_TYPES, cam.move?.type ?? 'static'])].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {cam.move?.type === 'follow' && !cam.move.path?.length && (
          <>
            <p className="muted">
              {cam.target.kind === 'actor' || cam.target.kind === 'group'
                ? 'Rides along with its target: placed where it stands in the first beat, it keeps that offset as they walk.'
                : 'Follow rides along with an actor or a group: aim the camera at one.'}
            </p>
            {(cam.target.kind === 'actor' || cam.target.kind === 'group') && (
              <label className="check" title="Off: the offset stays fixed on the overhead. On: it turns with where they face, so a leading camera stays in front round corners.">
                <input
                  type="checkbox"
                  checked={cam.move.frame === 'walk'}
                  onChange={(e) => {
                    const { frame, ...move } = cam.move!;
                    apply((s) => updateCamera(s, cam.id, { move: e.target.checked ? { ...move, frame: 'walk' } : move }));
                  }}
                />
                Turn with the walk
              </label>
            )}
          </>
        )}
        {cam.move?.path?.length ? (
          <>
            <div className="mono">
              {cam.move.path.length} key{cam.move.path.length > 1 ? 's' : ''} · {stats.length.toFixed(2)} m
              {stats.speed !== undefined ? ` · ${stats.seconds!.toFixed(1)} s · ${stats.speed.toFixed(2)} m/s` : ''}
            </div>
            <button type="button" className="btn" onClick={() => apply((s) => cam.move!.path!.reduce((acc, k) => removePathKey(acc, cam.id, k.beatId), s))}>
              Clear path
            </button>
          </>
        ) : (
          <div className="muted">M tool with this camera selected: click where it is in each beat. Speed shows when beats have start times.</div>
        )}
      </Section>

      <Section id="cam-focus" title="Focus · marks">
        <label className="check">
          <input type="checkbox" checked={showDof} onChange={(e) => setShowDof(e.target.checked)} />
          Depth of field: band on the overhead and focus warning
        </label>
        <label className="check">
          <input type="checkbox" checked={imperial} onChange={(e) => setImperial(e.target.checked)} />
          Feet and inches for marks
        </label>
        <div className="field">
          <span className="label">Focus · m · {cam.focusDistance === undefined ? 'auto on target' : 'manual'}</span>
          <div className="btn-row">
            <input
              key={`${cam.id}:${cam.focusDistance ?? 'auto'}:${focus ?? ''}`}
              className="mono"
              type="text"
              inputMode="decimal"
              defaultValue={focus === null ? '' : focus.toFixed(2)}
              aria-label="Focus distance"
              onKeyDown={decimalKeys(0.05)}
              onBlur={(e) => {
                const v = parseDecimal(e.target.value);
                if (v > 0 && v.toFixed(2) !== focus?.toFixed(2)) edit({ focusDistance: v });
              }}
            />
            <button type="button" className="btn" aria-pressed={cam.focusDistance === undefined} onClick={() => edit({ focusDistance: undefined })}>
              Auto
            </button>
            {imperial && focus !== null && <span className="mono muted">{feetInches(focus)}</span>}
          </div>
        </div>

        <div className="field">
          <span className="label">Focus marks · drag on overhead · Alt+click deletes</span>
          {(cam.focusMarks ?? []).map((m) => (
            <div key={m.id} className="mark-row">
              <span className="mono">{formatFocus(markDistance(cam, m), imperial)}</span>
              <select
                value={m.beatId ?? ''}
                aria-label={`Beat of mark ${m.id}`}
                onChange={(e) => apply((s) => updateFocusMark(s, cam.id, m.id, { beatId: e.target.value || undefined }))}
              >
                <option value="">—</option>
                {[...scene.beats]
                  .sort((a, b) => a.index - b.index)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      B{b.index}
                    </option>
                  ))}
              </select>
              <input
                key={`${m.id}:${m.note ?? ''}`}
                defaultValue={m.note ?? ''}
                placeholder="note"
                aria-label={`Note of mark ${m.id}`}
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const note = e.target.value.trim();
                  if (note !== (m.note ?? '')) apply((s) => updateFocusMark(s, cam.id, m.id, { note: note || undefined }));
                }}
              />
              <button type="button" className="btn" aria-label={`Delete mark ${m.id}`} onClick={() => apply((s) => removeFocusMark(s, cam.id, m.id))}>
                ✕
              </button>
            </div>
          ))}
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => apply((s) => addMarkAtFocus(s, cam.id, activeBeatId ?? undefined))}>
              + Mark
            </button>
            {aimedActor?.path && (
              <button type="button" className="btn" onClick={() => apply((s) => marksFromPath(s, cam.id))}>
                From path keys of {aimedActor.name}
              </button>
            )}
          </div>
        </div>

      </Section>

      <Section id="cam-readout" title="Readout">
        <table className="readout mono">
          <tbody>
            <tr>
              <th className="label">FOV H / V</th>
              <td>
                {(fov.h * DEG).toFixed(1)}° / {(fov.v * DEG).toFixed(1)}°
              </td>
            </tr>
            {info && (
              <>
                <tr>
                  <th className="label">Distance</th>
                  <td>{info.distance.toFixed(2)} m</td>
                </tr>
                <tr>
                  <th className="label" title="Frame width at the target, and the shot size">Frame</th>
                  <td>
                    {info.frameWidth.toFixed(2)} m · {info.size}
                  </td>
                </tr>
              </>
            )}
            {dof && (
              <tr>
                <th className="label" title="Depth of field: near – far (total)">DoF</th>
                <td>
                  {dof.near.toFixed(2)} – {Number.isFinite(dof.far) ? `${dof.far.toFixed(2)} m` : '∞'}
                  {Number.isFinite(dof.total) ? ` (${dof.total.toFixed(2)} m)` : ''}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Section>
    </section>
  );
}

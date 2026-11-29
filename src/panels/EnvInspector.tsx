import type { Contour, Ladder, LevelEdge, Note, Opening, PlacedObject, Ramp, Scene, Stairs, Wall, WallType } from '../model/types';
import { addOpening, isLine, setShapePoint, updateEnv } from '../model/walls';
import { pointAtDistance, segmentLengths } from '../model/dimensions';
import { newId } from '../model/scene';
import { useSceneStore } from '../store/sceneStore';
import { ChoiceField, NumberField, TextField } from './fields';

type Edited = Wall | Opening | Contour | LevelEdge | PlacedObject | Stairs | Ramp | Ladder | Note;

const KIND_LABEL = { wall: 'Wall', contour: 'Contour', levelEdge: 'Level edge', object: 'Object', door: 'Door', window: 'Window', gate: 'Gate', stairs: 'Stairs', ramp: 'Ramp', ladder: 'Ladder', note: 'Note' } as const;

/** Walls, doors/windows/gates, contours and placed objects (furniture, cover). */
export function EnvInspector({ scene, e }: { scene: Scene; e: Edited }) {
  const { apply, select } = useSceneStore();
  const edit = (patch: Record<string, unknown>) => apply((s) => updateEnv(s, e.id, patch));

  const add = (kind: Opening['kind']) => {
    const id = newId(scene, kind === 'door' ? 'd' : kind === 'window' ? 'win' : 'g');
    apply((s) => addOpening(s, id, e.id, kind));
    select(id);
  };

  return (
    <section className="inspector-section">
      <div className="label">
        {KIND_LABEL[e.kind]} · <span className="mono">{e.id}</span>
      </div>

      {e.kind === 'wall' && (
        <>
          <ChoiceField<WallType>
            core
            label="Type"
            value={e.type}
            options={[
              ['full', 'Full'],
              ['half', 'Half-height (dashed)'],
              ['glass', 'Glass'],
            ]}
            onChange={(type) => edit({ type })}
          />
          <div className="two-col core">
            <NumberField label="Thickness · m" value={e.thickness} step={0.01} min={0.01} onCommit={(thickness) => edit({ thickness })} />
            <NumberField label="Height · m" value={e.height} step={0.05} min={0.1} onCommit={(height) => edit({ height })} />
          </div>
          <details className="section">
            <summary className="label">Segment lengths · m</summary>
            <div className="two-col">
              {segmentLengths(e.points).map((len, i) => (
                <NumberField
                  key={i}
                  label={`Segment ${i + 1} · m`}
                  value={Math.round(len * 100) / 100}
                  step={0.01}
                  min={0.05}
                  // The segment keeps its direction; its end point moves, so the next segment adjusts.
                  onCommit={(v) => apply((s) => setShapePoint(s, e.id, i + 1, pointAtDistance(e.points[i]!, e.points[i + 1]!, v)))}
                />
              ))}
            </div>
          </details>
          <div className="btn-row">
            {(['door', 'window', 'gate'] as const).map((k) => (
              <button key={k} type="button" className="btn" onClick={() => add(k)}>
                + {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </>
      )}

      {e.kind === 'note' && <TextField core label="Text" value={e.text} placeholder="e.g. Hide the cable behind the sofa" onCommit={(text) => edit({ text })} />}

      {e.kind === 'object' && (
        <>
          <TextField core label="Label" value={e.label ?? ''} placeholder={e.libraryId} onCommit={(v) => edit({ label: v || undefined })} />
          <TextField label="Library item" value={e.libraryId} onCommit={(libraryId) => libraryId && edit({ libraryId })} />
          <div className="two-col core">
            <NumberField label="Width · m" value={e.size.w} step={0.05} min={0.05} onCommit={(w) => edit({ size: { ...e.size, w } })} />
            <NumberField label="Depth · m" value={e.size.d} step={0.05} min={0.05} onCommit={(d) => edit({ size: { ...e.size, d } })} />
          </div>
          <div className="two-col">
            <NumberField label="Height · m" value={e.size.h} step={0.05} min={0.01} onCommit={(h) => edit({ size: { ...e.size, h } })} />
            <ChoiceField<NonNullable<PlacedObject['cover']>>
              label="Cover (game)"
              value={e.cover ?? 'none'}
              options={[
                ['none', 'None'],
                ['low', 'Low'],
                ['high', 'High'],
              ]}
              onChange={(cover) => edit({ cover: cover === 'none' ? undefined : cover })}
            />
          </div>
        </>
      )}

      {(e.kind === 'stairs' || e.kind === 'ramp' || e.kind === 'ladder') && (
        <>
          {e.kind !== 'ladder' && (
            <div className="two-col">
              <NumberField label="Width · m" value={e.width} step={0.05} min={0.3} onCommit={(width) => edit({ width })} />
              <NumberField label="Length · m" value={e.length} step={0.1} min={0.3} onCommit={(length) => edit({ length })} />
            </div>
          )}
          {e.kind === 'stairs' && <NumberField label="Steps" value={e.steps} step={1} min={2} onCommit={(steps) => edit({ steps: Math.round(steps) })} />}
          <ChoiceField<string> label="Leads to level" value={e.toLevelId} options={scene.levels.map((l) => [l.id, l.name] as [string, string])} onChange={(toLevelId) => edit({ toLevelId })} />
        </>
      )}

      {e.kind === 'contour' && <NumberField label="Ground elevation · m" value={e.elevation} step={0.1} onCommit={(elevation) => edit({ elevation })} />}

      {e.kind === 'levelEdge' && (
        <label className="check core">
          <input type="checkbox" checked={!!e.flip} onChange={(ev) => edit({ flip: ev.target.checked || undefined })} />
          Flip ticks (they point to the lower level)
        </label>
      )}

      {(e.kind === 'door' || e.kind === 'window' || e.kind === 'gate') && (
        <>
          <ChoiceField<Opening['kind']>
            label="Kind"
            value={e.kind}
            options={[
              ['door', 'Door'],
              ['window', 'Window'],
              ['gate', 'Gate / passage'],
            ]}
            onChange={(kind) => edit({ kind })}
          />
          <NumberField label="Width · m" value={e.width} step={0.05} min={0.1} onCommit={(width) => edit({ width })} />
          {e.kind === 'door' && (
            <>
              <div className="two-col">
                <ChoiceField
                  label="Hinge"
                  value={e.hinge ?? 'left'}
                  options={[
                    ['left', 'Left'],
                    ['right', 'Right'],
                  ]}
                  onChange={(hinge) => edit({ hinge })}
                />
                {/* "in" = right of the wall's drawing direction; flip here if the door opens the wrong way */}
                <ChoiceField
                  label="Swing"
                  value={e.swing ?? 'in'}
                  options={[
                    ['in', 'Inward'],
                    ['out', 'Outward'],
                  ]}
                  onChange={(swing) => edit({ swing })}
                />
              </div>
              <ChoiceField
                label="State"
                value={e.state ?? 'open'}
                options={[
                  ['open', 'Open'],
                  ['ajar', 'Ajar'],
                  ['closed', 'Closed'],
                ]}
                onChange={(state) => edit({ state })}
              />
            </>
          )}
          {e.kind === 'window' && <NumberField label="Sill · m" value={e.sillHeight ?? 0.9} step={0.05} min={0} onCommit={(sillHeight) => edit({ sillHeight })} />}
        </>
      )}

      <label className="check">
        <input type="checkbox" checked={!!e.locked} onChange={(ev) => edit({ locked: ev.target.checked || undefined })} />
        Locked (cannot be moved)
      </label>
      <div className="muted">Drag to move{isLine(e) ? ' · dots = vertices' : e.kind === 'object' ? ' · drag the dot to rotate' : e.kind === 'stairs' || e.kind === 'ramp' || e.kind === 'ladder' ? ' · drag the dot to rotate' : e.kind === 'note' ? '' : ' along the wall'}</div>
    </section>
  );
}

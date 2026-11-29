import type { ExtraGroup, Scene } from '../model/types';
import { crowdCount, polygonArea, updateExtra } from '../model/actors';
import { DEG } from '../model/optics';
import { useVocab } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { mergeGameFields } from '../model/game';
import { NumberField, blurOnEnter } from './fields';

/** Background extra or crowd area: a label for the call sheet and what it does in the shot. Extras stay anonymous. */
export function ExtraInspector({ scene, extra }: { scene: Scene; extra: ExtraGroup }) {
  const apply = useSceneStore((s) => s.apply);
  const showGame = useSceneStore((s) => s.showGame);
  const game = (patch: NonNullable<ExtraGroup['game']>) => apply((s) => updateExtra(s, extra.id, { game: mergeGameFields(extra.game, patch) }));
  const words = useVocab().extraBehaviors;
  const behaviors = words.includes(extra.behavior) ? words : [extra.behavior, ...words];

  return (
    <section className="inspector-section">
      <div className="label">
        {extra.area ? 'Crowd area' : 'Extra'} · <span className="mono">{extra.id}</span>
      </div>
      <label className="field core">
        <span className="label">Label</span>
        {/* key resets the uncontrolled input after undo/redo */}
        <input
          key={`${extra.id}:${extra.label}`}
          defaultValue={extra.label}
          onKeyDown={blurOnEnter}
          onBlur={(e) => {
            const label = e.target.value.trim();
            if (label && label !== extra.label) apply((s) => updateExtra(s, extra.id, { label }));
          }}
        />
      </label>
      <label className="field core">
        <span className="label">Behaviour</span>
        <select value={extra.behavior} onChange={(e) => apply((s) => updateExtra(s, extra.id, { behavior: e.target.value }))}>
          {behaviors.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </label>
      {extra.area && (
        <>
          <div className="two-col">
            <NumberField label="People per m²" value={extra.density ?? 0} step={0.1} min={0} onCommit={(density) => apply((s) => updateExtra(s, extra.id, { density }))} />
            <NumberField
              label="Head count"
              value={crowdCount(extra)}
              step={1}
              min={0}
              onCommit={(n) => {
                const a = polygonArea(extra.area!);
                if (a > 0) apply((s) => updateExtra(s, extra.id, { density: Math.round((n / a) * 1000) / 1000 }));
              }}
            />
          </div>
          <div className="two-col">
            <label className="field">
              <span className="label">Flow · direction</span>
              <input
                key={`${extra.id}:${extra.flow ?? ''}`}
                className="mono"
                inputMode="decimal"
                defaultValue={extra.flow === undefined ? '' : Math.round(extra.flow * DEG)}
                placeholder="none (milling)"
                aria-label="Flow direction in degrees"
                onKeyDown={blurOnEnter}
                onBlur={(e) => {
                  const t = e.target.value.trim();
                  const flow = t === '' ? undefined : Number(t) / DEG;
                  if (flow === undefined || Number.isFinite(flow)) apply((s) => updateExtra(s, extra.id, { flow }));
                }}
              />
            </label>
            <label className="field">
              <span className="label">From beat</span>
              <select value={extra.startBeatId ?? ''} onChange={(e) => apply((s) => updateExtra(s, extra.id, { startBeatId: e.target.value || undefined }))}>
                <option value="">Start of scene</option>
                {[...scene.beats]
                  .sort((a, b) => a.index - b.index)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      B{b.index} · {b.label}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="muted">
            <span className="mono">{polygonArea(extra.area).toFixed(1)}</span> m² · drag dots to reshape, Alt+click removes a corner
          </div>
        </>
      )}
      {showGame && (
        <div className="game-section">
          <label className="field">
            <span className="label">NPC (game)</span>
            <select value={extra.game?.npcType ?? ''} onChange={(e) => game({ npcType: (e.target.value || undefined) as NonNullable<ExtraGroup['game']>['npcType'] })}>
              <option value="">—</option>
              <option value="crowd">Crowd</option>
              <option value="patrol">Patrol</option>
              <option value="spawn">Spawn</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={!!extra.game?.loop} onChange={(e) => game({ loop: e.target.checked })} />
            Loop the path
          </label>
        </div>
      )}
    </section>
  );
}

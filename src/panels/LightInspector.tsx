import type { Light } from '../model/types';
import { editLightInBeat, setLightCue, updateLight } from '../model/lights';
import { useSceneStore } from '../store/sceneStore';
import { ChoiceField, NumberField, TextField } from './fields';

const KINDS: Array<[Light['kind'], string]> = [
  ['practical', 'Practical'],
  ['window', 'Window / outside source'],
  ['fresnel', 'Fresnel'],
  ['led', 'LED panel'],
  ['sun', 'Sun'],
  ['custom', 'Custom'],
];

/**
 * Light: what it is, switch, colour temperature and a relative intensity for the lighting plan.
 * `light` is posed at the picked beat; with a beat picked, switch / level / colour edits become that beat's cue.
 */
export function LightInspector({ light, raw }: { light: Light; raw: Light }) {
  const { apply, activeBeatId, history } = useSceneStore();
  const beat = history.present.beats.find((b) => b.id === activeBeatId);
  const cue = raw.cues?.find((c) => c.beatId === activeBeatId);
  const edit = (patch: Parameters<typeof updateLight>[2]) => apply((s) => updateLight(s, light.id, patch));
  const cueEdit = (patch: Parameters<typeof editLightInBeat>[2]) => apply((s) => editLightInBeat(s, light.id, patch, activeBeatId));
  const on = light.on !== false;

  return (
    <section className="inspector-section">
      <div className="label">
        Light · <span className="mono">{light.id}</span>
      </div>
      <TextField label="Label" value={light.label ?? ''} onCommit={(v) => edit({ label: v || undefined })} />
      <ChoiceField<Light['kind']> core label="Type" value={light.kind} options={KINDS} onChange={(kind) => edit({ kind })} />
      <div className="btn-row core">
        <button type="button" className="btn" aria-pressed={on} onClick={() => cueEdit({ on: !on })} title={beat ? `Switch ${on ? 'off' : 'on'} from B${beat.index}` : 'Switch the light as placed'}>
          {on ? 'On' : 'Off'}
        </button>
        {beat && <span className="muted">Changes here are cued in B{beat.index}</span>}
      </div>
      <div className="two-col core">
        <NumberField label="Colour temp · K" value={light.colorTempK ?? 5600} step={100} min={1000} onCommit={(colorTempK) => cueEdit({ colorTempK })} />
        <NumberField label="Intensity" value={Math.round((light.intensity ?? 1) * 100) / 100} step={0.1} min={0} onCommit={(intensity) => cueEdit({ intensity })} />
      </div>
      {beat && (
        <fieldset className="field">
          <legend className="label">Cue · B{beat.index}</legend>
          <TextField label="Note for the gaffer" value={cue?.note ?? ''} onCommit={(v) => apply((s) => setLightCue(s, light.id, beat.id, { note: v || undefined }))} />
          {cue && (
            <button type="button" className="btn" onClick={() => apply((s) => setLightCue(s, light.id, beat.id, { on: undefined, intensity: undefined, colorTempK: undefined, note: undefined }))} title="This beat follows on from the cues before it">
              Remove cue B{beat.index}
            </button>
          )}
        </fieldset>
      )}
      <div className="muted">Drag to move · drag the dot to aim · with a beat picked, both are keyed for that beat</div>
    </section>
  );
}

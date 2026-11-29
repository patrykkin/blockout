import { removeBackdrop, upsertBackdrop } from '../model/backdrop';
import { useProjectStore } from '../store/projectStore';
import { blurOnEnter } from './fields';

/**
 * Project panel section: images to trace over (an architect's floor plan saved as PNG / JPG).
 * Set up once here; each scene level picks one next to the Level list under the plan.
 */
export function Backdrops() {
  const { project, addBackdrop, updateProject, calibrating, setCalibrating } = useProjectStore();
  const list = project?.backdrops ?? [];
  return (
    <details className="section">
      <summary className="label">Backdrops · an image under the overhead</summary>
      <p className="muted">A floor plan as PNG or JPG (save a PDF page as an image first). It is copied into the project's backdrops/ folder.</p>
      <div className="btn-row">
        <label className="btn" title="Pick a PNG or JPG; then line it up on the overhead">
          Add image…
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="visually-hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ''; // the same file can be picked again
              if (f) void addBackdrop(f);
            }}
          />
        </label>
      </div>
      {list.map((b) => (
        <div key={b.id} className="btn-row">
          <input
            key={b.name}
            defaultValue={b.name}
            aria-label={`Backdrop name (${b.file})`}
            onKeyDown={blurOnEnter}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== b.name) void updateProject((p) => upsertBackdrop(p, { ...b, name }));
            }}
          />
          <button
            type="button"
            className="btn"
            aria-pressed={calibrating === b.id}
            title="Line it up on the overhead: click two points a known distance apart and type the real length; drag moves it"
            onClick={() => setCalibrating(calibrating === b.id ? null : b.id)}
          >
            Calibrate
          </button>
          <button type="button" className="btn" title={`Take it off the list. The image stays in ${b.file}; levels that used it show no backdrop`} onClick={() => void updateProject((p) => removeBackdrop(p, b.id))}>
            Remove
          </button>
        </div>
      ))}
    </details>
  );
}

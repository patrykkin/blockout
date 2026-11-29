import { useState } from 'react';
import { DEG } from '../model/optics';
import { formatMetres, parseLength } from '../model/dimensions';
import type { Backdrop, Id, Vec2 } from '../model/types';

/**
 * Filters for the backdrop image (in the plan's <defs>). An architect's drawing is black on white: on the dark
 * plan it is drawn grey and inverted (light lines on dark); on the paper PDF page grey only (see app.css).
 */
export function BackdropFilters() {
  return (
    <>
      <filter id="backdrop-night" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="-0.333 -0.333 -0.333 0 1  -0.333 -0.333 -0.333 0 1  -0.333 -0.333 -0.333 0 1  0 0 0 1 0" />
      </filter>
      <filter id="backdrop-grey" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="0" />
      </filter>
    </>
  );
}

/** The image under the plan: placed by its top-left corner, turned around it, scaled from pixels to metres. Never a pointer target. */
export function BackdropImage({ b, url, opacity, shift }: { b: Backdrop; url: string; opacity: number; shift?: Vec2 | null }) {
  return (
    <image
      className="backdrop"
      href={url}
      width={b.widthPx}
      height={b.heightPx}
      opacity={opacity}
      preserveAspectRatio="none"
      filter="url(#backdrop-night)"
      transform={`translate(${b.x + (shift?.x ?? 0)} ${b.y + (shift?.y ?? 0)}) rotate(${b.rot * DEG}) scale(${b.metresPerPx})`}
    />
  );
}

/** The two clicked calibration points and the line between them. */
export function CalibrationMarks({ points, r }: { points: Vec2[]; r: number }) {
  const [a, b] = points;
  return (
    <g className="calibration">
      {a && b && <line className="dim-line" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
      {points.map((p, i) => (
        <circle key={i} className="calibration-point" cx={p.x} cy={p.y} r={r} />
      ))}
      {a && b && (
        <text className="label dim move" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - r * 3}>
          {formatMetres(Math.hypot(b.x - a.x, b.y - a.y))}
        </text>
      )}
    </g>
  );
}

/** Bar under the plan while a backdrop is being lined up: what to do next, the real length, rotation, Done. */
export function CalibrationBar(p: { b: Backdrop; points: Vec2[]; onLength: (metres: number) => void; onRotate: (rad: number) => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [scaled, setScaled] = useState(false);
  const length = parseLength(text);
  const apply = () => {
    if (!length) return;
    p.onLength(length);
    setText('');
    setScaled(true);
  };
  // One instruction at a time: the scale takes three steps, then the image is moved / turned and Done ends it.
  const step =
    p.points.length === 2
      ? ['3/3', 'type the real distance between the two points, then Enter']
      : p.points.length === 1
        ? ['2/3', 'click the second point']
        : scaled
          ? ['Scale set', 'drag moves the image · Rotation turns it · Done when it fits (two more clicks scale it again)']
          : ['1/3', 'click the first of two points a known distance apart · drag moves the image · Alt+drag pans'];
  return (
    <div className="beats tool-options calibration-bar" role="group" aria-label="Backdrop calibration">
      <span className="muted" aria-live="polite">
        Backdrop <b>{p.b.name}</b> · <b className="mono">{step[0]}</b> {step[1]}
      </span>
      {p.points.length === 2 && (
        <>
          <input
            className="mono"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apply()}
            placeholder="e.g. 5"
            aria-label="Real distance · m"
            size={6}
          />
          <span className="mono">m</span>
          <button type="button" className="beat" disabled={!length} onClick={apply} title="Scale the image so the two points are this far apart">
            Set scale
          </button>
        </>
      )}
      <label className="muted">
        Rotation °{' '}
        <input
          className="mono"
          type="number"
          step={1}
          size={5}
          value={Math.round(p.b.rot * DEG * 10) / 10}
          onChange={(e) => Number.isFinite(e.target.valueAsNumber) && p.onRotate(e.target.valueAsNumber / DEG)}
          aria-label="Backdrop rotation in degrees"
        />
      </label>
      <button type="button" className="beat" onClick={p.onDone} title="Finish lining up the backdrop">
        Done
      </button>
    </div>
  );
}

/** Next to the Level picker: which project backdrop this level is drawn over, and how see-through. */
export function BackdropPick(p: { backdrops: Backdrop[]; picked: { id: Id; opacity: number } | undefined; onPick: (id: Id | null) => void; onOpacity: (v: number) => void }) {
  if (p.backdrops.length === 0) return null;
  return (
    <>
      <select className="level-select" aria-label="Backdrop" title="The image this level is drawn over (set up in the Project panel → Backdrops)" value={p.picked?.id ?? ''} onChange={(e) => p.onPick(e.target.value || null)}>
        <option value="">No backdrop</option>
        {p.backdrops.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      {p.picked && (
        // A list, not a slider: one pick is one undo step.
        <select className="level-select mono" aria-label="Backdrop opacity" title="How see-through the backdrop is" value={p.picked.opacity} onChange={(e) => p.onOpacity(Number(e.target.value))}>
          {[...new Set([0.25, 0.5, 0.75, 1, p.picked.opacity])].sort().map((v) => (
            <option key={v} value={v}>
              {Math.round(v * 100)}%
            </option>
          ))}
        </select>
      )}
    </>
  );
}

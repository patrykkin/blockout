import type { Id, Scene } from '../model/types';
import { variantDiff } from '../model/variants';
import { DEG } from '../model/optics';
import { frustum } from '../model/camera';

/**
 * Another variant of this scene drawn as hollow outlines under the plan (A/B compare): its actors with
 * their facing and its cameras with their field of view, so a different blocking reads at a glance.
 * Only what stands, faces or frames differently from `current` is drawn. Both scenes are already posed at the
 * beat / playhead shown. Not interactive.
 */
export function VariantGhost({ scene, current, levelId, label }: { scene: Scene; current: Scene; levelId: Id; label: string }) {
  const { actors, cameras: cams } = variantDiff(scene, current, levelId);
  return (
    <g className="ghost variant-ghost" aria-hidden="true">
      {cams.map((c) => {
        const [p, l, r] = frustum(scene, c);
        return (
          <g key={c.id} className="camera">
            <polygon className="variant-frustum" points={`${p.x},${p.y} ${l.x},${l.y} ${r.x},${r.y}`} />
            <g transform={`translate(${c.transform.pos.x} ${c.transform.pos.y}) rotate(${c.transform.rot * DEG})`}>
              <rect x={-0.15} y={-0.1} width={0.3} height={0.2} />
            </g>
            <text className="label ghost-label" x={c.transform.pos.x} y={c.transform.pos.y + 0.4}>
              {label} · {c.lens.focal}
            </text>
          </g>
        );
      })}
      {actors.map((a) => (
        <g key={a.id} className="actor">
          <g transform={`translate(${a.transform.pos.x} ${a.transform.pos.y}) rotate(${a.transform.rot * DEG})`}>
            <circle r={0.2} />
            <line x1={0.2} y1={0} x2={0.32} y2={0} />
          </g>
          <text className="label ghost-label" x={a.transform.pos.x} y={a.transform.pos.y - 0.26}>
            {label} · {a.name}
          </text>
        </g>
      ))}
    </g>
  );
}

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { branchGraph, type GraphEdge, type GraphNode } from '../model/game';
import { graphDrop, type GraphPort } from '../model/graphEdit';
import type { Scene } from '../model/types';
import { useSceneStore } from '../store/sceneStore';

// Node size and grid, px (nodes are click targets: at least 44 px tall). TOP leaves room for the lane headers.
const W = 136;
const H = 52;
const COL = 168;
const ROW = 80;
const PAD = 12;
const TOP = 22;
const CHARS = 18;

const x0 = (n: GraphNode) => PAD + n.col * COL;
const y0 = (n: GraphNode) => TOP + PAD + n.row * ROW;
const cut = (s: string) => (s.length > CHARS ? `${s.slice(0, CHARS - 1)}…` : s);

/** Forward: right side to left side. Same or earlier column (a checkpoint below, a jump back): bottom to top. */
function edgePath(a: GraphNode, b: GraphNode): string {
  if (b.col > a.col) {
    const [x1, y1, x2, y2] = [x0(a) + W, y0(a) + H / 2, x0(b), y0(b) + H / 2];
    const k = (x2 - x1) / 2;
    return `M${x1} ${y1} C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
  }
  const [x1, y1, x2, y2] = [x0(a) + W / 2, y0(a) + H, x0(b) + W / 2, y0(b)];
  return `M${x1} ${y1} C${x1} ${y1 + 28} ${x2} ${y2 - 28} ${x2} ${y2}`;
}

/** A QTE is a decision: pointed ends; a choice has cut corners. Entry / exit are pills, the rest boxes. */
function Shape({ kind }: { kind: GraphNode['kind'] }) {
  if (kind === 'qte') return <polygon points={`14,0 ${W - 14},0 ${W},${H / 2} ${W - 14},${H} 14,${H} 0,${H / 2}`} />;
  if (kind === 'choice') return <polygon points={`10,0 ${W - 10},0 ${W},10 ${W},${H - 10} ${W - 10},${H} 10,${H} 0,${H - 10} 0,10`} />;
  return <rect width={W} height={H} rx={kind === 'entry' || kind === 'exit' || kind === 'checkpoint' ? H / 2 : 2} />;
}

/** A drag handle on a node's right edge: ✓ / ✗ of a QTE, one per Choice option, → at a branch's end. */
interface Port {
  port: GraphPort;
  node: string;
  /** Height on the node, px from its top. */
  y: number;
  glyph: string;
  title: string;
}

function portsOf(scene: Scene, nodes: GraphNode[]): Port[] {
  const g = scene.game;
  if (!g) return [];
  const out: Port[] = [];
  for (const n of nodes) {
    const q = n.kind === 'qte' ? g.qtes.find((x) => x.id === n.id) : undefined;
    const c = n.kind === 'choice' ? g.choices?.find((x) => x.id === n.id) : undefined;
    if (q) {
      out.push({ port: { qteId: q.id, outcome: 'success' }, node: n.id, y: 14, glyph: '✓', title: 'Drag onto a beat: the branch the player takes when the QTE succeeds (empty space = a new beat)' });
      out.push({ port: { qteId: q.id, outcome: 'failure' }, node: n.id, y: H - 14, glyph: '✗', title: 'Drag onto a beat: the branch the player takes when the QTE fails (empty space = a new beat)' });
    }
    c?.options.forEach((o, i) =>
      out.push({ port: { choiceId: c.id, option: o }, node: n.id, y: (H * (i + 1)) / (c.options.length + 1), glyph: '●', title: `Drag onto a beat: the branch for "${o}" (empty space = a new beat)` }),
    );
  }
  // Same rows as branchGraph: the k-th branch with beats on the graph is row k + 1; its end is the last beat / moment there.
  (g.branches ?? [])
    .filter((b) => b.beatIds.some((id) => scene.beats.some((x) => x.id === id)))
    .forEach((b, k) => {
      const last = nodes.filter((n) => n.row === k + 1 && n.kind !== 'exit').at(-1);
      if (last && !b.exit) out.push({ port: { branchId: b.id }, node: last.id, y: H / 2, glyph: '→', title: `Drag onto a main beat: ${b.label} rejoins there · onto Out: its own exit` });
    });
  return out;
}

/**
 * The game scene as a designer's flow chart (bottom panel, Graph): what starts it, how the player comes in,
 * the beats with their QTE decisions and branches, and where it goes out. Click a beat to make it active on the plan.
 */
export function BranchGraph() {
  const { history, activeBeatId, setActiveBeat, apply } = useSceneStore();
  const { nodes, edges } = branchGraph(history.present);
  // A port being dragged: from where, and the pointer now (svg px).
  const [drag, setDrag] = useState<{ port: GraphPort; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);
  if (nodes.length === 0) return <p className="muted">Turn the game layer on to see its flow.</p>;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const width = PAD * 2 + Math.max(...nodes.map((n) => n.col)) * COL + W;
  const height = TOP + PAD * 2 + Math.max(...nodes.map((n) => n.row)) * ROW + H;
  const pick = (n: GraphNode) => n.kind === 'beat' && setActiveBeat(n.id);
  const key = (n: GraphNode) => (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(n));
  const mid = (e: GraphEdge) => {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!];
    return b.col > a.col ? { x: (x0(a) + W + x0(b)) / 2, y: (y0(a) + y0(b)) / 2 + H / 2 - 6 } : { x: x0(a) + W / 2 + 8, y: (y0(a) + H + y0(b)) / 2 };
  };
  const ports = portsOf(history.present, nodes);
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const grab = (p: Port) => (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement!;
    svg.setPointerCapture(e.pointerId);
    const n = byId.get(p.node)!;
    const from = { x: x0(n) + W, y: y0(n) + p.y };
    setDrag({ port: p.port, from, to: from });
  };
  const drop = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    setDrag(null);
    if (Math.hypot(drag.to.x - drag.from.x, drag.to.y - drag.from.y) < 8) return; // a tap, not a drag
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || !e.currentTarget.contains(el)) return; // let go outside the graph: cancel
    const on = el.closest('[data-node]')?.getAttribute('data-node') ?? null;
    apply((s) => graphDrop(s, drag.port, on));
  };
  const lanes = [
    ['Trigger', nodes.find((n) => n.kind === 'trigger')],
    ['Cinematic', byId.get('entry')],
    ['Out', byId.get('exit')],
  ] as const;

  return (
    <svg
      className={drag ? 'branch-graph dragging' : 'branch-graph'}
      width={width + 16}
      height={height}
      role="group"
      aria-label="Scene flow: trigger, entry, beats, QTEs, choices, branches and exit. Drag ✓ / ✗ or an option onto a beat to branch; a branch's → onto a main beat to rejoin, onto Out for its own exit"
      onPointerMove={(e) => drag && setDrag({ ...drag, to: at(e) })}
      onPointerUp={drop}
      onPointerCancel={() => setDrag(null)}
    >
      <defs>
        {(['flow', 'game'] as const).map((k) => (
          <marker key={k} id={`arrow-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path className={`graph-arrow ${k}`} d="M0 0 L8 4 L0 8 z" />
          </marker>
        ))}
      </defs>
      {lanes.map(([label, n]) =>
        n ? (
          <text key={label} className="graph-lane" x={x0(n)} y={PAD + 8}>
            {label}
          </text>
        ) : null,
      )}
      {edges.map((e, i) => (
        <g key={i} className={`graph-edge ${e.kind}`}>
          <path d={edgePath(byId.get(e.from)!, byId.get(e.to)!)} markerEnd={`url(#arrow-${e.kind === 'flow' ? 'flow' : 'game'})`} />
          {e.label && (
            <text x={mid(e).x} y={mid(e).y}>
              {e.label}
            </text>
          )}
        </g>
      ))}
      {nodes.map((n) => (
        <g
          key={n.id}
          className={`graph-node ${n.kind}${n.id === activeBeatId ? ' active' : ''}`}
          transform={`translate(${x0(n)} ${y0(n)})`}
          data-node={n.id}
          {...(n.kind === 'beat' ? { role: 'button', tabIndex: 0, 'aria-pressed': n.id === activeBeatId, onClick: () => pick(n), onKeyDown: key(n) } : {})}
        >
          <title>{[n.title, n.detail].filter(Boolean).join(' — ')}</title>
          <Shape kind={n.kind} />
          <text className="graph-title" x={W / 2} y={n.detail ? H / 2 - 8 : H / 2}>
            {cut(n.title)}
          </text>
          {n.detail && (
            <text className="graph-detail" x={W / 2} y={H / 2 + 9}>
              {cut(n.detail)}
            </text>
          )}
        </g>
      ))}
      {ports.map((p) => {
        const n = byId.get(p.node)!;
        return (
          <g key={JSON.stringify(p.port)} className="graph-port" data-node={p.node} transform={`translate(${x0(n) + W} ${y0(n) + p.y})`} onPointerDown={grab(p)}>
            <title>{p.title}</title>
            <circle className="hit" r={12} />
            <circle r={7} />
            <text>{p.glyph}</text>
          </g>
        );
      })}
      {drag && <path className="graph-drag" d={`M${drag.from.x} ${drag.from.y} L${drag.to.x} ${drag.to.y}`} />}
    </svg>
  );
}

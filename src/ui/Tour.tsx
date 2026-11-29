import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { ICONS, type IconName } from './icons';
import { keyOf } from './commands';
import { HINT_DELAY_MS } from './HintLayer';

interface Step {
  /** CSS selector of the part shown; none = a card in the middle. */
  at?: string;
  title: string;
  text: string;
}

/** Card size used to place it (CSS: 360 px wide + margin; the tallest card's height). */
const CARD_W = 372;
const CARD_H = 280;

const TOOLS: IconName[] = ['select', 'actor', 'camera', 'light', 'path', 'wall', 'stairs', 'prop'];

// Short on purpose: one card per part of the window, what you do there (UX test 2026-11-14: the long tour was too many clicks).
const STEPS: Step[] = [
  {
    title: 'BLOCKOUT in 8 steps',
    text: `Draw the scene from above. That drawing is the overhead (the top-down view of the set with cameras, actors and their moves); the shot list, focus marks and exports are worked out from it. Next: → or Enter · Back: ← · Close: Esc. Hold the pointer over any button for ${HINT_DELAY_MS / 1000} s (long-press on a tablet) to see what it does.`,
  },
  {
    at: '.rail',
    title: 'Tools',
    text: `One tool at a time, each with a key: ${TOOLS.map((t) => `${ICONS[t].label} ${keyOf(`tool.${t}`) ?? ''}`).join(' · ')}. Creation tools only create on empty floor. The line under the overhead says what the active tool does.`,
  },
  {
    at: '.stage',
    title: 'The overhead',
    text: 'Click an object to select it, drag to move it. Right-click it (long-press on a tablet) for everything you can do there: a camera on an actor, aim, duplicate. Double-click: lens, rig and coverage. Pan: Alt+drag or two fingers; zoom: wheel or pinch. Keys: 1–8 lens · G coverage · Del delete · ⌘/Ctrl+Z undo.',
  },
  {
    at: '[aria-label="Timeline"]',
    title: 'Timeline',
    text: 'The scene in beats. Click a beat, then move actors and cameras: the moves belong to that beat. ▶ or Space plays it: actors walk, cameras follow.',
  },
  {
    at: '.inspector',
    title: 'Inspector',
    text: 'Settings of the selected object: lens, height, aim and focus of a camera; name and height of an actor; size and states of a prop.',
  },
  {
    at: '.shotlist',
    title: 'Shot list',
    text: 'Written from the overhead, never typed twice. Export (top bar): CSV, XLSX, JSON or PDF.',
  },
  {
    at: '[data-tour="file"]',
    title: 'Files and projects',
    text: 'One scene = one .blk file: Open and Save here. A project is a folder of scenes: the Project button (top right) opens its panel on the left: scene list, new scene, settings.',
  },
  {
    at: '[data-tour="game"]',
    title: 'Film | Game',
    text: 'Film shows cameras, actors, lights and the shot list. Game adds triggers, QTEs, branches and the Graph for game cinematics. Switching never changes the scene.',
  },
];

/** Step-by-step tour of the app: highlights each part and explains it. */
export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = STEPS[i]!;

  useLayoutEffect(() => {
    const measure = () => {
      const el = step.at ? document.querySelector(step.at) : null;
      const r = el?.getBoundingClientRect();
      setBox(r && r.width > 0 ? r : null); // hidden part (narrow layout): centred card
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step.at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (i < STEPS.length - 1) setI(i + 1);
        else onClose();
      } else if (e.key === 'ArrowLeft') setI(Math.max(i - 1, 0));
      else return;
      e.preventDefault();
      e.stopPropagation(); // keys belong to the tour, not to the plan tools
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [i, onClose]);

  // Card under the highlighted part when there is room, else above it, else beside it (tall parts: tool rail, plan); centred without one.
  const at = (b: DOMRect): CSSProperties => {
    const left = Math.min(Math.max(b.left, 12), window.innerWidth - CARD_W);
    if (b.bottom + CARD_H < window.innerHeight) return { left, top: b.bottom + 12 };
    if (b.top > CARD_H) return { left, top: b.top - 12, transform: 'translateY(-100%)' };
    const side = b.right + CARD_W < window.innerWidth ? b.right + 12 : Math.max(b.left - CARD_W, 12);
    return { left: side, top: Math.min(Math.max(b.top, 12), window.innerHeight - CARD_H) };
  };
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Tour">
      {box ? <div className="tour-spot" style={{ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8 }} /> : <div className="tour-scrim" />}
      <div
        className={box ? 'tour-card' : 'tour-card centred'}
        style={box ? at(box) : undefined}
      >
        <div className="label">
          <span className="mono">
            {i + 1}/{STEPS.length}
          </span>{' '}
          · {step.title}
        </div>
        <p>{step.text}</p>
        <div className="btn-row">
          <button type="button" className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>
            Back
          </button>
          {i < STEPS.length - 1 ? (
            <button type="button" className="btn primary" onClick={() => setI(i + 1)} autoFocus>
              Next
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={onClose} autoFocus>
              Done
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  /** CSS variable on :root the layout reads, e.g. "--inspector-w". */
  cssVar: string;
  label: string;
  /** Positions the handle on the panel edge (app.css). */
  className: string;
  axis: 'x' | 'y';
  /** +1 when dragging right/down grows the panel, -1 when it shrinks it. */
  dir: 1 | -1;
  initial: number;
  min: number;
  max: number;
  /** Cap as a share of the window width (%), the same cap the CSS puts on the panel, so a drag starts from what is seen. */
  maxVw?: number;
}

const read = (key: string, fallback: number) => {
  try {
    const v = Number(localStorage.getItem(`blockout.${key}`));
    return v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
};

/** Drag handle that resizes a panel; the size is a per-viewer preference kept in localStorage. */
export function Splitter({ cssVar, label, className, axis, dir, initial, min, max, maxVw }: Props) {
  const [size, setSize] = useState(() => read(cssVar, initial));
  const clamp = (v: number) => Math.round(Math.max(min, Math.min(max, maxVw ? (window.innerWidth * maxVw) / 100 : max, v)));

  useEffect(() => {
    document.documentElement.style.setProperty(cssVar, `${size}px`);
    try {
      localStorage.setItem(`blockout.${cssVar}`, String(size));
    } catch {
      // private mode: the size just isn't remembered
    }
  }, [cssVar, size]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const start = axis === 'x' ? e.clientX : e.clientY;
    const from = clamp(size);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => setSize(clamp(from + dir * ((axis === 'x' ? ev.clientX : ev.clientY) - start)));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const grow = axis === 'x' ? { ArrowRight: dir, ArrowLeft: -dir } : { ArrowDown: dir, ArrowUp: -dir };
    const d = grow[e.key as keyof typeof grow];
    if (d === undefined) return;
    e.preventDefault();
    setSize(clamp(size + d * step));
  };

  return (
    <div
      className={`splitter splitter-${axis} ${className}`}
      role="separator"
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setSize(initial)}
    />
  );
}

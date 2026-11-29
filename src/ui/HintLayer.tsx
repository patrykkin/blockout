import { useEffect, useState } from 'react';
import { isBool, loadPref } from './storedState';

/** Hover this long (mouse / pen) before the hint shows; a touch shows it after a shorter long-press. */
export const HINT_DELAY_MS = 500;
const TOUCH_HOLD_MS = 500;

/**
 * Explains any control with a `title`: hold the pointer over it and a hint box appears next to it.
 * The native tooltip is switched off (the text moves to `data-hint`, and to `aria-description` for screen readers).
 */
export function HintLayer() {
  const [hint, setHint] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);

  useEffect(() => {
    let timer = 0;
    let over: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      over = null;
      setHint(null);
    };
    const hintOf = (el: Element) => {
      const t = el.getAttribute('title');
      if (t) {
        // React sets `title` again only when its value changes; then it moves here again.
        el.setAttribute('data-hint', t);
        el.setAttribute('aria-description', t);
        el.removeAttribute('title');
      }
      return el.getAttribute('data-hint');
    };
    const show = (el: Element, delay: number) => {
      const text = hintOf(el);
      if (!text || loadPref('hints', isBool) === false) return; // Options → General turns the boxes off
      over = el;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (over !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < window.innerHeight / 2;
        setHint({ text, x: Math.min(Math.max(r.left + r.width / 2, 160), window.innerWidth - 160), y: below ? r.bottom + 8 : r.top - 8, below });
      }, delay);
    };
    const target = (e: Event) => (e.target instanceof Element ? e.target.closest('[title], [data-hint]') : null);
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = target(e);
      if (el === over) return;
      hide();
      if (el) show(el, HINT_DELAY_MS);
    };
    const onDown = (e: PointerEvent) => {
      hide();
      const el = e.pointerType === 'touch' ? target(e) : null;
      if (el) show(el, TOUCH_HOLD_MS);
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerdown', onDown, true);
    const onUp = (e: PointerEvent) => e.pointerType === 'touch' && clearTimeout(timer); // lifted before the hold: no hint
    document.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!hint) return null;
  return (
    <div className={hint.below ? 'hint-box below' : 'hint-box above'} role="tooltip" style={{ left: hint.x, top: hint.y }}>
      {hint.text}
    </div>
  );
}

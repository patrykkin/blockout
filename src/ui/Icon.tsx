import { ICONS, type IconName } from './icons';

/** One icon from the set (24 grid, 1.5 px stroke, square caps); colour comes from the text colour around it. */
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="square" aria-hidden="true">
      <path d={ICONS[name].d} />
    </svg>
  );
}
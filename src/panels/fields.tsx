import type { KeyboardEvent, ReactNode } from 'react';
import { useSceneStore } from '../store/sceneStore';

export const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};

/** Number typed in a text field: a dot or a comma both work (NaN for empty or invalid). Fields are text, not
 *  type="number", so they show a dot on every system (a Polish Mac showed 1,4 next to 3.96 m readouts). */
export const parseDecimal = (s: string) => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')));

/** Enter commits; ↑ / ↓ step the number like a type="number" field did. */
export const decimalKeys = (step: number) => (e: KeyboardEvent<HTMLInputElement>) => {
  const v = parseDecimal(e.currentTarget.value);
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && Number.isFinite(v)) {
    e.preventDefault();
    e.currentTarget.value = String(+(v + (e.key === 'ArrowUp' ? step : -step)).toFixed(4));
  } else blurOnEnter(e);
};

/** Number field that commits on blur/Enter (one undo step), ignoring empty or invalid input. */
export function NumberField({ label, value, step, min, onCommit }: { label: string; value: number; step: number; min?: number; onCommit: (v: number) => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {/* key resets the uncontrolled input after undo/redo */}
      <input
        key={value}
        className="mono"
        type="text"
        inputMode="decimal"
        defaultValue={value}
        onKeyDown={decimalKeys(step)}
        onBlur={(e) => {
          const v = parseDecimal(e.target.value);
          if (Number.isFinite(v) && (min === undefined || v >= min) && v !== value) onCommit(v);
        }}
      />
    </label>
  );
}

/** Select over a fixed list of [value, label] pairs; commits on change. */
export function ChoiceField<T extends string>({ label, value, options, onChange, core }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void; core?: boolean }) {
  return (
    <label className={core ? 'field core' : 'field'}>
      <span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Text field that commits trimmed text on blur/Enter (one undo step). */
/** `core`: one of the few fields the compact inspector keeps. */
export function TextField({ label, value, placeholder, onCommit, core }: { label: string; value: string; placeholder?: string; onCommit: (v: string) => void; core?: boolean }) {
  return (
    <label className={core ? 'field core' : 'field'}>
      <span className="label">{label}</span>
      <input
        key={value}
        defaultValue={value}
        placeholder={placeholder}
        onKeyDown={blurOnEnter}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v !== value) onCommit(v);
        }}
      />
    </label>
  );
}

/** Collapsible inspector section; open/closed is remembered per viewer. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const key = `blockout.section.${id}`;
  let open = true;
  try {
    open = localStorage.getItem(key) !== '0';
  } catch {
    // no storage: sections start open
  }
  // Compact inspector: the section's core fields must show even if the section was folded.
  const compact = useSceneStore((s) => s.inspectorMode === 'compact');
  return (
    <details
      className="section"
      open={compact || open}
      onToggle={(e) => {
        if (compact) return; // forced open, not the viewer's choice
        try {
          localStorage.setItem(key, e.currentTarget.open ? '1' : '0');
        } catch {
          // not remembered
        }
      }}
    >
      <summary className="label">{title}</summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

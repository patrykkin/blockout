import { useEffect, useRef, useState } from 'react';
import { version } from '../../package.json';
import type { MomentDefaults } from '../model/types';
import { MOMENT_DEFAULTS, QTE_MODES } from '../model/game';
import { useProjectStore } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { COMMANDS, fixedKey, keyFromEvent, resetShortcuts, setShortcut, shortcutOf, showKey } from '../ui/commands';
import { isBool, resetPrefs, useStoredState } from '../ui/storedState';
import { DRAFT_KEY } from '../store/draft';
import { ChoiceField, NumberField } from './fields';

/** Licence texts ship inside the app (the hosted page and the installers alike); each is loaded only when asked for. */
const LEGAL: Array<[string, () => Promise<string>]> = [
  ['Licence', () => import('../../LICENSE?raw').then((m) => m.default)],
  ['Third-party notices', () => import('../../THIRD-PARTY-NOTICES.md?raw').then((m) => m.default)],
  [
    'Font licences',
    () =>
      Promise.all([import('../ui/fonts/OFL-Anton.txt?raw'), import('../ui/fonts/OFL-ArchivoNarrow.txt?raw'), import('../ui/fonts/OFL-IBMPlex.txt?raw')]).then((ms) =>
        ms.map((m) => m.default).join('\n\n----------\n\n'),
      ),
  ],
];

/** About: whose it is, under which licence, and the full texts the licences ask to be shipped with the app. */
function About() {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const show = (label: string, load: () => Promise<string>) => {
    if (open === label) return setOpen(null);
    setOpen(label);
    setText('Loading…');
    load().then(setText, () => setText('Could not load this text. It is also in the BLOCKOUT source repository.'));
  };
  return (
    <fieldset className="field">
      <legend className="label">About</legend>
      <div className="muted">
        BLOCKOUT <span className="mono">{version}</span> · © 2026 Patryk Kin · licence FSL-1.1-MIT: free to use and change, not for a competing commercial product; each version becomes MIT after two years. It ships with open-source software and fonts
        under their own licences.
      </div>
      <div className="btn-row">
        {LEGAL.map(([label, load]) => (
          <button key={label} type="button" className="btn" aria-pressed={open === label} aria-expanded={open === label} onClick={() => show(label, load)}>
            {label}
          </button>
        ))}
      </div>
      {open && (
        <pre className="legal" tabIndex={0} aria-label={open}>
          {text}
        </pre>
      )}
    </fieldset>
  );
}

type Tab = 'general' | 'shortcuts' | 'game' | 'about';

/** Options in tabs: General (this computer), Shortcuts (this computer), Game defaults (how a new QTE / Choice starts, this project), About (licence texts). */export function OptionsDialog({ onClose, dirty }: { onClose: () => void; dirty: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { showGame, autosave, setAutosave, wheelZoom, setWheelZoom, imperial, setImperial } = useSceneStore();
  const [tab, setTab] = useState<Tab>('general');
  const [filter, setFilter] = useState('');
  const [resetting, setResetting] = useState(false); // the Reset button was clicked: ask once more
  const [hints, setHints] = useStoredState('hints', true, isBool); // read by HintLayer each time a hint is about to show
  const { project, updateProject } = useProjectStore();
  // The command waiting for its new key, and the last refusal.
  const [listening, setListening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, redraw] = useState(0); // shortcuts live outside React (commands.ts)

  // Native modal: focus trap, Esc to close and the backdrop come with <dialog>.
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  // While listening, the next key press is the new shortcut (capture, so ⌘S etc. don't run); Esc cancels.
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setListening(null);
      const key = keyFromEvent(e);
      if (!key) return; // only a modifier so far
      setError(setShortcut(listening, key) ?? null);
      setListening(null);
      redraw((n) => n + 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening]);

  const d = project?.momentDefaults;
  const qte = { ...MOMENT_DEFAULTS.qte, ...d?.qte };
  const choice = { ...MOMENT_DEFAULTS.choice, ...d?.choice };
  const setDefaults = (patch: MomentDefaults) =>
    void updateProject((p) => ({ ...p, momentDefaults: { qte: { ...p.momentDefaults?.qte, ...patch.qte }, choice: { ...p.momentDefaults?.choice, ...patch.choice } } }));

  const shown = COMMANDS.filter((c) => (shortcutOf(c) || !fixedKey(c)) && (showGame || !c.game));
  const q = filter.trim().toLowerCase();
  const found = shown.filter((c) => !q || `${c.group} ${c.label} ${shortcutOf(c) ?? ''}`.toLowerCase().includes(q));
  const tabs: Array<[Tab, string]> = [['general', 'General'], ['shortcuts', 'Shortcuts'], ...(showGame ? ([['game', 'Game defaults']] as Array<[Tab, string]>) : []), ['about', 'About']];

  return (
    <dialog ref={ref} className="export-dialog options" onClose={onClose} aria-label="Options">
      <div className="label">Options</div>
      <div className="btn-row" role="group" aria-label="Options section">
        {tabs.map(([v, l]) => (
          <button key={v} type="button" className="beat" aria-pressed={tab === v} onClick={() => setTab(v)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <fieldset className="field">
          <legend className="label">This computer</legend>
          <label className="check">
            <input type="checkbox" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} />
            Autosave every minute
          </label>
          <div className="muted option-note">Unsaved edits are written to the scene's file; a scene with no file yet is kept as a draft and offered back on the next start. Same switch as Auto in the top bar.</div>
          <label className="check">
            <input type="checkbox" checked={wheelZoom} onChange={(e) => setWheelZoom(e.target.checked)} />
            Mouse wheel zooms
          </label>
          <div className="muted option-note">On: the wheel zooms, Shift+wheel pans (a mouse). Off: the wheel pans, pinch or Ctrl+wheel zooms (a trackpad).</div>
          <label className="check">
            <input type="checkbox" checked={imperial} onChange={(e) => setImperial(e.target.checked)} />
            Feet and inches for focus marks
          </label>
          <div className="muted option-note">Focus mark distances on the overhead and in the camera inspector read in feet and inches. Everything else, exports included, stays in metres.</div>
          <label className="check">
            <input type="checkbox" checked={hints} onChange={(e) => setHints(e.target.checked)} />
            Hints when the pointer rests on a control
          </label>
          <div className="muted option-note">The box that says what a button or field does. Off once you know the app; the Tour (? in the top bar) stays.</div>
        </fieldset>
      )}

      {tab === 'general' && (
        <fieldset className="field">
          <legend className="label">Reset · this computer</legend>
          <div className="muted">
            Puts every setting on this computer back as on the first start: these switches, shortcuts, panel sizes, shot list and export columns, the View menu. BLOCKOUT then starts again. Scenes, projects and the
            project library are not touched.
          </div>
          {dirty && <div className="muted">Save the scene first: restarting would drop its unsaved edits.</div>}
          <div className="btn-row">
            {resetting ? (
              <>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    resetPrefs([DRAFT_KEY]); // a draft is unsaved work, not a setting
                    location.reload();
                  }}
                >
                  Yes, reset and restart
                </button>
                <button type="button" className="btn" onClick={() => setResetting(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn" disabled={dirty} onClick={() => setResetting(true)}>
                Reset all settings…
              </button>
            )}
          </div>
        </fieldset>
      )}

      {tab === 'shortcuts' && (
        <fieldset className="field">
          <legend className="label">Shortcuts · this computer</legend>
          <input className="new-column" type="search" placeholder="Find a command or key" aria-label="Find a shortcut" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <div className="muted">Click a key, then press the new one. Esc cancels.</div>
          <div className="options-keys">
            {found.map((c) => {
              const k = shortcutOf(c);
              return (
                <div key={c.id} className="options-key">
                  <span className="label">{c.group}</span>
                  <span>{c.label}</span>
                  {fixedKey(c) ? (
                    <kbd title={c.id === 'deselect' ? 'Esc always deselects and cancels' : 'Lens keys 1–8 hold the quick lenses (Project panel)'}>{k && showKey(k)}</kbd>
                  ) : (
                    <button
                      type="button"
                      className="btn mono"
                      aria-pressed={listening === c.id}
                      title={listening === c.id ? 'Press the new key (Esc cancels)' : 'Click, then press the new key'}
                      onClick={() => {
                        setError(null);
                        setListening(listening === c.id ? null : c.id);
                      }}
                    >
                      {listening === c.id ? 'Press a key…' : k ? showKey(k) : '—'}
                    </button>
                  )}
                </div>
              );
            })}
            {found.length === 0 && <div className="muted">Nothing matches “{filter}”.</div>}
          </div>
          {error && (
            <div className="notice warn" role="alert">
              {error}
            </div>
          )}
          <div className="btn-row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                resetShortcuts();
                setError(null);
                redraw((n) => n + 1);
              }}
            >
              Reset shortcuts to defaults
            </button>
          </div>
        </fieldset>
      )}

      {tab === 'game' && showGame && (
        <fieldset className="field" disabled={!project}>
          <legend className="label">New QTE / Choice · this project</legend>
          <div className="muted">{project ? 'What a new QTE or Choice starts with in every scene of this project.' : 'Open a project folder to set these; a loose scene uses the built-in values.'}</div>
          <ChoiceField label="QTE input type" value={qte.mode} options={QTE_MODES} onChange={(mode) => setDefaults({ qte: { mode } })} />
          <div className="two-col">
            <NumberField label="QTE window · s" value={qte.windowSeconds} step={0.5} min={0.5} onCommit={(windowSeconds) => setDefaults({ qte: { windowSeconds } })} />
            <NumberField label="QTE time scale · 1 = real time" value={qte.timeScale} step={0.05} min={0.01} onCommit={(timeScale) => setDefaults({ qte: { timeScale } })} />
          </div>
          <div className="two-col">
            <NumberField label="Choice window · s" value={choice.windowSeconds} step={0.5} min={0.5} onCommit={(windowSeconds) => setDefaults({ choice: { windowSeconds } })} />
            <NumberField label="Choice time scale · 1 = real time" value={choice.timeScale} step={0.05} min={0.01} onCommit={(timeScale) => setDefaults({ choice: { timeScale } })} />
          </div>
        </fieldset>
      )}

      {tab === 'about' && <About />}

      <div className="btn-row">
        <button type="button" className="btn" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}

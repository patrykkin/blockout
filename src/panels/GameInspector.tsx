import type { Choice, GameExit, Id, QTE, Scene, Transition, TriggerStep, Zone } from '../model/types';
import { useProjectStore, useVocab } from '../store/projectStore';
import {
  QTE_MODES,
  TRANSITION_KINDS,
  TRIGGER_KINDS,
  ZONE_TYPES,
  addBranch,
  addBranchExit,
  choiceLabel,
  setChoiceOptions,
  updateChoice,
  addTriggerStep,
  branchExitId,
  defaultStep,
  edgeMismatches,
  edgeOf,
  ensureGame,
  gameWarnings,
  moveTriggerStep,
  removeBranch,
  removeBranchExit,
  removeTriggerStep,
  replaceTriggerStep,
  updateBranch,
  updateEdge,
  updateGame,
  updateQte,
  type EdgeKey,
} from '../model/game';
import { updateEnv } from '../model/walls';
import { useSceneStore } from '../store/sceneStore';
import { ChoiceField, NumberField, Section, TextField } from './fields';
import { Icon } from '../ui/Icon';

const sortedBeats = (scene: Scene) => [...scene.beats].sort((a, b) => a.index - b.index);

function BeatSelect({ scene, label, value, empty, onChange }: { scene: Scene; label: string; value?: Id; empty: string; onChange: (id?: Id) => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{empty}</option>
        {sortedBeats(scene).map((b) => (
          <option key={b.id} value={b.id}>
            B{b.index} · {b.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function TransitionFields({ t, onChange }: { t: Transition; onChange: (t: Transition) => void }) {
  return (
    <>
      <ChoiceField<Transition['kind']> label="Transition" value={t.kind} options={TRANSITION_KINDS} onChange={(kind) => onChange({ ...t, kind })} />
      {(t.kind === 'seamless' || t.kind === 'fade') && (
        <div className="two-col">
          <NumberField label="Duration · s" value={t.duration ?? 0.5} step={0.1} min={0} onCommit={(duration) => onChange({ ...t, duration })} />
          {t.kind === 'seamless' ? (
            <ChoiceField<NonNullable<Transition['curve']>>
              label="Curve"
              value={t.curve ?? 'easeInOut'}
              options={[
                ['linear', 'Linear'],
                ['easeIn', 'Ease in'],
                ['easeOut', 'Ease out'],
                ['easeInOut', 'Ease in-out'],
              ]}
              onChange={(curve) => onChange({ ...t, curve })}
            />
          ) : (
            <ChoiceField<NonNullable<Transition['fadeColor']>>
              label="Fade to"
              value={t.fadeColor ?? 'black'}
              options={[
                ['black', 'Black'],
                ['white', 'White'],
              ]}
              onChange={(fadeColor) => onChange({ ...t, fadeColor })}
            />
          )}
        </div>
      )}
    </>
  );
}

const withCurrent = (words: string[], current: string): Array<[string, string]> => [...new Set([...words, current])].map((s) => [s, s]);

/** Entry or exit point (the scene's, or a branch's own exit): character state, transition, and for an exit what happens next. */
export function EdgeInspector({ scene, which }: { scene: Scene; which: EdgeKey }) {
  const apply = useSceneStore((s) => s.apply);
  const { scenes, currentFile } = useProjectStore();
  const vocab = useVocab();
  const g = scene.game;
  if (!g) return null;
  const e = edgeOf(g, which);
  if (!e) return null;
  const branch = which.startsWith('exit:') ? g.branches?.find((b) => b.id === which.slice(5)) : undefined;
  const exit = which === 'entry' ? undefined : (e as GameExit);
  // Neighbour in the project (files in name order): the entry continues the previous scene, the exit leads into the next.
  const order = [...scenes].sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true }));
  const at = order.findIndex((x) => x.file === currentFile);
  const other = at < 0 || branch ? undefined : order[which === 'entry' ? at - 1 : at + 1];
  const mismatches = other ? (which === 'entry' ? edgeMismatches(other.scene, scene) : edgeMismatches(scene, other.scene)) : [];
  const edit = (patch: Partial<typeof g.exit>) => apply((s) => updateEdge(s, which, patch));
  return (
    <section className="inspector-section game-section">
      <div className="label">{which === 'entry' ? 'Entry point · I' : branch ? `Exit · ${branch.label}` : 'Exit point · O'}</div>
      <ChoiceField label="Character state" value={e.characterState} options={withCurrent(vocab.characterStates, e.characterState)} onChange={(characterState) => edit({ characterState })} />
      <label className="check">
        <input type="checkbox" checked={!!e.weaponDrawn} onChange={(ev) => edit({ weaponDrawn: ev.target.checked || undefined })} />
        Weapon drawn
      </label>
      <TransitionFields t={e.transition} onChange={(transition) => edit({ transition })} />
      {exit && (
        <>
          <ChoiceField
            label="Then"
            value={exit.then}
            options={withCurrent(vocab.exitOutcomes, exit.then)}
            onChange={(then) => edit({ then })}
          />
          <TextField label="Checkpoint" value={exit.checkpoint ?? ''} placeholder="e.g. CP_Kitchen_After" onCommit={(v) => edit({ checkpoint: v || undefined })} />
        </>
      )}
      {mismatches.map((m) => (
        <div key={m} className="warn">
          {which === 'entry' ? `After ${other!.scene.name}` : `Into ${other!.scene.name}`} · {m}
        </div>
      ))}
      <div className="muted">Drag to move · handle rotates the facing{branch ? ' · Del removes it (the branch rejoins the main line)' : ''}</div>
    </section>
  );
}

function StepFields({ scene, step, onChange }: { scene: Scene; step: TriggerStep; onChange: (s: TriggerStep) => void }) {
  const zones = scene.environment.filter((e): e is Zone => e.kind === 'zone');
  if (step.kind === 'volume')
    return (
      <>
        <label className="field">
          <span className="label">Zone</span>
          <select value={step.zoneId} onChange={(e) => onChange({ ...step, zoneId: e.target.value })}>
            <option value="">— draw one with Z</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.id} · {z.zoneType}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Who enters</span>
          <select value={step.actorId ?? ''} onChange={(e) => onChange({ ...step, actorId: e.target.value || undefined })}>
            <option value="">Anyone</option>
            {scene.actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <div className="btn-row">
          <label className="check">
            <input type="checkbox" checked={step.once} onChange={(e) => onChange({ ...step, once: e.target.checked })} />
            Once
          </label>
          <label className="check">
            <input type="checkbox" checked={!!step.showPrompt} onChange={(e) => onChange({ ...step, showPrompt: e.target.checked || undefined })} />
            Show prompt
          </label>
        </div>
      </>
    );
  if (step.kind === 'input')
    return (
      <>
        <div className="two-col">
          <TextField label="Button" value={step.button} onCommit={(button) => onChange({ ...step, button })} />
          <ChoiceField<'tap' | 'hold'>
            label="Mode"
            value={step.mode}
            options={[
              ['tap', 'Tap'],
              ['hold', 'Hold'],
            ]}
            onChange={(mode) => onChange({ ...step, mode })}
          />
        </div>
        {step.mode === 'hold' && (
          <div className="two-col">
            <NumberField label="Hold · s" value={step.holdSeconds ?? 1} step={0.1} min={0.1} onCommit={(holdSeconds) => onChange({ ...step, holdSeconds })} />
            <ChoiceField<'cancel' | 'continue'>
              label="Early release"
              value={step.onEarlyRelease ?? 'cancel'}
              options={[
                ['cancel', 'Cancels'],
                ['continue', 'Continues'],
              ]}
              onChange={(onEarlyRelease) => onChange({ ...step, onEarlyRelease })}
            />
          </div>
        )}
      </>
    );
  if (step.kind === 'lookAt')
    return (
      <>
        <label className="field">
          <span className="label">Look at</span>
          <select value={step.targetId} onChange={(e) => onChange({ ...step, targetId: e.target.value })}>
            <option value="">—</option>
            {[...scene.actors, ...scene.props].map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <div className="two-col">
          <NumberField label="Within · °" value={step.angleDeg} step={1} min={1} onCommit={(angleDeg) => onChange({ ...step, angleDeg })} />
          <NumberField label="For · s" value={step.seconds} step={0.1} min={0} onCommit={(seconds) => onChange({ ...step, seconds })} />
        </div>
      </>
    );
  return <TextField label="Event" value={step.event} onCommit={(event) => onChange({ ...step, event })} />;
}

/** Scene-level game settings, shown when nothing is selected and the game layer is on. */
export function GameInspector({ scene, levelId }: { scene: Scene; levelId: Id }) {
  const apply = useSceneStore((s) => s.apply);
  const g = scene.game;
  if (!g) {
    return (
      <section className="inspector-section game-section">
        <div className="label">Game layer</div>
        <p className="muted">Place the entry (I) or exit (O), a QTE (Q) or a trigger zone (Z) — or start here.</p>
        <button type="button" className="btn primary" onClick={() => apply((s) => ensureGame(s, levelId))}>
          Add game layer
        </button>
      </section>
    );
  }
  const warnings = gameWarnings(scene);
  const qteName = (q: QTE | Choice) => `${q.id} · B${scene.beats.find((b) => b.id === q.beatId)?.index ?? '?'}`;

  return (
    <section className="inspector-section game-section">
      <div className="label">Game layer</div>
      {warnings.map((w) => (
        <div key={w} className="warn">
          {w}
        </div>
      ))}

      <label className="field core">
        <span className="label">Player character</span>
        <select value={g.playerActorId ?? ''} onChange={(e) => apply((s) => updateGame(s, { playerActorId: e.target.value || undefined }))}>
          <option value="">—</option>
          {scene.actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      <Section id="game-trigger" title="Trigger · steps run in order">
        <fieldset className="field">
          {g.trigger.map((step, i) => (
            <div key={i} className="step">
              <div className="step-head">
                <span className="mono">{i + 1}</span>
                <select
                  value={step.kind}
                  aria-label={`Step ${i + 1} kind`}
                  onChange={(e) => apply((s) => replaceTriggerStep(s, i, defaultStep(s, e.target.value as TriggerStep['kind'])))}
                >
                  {TRIGGER_KINDS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => apply((s) => moveTriggerStep(s, i, -1))}>
                  ↑
                </button>
                <button type="button" className="btn" aria-label={`Move step ${i + 1} down`} disabled={i === g.trigger.length - 1} onClick={() => apply((s) => moveTriggerStep(s, i, 1))}>
                  ↓
                </button>
                <button type="button" className="btn" aria-label={`Delete step ${i + 1}`} onClick={() => apply((s) => removeTriggerStep(s, i))}>
                  ✕
                </button>
              </div>
              <StepFields scene={scene} step={step} onChange={(next) => apply((s) => replaceTriggerStep(s, i, next))} />
            </div>
          ))}
          <div className="btn-row">
            {TRIGGER_KINDS.map(([k, l]) => (
              <button key={k} type="button" className="btn" onClick={() => apply((s) => addTriggerStep(s, defaultStep(s, k)))}>
                + {l}
              </button>
            ))}
          </div>
        </fieldset>
      </Section>

      <BeatSelect scene={scene} label="Skippable from" value={g.skippableFromBeatId} empty="Not skippable" onChange={(id) => apply((s) => updateGame(s, { skippableFromBeatId: id }))} />

      <Section id="game-branches" title="Branches">
        <fieldset className="field">
          {(g.branches ?? []).map((b) => (
            <div key={b.id} className="step">
              <div className="step-head">
                <input
                  key={b.label}
                  defaultValue={b.label}
                  aria-label={`Branch ${b.id} name`}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== b.label && apply((s) => updateBranch(s, b.id, { label: e.target.value.trim() }))}
                />
                <button type="button" className="btn" aria-label={`Delete ${b.label}`} onClick={() => apply((s) => removeBranch(s, b.id))}>
                  ✕
                </button>
              </div>
              <label className="field">
                <span className="label">Starts at</span>
                <select
                  value={b.fromChoiceId ? `c:${b.fromChoiceId}` : b.fromQteId ? `q:${b.fromQteId}` : ''}
                  onChange={(e) => {
                    const [kind, id] = [e.target.value.slice(0, 1), e.target.value.slice(2)];
                    const c = kind === 'c' ? g.choices?.find((x) => x.id === id) : undefined;
                    apply((s) => updateBranch(s, b.id, { fromQteId: kind === 'q' ? id : undefined, outcome: kind === 'q' ? b.outcome : undefined, fromChoiceId: c?.id, option: c ? c.options.find((o) => o === b.option) ?? c.options[0] : undefined }));
                  }}
                >
                  <option value="">The main beat before it</option>
                  {g.qtes.map((q) => (
                    <option key={q.id} value={`q:${q.id}`}>
                      QTE {qteName(q)}
                    </option>
                  ))}
                  {(g.choices ?? []).map((c) => (
                    <option key={c.id} value={`c:${c.id}`}>
                      Choice {qteName(c)}
                    </option>
                  ))}
                </select>
              </label>
              {b.fromQteId && !b.fromChoiceId && (
                <ChoiceField
                  label="Taken when the QTE"
                  value={b.outcome ?? 'failure'}
                  options={[
                    ['failure', '✗ Fails'],
                    ['success', '✓ Succeeds'],
                  ]}
                  onChange={(outcome) => apply((s) => updateBranch(s, b.id, { outcome }))}
                />
              )}
              {b.fromChoiceId && (
                <ChoiceField
                  label="Option"
                  value={b.option ?? ''}
                  options={(g.choices?.find((c) => c.id === b.fromChoiceId)?.options ?? []).map((o) => [o, o] as [string, string])}
                  onChange={(option) => apply((s) => updateBranch(s, b.id, { option }))}
                />
              )}
              {!b.exit && <BeatSelect scene={scene} label="Rejoin at" value={b.rejoinBeatId} empty="The next main beat" onChange={(rejoinBeatId) => apply((s) => updateBranch(s, b.id, { rejoinBeatId }))} />}
              <BranchExitButtons branch={b} />
              <div className="btn-row" role="group" aria-label={`${b.label} beats`}>
                {sortedBeats(scene).map((beat) => (
                  <label key={beat.id} className="check" title={beat.label}>
                    <input
                      type="checkbox"
                      checked={b.beatIds.includes(beat.id)}
                      onChange={() =>
                        apply((s) => updateBranch(s, b.id, { beatIds: b.beatIds.includes(beat.id) ? b.beatIds.filter((x) => x !== beat.id) : [...b.beatIds, beat.id] }))
                      }
                    />
                    <span className="mono">B{beat.index}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => apply((s) => addBranch(s).scene)}>
            + Branch
          </button>
        </fieldset>
      </Section>
      <div className="muted">
        QTEs: <span className="mono">{g.qtes.length}</span> · Q places one in the active beat
      </div>
    </section>
  );
}

type Branch = NonNullable<NonNullable<Scene['game']>['branches']>[number];

/** "+ Own exit", or the branch's exit (click selects it on the plan) and ✕ to rejoin the main line. */
function BranchExitButtons({ branch: b }: { branch: Branch }) {
  const apply = useSceneStore((s) => s.apply);
  const select = useSceneStore((s) => s.select);
  return (
    <div className="btn-row">
      {b.exit ? (
        <>
          <button type="button" className="btn" title="Select it on the overhead to edit state, transition and then" onClick={() => select(branchExitId(b.id))}>
            Own exit · {b.exit.then}
          </button>
          <button type="button" className="btn" aria-label={`Remove ${b.label} exit`} title="The branch rejoins the main line" onClick={() => apply((s) => removeBranchExit(s, b.id))}>
            ✕
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn"
          title="The branch ends the scene at its own exit instead of rejoining the main line"
          onClick={() => {
            apply((s) => addBranchExit(s, b.id));
            select(branchExitId(b.id));
          }}
        >
          + Own exit
        </button>
      )}
    </div>
  );
}

export function QteInspector({ scene, qte }: { scene: Scene; qte: QTE }) {
  const apply = useSceneStore((s) => s.apply);
  const edit = (patch: Partial<Omit<QTE, 'id'>>) => apply((s) => updateQte(s, qte.id, patch));
  return (
    <section className="inspector-section game-section">
      <div className="label">
        QTE · <span className="mono">{qte.id}</span>
      </div>
      <BeatSelect scene={scene} label="Beat" value={qte.beatId} empty="—" onChange={(beatId) => beatId && edit({ beatId })} />
      <div className="field">
        <span className="label">Input type · the game maps the buttons</span>
        <div className="qte-modes" role="group" aria-label="Input type">
          {QTE_MODES.map(([mode, label]) => (
            <button key={mode} type="button" className="btn game" aria-pressed={qte.input.mode === mode} onClick={() => edit({ input: { ...qte.input, mode } })}>
              <Icon name={`qte${label}` as 'qtePress'} size={24} />
              {label}
            </button>
          ))}
        </div>
      </div>
      <TextField
        label="Action · optional"
        value={qte.input.action ?? ''}
        placeholder="e.g. Dodge, Grab ledge"
        onCommit={(v) => {
          const { action, ...input } = qte.input;
          edit({ input: v.trim() ? { ...input, action: v.trim() } : input });
        }}
      />
      <div className="two-col">
        <NumberField label="At · s into beat" value={qte.at} step={0.1} min={0} onCommit={(at) => edit({ at })} />
        <NumberField label="Window · s" value={qte.windowSeconds} step={0.1} min={0.05} onCommit={(windowSeconds) => edit({ windowSeconds })} />
      </div>
      <NumberField label="Time scale · 1 = real time" value={qte.timeScale} step={0.05} min={0.01} onCommit={(timeScale) => edit({ timeScale })} />

      <fieldset className="field">
        <legend className="label">Success</legend>
        <BeatSelect scene={scene} label="Go to beat" value={qte.success.goToBeatId} empty="Continue" onChange={(goToBeatId) => edit({ success: { ...qte.success, goToBeatId } })} />
        <TextField label="Note" value={qte.success.note ?? ''} onCommit={(note) => edit({ success: { ...qte.success, note: note || undefined } })} />
      </fieldset>
      <fieldset className="field">
        <legend className="label">Failure</legend>
        <TextField label="Checkpoint" value={qte.failure.checkpoint ?? ''} placeholder="e.g. CP_Kitchen_Start" onCommit={(checkpoint) => edit({ failure: { ...qte.failure, checkpoint: checkpoint || undefined } })} />
        <TransitionFields t={qte.failure.transition ?? { kind: 'fade', fadeColor: 'black' }} onChange={(transition) => edit({ failure: { ...qte.failure, transition } })} />
        <TextField label="Note" value={qte.failure.note ?? ''} onCommit={(note) => edit({ failure: { ...qte.failure, note: note || undefined } })} />
      </fieldset>
      <fieldset className="field">
        <legend className="label">Branch</legend>
        {(scene.game?.branches ?? [])
          .filter((b) => b.fromQteId === qte.id)
          .map((b) => (
            <div key={b.id} className="step">
              <div className="label">{b.label}</div>
              <BranchExitButtons branch={b} />
            </div>
          ))}
        <button
          type="button"
          className="btn"
          title="A branch that starts at this QTE (pick its beats in the game layer: nothing selected → Branches)"
          onClick={() =>
            apply((s) => {
              const r = addBranch(s);
              return updateBranch(r.scene, r.id, { fromQteId: qte.id });
            })
          }
        >
          + Branch from this QTE
        </button>
      </fieldset>
      <div className="muted">Drag to move · Del deletes</div>
    </section>
  );
}

/** A dialogue choice: options, the one taken when time runs out, where the others go, and a branch per option. */
export function ChoiceInspector({ scene, choice }: { scene: Scene; choice: Choice }) {
  const apply = useSceneStore((s) => s.apply);
  const edit = (patch: Partial<Omit<Choice, 'id'>>) => apply((s) => updateChoice(s, choice.id, patch));
  const branches = (scene.game?.branches ?? []).filter((b) => b.fromChoiceId === choice.id);
  return (
    <section className="inspector-section game-section">
      <div className="label">
        Choice · <span className="mono">{choice.id}</span>
      </div>
      <BeatSelect scene={scene} label="Beat" value={choice.beatId} empty="—" onChange={(beatId) => beatId && edit({ beatId })} />
      <TextField label="Options · separate with /" value={choice.options.join(' / ')} placeholder="Lie / Truth" onCommit={(v) => apply((s) => setChoiceOptions(s, choice.id, v))} />
      <ChoiceField
        label="Default when time runs out"
        value={choice.defaultOption ?? ''}
        options={choice.options.map((o) => [o, o] as [string, string])}
        onChange={(defaultOption) => edit({ defaultOption })}
      />
      <div className="two-col">
        <NumberField label="At · s into beat" value={choice.at} step={0.1} min={0} onCommit={(at) => edit({ at })} />
        <NumberField label="Window · s" value={choice.windowSeconds} step={0.5} min={0.5} onCommit={(windowSeconds) => edit({ windowSeconds })} />
      </div>
      <NumberField label="Time scale · 1 = real time" value={choice.timeScale} step={0.05} min={0.01} onCommit={(timeScale) => edit({ timeScale })} />
      <BeatSelect scene={scene} label="Options without a branch go to" value={choice.goToBeatId} empty="Continue" onChange={(goToBeatId) => edit({ goToBeatId })} />
      <fieldset className="field">
        <legend className="label">Branches · {choiceLabel(choice)}</legend>
        {branches.map((b) => (
          <div key={b.id} className="step">
            <div className="label">
              {b.option ?? '?'} → {b.label}
            </div>
            <BranchExitButtons branch={b} />
          </div>
        ))}
        <div className="btn-row">
          {choice.options
            .filter((o) => !branches.some((b) => b.option === o))
            .map((o) => (
              <button
                key={o}
                type="button"
                className="btn"
                title={`A branch the player takes by choosing "${o}" (pick its beats in the game layer: nothing selected → Branches)`}
                onClick={() =>
                  apply((s) => {
                    const r = addBranch(s, o);
                    return updateBranch(r.scene, r.id, { fromChoiceId: choice.id, option: o });
                  })
                }
              >
                + Branch for {o}
              </button>
            ))}
        </div>
      </fieldset>
      <div className="muted">Drag to move · Del deletes</div>
    </section>
  );
}

export function ZoneInspector({ zone }: { zone: Zone }) {
  const apply = useSceneStore((s) => s.apply);
  return (
    <section className="inspector-section game-section">
      <div className="label">
        Zone · <span className="mono">{zone.id}</span>
      </div>
      <ChoiceField<Zone['zoneType']> label="Type" value={zone.zoneType} options={ZONE_TYPES} onChange={(zoneType) => apply((s) => updateEnv(s, zone.id, { zoneType }))} />
      <div className="muted">Drag to move · dots = corners · Del deletes</div>
    </section>
  );
}

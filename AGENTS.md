# BLOCKOUT — rules for coding agents

The one rules file for every agent on this repo: Claude Code (through `CLAUDE.md`), OpenCode, Codex, Aider and others.
Claude-only notes go in `CLAUDE.md`.

BLOCKOUT is a top-down scene blocking and "paper design" tool for film, TV and game cinematics.
Its author (a cinematic director / DP) plans real scenes with it; it must be **fast**: the speed targets below are the reason it exists.
Plan first, 3D later. The plan is the single source of truth; everything else is derived.

The owner directs and tests the work; agents write the code. Explain non-obvious decisions briefly and in plain words in the PR / chat, keep code readable, prefer small steps that run.

## Read first

- `docs/PRD.md` — why, for whom, what is built, what comes next (product source of truth).
- `docs/BACKLOG.md` — open and done items per step (phase 1 steps 1–9: store, plan, actors, cameras, coverage,
  shot list, props / focus, project + Tauri, game layer — all built). It is long: search it for your step or item, never read it whole.
- `docs/SPEC.md` (feature list), `docs/DESIGN.md` (visual language), `src/model/types.ts` (data model).

Read only the files a task needs, and long files in parts.

## Commands

```bash
npm install
npm run dev        # Vite dev server
npm test           # Vitest (model logic)
npm run typecheck  # tsc --noEmit
npm run build
npm run check      # typecheck, then the tests
npm run e2e        # Playwright: the app in Chromium, driven like a user (e2e/*.e2e.ts)
```

Rider / WebStorm: the same commands are run configurations in `.run/` (`tauri dev`, `dev (browser)`, `check`, `e2e`); pick one in the top bar and press Run.

Run `npm run typecheck && npm test` before saying a task is done; after a UI change also `npm run e2e`
(once per machine: `npx playwright install chromium`).

## Stack (decided — do not swap without asking)

- TypeScript (strict) + React 18 + Vite.
- Plan canvas: **SVG first** for MVP (simple, inspectable, crisp). Move hot paths to PixiJS (WebGL, MIT) only if 500 objects drop below 60 fps. Do NOT use tldraw (needs a production licence key).
- State: Zustand store + an undo/redo history of immutable snapshots or patches. Later: Yjs for collaboration.
- Desktop: Tauri 2 wrapper (macOS + Windows) in `src-tauri/`.
- iPad: same web build, touch-first layout (phase 3). iPhone = set-mode viewer (P2).
- Files: one scene = one JSON file `*.blk` (schema in `src/model/types.ts`). A project is a folder. Must diff well in git and Perforce.
- Licence: FSL-1.1-MIT (owner, 2026-11-15): free to use and change, no competing commercial product, each version turns MIT after two years. The repo stays private until the release. Dependencies must allow this (MIT, Apache-2.0, BSD, ISC, OFL are fine; GPL / AGPL code is not). Fonts: Anton (wordmark only), Archivo Narrow, IBM Plex Sans, IBM Plex Mono (all SIL OFL, licence texts in `src/ui/fonts/`).

## Architecture

```
src/
  model/      pure TypeScript, no React, fully unit-tested
    types.ts      data model (source of truth)
    optics.ts     FOV H/V/diag, frame size, shot size, depth of field
    axis.ts       180° line per coverage group
    coverage.ts   coverage presets (key G)
    naming.ts     hierarchy naming templates, setup labels
    defaults.ts   sensors, lens sets, rigs, vocabularies, hierarchies, location presets
  store/      Zustand store, actions, history, project folder + file I/O
  plan/       SVG plan renderer + pointer/keyboard tools
  panels/     inspectors, shot list, export dialog, project panel, branch graph
  ui/         tokens.css, icons.ts, commands.ts (shortcuts, ⌘K), shared components
  App.tsx     top bar, layout, keyboard → commands
src-tauri/    desktop wrapper (Rust, Tauri 2)
scripts/      opencode.sh / opencode.ps1 (offline agent launchers)
examples/     sample scenes (*.blk)
docs/         PRD.md, SPEC.md, DESIGN.md, ROADMAP.md, BACKLOG.md
_private/     the owner's local notes (hosting setup, old plans); git-ignored, may be missing on a machine
```

Rules:
- `src/model` stays pure and framework-free. Every function there gets a test in `*.test.ts`.
- Never store derived values (FOV, shot size, setup labels, shot list rows). Compute them from the scene.
- Units: metres, radians in data (degrees only in UI), millimetres for sensor/focal, seconds.
- Plan coordinates: x right, y down. Rotation 0 = facing +x.
- Every user action that changes the scene goes through one store action and creates one undo step.
- Cross-platform: no OS-specific paths, no Node APIs in `src/` (it runs in browser + Tauri + iPad).
- Handle errors visibly: a failed load/save shows a message saying what went wrong and how to fix it.

## Design language (docs/DESIGN.md has the full board)

- Dark "technical drawing at night" UI. Tokens in `src/ui/tokens.css` — never hardcode colours.
- **Colour = role.** Sodium `--sodium`: cameras + light. Cyan `--cyan`: actors + movement. Violet `--game`: game layer. Signal `--signal`: warnings ONLY. Structure is grey.
- Numbers (lens, FOV, height, time, setup labels) always in `--f-mono` with tabular figures.
- Icons from `src/ui/icons.ts`: 24 grid, 1.5 px stroke, square caps, top-down. No emoji, no clip-art people.
- Elevation reads as brightness: higher level = lighter fill.
- Targets ≥ 44 px desktop, ≥ 52 px touch. Visible focus. Text contrast ≥ 4.5:1.
- Must not look or work like any existing shot-planning app: no copied icons, templates, names or layout.

## Speed targets (the reason this exists)

| Task | Target |
| --- | --- |
| Dialogue, 2 actors, 3 cameras (master + 2 OTS) | < 30 s |
| New camera aimed at an actor | 1 gesture (drag from actor) |
| Change lens | 1 key (1–8, user-configurable set) |
| Move actor → cameras + shot list update | instant |
| 500 objects on plan | 60 fps |

Keyboard: V select · A actor · C camera · L light · M path · W wall · S stairs · P prop · G coverage preset · 1–8 lens · R next rig · F face partner · Del delete · ⌘/Ctrl+Z undo · ⌘K command palette · Esc deselect.

## One task, step by step

1. Take one item (from the owner or `docs/BACKLOG.md`). Unclear or too big → ask the owner, propose a smaller first step.
2. Branch from an up-to-date `main` (see Git workflow).
3. Find the code with search; read only what you need.
4. Logic change → a failing test in `src/model/*.test.ts` first, then the code.
5. `npm run typecheck && npm test` must pass. Fix what breaks; never delete or weaken a test to make it pass.
6. Update `docs/BACKLOG.md` in the same commit (tick with a note, or add what was deferred). A change users can see also gets a line in `CHANGELOG.md`.
7. Small commit, English message. Write the QA script for the owner.
8. Three failed attempts at the same problem → stop, explain what you tried, ask the owner.

## Out of scope until told otherwise

3D view, UE Sequencer export, script import / TTS, AI, real-time collaboration, accounts, cloud.
Keep the data model ready for them (heights, tilt, filmback, beats, game layer) but build none of it.

## Working agreements (same on every machine)

These live here, in the repo, so any agent on the Mac or the Windows PC works the same way.

**Talking to the owner**
- Chat replies in Polish, informal (na Ty), short: what changed, why (1–2 lines on non-obvious decisions), what to test. No filler.
- "What to test" is a QA script, in chat and in the PR: setup (branch, command, scene), then numbered steps naming the exact button / key / field label to click, each with the expected result; check the real labels in the code first and never assume the owner knows where a panel lives.
- Code, comments, commits, docs, PRs in English. Explain a new concept in one sentence the first time it appears.
- Safety gate: destructive or hard-to-reverse actions (delete files or branches, force-push, reset, overwrite outside the repo, change global config) need the owner's explicit `rób` / `rob` / `proceed`. Prefer moving to an archive folder over deleting.
- Never commit secrets; no new dependencies without asking.
- Never name or compare BLOCKOUT with a competing product: not in docs, UI text, commit messages or PRs (owner, 2026-11-15).
- Coding discipline: think first and state assumptions (ask when ambiguous); minimum code for the ask; surgical changes that match the surrounding style; verifiable goals (bug → failing test first).

**Git workflow**
- All work on a feature branch (`feature/…`, `docs/…`, `perf/…`) from an up-to-date `main`, pushed, with a PR to `main`. Never commit straight to `main`.
- The owner tests the branch in `npm run tauri dev` and merges; `main` = the last tested state.
- Small, focused commits. No AI attribution: no `Co-Authored-By` line in commits, no "Generated with Claude Code" footer in PRs (owner, 2026-11-01). After a merge, delete the merged branches (local + remote) only after the owner's go.
- The agent opens the PR itself (`gh pr create`) after pushing; an agent that may not push (offline agents) gives the owner the commands and the PR text instead. The PR description says what changed, why (non-obvious decisions), how to test, what was deferred to the backlog. The owner only tests and merges. Add later commits on the same branch to the open PR and update its description.
- A pull request from outside (not the owner's or an agent's own branch): read every changed line before the owner runs it. Look for anything that reaches the network, the file system outside the project folder, the build or CI files, new dependencies or scripts, and for the MIT tick box in the description (`CONTRIBUTING.md`). Say what you found; the owner tests and merges.
- If `gh` is not logged in on a machine, ask the owner to run `gh auth login`; until then give the PR link from the `git push` output.

**App rules**
- The top-down drawing is the **overhead** in everything a user reads (owner, 2026-11-15); "floor plan" only for a backdrop image. Code and these internal docs keep "plan" (`src/plan`, "the plan is the source of truth").
- All user-facing text in the app is English (labels, errors, notices, default names, presets, vocabularies, example scenes). Tests may use Polish input only to check diacritics.
- Creation tools (A, C, W, P, M, I, O, Z and any new one; Q / D add a QTE / Choice at the playhead, not on the floor) create only on empty floor. A click on any existing object or handle selects / drags / rotates it like V. Exceptions: C adds a camera on a double-click (one click or a drag on the floor selects like V) and dragged out of an actor makes an aimed camera; an unfinished W outline keeps taking points; zones are floor-like. New tools use the shared `free` check in `src/plan/Plan.tsx` `onPointerDown`.
- Nothing skipped is dropped: anything deferred while building goes into `docs/BACKLOG.md` (under its step) in the same commit; tick it with a note when built. Check the backlog before starting a step.
- The owner's browser is Brave (Chromium) on both Mac and PC. Brave ships with the File System Access API off, so project folders in the browser need brave://flags/#file-system-access-api (the desktop app is unaffected). Browser checks and automation: Brave works like Chrome (same engine, `--remote-debugging-port`); don't assume Google Chrome is installed.
- The desktop app runs in WebKit on macOS and WebView2 on Windows; check UI changes there, not only in Chrome (WebKit, for example, drew no plan labels with `text-rendering: geometricPrecision`).

## Windows PC setup

1. Install Node.js LTS, Rust (`rustup`), Visual Studio Build Tools with "Desktop development with C++" (WebView2 ships with Windows 11), Git for Windows.
2. `git clone https://github.com/patrykkin/blockout.git`, then `cd blockout`, `npm install`, `npm run typecheck && npm test`, `npm run tauri dev`.
3. Line endings are pinned to LF by `.gitattributes`; keep `core.autocrlf` off for this repo (`git config core.autocrlf false`) so diffs stay clean.

## Offline agents (OpenCode 2 + LM Studio)

For when Claude limits run out. `opencode.json` (OpenCode 2 format) sets this up the same way on both machines.
Start it from the repo root with `sh scripts/opencode.sh` (Mac) or
`powershell -ExecutionPolicy Bypass -File scripts\opencode.ps1` (Windows): the script also turns off OpenCode's own
network calls (model catalog, free cloud models, update check) and its Claude Code file loading.
OpenCode 2 lists the models LM Studio has; the default in `opencode.json` is `lmstudio/qwen3.8-27b`. If LM Studio
names it differently, pick it with `/models` or change the id in `opencode.json`.

- Local model only: LM Studio's server on `127.0.0.1:1234`, "Serve on Local Network" off, context length ≥ 32k.
  A `provider.use` policy turns every other provider off, so code never leaves the machine.
- Every edit asks first. Read-only git, `ls`, `grep` and the checks run without asking.
- Hard-blocked by policy, even after "Allow always": pushing, `gh`, discarding work (`git reset` / `clean` /
  `restore` / `checkout --`), `git -C` / `-c`, deleting branches, `rm`, `-delete`, `curl` / `wget`,
  `sh -c` / `bash -c` / `node -e`, `npm install`, `npx` (except vitest), `--output`, web fetch, web search and any
  path outside the repo.
- Any other command asks. Answer "once" unless you are sure, and never start OpenCode with `--auto`.
- The owner pushes and opens the PR outside OpenCode.
- Local models have a small context: one small task per session, read files in parts, run the checks after each step.

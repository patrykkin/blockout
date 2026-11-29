# BLOCKOUT — product requirements (PRD)

Date: 2026-11-02 · Owner: Patryk Kin (cinematic director / DP) · Status: approved; last brought up to date 2026-11-15 (release 1.0 in preparation)

This file is the product source of truth **inside the repo**. Any agent (Claude Code or an offline model) plans from
it, `docs/SPEC.md` (feature list), `docs/DESIGN.md` (visual language), `docs/BACKLOG.md` (open items) and
`CLAUDE.md` / `AGENTS.md` (how to work). The older Polish working spec in Claude Docs is no longer required reading;
anything in it that still matters belongs here.

## 1. Why BLOCKOUT exists

The owner plans film, commercial and game-cinematic scenes top-down ("paper design"). The tools in use were
too slow. BLOCKOUT must be **faster than what the owner used before** for the same plan, with real optics (sensor, lens,
FOV) and a data model that can later feed 3D, Unreal Sequencer and mocap.

The plan is the single source of truth. Shot list, exports, frustums, setup labels and timing are derived from it.

## 2. Who it is for (in order)

1. **The owner** — current game productions and ongoing commercial work. Goal: plan the owner's own scenes faster.
2. **The owner's game team** — sees and tests scenes in the paper-design phase to agree on blocking, cameras and
   player moments before anything is built in engine. The team **edits and creates its own scenes**, in a
   **web app** opened from a link (no installers). See section 6.2.
3. **Outside users** — public release 1.0 after the team has tested it, under FSL-1.1-MIT (owner, 2026-11-15, see `LICENSE`):
   free to use and change, no competing commercial product, each version MIT after two years.

## 3. Success

| Measure | Target | Status |
| --- | --- | --- |
| Dialogue, 2 actors, 3 cameras (master + 2 OTS) | < 30 s | passed in the phase-0 prototype (2026-10-29) and in the app: owner 22 s, a teammate about 25 s (2026-11-15) |
| New camera aimed at an actor | 1 gesture (drag from actor) | built |
| Change lens | 1 key (1–8) | built |
| Move actor → cameras + shot list update | instant | built |
| 500 objects on plan | 60 fps | Mac Chrome 60, WebKit 59 at 513 objects; Windows desktop app 59.9 (2026-11-14); Mac desktop app and iPad not measured |
| A real scene, stopwatch vs the owner's previous tool | BLOCKOUT faster | passed 2026-11-12 (owner): faster on every task |
| A new team member works fluently | after 15 minutes | first 15-minute test with a teammate 2026-11-14, friction fixed; second round 2026-11-15: finds their way much faster, no new friction |

## 4. Where it was on 2026-11-02

Kept as written then. What was built since is in `CHANGELOG.md`; what is open is in `docs/BACKLOG.md` (Release 1.0 at the top).

- Phase 1 MVP steps 1–9 are in `main`: store + undo, SVG plan, actors / extras / paths per beat, cameras with real
  optics and rigs, coverage groups + 180°, shot list + CSV / XLSX / JSON / PDF, props + focus / DOF, project tree +
  naming + location presets, Tauri desktop app, game layer (triggers, entry / exit, QTE, Choice, branches, graph).
- UX reset (Film | Game modes, right-click everywhere, hints, ⌘K command search, Options) is in `main`.
- Phase 2 Motion is partly built: per-beat poses with auto-key, onion skin ("Ghosts"), timeline with scrub and play
  at real rhythm, walk-and-talk cameras that follow actors.
- iPad: touch, Pencil, long-press menus and touch layouts are built; never tested on a real iPad (PR #69 has the
  first Safari fixes).
- Windows: dev build and unsigned installers tested 2026-10-31.
- About 17 000 lines of TypeScript; 284 unit tests cover `src/model`; the UI is checked by hand by the owner per PR.

## 5. Next: free-form motion (P0)

### The problem
A path today is one point per beat joined by **straight lines**. Real blocking needs a camera that **arcs around a
character** and an actor who **curves around a table** instead of walking through it. The move type "arc L / arc R"
is only a label; nothing is drawn or animated. Motion also has to be readable **without beats**: draw how someone
moves and see it play.

### Requirements
1. **Shaped segments.** Between two path points a segment can be straight or curved, for actors and for cameras.
2. **Bend handle (owner's call).** Every segment shows a point in its middle; dragging it left or right bends the
   segment into an arc. Straight again when the point is back on the line. Same for actors and cameras.
3. **Arc shape stays on the floor (Claude's call).** The bent segment is fixed in plan space; it does not move with a
   walking actor. Orbiting a walking actor is later work (it would build on the "follow" cameras).
4. **Beats optional.** A path can be drawn first; its timing comes from speed (m/s) along the real curve length.
   Beats can be added later as marks on that path. Existing beat-keyed paths keep working.
   - **A beat keeps its time (owner's call).** When a beat mark sits on a path, the beat's start and duration win;
     the speed on the segments around it adapts so the actor / camera arrives on time.
   - **No beats (Claude's call):** a path starts at 0 s; the timeline runs as long as the longest path takes at its
     speed.
5. **See it move.** The plan shows the drawn shape at once; Play / scrub moves the actor or camera along the curve,
   facing the travel direction unless it has its own facing / aim.
6. **Cameras keep their aim while moving** (auto-aim at actor / group / point already exists).
7. **Derived values stay derived.** Curve length, timing and positions along the path are computed, never stored.
8. **Old files open unchanged.** New fields are optional; a path without shapes is straight, as today.
9. **One gesture = one undo step**, as everywhere.

### Calls made for the owner to check
- **Drawing (Claude's call):** click path points with the M tool as today, then bend any segment by dragging its
  middle handle. Freehand strokes smoothed into curves can come later; they need curve fitting and a new gesture.
- **Move label (Claude's call):** the camera's move type stays a field the user sets; drawing an arc fills it with
  "arc L" / "arc R" once, and the user can still change it.

### Not in this step
- Automatic path finding around obstacles (the user draws the curve; walls do not push paths).
- Speed curves along one segment beyond the existing ease options.
- 3D height changes along a path (crane moves stay a camera height / tilt per beat).

## 6. After that (ordered)

1. **iPad in real use** — finish the Safari test (PR #69), then the Tauri iOS target for project folders. **Owner's call 2026-11-15:** after 1.0, in 1.1.
2. **Web app for the team** — the same build hosted on the internet behind a login, so the team opens a link and
   edits / creates scenes. To decide: hosting and access control (the page stays behind a login until the public release), and how scenes are shared (files over Perforce / git now; shared online storage would be
   cloud work, a non-goal until the owner says so). **Owner's call:** scenes travel as `.blk` files on a shared
   drive or by email, so Open / Save of single files must work in every browser. Folder access works in Chrome / Edge, in Brave behind a flag,
   not in Safari / Firefox. **Done 2026-11-12:** https://blockout.patrykkin.com behind Cloudflare Access (_private/WEB.md).
3. **Stopwatch test** — time a real scene against the owner's previous tool; fix whatever loses. **Done 2026-11-12 (owner):**
   BLOCKOUT was faster on every task; nothing to fix.
4. **Shooting-day features** (roadmap phase 3) — PDF per department, crew-safe zone,
   setup order.
5. **Release prep** — licence choice, signed installers, README for outside users, sample scenes.
   **Owner's call 2026-11-14:** public 1.0, feature freeze, polish only; milestones M1–M5 in `docs/ROADMAP.md`.

## 7. Non-goals (until the owner says otherwise)

3D view, Unreal Sequencer export, script import / TTS, AI features, real-time collaboration, accounts, cloud,
per-platform game button mapping. The data model stays ready for them (heights, tilt, filmback, beats, game layer).

## 8. Anti-goals (a failure even if it works)

- Looking or working like any existing shot-planning app (no copied icons, templates, names or layout).
- Being slower than the owner's previous tool for any common task.
- Film users seeing game UI.
- A feature reachable only through one hidden panel state.
- Old `.blk` files failing to open or losing data.
- Code that only one AI tool can maintain: rules and specs live in plain files in the repo.

## 9. Constraints

- Stack (decided): TypeScript strict, React 18, Vite, Zustand, SVG plan, Tauri 2 desktop; the same web build on iPad.
  No Swift rewrite: one codebase covers Mac, Windows (the team) and iPad.
- `src/model` is pure TypeScript with a test for every function.
- Units: metres, radians in data, millimetres for sensor / focal, seconds. Plan: x right, y down, rotation 0 = +x.
- Files: one scene = one `.blk` JSON file, diff-friendly in git and Perforce; a project is a folder.
- Works offline. No new dependencies without the owner's yes.
- All app text in English.
- Work must be possible with a free offline coding agent when Claude limits run out (see `AGENTS.md`): small steps,
  explicit checks (`npm run typecheck && npm test`), no knowledge hidden in chat history.

## 10. Open questions for the owner

- **Offline agent (set up, see `AGENTS.md`):** LM Studio with a local coding model, driven by an agent that reads
  `AGENTS.md` (for example OpenCode).

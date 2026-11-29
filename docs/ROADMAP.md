# BLOCKOUT — roadmap

| Phase | Estimate | Scope | Exit criterion |
| --- | --- | --- | --- |
| 0. Design | done | Name, visual language, icons, main screen, game scene, export, environment library, iPad/iPhone, clickable prototype | "Dialogue in 30 s" test passed (29.10.2026) |
| 1. MVP 2D | done | `docs/SPEC.md` MVP items 1–16, desktop macOS + Windows | Beats the owner's previous tool on the stopwatch for a real scene — passed 2026-11-12 |
| 2. Motion | mostly done | Timeline, beats, path animation, onion skin, versions | Rhythm animatic of a scene |
| 3. Shooting day | done | PDF per department, crew-safe zone, setup order | Used on a real set |
| 4. Public release 1.0 | 5–6 weeks | Milestones M1–M5 below: polish what exists, no new features | Public 1.0 download; a new user works fluently after 15 minutes |
| 5. Extensions | open | Script import, 3D preview, UE Sequencer export, mocap volume planner, Operator VCU, AI storyboard frames, iPhone set mode | — |

## Release 1.0 (owner, 2026-11-14)

Public release. Feature freeze: 1.0 polishes what is built. A new feature idea goes to "After 1.0" in
`docs/BACKLOG.md`, not into a milestone. Each milestone's items are tracked under "Release 1.0" in the backlog.

| Milestone | Estimate | Scope | Done when |
| --- | --- | --- | --- |
| M1. Audit | 1 week | Full UI / UX pass with screenshots (desktop app + Brave); "dialogue in 30 s" re-timed in the app; 15-minute test with a teammate who has not seen the app (link sent 2026-11-14) | A friction list, ordered by how often it hurts |
| M2. Usability polish | 2 weeks | Fixes from the M1 list, one small PR each; first run (empty state, sample scene, Tour); same action names in menus, ⌘K and tooltips; every error says how to fix it | Every M1 item fixed or moved to "After 1.0" with a reason |
| M3. Data safety | 1 week | Old `.blk` files and projects open without loss; autosave / history bring work back after a crash; outside file changes; 500-object bench in Tauri on Windows and Mac | No known way to lose work |
| M4. iPad (moved to 1.1, owner 2026-11-15) | 1 week | Test on a real iPad (Safari + the hosted page); fix what blocks real use; Tauri iOS target only if folders are needed | Works on a real iPad, or moved to 1.1 with what blocks it |
| M5. Release package | 1 week | Licence chosen; signed installers for macOS + Windows; PDF export checked in Tauri on Windows; README for outside users; sample scenes; version number + `CHANGELOG.md` | 1.0 installers downloadable from a public page |

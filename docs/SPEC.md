# BLOCKOUT — specification (condensed)

The feature list the app was built from. Why and for whom: `docs/PRD.md`. What is built: `CHANGELOG.md`. What is open: `docs/BACKLOG.md`.
The phase-0 design canvas and prototype (dialogue in 30 s test, passed 29.10.2026) were the owner's working documents and are not in the repo.

## Goal

A source-available (FSL-1.1-MIT) scene blocking tool: fast top-down blocking, real optics, and a data model that later feeds 3D, Unreal Sequencer and a mocap stage.

## MVP (phase 1) scope

1. Plan canvas in metres: grid, background image (floor plan / recce photo).
2. Environment, fully editable: walls (full, half, glass) as polylines, doors (hinge, swing, open/closed/ajar), windows (sill height), gates, stairs (straight, spiral), ramps, ladders, levels with elevation, edges, railings, columns, low/high cover, vehicles, trees, water, voids, terrain contours. Every object can be moved, rotated, scaled (also numerically) and locked; the set dressing layer locks in one click.
3. Actors without limit: facing, level, eye height, path per beat. Stand-ins.
4. Extras: single dummies (grey, no axis, not auto-aim targets) and crowds as areas (count or density, flow direction, behaviour, start beat). Game: crowd NPCs, patrols, spawn zones.
5. Props: hero props (name, category, quantity, attach to actor slot, state per beat for continuity) vs set dressing. Game: interactable, pickup, trigger link. Props list export.
6. Cameras: sensor + recording mode, any focal length, lens sets per project, zooms, anamorphic squeeze; FOV horizontal / vertical / diagonal; frame width at subject → shot size; height, tilt, roll; auto-aim at actor / group / point.
7. Rigs with constraints and crew/setup cost (see `src/model/defaults.ts`): sticks, hi-hat, slider, dolly + track, doorway dolly, handheld, Easyrig, Steadicam, gimbal, jib, Technocrane, car crane, car mount, drone, FPV, cable cam, overhead, motion control, body rig, underwater, virtual camera (Operator VCU).
8. Coverage groups: pairs with their own 180° axis, 3+ with a circle, active per beat; axis changes are checked. Presets on key G: dialogue, triangle (3), table 2v2 (4), circle (3–6), walk-and-talk.
9. Shot list derived from the plan, setups 1A, 1B…; custom columns.
10. Export with scope (scene, selection, by camera, by beat, project), presets (operator, 1st AD, gaffer, cinematics, mocap, custom), column picker, CSV / XLSX / JSON / PDF.
11. Focus & DOF: T-stop, focus distance, near/far band on the frustum, focus marks on actor paths with distances, focus-puller export, out-of-focus warnings.
12. Game layer (per project): scene trigger as ordered steps — volume, input (tap / hold with seconds, early-release behaviour), look-at, script event; entry point with character state (idle, walk, run, sprint, combat, cover, stealth, climb, vehicle, swim, custom) and transition (seamless with duration and curve, cut, fade, match cut); exit point with state, "what happens next", checkpoint; QTE (press / mash / hold / direction, window, time scale, success / failure targets); branches; skippable-from beat; player character.
13. Variants A/B per scene, autosave, version history.
14. Project tree with an editable hierarchy (film, TV, commercial, game presets) and a naming template, e.g. `{act}_{level}_{sublevel}_{quest}_{cin}_{shot}` → `A02_L03_SL01_Q12_CIN010_SH020`. A camera of a multi-camera setup gets `CamA`, `CamB`… at `{cam}`, or at the end when the template has none.
15. Location presets: kitchen night, living room, office, corridor, stairwell, warehouse, car interior, bar, street night, exterior; save any scene as a preset.
16. Everything editable: vocabularies, custom fields on every object, shortcuts, quick-lens set.
17. Platforms: macOS + Windows desktop (MVP), iPad touch + Pencil (P1), iPhone set-mode viewer (P2). Breakpoints ≥1280 desktop, 744–1279 tablet, <744 phone.

## Right after MVP

Crew-safe zone (outside all frustums), setup order optimiser (turnaround, light resets), eyeline & screen-direction checker, blocking template library, PDF per department. (Red-light set mode, sun position and the shooting-day estimate dropped, owner 2026-11-13.)

## Later (3D and beyond)

3D preview from the same scene, UE Sequencer export (CineCameraActor with filmback/lens, camera cuts, markers) via USD/Python, UE level import (ortho capture), Operator VCU handheld takes, script import (Fountain/FDX), TTS animatic, auto storyboard frames (local ComfyUI), collaboration.

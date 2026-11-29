# Changelog

What changed for people who use BLOCKOUT, newest first. Versions follow `major.minor.patch`:
a patch fixes things, a minor adds features, a major may change how files or the app work.

## 1.0.0 — 2026-11-29

The first public version. Everything below is in it.

### Overhead

- An overhead (the top-down view of the set) in metres: walls with doors, windows and gates, stairs, ramps, ladders, levels, contours, level edges, placed objects, zones and notes.
- Actors with movement paths (straight or curved), extras as single people or crowd areas, props with states and hand-overs.
- Dimensions on the overhead: wall segment lengths, the outline being drawn, how far an actor walks, the distance between two actors. Type a length while drawing a wall to place the next point exactly.
- Backdrop: a PNG or JPG floor plan under the overhead to trace over, scaled by two points and a real length, one per level.
- Location presets to start a scene from a ready room.

### Cameras and light

- Real sensors, primes, zooms and anamorphics; horizontal, vertical and diagonal field of view; shot size at the subject; delivery aspect ratio.
- A camera aimed at an actor in one gesture (drag out of the actor); aim at an actor, a group or a point, and the aim follows them.
- Rigs with real limits (height range, jib reach, track length), body-mounted cameras that ride with an actor, camera moves.
- Depth of field and focus marks, with a warning when the subject is soft.
- Depth-of-field bands are off until you turn them on (View → Depth of field, or the tick in the Camera inspector): they crowd the overhead.
- Coverage presets (key G) and a 180° line per coverage group, with a warning when a camera crosses it.
- Lights with colour temperature, and cues that switch or change them from a beat on.

### Time

- A timeline of beats: each beat holds where actors, cameras and lights are; playback walks the scene at its real rhythm.

### Shot list and export

- A shot list written from the overhead, with setup labels and your own columns.
- Best order: the setups reordered for the fewest turnarounds, relights and rig changes; a setup can be marked to shoot first.
- Export window in two tabs, Lists and Overhead image; every button that writes a file says so (Save CSV, Save PDF, Save PNG, Save GIF).
- Multi-camera setups: cameras that roll together are one setup (A cam, B cam).
- Crew-safe zone: the floor no camera sees during the take.
- Export (top bar, also with the shot list hidden): CSV, XLSX, JSON, PDF; the overhead as PNG, JPG or an animated GIF (beat range, speed and size to choose).

### Game cinematics

- Game mode: scene trigger (zone, input tap / hold, look-at, script), entry and exit with character state and transition, QTEs, dialogue choices, branches with their own exits, and a flow Graph of the scene.

### Projects and files

- One scene = one `.blk` file (plain JSON that diffs well in git and Perforce). A project is a folder of scenes with your own hierarchy and naming template, sensors, lens sets, rigs and vocabularies.
- Variants of a scene (A, B, …) side by side.
- Autosave every minute, a version history per scene, and unsaved work offered back after a crash.
- Changes made outside the app (git pull, Perforce sync, another editor) are picked up; a file that can no longer be read (moved, deleted, drive offline) is reported.
- Errors on load, save and export say what went wrong and how to fix it.

### App

- Runs in the browser at blockout.tools, nothing to install; scenes stay in files on your machine.
- One key per tool, lenses on 1–8, every action in Command search (⌘/Ctrl+K), shortcuts you can change.
- Undo and redo for every change to the scene.
- A short Tour on the first start, with a sample scene to try things on; a film sample and a sample game project in `examples/`.
- Options → About: the version number, the licence, the third-party notices and the font licences, readable inside the app.
- Options in tabs: General (autosave, mouse wheel, feet and inches for focus marks, hints on or off, reset all settings), Shortcuts with a search box, Game defaults, About.
- The web page has a tab icon (the camera mark).

### Licence

- FSL-1.1-MIT: free to use and change, not to resell as a competing product; each version becomes MIT two years after its release.

### Known limits

- Project folders in the browser need Chrome or Edge (in Brave: `brave://flags/#file-system-access-api`); other browsers open and save single files.
- A single file opened in the browser is not checked for outside changes.
- iPad: works in Safari with touch, single files only; not yet tested enough to call it supported.
- No desktop installers yet: the macOS and Windows app can be built from source and comes as a download after 1.0.
- No 3D view, no script import, no real-time collaboration.

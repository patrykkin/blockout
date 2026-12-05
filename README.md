# BLOCKOUT

Top-down scene blocking and paper design for film, TV and game cinematics.
Place actors and cameras on an overhead (a top-down view of the set), get real optics (FOV from sensor and focal length), a live 180° check and a shot list that writes itself — fast enough to use with actors waiting.

## Use it

Open **https://blockout.tools** in a browser. Nothing to install, no account.

- **Your scenes stay on your machine.** A scene is one plain `.blk` file (JSON) that you open and save yourself; the app sends nothing anywhere, and it keeps working if the connection drops while the page is open.
- **Single files** open and save in every current browser.
- **Project folders** (many scenes with shared settings) need Chrome or Edge. In Brave turn on `brave://flags/#file-system-access-api` first. Safari and Firefox work with single files only.
- **iPad:** works in Safari with touch, single files only; not yet tested enough to call it supported.

A desktop app for macOS and Windows comes after 1.0. It can already be built from source (see below).

## First scene in a minute

The first start opens a sample scene and a short Tour (the **Tour** button in the top bar brings it back).

1. Press **A** and click the floor twice: two actors. Select one and press **F**: it turns to face its partner.
2. Select an actor and press **G**: a coverage preset puts cameras around it. **G** again gives the next preset.
3. For one camera, drag out of an actor with **C**: the camera is aimed at that actor. Or double-click the floor with **C**.
4. Select a camera and press **1**–**8** for a lens, **R** for the next rig. The cone on the overhead and the shot size follow.
5. Open **Shots** (bottom panel): the shot list is already written. **Export** (top bar) gives CSV, XLSX, JSON or PDF, and the overhead as PNG, JPG or GIF.
6. **Save** (⌘/Ctrl+S) writes one `.blk` file. For many scenes, make a project (the **Project** button): a folder of scenes with your own hierarchy and naming.

## Shortcuts

| Key | Action |
| --- | --- |
| V | Select (pan: Alt+drag or two fingers; zoom: wheel or pinch) |
| A · C · L | Actor · Camera · Light |
| M · W · S · P · N | Movement path · Wall · Stairs · Prop · Note |
| G · F | Coverage preset · Face partner |
| 1–8 · R | Lens · Next rig |
| Space | Play the timeline |
| Del · Esc | Delete · Deselect |
| ⌘/Ctrl+Z · ⇧⌘/Ctrl+Shift+Z | Undo · Redo |
| ⌘/Ctrl+C · ⌘/Ctrl+V | Copy · Paste at the pointer |
| ⌘/Ctrl+S · ⌘/Ctrl+O | Save · Open |
| ⌘/Ctrl+. | Focus mode (only the overhead) |
| ⌘/Ctrl+K | Command search: every action by name |

Game mode adds I entry point · O exit point · Z gameplay zone · Q QTE · D choice.
Every shortcut can be changed in **Options**.

## What it does

- Overhead in metres: walls, doors, windows, stairs, ramps, levels, props, extras; lengths shown on the overhead; a floor plan image underneath to trace over.
- Cameras with real sensors, primes, zooms and anamorphics; horizontal, vertical and diagonal FOV; shot size at subject; depth of field and focus marks.
- Auto-aim at an actor or a group; rigs with real limits (jib reach, track length, height range).
- 180° line per coverage group, with warnings when a camera crosses it.
- Timeline of beats: actors walk their paths, cameras follow, the overhead plays back.
- Shot list derived from the overhead; export with your own columns.
- Game layer: scene trigger (volume, input tap/hold, look-at, script), entry/exit character state and transition, QTE, branches.
- Project hierarchy you define: Act → Scene for film, Act → Level → Sub-level → Quest → Cinematic for games, with naming templates.
- Autosave and a version history per scene.

## Build from source

Requires Node.js 20 or newer.

```bash
npm install
npm run dev           # the app in the browser, with live reload
npm run check         # typecheck, then the tests
npm run e2e           # end-to-end tests in a real browser (first: npx playwright install chromium)
npm run build         # static build in dist/ (what blockout.tools serves)
```

### Desktop app (macOS + Windows)

Not released yet; installers come after 1.0. To build it yourself you also need Rust, and on Windows the Visual Studio Build Tools with "Desktop development with C++".

```bash
npm run tauri dev     # desktop app with live reload
npm run tauri build   # installers in src-tauri/target/release/bundle/
```

An app you build yourself is not code-signed, so the system warns on first launch:

- **macOS:** right-click `BLOCKOUT.app` → Open → Open (only the first time). If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/BLOCKOUT.app`.
- **Windows:** SmartScreen shows "Windows protected your PC" → More info → Run anyway.

## Project layout

See `AGENTS.md` for architecture and rules, `docs/` for the spec, design language and roadmap.
Sample scenes in `examples/`:

- `SC14_kitchen-night.blk` — film: a dialogue for two, master and two over-the-shoulders, props with states, practical lights. Open it with **Open** (it is also the scene the app starts with).
- `sample-game/` — a game project folder (**Project** panel → **Open a project folder elsewhere…**): one cinematic with a trigger zone, a dialogue choice, a QTE with a fail branch, entry and exit states.

## Contributing

Bug reports and small fixes are welcome: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licence

[Functional Source License 1.1, MIT Future License](LICENSE) (FSL-1.1-MIT), copyright Patryk Kin.

- You may use BLOCKOUT for your own work (paid productions included), read the code, change it and share your changes.
- You may not offer it, or something built from it, to others as a commercial product or service that competes with BLOCKOUT.
- Each version becomes MIT-licensed two years after it is released.

This is a summary; `LICENSE` is the text that counts. Bundled fonts and third-party software keep their own licences: see [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md), or **Options → About** in the app.

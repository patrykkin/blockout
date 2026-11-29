# BLOCKOUT — design language v0.1

"A plan as a technical drawing at night. Dark plan, light only where it falls."
Source of truth for values: `src/ui/tokens.css`. Icons: `src/ui/icons.ts`.

## Principles

1. **Darkness is the ground.** UI recedes, the plan stays. Panels are one step lighter than the background, never lighter than the scene.
2. **Colour is a role.** Sodium: camera + light. Cyan: actor + movement. Violet: game layer. Signal red: warnings only. Nothing is coloured for decoration.
3. **Numbers in monospace.** Lens, height, FOV, time — columns line up like a camera report.
4. **Drawing, not clip-art.** 1.5 px line, square caps, top-down. No figures, shadows or gradients on icons.

## Palette

| Token | Hex | Role |
| --- | --- | --- |
| `--ink` | #0B0C0E | plan background |
| `--panel` | #111316 | bars, panels |
| `--raise` | #1A1D21 | objects, chips |
| `--line` | #2A2E34 | dividers |
| `--text` | #ECEAE4 | text |
| `--muted` | #A3A6AC | labels |
| `--sodium` | #E9A23B | camera, light, selection |
| `--cyan` | #6CC4D4 | actor, movement |
| `--game` / `--game-text` | #A592F2 / #C4B8FF | IN/OUT, transitions, QTE, triggers |
| `--signal` | #F0524F | warnings, set mode |
| `--clear` | #5FD38A | validation OK, crew-safe zone (green = safe) |

## Type

- Anton (SIL OFL) — the BLOCKOUT wordmark only; heavy condensed, Impact-like.
- Archivo Narrow 700 — headings, scene names, section labels; uppercase, tracked like a slate.
- IBM Plex Sans 400/600 — UI, notes, shot list (13 px).
- IBM Plex Mono 400/500 — every number, setup label, shortcut.

## Plan drawing

- **Actor:** circle Ø 30 cm to scale, wedge = gaze direction, name below. Player character: double ring. Extras: smaller grey hollow circle, no name.
- **Camera:** body + lens block, frustum computed from sensor and focal; fill 4 % → 16 % when selected (4 % so many overlapping cameras stay readable); red when on the wrong side of the axis.
- **180° line:** dashed off-white, always visible per active group.
- **Prop:** hexagon (no other object uses it). Hero: off-white outline with the category glyph inside (weapon, electronics, tableware, documents, vehicle, generic), name · state below. Set dressing: small hollow muted hexagon, no label.
- **Practical light:** filled dot + dashed falloff rings.
- **Movement:** dashed path with arrow; previous beat as a translucent ghost (onion skin).
- **Structure:** grey only. Walls 8 px; half wall hatched; glass double thin line; doors leaf + swing arc; stairs treads + "up" arrow + level range; ramps chevrons + slope; edges with ticks toward the lower level.
- **Levels:** higher = lighter fill, label in metres (`+3,2 M`).
- **Game layer:** violet — IN/OUT brackets with state + transition chips, QTE diamonds with input and window, hatched trigger zones, gameplay camera as dashed ghost.

## Platforms

- Desktop: fixed panels (tool rail · plan · inspector, shot list docked below), single-letter shortcuts, ⌘K palette, 44 px targets.
- iPad: full-bleed plan, floating tool dock, collapsible inspector sheet, shot list drawer, contextual action bar above selection, Pencil draws/places, finger pans/zooms, long-press menu, 52 px targets.
- iPhone (P2): set mode — current setup, take counter, check-off, plan crop, notes.
- Set mode: red on black only, 56 px targets.

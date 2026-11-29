/**
 * BLOCKOUT icon set v0.1 — 24×24 grid, 1.5 px stroke, square caps, top-down.
 * Render with: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="square"><path d={ICONS.camera.d}/></svg>
 * Colour comes from the object's role (see docs/DESIGN.md), never from the icon itself.
 */
const FRAME = 'M3 5h18v14H3Z';

export interface IconDef {
  label: string;
  d: string;
  key?: string;
}

export const ICONS = {
  // tools
  select: { label: 'Select', key: 'V', d: 'M5 3v16l4.5-4.5 3 6.5 2.5-1-3-6.5H18Z' },
  pan: { label: 'Pan view', key: 'H', d: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3' },
  actor: { label: 'Actor', key: 'A', d: 'M6 13a6 6 0 1 0 12 0a6 6 0 1 0-12 0M12 3l3 4h-6Z' },
  camera: { label: 'Camera', key: 'C', d: 'M3 8h10v8H3ZM13 10l8-4M13 14l8 4' },
  light: { label: 'Light', key: 'L', d: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1' },
  path: { label: 'Movement path', key: 'M', d: 'M4 19c4 0 4-14 8-14s4 14 8 14M17 16l3 3-3 3' },
  wall: { label: 'Wall', key: 'W', d: 'M3 8h18v6H3ZM6 14l4-6M11 14l4-6M16 14l4-6' },
  prop: { label: 'Prop', key: 'P', d: 'M6 9h12v10H6ZM6 5h12' },
  // prop categories (drawn inside the hero prop badge on the plan)
  propWeapon: { label: 'Weapon', d: 'M3 9h16v4h-8l-2 6H6l2-6H3ZM19 10h2' },
  propElectronics: { label: 'Electronics', d: 'M8 3h8v18H8ZM11 18h2' },
  propTableware: { label: 'Tableware', d: 'M5 8h11v5a5.5 5.5 0 0 1-11 0ZM16 10h1.5a2 2 0 0 1 0 4H16' },
  propDocuments: { label: 'Documents', d: 'M6 3h9l4 4v14H6ZM15 3v4h4M9 12h7M9 16h7' },
  propVehicle: { label: 'Vehicle', d: 'M7 3h10l2 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8ZM5 9h14M7 16h10' },
  measure: { label: 'Measure', key: 'R', d: 'M3 16L16 3l5 5L8 21ZM7 12l2 2M10 9l2 2M13 6l2 2' },
  note: { label: 'Note', key: 'N', d: 'M5 4h14v11l-5 5H5ZM14 20v-5h5' },
  axis180: { label: '180° line', key: 'X', d: 'M2 12h4M9 12h6M18 12h4M7 12a5 5 0 0 1 10 0' },
  stairs: { label: 'Stairs', key: 'S', d: 'M3 20h4v-4h4v-4h4V8h4V4h2' },
  level: { label: 'Level', key: 'Y', d: 'M3 8l9-4 9 4-9 4ZM3 12l9 4 9-4M3 16l9 4 9-4' },
  // rigs
  sticks: { label: 'Sticks', d: 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 10V3M10.3 13l-6.3 4M13.7 13l6.3 4' },
  dolly: { label: 'Dolly', d: 'M5 9h14v6H5ZM2 6h20M2 18h20M9 9v6M15 9v6' },
  handheld: { label: 'Handheld', d: 'M8 5h8v6H8ZM16 7l3-1.5v5L16 9M3 18c2-2 4 2 6 0s4 2 6 0 4 2 6 0' },
  easyrig: { label: 'Easyrig', d: 'M5 21V9a7 7 0 0 1 14 0v3M16 12h6v4h-6Z' },
  gimbal: { label: 'Gimbal', d: 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M9 10h6v4H9ZM12 3v2M12 19v2' },
  jib: { label: 'Jib / crane', key: 'J', d: 'M2 21h8M6 21v-6M6 15l14-9M18 3h4v4h-4ZM6 15l-3 2' },
  drone: { label: 'Drone', d: 'M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M3.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M8 8l8 8M16 8l-8 8' },
  carmount: { label: 'Car mount', d: 'M7 6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3ZM7 9h10M17 12h4v3h-4' },
  // light
  practical: { label: 'Practical', d: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M12 2v6' },
  fresnel: { label: 'Fresnel', d: 'M5 7h10v10H5ZM15 7l5-3M15 17l5 3M9 10v4M12 10v4' },
  led: { label: 'LED panel', d: 'M4 7h16v10H4ZM8 7v10M12 7v10M16 7v10' },
  window: { label: 'Window', d: 'M3 4h18M3 6h18M7 9l-2 11M12 9v11M17 9l2 11' },
  sun: { label: 'Sun', d: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 20a9 9 0 0 1 18 0M12 3v2' },
  falloff: { label: 'Light falloff', d: 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0' },
  // shot sizes
  cu: { label: 'Close-up CU', d: FRAME + 'M7 13a5 5 0 1 0 10 0a5 5 0 1 0-10 0' },
  ms: { label: 'Medium shot MS', d: FRAME + 'M9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M7 19c0-4 2-5.5 5-5.5s5 1.5 5 5.5' },
  ws: { label: 'Wide shot WS', d: FRAME + 'M11 11a1 1 0 1 0 2 0a1 1 0 1 0-2 0M12 12v4M3 16h18' },
  ots: { label: 'Over the shoulder OTS', d: FRAME + 'M3 19c0-5 2.5-7 6-7v7M13 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 19c0-3 1.5-4.5 3-4.5s3 1.5 3 4.5' },
  twoShot: { label: 'Two-shot', d: FRAME + 'M6.5 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13.5 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0M5 19c0-3 1.5-4.5 3.5-4.5S12 16 12 19M12 19c0-3 1.5-4.5 3.5-4.5S19 16 19 19' },
  insert: { label: 'Insert', d: FRAME + 'M8 10h8v5H8ZM12 10v5' },
  pov: { label: 'POV', d: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12ZM10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0' },
  // game layer
  entry: { label: 'Entry point', key: 'I', d: 'M3 12h11M10 8l4 4-4 4M17 4h4v16h-4' },
  exit: { label: 'Exit point', key: 'O', d: 'M10 12h11M17 8l4 4-4 4M7 4H3v16h4' },
  qte: { label: 'QTE', key: 'Q', d: 'M12 3l9 9-9 9-9-9ZM9 12h6' },
  // QTE input types (inspector buttons)
  choice: { label: 'Choice', key: 'D', d: 'M12 21v-8M12 13 5 6M12 13l7-7M5 6h4M5 6v4M19 6h-4M19 6v4' },
  qtePress: { label: 'Press', d: 'M12 4v9M8 9l4 4 4-4M5 19h14' },
  qteMash: { label: 'Mash', d: 'M8 4v7M5 8l3 3 3-3M16 4v7M13 8l3 3 3-3M4 16h16M4 20h16' },
  qteHold: { label: 'Hold', d: 'M12 3v7M8 6l4 4 4-4M5 13h14v7H5Z' },
  qteDirection: { label: 'Direction', d: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3' },
  zone: { label: 'Gameplay zone', key: 'Z', d: 'M4 4h16v16H4ZM4 10l6-6M4 16L16 4M8 20L20 8M14 20l6-6' },
  // actions & states
  export: { label: 'Export', d: 'M12 3v12M7 10l5 5 5-5M4 20h16' },
  versions: { label: 'Variants', d: 'M4 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 7v10M6 13c0-3 3-4 10-4' },
  setMode: { label: 'Set mode', d: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 4v16M12 8h6M12 12h8M12 16h6' },
  command: { label: 'Commands', d: 'M3 5h18v14H3ZM7 10l3 2-3 2M12 14h5' },
  lens: { label: 'Lens', d: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M12 4v3.5' },
  autoAim: { label: 'Auto-aim', key: 'T', d: 'M12 3v4M12 17v4M3 12h4M17 12h4M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0' },
  onion: { label: 'Onion skin', d: 'M3 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M8 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0' },
  warning: { label: 'Warning', d: 'M12 3L22 20H2ZM12 9v5M12 16.5v.5' },
  // top bar: file, history, panels (the lit part of the frame is the panel), view
  open: { label: 'Open', d: 'M3 6h6l2 2h10v11H3ZM12 17v-6M9 14l3-3 3 3' },
  save: { label: 'Save', d: 'M12 3v11M8 10l4 4 4-4M4 15v5h16v-5' },
  saveAs: { label: 'Save as', d: 'M10 5v9M6 10l4 4 4-4M3 15v5h14v-5M15 4h6M18 1v6' },
  autosave: { label: 'Autosave', d: 'M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4M12 8v4l3 2' },
  undo: { label: 'Undo', d: 'M9 5L4 10l5 5M4 10h11a5 5 0 0 1 0 10h-3' },
  redo: { label: 'Redo', d: 'M15 5l5 5-5 5M20 10H9a5 5 0 0 0 0 10h3' },
  panelLeft: { label: 'Left panel', d: 'M3 5h18v14H3ZM9 5v14M5 8h2M5 11h2M5 14h2' },
  panelBottom: { label: 'Bottom panel', d: 'M3 5h18v14H3ZM3 14h18M5 16.5h8' },
  panelRight: { label: 'Right panel', d: 'M3 5h18v14H3ZM15 5v14M17 8h2M17 11h2M17 14h2' },
  film: { label: 'Film', d: 'M4 5h16v14H4ZM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4' },
  game: { label: 'Game layer', d: 'M3 8h18v9H3ZM7 10.5v4M5 12.5h4M15 11.5h.5M18 13.5h.5' },
  focus: { label: 'Focus', d: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5' },
  options: { label: 'Options', d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M13 4v4M7 10v4M15 16v4' },
  search: { label: 'Command search', d: 'M4 10a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l5 5' },
  help: { label: 'Help', d: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 16.5v.5' },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

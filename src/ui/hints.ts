/** What each tool's gestures do: the line under the plan, the rail hover hint and the tutorial share it. */
export const TOOL_HINTS: Partial<Record<string, string>> = {
  select: 'Click to select · double-click: quick bar (lens, rig, coverage) · right-click: menu of what you can do here · drag to move · drag the dot to rotate (Shift = 15°) · wall: drag a mid dot to add a corner, Alt+click a corner to remove it · drag empty floor: selection box (Shift adds) · pan: Alt+drag, middle button or two fingers',
  actor: 'Click floor: actor · Shift+click: background extra · Crowd (bar below): click corners of a crowd area, Enter to finish',
  camera: 'Drag out of an actor: camera aimed at it · double-click floor: free camera · click or drag: select · 1–8 lens · R rig',
  light: 'Click floor: light (fresnel; change the type in the inspector) · drag the dot to aim it',
  path: 'Select an actor, extra or camera, then click: its key for the active beat (moves on to the next beat) · Alt+click a key deletes it · a camera path is its move (dolly / track)',
  wall: 'Click points · click the first point to close · double-click or Enter to finish · Esc cancels · Shift = 15° · Shift+click an open wall end to continue it',
  stairs: 'Click floor: stairs / ramp / ladder up to the next level · drag the dot to rotate',
  prop: 'Click floor: hero prop (continuity per beat) · Shift+click: set dressing',
  note: 'Click floor: a text note for the crew (type it in the inspector) · drag to move · in every beat, not in the shot list',
  entry: 'Click: put the entry point here · drag the dot to set the direction the player comes in',
  exit: 'Click: put the exit point here · drag the dot to set the direction the player leaves',
  qte: 'Adds a QTE at the playhead (0 s of the active beat when stopped), its marker next to the player · right-click the timeline: Add QTE here · Del deletes the selected one',
  choice: 'Adds a dialogue choice at the playhead (0 s of the active beat when stopped), its marker next to the player · right-click the timeline: Add Choice here · Del deletes the selected one',
  zone: 'Click corners, click the first one (or Enter) to close · double-click the floor = 2 × 2 m square · the first zone becomes the trigger volume',
};

/** Hover hint for a tool or command: "Name · Key — what it does", leaving out the parts it has none of. */
export const toolHint = (label: string, key?: string, sentence?: string) => `${label}${key ? ` · ${key}` : ''}${sentence ? ` — ${sentence}` : ''}`;

// What a click on terminal `id` (its villager or its strip mark) does to the panel (overlay spec §7, "Regla de cierre").
// Pure. focused = Aldea had the keyboard focus at the PRESS (the press itself takes it, so the click can't ask):
// closed -> open on it; open on another -> switch to it; open on it -> close when focused, else take the focus
// (never close what was being read without focus). Esc never closes, and blur only with ui.closeOnBlur (app.js).
// dead = the active terminal has no process (it exited, sleeps or failed): a click on it wakes it (stream l)
export function pick({ open, active, id, focused, dead }) {
  if (!open) return 'open';
  if (id !== active || dead) return 'switch';
  return focused ? 'close' : 'focus';
}

// The scene's box (window px, as main's geometry): the island, except with the panel open OVER it (a full island, spec
// §6, or a vertical Normal or Grande panel grown past the room beside it, stream v) where it is the biggest rect the panel
// leaves free (left or right of it, above or below), so the town fits (or is cut and pans) where it shows. A panel that
// doesn't meet the island (beside it) never changes the box. Pure.
export function sceneBox(g, open) {
  const i = g.island, p = g.panel;
  if (!open || !p || !(p.x < i.x + i.width && i.x < p.x + p.width && p.y < i.y + i.height && i.y < p.y + p.height)) return i;
  const ix = i.x + i.width, iy = i.y + i.height, px = p.x + p.width, py = p.y + p.height;
  const free = [
    { x: i.x, y: i.y, width: p.x - i.x, height: i.height }, { x: px, y: i.y, width: ix - px, height: i.height },
    { x: i.x, y: i.y, width: i.width, height: p.y - i.y }, { x: i.x, y: py, width: i.width, height: iy - py },
  ].map((r) => ({ ...r, width: Math.max(0, r.width), height: Math.max(0, r.height) }));
  return free.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
}

// What a click on terminal `id` (its villager or its strip mark) does to the panel (overlay spec §7, "Regla de cierre").
// Pure. focused = Aldea had the keyboard focus at the PRESS (the press itself takes it, so the click can't ask):
// closed -> open on it; open on another -> switch to it; open on it -> close when focused, else take the focus
// (never close what was being read without focus). Esc never closes, and blur only with ui.closeOnBlur (app.js).
export function pick({ open, active, id, focused }) {
  if (!open) return 'open';
  if (id !== active) return 'switch';
  return focused ? 'close' : 'focus';
}

// The scene's box (window px, as main's geometry): the island, except with the panel open over a FULL island (spec §6:
// the panel goes over it) where it is the biggest rect the panel leaves free (left or right of it, above or below), so
// the town fits and centers where it shows. A box beside the panel (any other preset) never changes. Pure.
export function sceneBox(g, open) {
  const i = g.island, p = g.panel;
  if (!g.full || !open || !p) return i;
  const ix = i.x + i.width, iy = i.y + i.height, px = p.x + p.width, py = p.y + p.height;
  const free = [
    { x: i.x, y: i.y, width: p.x - i.x, height: i.height }, { x: px, y: i.y, width: ix - px, height: i.height },
    { x: i.x, y: i.y, width: i.width, height: p.y - i.y }, { x: i.x, y: py, width: i.width, height: iy - py },
  ].map((r) => ({ ...r, width: Math.max(0, r.width), height: Math.max(0, r.height) }));
  return free.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
}

// What a click on terminal `id` (its villager or its strip mark) does to the panel (overlay spec §7, "Regla de cierre").
// Pure. focused = Aldea had the keyboard focus at the PRESS (the press itself takes it, so the click can't ask):
// closed -> open on it; open on another -> switch to it; open on it -> close when focused, else take the focus
// (never close what was being read without focus). Esc never closes, and blur only with ui.closeOnBlur (app.js).
export function pick({ open, active, id, focused }) {
  if (!open) return 'open';
  if (id !== active) return 'switch';
  return focused ? 'close' : 'focus';
}

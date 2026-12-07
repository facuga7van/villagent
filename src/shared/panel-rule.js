// What a click on terminal `id` (its villager or its strip mark) does to the panel (overlay spec §7, "Regla de cierre").
// Pure. focused = Aldea had the keyboard focus at the PRESS (the press itself takes it, so the click can't ask):
// closed -> open on it; open on another -> switch to it; open on it -> close when focused, else take the focus
// (never close what was being read without focus). Esc never closes, and blur only per ui.closeOnBlur (closesOnBlur).
// dead = the active terminal has no process (it exited, sleeps or failed): a click on it wakes it (stream l)
export function pick({ open, active, id, focused, dead }) {
  if (!open) return 'open';
  if (id !== active || dead) return 'switch';
  return focused ? 'close' : 'focus';
}

// the panel on blur (stream w, the owner's decision 2026-11-28): ui.closeOnBlur 'auto' closes it on a landscape monitor,
// where an open panel stays on top of the editor, and keeps it on a vertical one (the terminal's own); 'always' and
// 'never' as said. busy = a rename or a grip drag in progress: never then (a menu, a dialog or a confirm: app.js's
// modalInvoke sets their blur aside). vertical = the island's monitor (geometry.vertical)
export const closesOnBlur = ({ setting, vertical, busy }) => !busy && (setting === 'always' || (setting !== 'never' && !vertical));

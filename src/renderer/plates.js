// Task 71: the villagers' 1..9 plates show only while Ctrl is held (either Ctrl, any focus inside Aldea), matching the
// Ctrl+n shortcut. They hide on Ctrl up, on window blur, and 3 s after the last key (Ctrl's own auto-repeat doesn't
// count). Pure: the caller passes the time (ms) and redraws when key()/blur() say it changed.
export const HOLD_MS = 3000;

export function createHold(ms = HOLD_MS) {
  let held = false, until = 0;
  const shown = (now) => held && now < until;
  return {
    shown,
    deadline: () => (held ? until : Infinity),
    // -> true when shown() changed at `now`
    key(ev, now) {
      const was = shown(now), ctrl = ev.key === 'Control';
      if (ev.type === 'keyup' && ctrl) held = false;
      else if (ev.type === 'keydown' && ev.ctrlKey && !(ctrl && ev.repeat && held)) { held = true; until = now + ms; }
      return shown(now) !== was;
    },
    blur() { const was = held; held = false; return was; },
  };
}

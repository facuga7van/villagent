// Spec §4.2: Aldea takes ONLY Ctrl+digit, Ctrl+Tab and these Ctrl+Shift letters. Everything else goes to the PTY.
// Task 26c: E = the active terminal's menu at the title bar, Comma (Ctrl+Shift+,) = Opciones (overlay spec §8)
// groups design 3.D: G = the active terminal's group menu (the plaza's for a loose one)
const SHIFTED = { KeyA: 'next', KeyN: 'newSame', KeyO: 'newPick', KeyW: 'close', KeyH: 'toggleCollapse', KeyM: 'toggleMute', KeyE: 'termMenu', KeyG: 'groupMenu', Comma: 'settings' };

// -> [action, arg] or null
export function aldeaKey(ev) {
  if (!ev.ctrlKey || ev.altKey || ev.metaKey) return null;
  if (ev.code === 'Tab') return ['cycle', ev.shiftKey ? -1 : 1];
  if (!ev.shiftKey && /^Digit[1-9]$/.test(ev.code)) return ['go', +ev.code.slice(5)];
  if (ev.shiftKey && SHIFTED[ev.code]) return [SHIFTED[ev.code]];
  return null;
}

// always swallow an Aldea key; act on keydown only, and on auto-repeat only for navigation
// (holding Ctrl+Shift+W must close ONE terminal, holding Ctrl+Shift+N must spawn ONE claude)
export const fires = (ev, k) => ev.type === 'keydown' && (!ev.repeat || k[0] === 'cycle' || k[0] === 'go');

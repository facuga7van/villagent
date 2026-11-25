// Spec §4.2: Aldea takes ONLY Ctrl+digit, Ctrl+Tab and these Ctrl+Shift letters. Everything else goes to the PTY.
const SHIFTED = { KeyA: 'next', KeyN: 'newSame', KeyO: 'newPick', KeyW: 'close', KeyH: 'toggleCollapse', KeyM: 'toggleMute' };

// -> [action, arg] or null
export function aldeaKey(ev) {
  if (!ev.ctrlKey || ev.altKey || ev.metaKey) return null;
  if (ev.code === 'Tab') return ['cycle', ev.shiftKey ? -1 : 1];
  if (!ev.shiftKey && /^Digit[1-9]$/.test(ev.code)) return ['go', +ev.code.slice(5)];
  if (ev.shiftKey && SHIFTED[ev.code]) return [SHIFTED[ev.code]];
  return null;
}

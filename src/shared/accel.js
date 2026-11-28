// The global hotkey's capture (Task 33b), pure: a keydown -> an Electron accelerator, and main's check of what the
// renderer sends (a trust boundary). By ev.code (the key's position), so a layout's dead keys never change the result.
const KEYS = { Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' };
const MODS = ['Ctrl', 'Alt', 'Shift', 'Super']; // the order every accelerator is written in

export function keyOf(code) {
  if (Object.hasOwn(KEYS, code)) return KEYS[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
  if ((m = /^Digit(\d)$/.exec(code))) return m[1];
  if ((m = /^Numpad(\d)$/.exec(code))) return `num${m[1]}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  return null;
}
const KEY_NAMES = new Set([...Object.values(KEYS), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', ...[...Array(10).keys()].map((n) => `num${n}`),
  ...[...Array(24).keys()].map((n) => `F${n + 1}`)]);

// Ctrl+Alt is AltGr on many keyboards (it types @ or ñ there); a key with only Shift (or nothing) would eat typing
const rule = (mods) => (mods.includes('Ctrl') && mods.includes('Alt') ? 'set.hotkey.altgr' : mods.some((m) => m !== 'Shift') ? null : 'set.hotkey.needMod');

// -> { accel } | { error: i18n key } | null (a modifier alone, or a key with no accelerator name: keep recording)
export function accelOf(ev) {
  const key = keyOf(ev.code);
  if (!key) return null;
  const mods = MODS.filter((m, i) => [ev.ctrlKey, ev.altKey, ev.shiftKey, ev.metaKey][i]);
  const error = rule(mods);
  return error ? { error } : { accel: [...mods, key].join('+') };
}

// an accelerator accelOf could have made: known modifiers once each (any order: the new-terminal default is written
// Super+Shift+N, as Windows names it), one known key, the same rule
export function validAccel(s) {
  if (typeof s !== 'string' || s.length > 40) return false;
  const parts = s.split('+'), key = parts.pop(), mods = parts;
  return KEY_NAMES.has(key) && mods.every((m) => MODS.includes(m)) && new Set(mods).size === mods.length && !rule(mods);
}
// how an accelerator reads in the UI: Windows' key is "Win"
export const accelLabel = (s) => (s ?? '').replace(/\bSuper\b/, 'Win');

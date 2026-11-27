// Opciones (overlay spec §14.2; Tasks 33a/33b), pure: which rows each tab has, their values, and what a key does to
// them. renderer/settings.js draws these rows and sends the changes. A row:
//   { id, kind: 'toggle' | 'choice' | 'slider' | 'hotkey', label: i18n key, value, note: i18n key | null, ... }
//   ui: the ui key a change patches (invert: the toggle shows the opposite, "Reducir movimiento" = motion false)
//   op: main's settings op instead of a patch (login)
//   disabled: shown but greyed out; note says why
export const TABS = ['general', 'island', 'sound', 'about'];

const opt = (value, label) => ({ value, label });
const toggle = (id, label, value, o = {}) => ({ id, kind: 'toggle', label, value: !!value, note: null, disabled: false, ui: id, ...o });

// ui = the store's ui; info = main's settingsInfo() ({ login: { available, on }, hotkey: { accel, ok } })
export function rows(tab, ui, info = {}) {
  if (tab === 'general') return [
    { id: 'language', kind: 'choice', label: 'set.language', value: ui.language, ui: 'language', note: null, disabled: false,
      options: [opt('auto', 'set.lang.auto'), opt('es', 'set.lang.es'), opt('en', 'set.lang.en')] },
    // the flag main's registration left (snapshot.hotkey, Task 28a): another program holds it
    { id: 'hotkey', kind: 'hotkey', label: 'set.hotkey', value: ui.hotkey, note: info.hotkey?.ok === false ? 'set.hotkey.busy' : null, warn: true, disabled: false },
    toggle('login', 'set.login', info.login?.on, { ui: null, op: 'login', disabled: !info.login?.available, note: info.login?.available ? null : 'set.login.off' }),
    toggle('closeOnBlur', 'set.closeOnBlur', ui.closeOnBlur),
    toggle('notify', 'set.notify', ui.notify),
    toggle('windowMode', 'set.windowMode', ui.windowMode, { note: 'set.windowMode.help' }),
  ];
  if (tab === 'sound') return [
    toggle('muted', 'set.muted', ui.muted),
    { id: 'volume', kind: 'slider', label: 'set.volume', value: ui.volume, ui: 'volume', min: 0, max: 100, step: 5, note: null, disabled: false },
    toggle('muteFullscreen', 'set.muteFullscreen', ui.muteFullscreen),
  ];
  return [];
}

// a key on a value control -> its new value, or undefined (not this control's key: Up/Down walk the rows)
export function stepValue(row, key) {
  if (row.kind === 'choice') {
    const vs = row.options.map((o) => o.value), i = vs.indexOf(row.value);
    if (key === 'ArrowRight') return vs[(i + 1) % vs.length];
    if (key === 'ArrowLeft') return vs[(i - 1 + vs.length) % vs.length];
    if (key === 'Home') return vs[0];
    if (key === 'End') return vs.at(-1);
  }
  if (row.kind === 'slider') {
    const clamp = (v) => Math.max(row.min, Math.min(row.max, v));
    if (key === 'ArrowRight') return clamp(row.value + row.step);
    if (key === 'ArrowLeft') return clamp(row.value - row.step);
    if (key === 'Home') return row.min;
    if (key === 'End') return row.max;
  }
  return undefined;
}

// the row a key moves the focus to (rows don't wrap: the tab bar is above, nothing below), or null
export function nextStop(i, n, key) {
  if (key === 'ArrowDown') return Math.min(n - 1, i + 1);
  if (key === 'ArrowUp') return Math.max(0, i - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

// the volume slider: x on a track `width` wide -> 0..100 in steps of 5
export const volumeAt = (x, width) => Math.max(0, Math.min(100, Math.round((x / width) * 20) * 5));

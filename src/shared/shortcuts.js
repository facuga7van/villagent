// Every Villagent shortcut in one table (b1: audit first-run item 1). keys.js takes its Ctrl+Shift keys from SHIFTED, the
// native menus show their accelerator beside the action (accelFor: data, so pixel menus can read it later), Opciones'
// Atajos page lists them all (shortcutRows) and tools/shortcuts-md.mjs writes the README's tables (markdown).
//   SHIFTED  { code (KeyboardEvent.code), action (app.js's), label (i18n), menu? (the menus.js action it is the key of) }
//   OTHER    the in-app keys keys.js reads by hand (digits, Tab, the font): only listed
import { TABLE } from './i18n.js';
import { keyOf, accelLabel } from './accel.js';

export const SHIFTED = [
  { code: 'KeyP', action: 'switcher', label: 'key.switcher' },
  { code: 'KeyA', action: 'next', label: 'key.next' },
  { code: 'KeyN', action: 'newSame', label: 'key.newSame' },
  { code: 'KeyO', action: 'newPick', label: 'key.newPick', menu: 'newPick' },
  { code: 'KeyW', action: 'close', label: 'key.close', menu: 'close' },
  { code: 'KeyT', action: 'reopen', label: 'key.reopen', menu: 'reopen' },
  { code: 'KeyE', action: 'termMenu', label: 'key.termMenu' },
  { code: 'KeyG', action: 'groupMenu', label: 'key.groupMenu' },
  { code: 'KeyI', action: 'islandMenu', label: 'key.islandMenu' },
  { code: 'KeyF', action: 'search', label: 'key.search' },
  { code: 'KeyR', action: 'card', label: 'key.card', menu: 'card' }, // the reply card (R: respuesta, reply)
  { code: 'KeyH', action: 'toggleTown', label: 'key.town', menu: 'town' }, // the town on or off (spec 2026-12-07 phase 2)
  { code: 'KeyD', action: 'toggleSplit', label: 'key.side', menu: 'side' }, // the split (spec 2026-12-07-worktree-split)
  { code: 'KeyM', action: 'toggleMute', label: 'key.mute', menu: 'mute' },
  { code: 'Comma', action: 'settings', label: 'key.settings', menu: 'settings' },
];
export const OTHER = [
  { id: 'newSame', keys: 'Ctrl+Space', label: 'key.newSame' }, // the same action as Ctrl+Shift+N (SHIFTED)
  { id: 'go', keys: 'Ctrl+1..8', label: 'key.go' },
  { id: 'last', keys: 'Ctrl+9', label: 'key.last' },
  { id: 'cycle', keys: 'Ctrl+Tab', label: 'key.cycle' },
  { id: 'cycleBack', keys: 'Ctrl+Shift+Tab', label: 'key.cycleBack' },
  { id: 'zoom', keys: 'Ctrl+= / Ctrl+- / Ctrl+0', label: 'key.zoom' },
];
// the global ones' defaults (store.js reads them): set in Opciones > General
export const DEFAULT_HOTKEYS = { hotkey: 'Ctrl+Shift+Space', hotkeyNew: 'Super+Shift+N' };

const keysOf = (s) => `Ctrl+Shift+${keyOf(s.code)}`;
// a menu action's accelerator (Electron's names: "Ctrl+Shift+,"), or undefined
export const accelFor = (menuAction) => { const s = menuAction && SHIFTED.find((x) => x.menu === menuAction); return s ? keysOf(s) : undefined; };

// the Atajos page: { id, kind: 'key', label, value } per key; the global hotkeys last, as set (one Windows didn't give us
// says so, as its General row)
export function shortcutRows(ui = {}, info = {}) {
  const row = (id, label, value, o = {}) => ({ id, kind: 'key', label, value, note: null, disabled: false, ...o });
  return [
    ...SHIFTED.map((s) => row(`k-${s.action}`, s.label, keysOf(s))),
    ...OTHER.map((o) => row(`k-${o.id}`, o.label, o.keys)),
    ...['hotkey', 'hotkeyNew'].map((w) => row(`g-${w}`, `key.${w}`, accelLabel(ui[w] ?? DEFAULT_HOTKEYS[w]), info[w]?.ok === false ? { warn: true, note: 'set.hotkey.busy' } : {})),
  ];
}

// the README's table in one language, with the default global hotkeys
export function markdown(lang) {
  const t = (k) => TABLE[lang][k];
  const lines = shortcutRows().map((r) => `| ${r.value.replaceAll('|', '\|')} | ${t(r.label)} |`);
  return [`| ${t('key.col.keys')} | ${t('key.col.does')} |`, '| --- | --- |', ...lines, ''].join('\n');
}

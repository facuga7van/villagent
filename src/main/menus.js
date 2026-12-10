// Native context menus (spec §4.4). build() turns the data into plain items (pure, unit-tested), pick() is the AUTO
// driver's canned choice, popup() shows the real menu. A choice is { action, value }; main adds the id.
import { PALETTE } from '../shared/palette.js';
import { ordered, label as labelOf } from '../shared/order.js';
import { SITES, townFull } from './store.js';
import { t as tr } from '../shared/i18n.js';
import { SIZES } from './placement.js';
import { accelFor } from '../shared/shortcuts.js';
import { PLAZA } from '../shared/signals.js';

// a table item: `key` is the i18n key, `label` its text in the current language (data items carry no key); `args` fill
// its placeholders
// its shortcut beside it (b1): the one table's accelerator, shown only (registerAccelerator false: keys.js owns the keys)
const keyOf = (action) => { const a = accelFor(action); return a ? { accelerator: a, registerAccelerator: false } : {}; };
const item = (key, o = {}) => ({ key, label: tr(key, ...(o.args ?? [])), ...keyOf(o.action), ...o });
const amp = (s) => s.replaceAll('&', '&&'); // Windows menus read a single & as a mnemonic
const sep = { type: 'separator' };
const base = (cwd) => (cwd ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || cwd || '';
const sub = (key, items) => item(key, items.length ? { submenu: items } : { enabled: false });

// "Mover a" (Task 25): one entry per display, "n · physical size", the primary marked, the island's one checked
const screen = (d, i, { primary, current }) => item(d.id === primary ? 'menu.displayPrimary' : 'menu.display', {
  args: [i + 1, `${Math.round(d.bounds.width * d.scaleFactor)}x${Math.round(d.bounds.height * d.scaleFactor)}`],
  type: 'radio', checked: String(d.id) === current, action: 'moveTo', value: d.id,
});

// "Tamaño" (Task 27a): the four presets, the island's one checked (none for a custom size)
const size = (preset) => item('menu.size', { submenu: SIZES.map((p) => item(`size.${p}`, { type: 'radio', checked: p === preset, action: 'size', value: p })) });

// "Nuevo grupo" everywhere (groups design 3.E): greyed out with its reason once the 8 sites are taken
const newGroup = (data, key, action, value) => (townFull(data.groups)
  ? item(`${key}.full`, { args: [SITES], enabled: false })
  : item(key, { action, value, args: [data.groups.length + 1, SITES] }));
// a menu's first row (groups design, menus mockup): what it is about, never a choice
const head = (key, ...args) => item(key, { args, enabled: false });
// "Silenciar el grupo" (audit power item 12): its sounds and nothing else (the toast and the "!" stay); key = its id or PLAZA
const muteItem = (data, key, on, off) => ((data.ui.mutedGroups ?? []).includes(key) ? item(off, { action: 'muteGroup', value: key }) : item(on, { action: 'muteGroup', value: key }));

// screens (island only) = { list: the displays, primary: its id, current: the island's display key, preset: its size }
// live (stream l) = main's PTYs: alive(id) -> it has a process (Dormir), cwd(id) -> a shell's real folder now or null
export function build(target, id, data, home, screens, live = {}) {
  const alive = live.alive ?? (() => false), reopen = item('menu.reopen', { action: 'reopen', enabled: !!data.closed?.length });
  // the island menu (overlay spec §11; Task 28a): the same one the title bar's ≡ opens. Size and place, then the app.
  // Without the town (ui.town false, spec 2026-12-07 phase 2) there is no island to size, place or hide: its check only
  const town = data.ui.town !== false, townCheck = item('menu.town', { type: 'checkbox', checked: town, action: 'town' });
  if (target === 'island') return [
    newGroup(data, 'menu.newGroup', 'newGroup'),
    reopen,
    // spec 2026-12-10-routines: each routine's Correr ahora (main runs it: the renderer has nothing to do)
    ...(data.routines?.length ? [sub('menu.runRoutine', data.routines.map((r) => ({ label: amp(r.name), action: 'runRoutine', value: r.id })))] : []),
    sep,
    ...(town ? [size(screens?.preset), item('menu.frame', { action: 'frame' }), sub('menu.moveTo', (screens?.list ?? []).map((d, i) => screen(d, i, screens))),
      item('menu.resetPlace', { action: 'resetPlace' })] : []),
    townCheck,
    sep,
    item(data.ui.muted ? 'menu.unmute' : 'menu.mute', { action: 'mute' }),
    item('menu.settings', { action: 'settings' }),
    sep,
    ...(town ? [item('menu.hide', { action: 'hide' })] : []),
    item('menu.quit', { action: 'quit' }),
  ];
  // a hall (groups design 3.x, menus mockup): new terminals there, then the group itself. "Nueva shell" went to the
  // picker (Ctrl+Enter)
  if (target === 'group') {
    const g = data.groups.find((x) => x.id === id);
    if (!g) return null;
    const mine = ordered(data.groups, data.terminals).filter((t) => t.group === id), last = mine.at(-1);
    // the active terminal's folder (a shell's real one) when it's in this group, else the group's last terminal's
    const act = mine.find((t) => t.id === data.ui.active), here = act ? live.cwd?.(act.id) ?? act.cwd : last?.cwd;
    return [
      head('menu.groupHead', amp(g.name), tr('menu.count', mine.length)),
      item('menu.newHere', { action: 'newHere' }),
      ...(here ? [item('menu.newClaudeIn', { args: [amp(base(here))], action: 'newClaude', value: here })] : []),
      item('menu.sleepGroup', { action: 'sleepGroup', enabled: mine.some((t) => alive(t.id)) }),
      sep,
      newGroup(data, 'menu.newGroup', 'newGroup'), // the ⋯ opens this menu: a new group must be one click from the strip
      item('menu.renameGroup', { action: 'renameGroup' }),
      item('menu.color', { submenu: PALETTE.map((c, i) => item(`color.${i}`, { type: 'radio', checked: c === g.color, action: 'color', value: c })) }),
      muteItem(data, id, 'menu.muteGroup', 'menu.unmuteGroup'),
      sep,
      item('menu.deleteGroup', { action: 'deleteGroup' }), // any group can go: its terminals stay, loose, or close (3.C)
    ];
  }
  if (target === 'terminal') {
    const t = data.terminals.find((x) => x.id === id);
    if (!t) return null;
    const g = data.groups.find((x) => x.id === t.group);
    const others = [...data.groups].sort((a, b) => a.order - b.order).filter((x) => x.id !== t.group);
    // "Mover a" (groups design 3.D): the other groups with their color, "sin grupo (plaza)", "Nuevo grupo…"
    const to = [...others.map((x) => ({ label: amp(x.name), color: x.color, action: 'move', value: x.id })),
      ...(g ? [sep, item('menu.toPlaza', { action: 'move', value: null })] : []),
      sep, newGroup(data, 'menu.toNewGroup', 'moveNew')];
    return [
      head('menu.termHead', amp(labelOf(t, ordered(data.groups, data.terminals))), g ? amp(g.name) : tr('group.none')),
      item('menu.card', { action: 'card', enabled: t.kind === 'claude' }), // the reply card: Claude's last reply in its own window
      // the split (spec 2026-12-07-worktree-split): this one beside the active one, or the split it shows in goes
      (live.split ?? []).includes(id) ? item('menu.unsplit', { action: 'unsplit' }) : item('menu.side', { action: 'side' }),
      item('menu.worktree', { action: 'worktree' }), // a claude in a new worktree of this one's repo
      item('menu.routineFrom', { action: 'routineFrom' }), // spec 2026-12-10-routines: a routine with this folder and group
      item('menu.rename', { action: 'rename' }),
      item('menu.moveTo', { submenu: to[0].type === 'separator' ? to.slice(1) : to }),
      sep,
      item('menu.sleep', { action: 'sleep', enabled: alive(id) }),
      item('menu.restart', { action: 'restart' }),
      item('menu.close', { action: 'close' }),
      sep,
      reopen,
    ];
  }
  // the plaza (a right-click on the well, Ctrl+Shift+G on a loose terminal): new terminals, and its loose ones into a group
  if (target === 'plaza') {
    const ls = data.terminals.filter((t) => !data.groups.some((g) => g.id === t.group)), n = ls.length;
    return [
      head('menu.plazaHead', n),
      item('menu.newTerminal', { action: 'newPick' }),
      newGroup(data, 'menu.newGroup', 'newGroup'),
      townFull(data.groups) ? item('menu.groupLoose.full', { args: [n, SITES], enabled: false }) : item('menu.groupLoose', { args: [n], action: 'groupLoose', enabled: n > 0 }),
      item('menu.sleepLoose', { action: 'sleepGroup', enabled: ls.some((t) => alive(t.id)) }), // stream l's Dormir, for the loose ones
      muteItem(data, PLAZA, 'menu.muteLoose', 'menu.unmuteLoose'),
    ];
  }
  return null;
}

// the enabled item matching { action, value? }, as a choice; null = cancel (or the item is disabled / missing)
export function pick(items, want) {
  if (!want) return null;
  for (const it of items) {
    if (it.enabled === false) continue;
    const c = it.submenu ? pick(it.submenu, want) : it.action === want.action && (want.value === undefined || it.value === want.value) ? { action: it.action, value: it.value } : null;
    if (c) return c;
  }
  return null;
}

// Promise<choice|null>. Windows runs click AFTER the menu closes: the close callback waits a tick so a click resolves first
// a group's color as a menu icon (groups design 3.D): a 10x10 square with the pack's 1 px ink outline, in a 16x16 cell
const icons = new Map();
function iconOf(nativeImage, color) {
  if (!icons.has(color)) {
    const n = parseInt(color.slice(1), 16), px = Buffer.alloc(16 * 16 * 4);
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) {
      const edge = x === 3 || y === 3 || x === 12 || y === 12, o = (y * 16 + x) * 4; // BGRA
      px.set(edge ? [0x25, 0x14, 0x18, 255] : [n & 255, (n >> 8) & 255, n >> 16, 255], o);
    }
    icons.set(color, nativeImage.createFromBitmap(px, { width: 16, height: 16 }));
  }
  return icons.get(color);
}
export async function popup(win, items, x, y) {
  const { Menu, nativeImage } = await import('electron'); // lazy: build() and pick() stay importable from node:test
  const iconFor = (c) => iconOf(nativeImage, c);
  return new Promise((resolve) => {
    const tpl = (list) => list.map(({ action, value, submenu, key, args, color, ...it }) => ({
      ...it, ...(submenu && { submenu: tpl(submenu) }), ...(action && { click: () => resolve({ action, value }) }), ...(color && { icon: iconFor(color) }),
    }));
    const at = Number.isInteger(x) && Number.isInteger(y) ? { x, y } : {};
    Menu.buildFromTemplate(tpl(items)).popup({ window: win, ...at, callback: () => setTimeout(() => resolve(null), 0) });
  });
}

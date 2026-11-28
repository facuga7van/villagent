// Native context menus (spec §4.4). build() turns the data into plain items (pure, unit-tested), pick() is the AUTO
// driver's canned choice, popup() shows the real menu. A choice is { action, value }; main adds the id.
import { PALETTE } from '../shared/palette.js';
import { ordered } from '../shared/order.js';
import { deleteGroupError } from '../shared/groups.js';
import { t as tr } from '../shared/i18n.js';
import { SIZES } from './placement.js';

// a table item: `key` is the i18n key, `label` its text in the current language (data items carry no key); `args` fill
// its placeholders
const item = (key, o = {}) => ({ key, label: tr(key, ...(o.args ?? [])), ...o });
const amp = (s) => s.replaceAll('&', '&&'); // Windows menus read a single & as a mnemonic
const sep = { type: 'separator' };
const sub = (key, items) => item(key, items.length ? { submenu: items } : { enabled: false });

// "Mover a" (Task 25): one entry per display, "n · physical size", the primary marked, the island's one checked
const screen = (d, i, { primary, current }) => item(d.id === primary ? 'menu.displayPrimary' : 'menu.display', {
  args: [i + 1, `${Math.round(d.bounds.width * d.scaleFactor)}x${Math.round(d.bounds.height * d.scaleFactor)}`],
  type: 'radio', checked: String(d.id) === current, action: 'moveTo', value: d.id,
});

// "Tamaño" (Task 27a): the four presets, the island's one checked (none for a custom size)
const size = (preset) => item('menu.size', { submenu: SIZES.map((p) => item(`size.${p}`, { type: 'radio', checked: p === preset, action: 'size', value: p })) });

// screens (island only) = { list: the displays, primary: its id, current: the island's display key, preset: its size }
// live (stream l) = main's PTYs: alive(id) -> it has a process (Dormir), cwd(id) -> a shell's real folder now or null
export function build(target, id, data, home, screens, live = {}) {
  const alive = live.alive ?? (() => false), reopen = item('menu.reopen', { action: 'reopen', enabled: !!data.closed?.length });
  // the empty state's "Recientes" (stream l): the recent folders alone, each a new claude in the first group
  if (target === 'recent') return data.ui.recentCwds.length ? data.ui.recentCwds.map((cwd) => ({ label: amp(cwd), action: 'recent', value: cwd })) : null;
  // the island menu (overlay spec §11; Task 28a): the same one the title bar's ≡ opens. Size and place, then the app
  if (target === 'island') return [
    item('menu.newGroup', { action: 'newGroup' }),
    reopen,
    sep,
    size(screens?.preset),
    item('menu.frame', { action: 'frame', enabled: !data.layout.collapsed }), // the isla mini has no island to frame
    sub('menu.moveTo', (screens?.list ?? []).map((d, i) => screen(d, i, screens))),
    item('menu.resetPlace', { action: 'resetPlace' }),
    item('menu.mini', { type: 'checkbox', checked: !!data.layout.collapsed, action: 'mini' }),
    sep,
    item(data.ui.muted ? 'menu.unmute' : 'menu.mute', { action: 'mute' }),
    item('menu.settings', { action: 'settings' }),
    sep,
    item('menu.hide', { action: 'hide' }),
    item('menu.quit', { action: 'quit' }),
  ];
  if (target === 'group') {
    const g = data.groups.find((x) => x.id === id);
    if (!g) return null;
    const mine = ordered(data.groups, data.terminals).filter((t) => t.group === id), last = mine.at(-1);
    // the active terminal's folder (a shell's real one) when it's in this group, else the group's last terminal's
    const act = mine.find((t) => t.id === data.ui.active), here = act ? live.cwd?.(act.id) ?? act.cwd : last?.cwd;
    return [
      item('menu.newClaude', { action: 'newClaude' }),
      sub('menu.recent', data.ui.recentCwds.map((cwd) => ({ label: amp(cwd), action: 'recent', value: cwd }))),
      item('menu.newShell', { action: 'newShell', value: here ?? home }), // ponytail: "last used" = the group's last terminal; a timestamp if that feels wrong
      item('menu.sleepGroup', { action: 'sleepGroup', enabled: mine.some((t) => alive(t.id)) }),
      sep,
      item('menu.rename', { action: 'renameGroup' }),
      item('menu.color', { submenu: PALETTE.map((c, i) => item(`color.${i}`, { type: 'radio', checked: c === g.color, action: 'color', value: c })) }),
      sep,
      item('menu.deleteGroup', { action: 'deleteGroup', enabled: !deleteGroupError(data, id) }),
    ];
  }
  if (target === 'terminal') {
    const t = data.terminals.find((x) => x.id === id);
    if (!t) return null;
    const others = [...data.groups].sort((a, b) => a.order - b.order).filter((g) => g.id !== t.group);
    return [
      item('menu.rename', { action: 'rename' }),
      sub('menu.moveTo', others.map((g) => ({ label: amp(g.name), action: 'move', value: g.id }))),
      sep,
      item('menu.sleep', { action: 'sleep', enabled: alive(id) }),
      item('menu.restart', { action: 'restart' }),
      item('menu.close', { action: 'close' }),
      sep,
      reopen,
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
export async function popup(win, items, x, y) {
  const { Menu } = await import('electron'); // lazy: build() and pick() stay importable from node:test
  return new Promise((resolve) => {
    const tpl = (list) => list.map(({ action, value, submenu, key, args, ...it }) => ({
      ...it, ...(submenu && { submenu: tpl(submenu) }), ...(action && { click: () => resolve({ action, value }) }),
    }));
    const at = Number.isInteger(x) && Number.isInteger(y) ? { x, y } : {};
    Menu.buildFromTemplate(tpl(items)).popup({ window: win, ...at, callback: () => setTimeout(() => resolve(null), 0) });
  });
}

// Native context menus (spec §4.4). build() turns the data into plain items (pure, unit-tested), pick() is the AUTO
// driver's canned choice, popup() shows the real menu. A choice is { action, value }; main adds the id.
import { PALETTE } from '../shared/palette.js';
import { ordered } from '../shared/order.js';
import { deleteGroupError } from '../shared/groups.js';

const COLOR_NAMES = ['Naranja', 'Celeste', 'Verde', 'Amarillo', 'Azul', 'Bermellón', 'Rosa', 'Gris']; // PALETTE order
const amp = (s) => s.replaceAll('&', '&&'); // Windows menus read a single & as a mnemonic
const sep = { type: 'separator' };
const sub = (label, items) => ({ label, ...(items.length ? { submenu: items } : { enabled: false }) });

export function build(target, id, data, home) {
  if (target === 'grass') return [
    { label: 'Nuevo grupo', action: 'newGroup' },
    data.layout.village === 'top' ? { label: 'Aldea abajo', action: 'village', value: 'bottom' } : { label: 'Aldea arriba', action: 'village', value: 'top' },
    { label: data.ui.muted ? 'Activar sonido' : 'Silenciar', action: 'mute' },
  ];
  if (target === 'group') {
    const g = data.groups.find((x) => x.id === id);
    if (!g) return null;
    const last = ordered(data.groups, data.terminals).filter((t) => t.group === id).at(-1);
    return [
      { label: 'Nuevo claude acá…', action: 'newClaude' },
      sub('Recientes', data.ui.recentCwds.map((cwd) => ({ label: amp(cwd), action: 'recent', value: cwd }))),
      { label: 'Nueva shell', action: 'newShell', value: last?.cwd ?? home }, // ponytail: "last used" = the group's last terminal; a timestamp if that feels wrong
      sep,
      { label: 'Renombrar', action: 'renameGroup' },
      { label: 'Color', submenu: PALETTE.map((c, i) => ({ label: COLOR_NAMES[i], type: 'radio', checked: c === g.color, action: 'color', value: c })) },
      sep,
      { label: 'Eliminar grupo', action: 'deleteGroup', enabled: !deleteGroupError(data, id) },
    ];
  }
  if (target === 'terminal') {
    const t = data.terminals.find((x) => x.id === id);
    if (!t) return null;
    const others = [...data.groups].sort((a, b) => a.order - b.order).filter((g) => g.id !== t.group);
    return [
      { label: 'Renombrar', action: 'rename' },
      sub('Mover a', others.map((g) => ({ label: amp(g.name), action: 'move', value: g.id }))),
      sep,
      { label: 'Reiniciar', action: 'restart' },
      { label: 'Cerrar', action: 'close' },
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
    const tpl = (list) => list.map(({ action, value, submenu, ...it }) => ({
      ...it, ...(submenu && { submenu: tpl(submenu) }), ...(action && { click: () => resolve({ action, value }) }),
    }));
    const at = Number.isInteger(x) && Number.isInteger(y) ? { x, y } : {};
    Menu.buildFromTemplate(tpl(items)).popup({ window: win, ...at, callback: () => setTimeout(() => resolve(null), 0) });
  });
}

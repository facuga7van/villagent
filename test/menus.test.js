import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, pick } from '../src/main/menus.js';
import { PALETTE } from '../src/shared/palette.js';

const D = (o = {}) => ({
  groups: [{ id: 'g1', name: 'Personal', color: PALETTE[0], order: 0 }, { id: 'g2', name: 'A&B', color: PALETTE[1], order: 1 }],
  terminals: [{ id: 't1', group: 'g1', order: 0, cwd: 'C:/work/x' }, { id: 't2', group: 'g1', order: 1, cwd: 'C:/work/y' }],
  layout: {}, ui: { muted: false, recentCwds: [] }, ...o,
});
const labels = (items) => items.map((i) => i.label ?? '-');

test('group menu: items, recents disabled when empty, shell in the last cwd, delete only when empty', () => {
  const m = build('group', 'g1', D(), 'C:/Users/me');
  assert.deepEqual(labels(m), ['Nuevo claude acá…', 'Recientes', 'Nueva shell', 'Dormir el grupo', '-', 'Renombrar', 'Color', '-', 'Eliminar grupo']);
  assert.equal(m[1].enabled, false);
  assert.equal(m[2].value, 'C:/work/y');
  assert.equal(m[3].enabled, false); // nothing alive to put to sleep
  assert.deepEqual(labels(m[6].submenu), ['Naranja', 'Celeste', 'Verde', 'Amarillo', 'Azul', 'Bermellón', 'Rosa', 'Gris']);
  assert.equal(m[6].submenu[0].checked, true);
  assert.equal(m[8].enabled, false);
  const e = build('group', 'g2', D({ ui: { recentCwds: ['D:/a&b'] } }), 'C:/Users/me');
  assert.equal(e[8].enabled, true);
  assert.equal(e[2].value, 'C:/Users/me'); // empty group: home
  assert.equal(e[1].submenu[0].label, 'D:/a&&b'); // & escaped, the value untouched
  assert.deepEqual(pick(e, { action: 'recent' }), { action: 'recent', value: 'D:/a&b' });
  assert.equal(build('group', 'zz', D(), ''), null);
});

test('terminal menu: Mover a lists the other groups only', () => {
  const m = build('terminal', 't1', D(), '');
  assert.deepEqual(labels(m), ['Renombrar', 'Mover a', '-', 'Dormir', 'Reiniciar', 'Cerrar', '-', 'Reabrir la última cerrada']);
  assert.equal(m[3].enabled, false); // no process: nothing to put to sleep
  assert.equal(m[7].enabled, false); // nothing closed yet
  assert.deepEqual(m[1].submenu.map((i) => [i.label, i.value]), [['A&&B', 'g2']]);
  const one = build('terminal', 't1', D({ groups: [D().groups[0]] }), '');
  assert.equal(one[1].enabled, false);
  assert.equal(build('terminal', 'zz', D(), ''), null);
  assert.equal(build('nope', null, D(), ''), null);
});

test('island menu shows the other sound state; no "Aldea arriba/abajo" (the taskbar side decides, overlay spec §11)', () => {
  assert.deepEqual(labels(build('island', null, D(), '')), ['Nuevo grupo', 'Reabrir la última cerrada', '-', 'Tamaño', 'Ajustar tamaño', 'Mover a', 'Volver al lugar por defecto', 'Isla mini',
    '-', 'Silenciar', 'Opciones…', '-', 'Ocultar', 'Salir']);
  assert.deepEqual(build('island', null, D(), '').filter((x) => x.action).map((x) => x.action), ['newGroup', 'reopen', 'frame', 'resetPlace', 'mini', 'mute', 'settings', 'hide', 'quit']);
  assert.equal(build('island', null, D({ layout: { collapsed: true } }), '').find((x) => x.key === 'menu.mini').checked, true);
  // the isla mini has no island to frame
  assert.equal(build('island', null, D({ layout: { collapsed: true } }), '').find((x) => x.key === 'menu.frame').enabled, false);
  assert.deepEqual(pick(build('island', null, D(), ''), { action: 'frame' }), { action: 'frame', value: undefined });
  assert.ok(labels(build('island', null, D({ ui: { muted: true } }), '')).includes('Activar sonido'));
});

test('island menu: Tamaño is a radio of the four presets, the one in use checked (none for a custom size)', () => {
  const size = (preset) => build('island', null, D(), '', { list: [], primary: 1, current: '1', preset }).find((x) => x.key === 'menu.size');
  assert.deepEqual(size('grande').submenu.map((x) => [x.label, x.value, x.checked, x.type]), [
    ['Chica', 'chica', false, 'radio'], ['Normal', 'normal', false, 'radio'], ['Grande', 'grande', true, 'radio'], ['Pantalla completa', 'full', false, 'radio'],
  ]);
  assert.ok(size(null).submenu.every((x) => !x.checked));
  assert.deepEqual(pick([size('normal')], { action: 'size', value: 'full' }), { action: 'size', value: 'full' });
});

test('island menu: Mover a lists every display (n · physical size · principal), the current one checked', () => {
  const d = (id, width, height, scaleFactor) => ({ id, scaleFactor, bounds: { x: 0, y: 0, width, height }, workArea: { x: 0, y: 0, width, height } });
  const screens = { list: [d(5, 1536, 864, 1.25), d(9, 864, 1536, 1.25), d(2, 1920, 1080, 1)], primary: 9, current: '2' };
  const m = build('island', null, D(), '', screens);
  const to = m.find((x) => x.key === 'menu.moveTo');
  assert.deepEqual(to.submenu.map((x) => [x.label, x.value, x.checked, x.type]), [
    ['1 · 1920x1080', 5, false, 'radio'], ['2 · 1080x1920 · principal', 9, false, 'radio'], ['3 · 1920x1080', 2, true, 'radio'],
  ]);
  assert.deepEqual(pick(m, { action: 'moveTo', value: 9 }), { action: 'moveTo', value: 9 });
  assert.deepEqual(pick(m, { action: 'resetPlace' }), { action: 'resetPlace', value: undefined });
  // no display list (never in main): the submenu is disabled, never empty
  assert.equal(build('island', null, D(), '').find((x) => x.key === 'menu.moveTo').enabled, false);
});

test('pick: enabled items only, into submenus, value optional, null = cancel', () => {
  const m = build('group', 'g1', D(), '');
  assert.equal(pick(m, { action: 'deleteGroup' }), null); // disabled
  assert.deepEqual(pick(m, { action: 'color', value: PALETTE[3] }), { action: 'color', value: PALETTE[3] });
  assert.equal(pick(m, { action: 'color', value: '#000000' }), null);
  assert.equal(pick(m, null), null);
  assert.equal(pick(m, undefined), null);
});

test('stream l: Dormir / Dormir el grupo follow the live PTYs; reopen follows the closed list', () => {
  const live = { alive: (id) => id === 't2' };
  assert.equal(build('terminal', 't2', D(), '', null, live).find((x) => x.action === 'sleep').enabled, true);
  assert.equal(build('terminal', 't1', D(), '', null, live).find((x) => x.action === 'sleep').enabled, false);
  assert.equal(build('group', 'g1', D(), '', null, live).find((x) => x.action === 'sleepGroup').enabled, true);
  assert.equal(build('group', 'g2', D(), '', null, live).find((x) => x.action === 'sleepGroup').enabled, false);
  const closed = D({ closed: [{ cwd: 'C:/w', group: 'g1', label: null, kind: 'claude', sessionId: 's' }] });
  for (const target of ['island', 'terminal']) assert.equal(build(target, 't1', closed, '').find((x) => x.action === 'reopen').enabled, true, target);
});

test('stream l (f2): Nueva shell opens in the active terminal folder (a shell: its real one) when it is in that group', () => {
  const d = D({ ui: { muted: false, recentCwds: [], active: 't1' } });
  assert.equal(build('group', 'g1', d, 'C:/Users/me').find((x) => x.action === 'newShell').value, 'C:/work/x'); // stored
  assert.equal(build('group', 'g1', d, 'C:/Users/me', null, { cwd: (id) => (id === 't1' ? 'C:/work/x/sub' : null) }).find((x) => x.action === 'newShell').value, 'C:/work/x/sub');
  assert.equal(build('group', 'g1', d, 'C:/Users/me', null, { cwd: () => null }).find((x) => x.action === 'newShell').value, 'C:/work/x'); // never said: stored
  assert.equal(build('group', 'g2', d, 'C:/Users/me', null, { cwd: () => 'C:/elsewhere' }).find((x) => x.action === 'newShell').value, 'C:/Users/me'); // active is elsewhere
});

test('stream l: the empty state Recientes lists the recent folders alone (null when there are none)', () => {
  assert.equal(build('recent', null, D(), ''), null);
  assert.deepEqual(build('recent', null, D({ ui: { recentCwds: ['D:/a&b', 'C:/x'] } }), '').map((x) => [x.label, x.action, x.value]), [['D:/a&&b', 'recent', 'D:/a&b'], ['C:/x', 'recent', 'C:/x']]);
});

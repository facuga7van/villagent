import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, pick } from '../src/main/menus.js';
import { PALETTE } from '../src/shared/palette.js';

const D = (o = {}) => ({
  groups: [{ id: 'g1', name: 'Personal', color: PALETTE[0], order: 0, site: 0 }, { id: 'g2', name: 'A&B', color: PALETTE[1], order: 1, site: 1 }],
  terminals: [{ id: 't1', group: 'g1', order: 0, cwd: 'C:/work/x' }, { id: 't2', group: 'g1', order: 1, cwd: 'C:/work/y' }],
  layout: {}, ui: { muted: false, projects: {} }, ...o,
});
const labels = (items) => items.map((i) => i.label ?? '-');
const eight = () => PALETTE.map((c, i) => ({ id: `g${i + 1}`, name: `G${i + 1}`, color: c, order: i, site: i }));

test('group menu (a hall): its head, new terminals there, a new group, rename, color, delete (always: its terminals stay or close)', () => {
  const m = build('group', 'g1', D(), 'C:/Users/me');
  assert.deepEqual(labels(m), ['Personal · 2 terminales', 'Nueva terminal aquí…', 'Nueva claude en y', 'Dormir el grupo', '-', 'Nuevo grupo', 'Renombrar grupo', 'Color', 'Silenciar el grupo', '-', 'Eliminar grupo…']);
  assert.equal(m[0].enabled, false); // the head is no choice
  assert.deepEqual(pick(m, { action: 'newClaude' }), { action: 'newClaude', value: 'C:/work/y' }); // the group's last terminal's folder
  assert.deepEqual(pick(m, { action: 'newHere' }), { action: 'newHere', value: undefined });
  assert.equal(m[3].enabled, false); // nothing alive to put to sleep
  assert.deepEqual(labels(m[7].submenu), ['Naranja', 'Celeste', 'Verde', 'Amarillo', 'Azul', 'Bermellón', 'Rosa', 'Gris']);
  assert.equal(m[7].submenu[0].checked, true);
  assert.deepEqual(pick(m, { action: 'newGroup' }), { action: 'newGroup', value: undefined }); // the ⋯ reaches a new group too
  assert.deepEqual(pick(m, { action: 'deleteGroup' }), { action: 'deleteGroup', value: undefined }); // with terminals too
  const e = build('group', 'g2', D(), 'C:/Users/me');
  assert.deepEqual(labels(e), ['A&&B · 0 terminales', 'Nueva terminal aquí…', 'Dormir el grupo', '-', 'Nuevo grupo', 'Renombrar grupo', 'Color', 'Silenciar el grupo', '-', 'Eliminar grupo…']); // empty: no folder to repeat
  assert.ok(!labels(m).includes('Nueva shell')); // the picker's Ctrl+Enter
  assert.equal(build('group', 'zz', D(), ''), null);
});

test('terminal menu: Mover a = the other groups (with their color), sin grupo (plaza), Nuevo grupo…', () => {
  const m = build('terminal', 't1', D(), '');
  assert.deepEqual(labels(m), ['x · Personal', 'Ver respuesta en tarjeta', 'Abrir al lado', 'Nueva claude en un worktree', 'Crear una rutina con esta carpeta', 'Renombrar', 'Mover a', '-', 'Dormir', 'Reiniciar', 'Cerrar', '-', 'Reabrir la última cerrada']);
  assert.equal(m[1].enabled, false); // the reply card: a claude's only
  assert.equal(m[4].action, 'routineFrom'); // spec 2026-12-10-routines\n  assert.equal(m[8].enabled, false); // no process: nothing to put to sleep
  assert.equal(m[12].enabled, false); // nothing closed yet
  // the split (spec 2026-12-07-worktree-split): shown in it, the entry takes it away instead
  assert.equal(build('terminal', 't1', D(), '', null, { split: ['t1', 't2'] })[2].action, 'unsplit');
  assert.equal(m[2].action, 'side');
  assert.equal(m[3].action, 'worktree');
  assert.deepEqual(m.find((x) => x.key === 'menu.moveTo').submenu.map((i) => [i.label ?? '-', i.value, i.color]), [['A&&B', 'g2', PALETTE[1]], ['-', undefined, undefined], ['sin grupo (plaza)', null, undefined], ['-', undefined, undefined], ['Nuevo grupo…', undefined, undefined]]);
  assert.deepEqual(pick(m, { action: 'move', value: null }), { action: 'move', value: null });
  assert.deepEqual(pick(m, { action: 'moveNew' }), { action: 'moveNew', value: undefined });
  // a loose one: no "sin grupo"; its head says so
  const loose = D({ terminals: [{ id: 't9', group: null, order: 0, cwd: 'D:/horno' }] });
  const l = build('terminal', 't9', loose, '');
  assert.equal(l[0].label, 'horno · sin grupo');
  assert.deepEqual(labels(l.find((x) => x.key === 'menu.moveTo').submenu), ['Personal', 'A&&B', '-', 'Nuevo grupo…']);
  const alone = build('terminal', 't9', { ...loose, groups: [] }, '');
  assert.deepEqual(labels(alone.find((x) => x.key === 'menu.moveTo').submenu), ['Nuevo grupo…']);
  assert.equal(build('terminal', 'zz', D(), ''), null);
  assert.equal(build('nope', null, D(), ''), null);
});

test('the cap (groups design 3.E): with 8 groups every "Nuevo grupo" is greyed out and says why', () => {
  const full = D({ groups: eight(), terminals: [{ id: 't1', group: 'g1', order: 0, cwd: 'C:/x' }, { id: 'l', group: null, order: 0, cwd: 'C:/y' }] });
  const isl = build('island', null, full, '')[0];
  assert.deepEqual([isl.label, isl.enabled], ['Nuevo grupo (8/8: el pueblo está lleno)', false]);
  const mv = build('terminal', 't1', full, '').find((x) => x.key === 'menu.moveTo').submenu.at(-1);
  assert.deepEqual([mv.label, mv.enabled], ['Nuevo grupo… (8/8)', false]);
  const pz = build('plaza', null, full, '');
  assert.deepEqual([pz[2].label, pz[2].enabled], ['Nuevo grupo (8/8: el pueblo está lleno)', false]);
  assert.deepEqual([pz[3].label, pz[3].enabled], ['Agrupar la suelta… (8/8)', false]);
  assert.equal(build('group', 'g1', full, '').find((x) => x.key === 'menu.newGroup.full').enabled, false);
  assert.equal(pick(build('island', null, full, ''), { action: 'newGroup' }), null);
  // 7: allowed
  const seven = D({ groups: eight().slice(0, 7) });
  assert.equal(build('island', null, seven, '')[0].enabled, undefined);
});

test('plaza menu (the well\'s right-click): a new terminal, and its loose ones into a new group', () => {
  const d = D({ terminals: [{ id: 'a', group: null, order: 0, cwd: 'C:/a' }, { id: 'b', group: 'gone', order: 1, cwd: 'C:/b' }, { id: 'c', group: 'g1', order: 0, cwd: 'C:/c' }] });
  const m = build('plaza', null, d, '');
  assert.deepEqual(labels(m), ['Plaza · 2 sin grupo', 'Nueva terminal…', 'Nuevo grupo', 'Agrupar las 2 sueltas…', 'Dormir las sueltas', 'Silenciar las sueltas']);
  assert.deepEqual(pick(m, { action: 'groupLoose' }), { action: 'groupLoose', value: undefined });
  assert.equal(m[4].enabled, false); // nothing alive to put to sleep
  assert.equal(build('plaza', null, d, '', null, { alive: (id) => id === 'b' })[4].enabled, true); // a loose one alive
  assert.equal(build('plaza', null, d, '', null, { alive: (id) => id === 'c' })[4].enabled, false); // a grouped one isn't the plaza's
  const none = build('plaza', null, D(), '');
  assert.equal(none[3].enabled, false); // nothing loose to group
  assert.deepEqual(pick(none, { action: 'newGroup' }), { action: 'newGroup', value: undefined }); // an empty group, from the plaza too
});

test('island menu shows the other sound state; no "Aldea arriba/abajo" (the taskbar side decides, overlay spec §11)', () => {
  assert.deepEqual(labels(build('island', null, D(), '')), ['Nuevo grupo', 'Reabrir la última cerrada', '-', 'Tamaño', 'Ajustar tamaño', 'Mover a', 'Volver al lugar por defecto',
    'Mostrar la aldea', '-', 'Silenciar', 'Opciones…', '-', 'Ocultar', 'Salir']);
  assert.deepEqual(build('island', null, D(), '').filter((x) => x.action).map((x) => x.action), ['newGroup', 'reopen', 'frame', 'resetPlace', 'town', 'mute', 'settings', 'hide', 'quit']);
  // no town (spec 2026-12-07 phase 2): nothing to size, place or hide; its check, off, brings it back
  const off = build('island', null, D({ ui: { ...D().ui, town: false } }), '');
  assert.deepEqual(labels(off), ['Nuevo grupo', 'Reabrir la última cerrada', '-', 'Mostrar la aldea', '-', 'Silenciar', 'Opciones…', '-', 'Salir']);
  assert.equal(off.find((x) => x.action === 'town').checked, false);
  assert.equal(build('island', null, D(), '').find((x) => x.key === 'menu.mini'), undefined); // no isla mini any more
  assert.notEqual(build('island', null, D(), '').find((x) => x.key === 'menu.frame').enabled, false); // always enabled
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
  assert.equal(pick(m, { action: 'groupHead' }), null); // the head: disabled, no action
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

test('stream l (f2) + groups: a hall "Nueva claude en" opens in the active terminal folder (a shell: its real one) when it is in that group', () => {
  const d = D({ ui: { muted: false, projects: {}, active: 't1' } });
  const at = (...a) => build(...a).find((x) => x.action === 'newClaude')?.value;
  assert.equal(at('group', 'g1', d, 'C:/Users/me'), 'C:/work/x'); // stored
  assert.equal(at('group', 'g1', d, 'C:/Users/me', null, { cwd: (id) => (id === 't1' ? 'C:/work/x/sub' : null) }), 'C:/work/x/sub');
  assert.equal(at('group', 'g1', d, 'C:/Users/me', null, { cwd: () => null }), 'C:/work/x'); // never said: stored
  assert.equal(at('group', 'g1', D(), 'C:/Users/me', null, { cwd: () => 'C:/elsewhere' }), 'C:/work/y'); // active is elsewhere: the group's last
  assert.equal(at('group', 'g2', d, 'C:/Users/me', null, { cwd: () => 'C:/elsewhere' }), undefined); // an empty group: no folder to repeat
});

// b1: each item shows its shortcut (the one table's accelerator), shown only: keys.js owns the keys
test('accelerators: the items with a key show it, never registered', () => {
  const acc = (items) => Object.fromEntries(items.filter((i) => i.accelerator).map((i) => [i.action, [i.accelerator, i.registerAccelerator]]));
  assert.deepEqual(acc(build('island', null, D(), '')), { reopen: ['Ctrl+Shift+T', false], town: ['Ctrl+Shift+H', false], mute: ['Ctrl+Shift+M', false], settings: ['Ctrl+Shift+,', false] });
  assert.deepEqual(acc(build('terminal', 't1', D(), '')), { card: ['Ctrl+Shift+R', false], side: ['Ctrl+Shift+D', false], close: ['Ctrl+Shift+W', false], reopen: ['Ctrl+Shift+T', false] });
  // the reply card's entry: on for a claude, its pick is the card action
  const c = build('terminal', 't1', D({ terminals: [{ id: 't1', group: 'g1', order: 0, cwd: 'C:/x', kind: 'claude' }] }), '');
  assert.deepEqual(pick(c, { action: 'card' }), { action: 'card', value: undefined });
  assert.deepEqual(acc(build('plaza', null, D(), '')), { newPick: ['Ctrl+Shift+O', false] });
  assert.deepEqual(acc(build('group', 'g1', D(), '')), {});
});

test('stream s: "Silenciar el grupo" (a hall) and "Silenciar las sueltas" (the plaza) toggle ui.mutedGroups', () => {
  const d = D();
  assert.deepEqual(pick(build('group', 'g1', d, ''), { action: 'muteGroup' }), { action: 'muteGroup', value: 'g1' });
  assert.deepEqual(pick(build('plaza', null, d, ''), { action: 'muteGroup' }), { action: 'muteGroup', value: 'plaza' });
  const m = D({ ui: { ...d.ui, mutedGroups: ['g1', 'plaza'] } });
  assert.ok(labels(build('group', 'g1', m, '')).includes('Activar el sonido del grupo'));
  assert.ok(labels(build('group', 'g2', m, '')).includes('Silenciar el grupo'));
  assert.equal(labels(build('plaza', null, m, '')).at(-1), 'Activar el sonido de las sueltas');
});

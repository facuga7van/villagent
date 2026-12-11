import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayMenu, tooltip, createTray } from '../src/main/tray.js';
import { setLang, has, t } from '../src/shared/i18n.js';

test('trayMenu: show or hide by state, the other sound state, Opciones, feedback, data folder, quit', () => {
  setLang('es');
  const labels = (s) => trayMenu(s).map((i) => i.label ?? '-');
  assert.deepEqual(labels({ hidden: false, muted: false }), ['Ocultar', 'Mostrar la aldea', 'Silenciar', 'Opciones…', 'Enviar comentarios…', 'Modo ventana (sin transparencia)', 'Abrir carpeta de datos', '-', 'Salir']);
  assert.deepEqual(labels({ hidden: true, muted: true }).slice(0, 3), ['Mostrar', 'Mostrar la aldea', 'Activar sonido']);
  assert.deepEqual(trayMenu({ hidden: true, muted: false }).filter((i) => i.action).map((i) => i.action), ['toggle', 'town', 'mute', 'settings', 'feedback', 'windowMode', 'data', 'quit']);
  // no town (spec 2026-12-07 phase 2): no island to show or hide; the check, off, brings it back
  const off = trayMenu({ hidden: false, muted: false, town: false });
  assert.deepEqual(off.filter((i) => i.action).map((i) => i.action).slice(0, 2), ['town', 'mute']);
  assert.equal(off.find((i) => i.action === 'town').checked, false);
});

// Task 33a: the transparency fallback is reachable where a gray or black island can't be clicked: the tray
test('trayMenu: window mode is a checkbox that follows the setting', () => {
  setLang('es');
  const wm = (windowMode) => trayMenu({ hidden: false, muted: false, windowMode }).find((i) => i.action === 'windowMode');
  assert.deepEqual([wm(false).type, wm(false).checked, wm(true).checked], ['checkbox', false, true]);
});

// the updater's states the tray shows (Task 35 on Task 28b's tray)
const UPDATES = [{ status: 'available', version: '0.2.0', percent: 0 }, { status: 'downloading', version: '0.2.0', percent: 42 }, { status: 'downloaded', version: '0.2.0', percent: 100 }];

test('trayMenu: an update goes first: download while available, progress while downloading, restart once downloaded', () => {
  setLang('es');
  const top = (update) => trayMenu({ hidden: false, muted: false, update }).slice(0, 2);
  const [a, b, c] = UPDATES.map(top);
  assert.deepEqual(a[0], { key: 'tray.update', label: 'Actualizar a v0.2.0', action: 'download', args: ['0.2.0'] });
  assert.deepEqual(b[0], { key: 'tray.updating', label: 'Descargando v0.2.0… 42 %', action: undefined, args: ['0.2.0', 42], enabled: false });
  assert.deepEqual(c[0], { key: 'tray.restart', label: 'Reiniciar para actualizar a v0.2.0', action: 'install', args: ['0.2.0'] });
  for (const m of [a, b, c]) assert.equal(m[1].type, 'separator');
  // nothing pending (idle, or no updater at all): the menu as before
  for (const u of [null, undefined, { status: 'idle', version: null, percent: 0 }]) assert.deepEqual(trayMenu({ hidden: false, muted: false, update: u }), trayMenu({ hidden: false, muted: false }));
});

test('every tray label is an i18n key in both languages (the tray half of the coverage test)', () => {
  for (const lang of ['es', 'en']) {
    setLang(lang);
    for (const s of [{ hidden: false, muted: false }, { hidden: true, muted: true, windowMode: true }, ...UPDATES.map((update) => ({ hidden: false, muted: false, update }))]) {
      for (const it of trayMenu(s)) {
        if (it.type === 'separator') continue;
        assert.ok(it.key && has(it.key, 'es') && has(it.key, 'en'), it.key);
        assert.equal(it.label, t(it.key, ...(it.args ?? [])));
      }
    }
    for (const k of ['tray.wait', 'tray.done']) assert.ok(has(k, 'es') && has(k, 'en'));
  }
  setLang('es');
});

test('tooltip: Villagent, with how many wait on you (the face\'s number) and how many are done', () => {
  setLang('es');
  assert.equal(tooltip(0), 'Villagent');
  assert.equal(tooltip(1), 'Villagent · 1 te espera');
  assert.equal(tooltip(3), 'Villagent · 3 te esperan');
  assert.equal(tooltip(0, null, 1), 'Villagent · 1 terminó');
  assert.equal(tooltip(2, null, 3), 'Villagent · 2 te esperan · 3 terminaron');
});

test('tooltip: an update shows whatever the count (it never hides behind the pending "!")', () => {
  setLang('es');
  const [a, b, c] = UPDATES;
  assert.equal(tooltip(0, a), 'Villagent · v0.2.0 disponible');
  assert.equal(tooltip(2, a), 'Villagent · 2 te esperan · v0.2.0 disponible');
  assert.equal(tooltip(1, b), 'Villagent · 1 te espera · descargando v0.2.0');
  assert.equal(tooltip(3, c), 'Villagent · 3 te esperan · v0.2.0 lista: reiniciar para instalar');
  assert.equal(tooltip(2, { status: 'idle', version: null }), 'Villagent · 2 te esperan');
  setLang('en');
  assert.equal(tooltip(2, c), 'Villagent · 2 waiting · v0.2.0 ready: restart to install');
  setLang('es');
});

test('createTray in AUTO: no Tray, the last face, tooltip and menu kept for the driver', async () => {
  setLang('es');
  const tr = createTray({ auto: true, log: () => {} });
  await tr.update({ face: 'count', n: 2, images: {}, hidden: false, muted: false });
  assert.deepEqual({ face: tr.last.face, tooltip: tr.last.tooltip }, { face: 'count', tooltip: 'Villagent · 2 te esperan' });
  assert.equal(tr.last.menu[0].label, 'Ocultar');
  assert.equal(tr.balloon('a', 'b'), false); // no tray, no balloon
});

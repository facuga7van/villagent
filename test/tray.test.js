import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayMenu, tooltip, createTray } from '../src/main/tray.js';
import { setLang, has, t } from '../src/shared/i18n.js';

test('trayMenu: show or hide by state, the other sound state, Opciones, data folder, quit', () => {
  setLang('es');
  const labels = (s) => trayMenu(s).map((i) => i.label ?? '-');
  assert.deepEqual(labels({ hidden: false, muted: false }), ['Ocultar', 'Silenciar', 'Opciones…', 'Abrir carpeta de datos', '-', 'Salir']);
  assert.deepEqual(labels({ hidden: true, muted: true }).slice(0, 2), ['Mostrar', 'Activar sonido']);
  assert.deepEqual(trayMenu({ hidden: true, muted: false }).filter((i) => i.action).map((i) => i.action), ['toggle', 'mute', 'settings', 'data', 'quit']);
});

test('every tray label is an i18n key in both languages (the tray half of the coverage test)', () => {
  for (const lang of ['es', 'en']) {
    setLang(lang);
    for (const s of [{ hidden: false, muted: false }, { hidden: true, muted: true }]) {
      for (const it of trayMenu(s)) {
        if (it.type === 'separator') continue;
        assert.ok(it.key && has(it.key, 'es') && has(it.key, 'en'), it.key);
        assert.equal(it.label, t(it.key));
      }
    }
    assert.ok(has('tray.tip', 'es') && has('tray.tip', 'en'));
  }
  setLang('es');
});

test('tooltip: Villagent, with the pending count when there is one', () => {
  setLang('es');
  assert.equal(tooltip(0), 'Villagent');
  assert.equal(tooltip(1), 'Villagent · 1 pendiente');
  assert.equal(tooltip(3), 'Villagent · 3 pendientes');
});

test('createTray in AUTO: no Tray, the last face, tooltip and menu kept for the driver', async () => {
  setLang('es');
  const tr = createTray({ auto: true, log: () => {} });
  await tr.update({ face: 'count', n: 2, images: {}, hidden: false, muted: false });
  assert.deepEqual({ face: tr.last.face, tooltip: tr.last.tooltip }, { face: 'count', tooltip: 'Villagent · 2 pendientes' });
  assert.equal(tr.last.menu[0].label, 'Ocultar');
  assert.equal(tr.balloon('a', 'b'), false); // no tray, no balloon
});

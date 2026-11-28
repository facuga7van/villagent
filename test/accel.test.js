import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accelOf, validAccel } from '../src/shared/accel.js';

const ev = (code, mods = '') => ({ code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m') });

test('accelOf: a pressed combination as an Electron accelerator, modifiers in a fixed order, by key position', () => {
  assert.deepEqual(accelOf(ev('Space', 'cs')), { accel: 'Ctrl+Shift+Space' });
  assert.deepEqual(accelOf(ev('KeyK', 'sc')), { accel: 'Ctrl+Shift+K' });
  assert.deepEqual(accelOf(ev('Digit5', 'a')), { accel: 'Alt+5' });
  assert.deepEqual(accelOf(ev('F9', 'm')), { accel: 'Super+F9' });
  assert.deepEqual(accelOf(ev('Comma', 'cs')), { accel: 'Ctrl+Shift+,' });
  assert.deepEqual(accelOf(ev('Equal', 'c')), { accel: 'Ctrl+=' });
  assert.deepEqual(accelOf(ev('ArrowUp', 'as')), { accel: 'Alt+Shift+Up' });
  assert.deepEqual(accelOf(ev('Numpad3', 'c')), { accel: 'Ctrl+num3' });
});

test('accelOf: a modifier alone keeps recording; an unknown key too', () => {
  for (const code of ['ControlLeft', 'ShiftRight', 'AltLeft', 'MetaLeft']) assert.equal(accelOf(ev(code, 'cs')), null);
  assert.equal(accelOf(ev('IntlBackslash', 'c')), null);
});

test('accelOf: Ctrl+Alt is refused (AltGr on many keyboards); a key needs Ctrl, Alt or Win (Shift alone would eat typing)', () => {
  assert.deepEqual(accelOf(ev('KeyQ', 'ca')), { error: 'set.hotkey.altgr' });
  assert.deepEqual(accelOf(ev('KeyQ', 'cas')), { error: 'set.hotkey.altgr' });
  assert.deepEqual(accelOf(ev('KeyQ', 's')), { error: 'set.hotkey.needMod' });
  assert.deepEqual(accelOf(ev('KeyQ')), { error: 'set.hotkey.needMod' });
});

test('validAccel: what main accepts from the renderer (the trust boundary): known modifiers once each, any order', () => {
  for (const a of ['Ctrl+Shift+Space', 'Alt+5', 'Super+F9', 'Ctrl+Shift+,', 'Alt+Shift+Up', 'Ctrl+num3', 'Ctrl+Alt+Shift+Super+K'.replace('Alt+', ''), 'Super+Shift+N', 'Shift+Super+N', 'Shift+Ctrl+K']) assert.ok(validAccel(a), a);
  for (const a of ['', 'K', 'Shift+K', 'Ctrl+Alt+K', 'Alt+Ctrl+K', 'Ctrl+Ctrl+K', 'Ctrl+K+J', 'Ctrl+Bogus', 'Ctrl+k', 42, null, 'Ctrl+' + 'F'.repeat(40)]) assert.equal(validAccel(a), false, String(a));
});

test('accelLabel: the Windows key reads Win', async () => {
  const { accelLabel } = await import('../src/shared/accel.js');
  assert.equal(accelLabel('Super+Shift+N'), 'Win+Shift+N');
  assert.equal(accelLabel('Ctrl+Shift+Space'), 'Ctrl+Shift+Space');
});

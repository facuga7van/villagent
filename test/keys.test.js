import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aldeaKey, fires } from '../src/renderer/keys.js';

const k = (code, mods = '') => aldeaKey({ code, ctrlKey: mods.includes('c'), shiftKey: mods.includes('s'), altKey: mods.includes('a'), metaKey: false });

test('Aldea keys', () => {
  assert.deepEqual(k('Digit3', 'c'), ['go', 3]);
  assert.deepEqual(k('Tab', 'c'), ['cycle', 1]);
  assert.deepEqual(k('Tab', 'cs'), ['cycle', -1]);
  for (const [code, a] of [['KeyA', 'next'], ['KeyN', 'newSame'], ['KeyO', 'newPick'], ['KeyW', 'close'], ['KeyH', 'toggleCollapse'], ['KeyM', 'toggleMute']]) assert.deepEqual(k(code, 'cs'), [a]);
});

test('Task 26c: Ctrl+Shift+E = the active terminal menu, Ctrl+Shift+, = Opciones (Ctrl+E and Ctrl+, still go to the PTY)', () => {
  assert.deepEqual(k('KeyE', 'cs'), ['termMenu']);
  assert.deepEqual(k('Comma', 'cs'), ['settings']);
  assert.equal(k('KeyE', 'c'), null);
  assert.equal(k('Comma', 'c'), null);
});

test('Ctrl+Shift+F = search the scrollback (Ctrl+F still goes to the PTY)', () => {
  assert.deepEqual(k('KeyF', 'cs'), ['search']);
  assert.equal(k('KeyF', 'c'), null);
});

test('everything else goes to the PTY', () => {
  for (const c of ['KeyR', 'KeyW', 'KeyT', 'KeyO', 'KeyB', 'KeyL', 'KeyC', 'KeyV']) assert.equal(k(c, 'c'), null, c);
  assert.equal(k('Tab', 's'), null); // Shift+Tab
  assert.equal(k('Digit1', 'cs'), null);
  assert.equal(k('Digit1', 'ca'), null); // AltGr = Ctrl+Alt
  assert.equal(k('KeyC', 'cs'), null);
  assert.equal(k('Digit1', ''), null);
});

test('Ctrl+Space is newSame (Ctrl+Shift+Space and Ctrl+Alt+Space are not ours)', () => {
  assert.deepEqual(aldeaKey({ ctrlKey: true, code: 'Space' }), ['newSame']);
  assert.equal(aldeaKey({ ctrlKey: true, shiftKey: true, code: 'Space' }), null);
  assert.equal(aldeaKey({ ctrlKey: true, altKey: true, code: 'Space' }), null);
});

test('auto-repeat acts only for navigation', () => {
  const ev = (type, repeat) => ({ type, repeat });
  assert.equal(fires(ev('keydown', false), ['close']), true);
  assert.equal(fires(ev('keydown', true), ['close']), false);
  assert.equal(fires(ev('keydown', true), ['newSame']), false);
  assert.equal(fires(ev('keydown', true), ['cycle', 1]), true);
  assert.equal(fires(ev('keydown', true), ['go', 2]), true);
  assert.equal(fires(ev('keyup', false), ['go', 2]), false);
  assert.equal(fires(ev('keypress', false), ['close']), false);
});

test('stream l: Ctrl+Shift+T reopens the last closed terminal (Ctrl+T still goes to the PTY)', () => {
  assert.deepEqual(k('KeyT', 'cs'), ['reopen']);
  assert.equal(k('KeyT', 'c'), null);
});

// audit power item 11: the font by keys, as Windows Terminal; never the PTY. By character (US = and -, a Spanish keyboard's
// + key), the numpad, and Ctrl+0 back to the default
test('Ctrl+= / Ctrl+- / Ctrl+0: the terminal font', () => {
  const z = (code, key, mods = 'c') => aldeaKey({ code, key, ctrlKey: mods.includes('c'), shiftKey: mods.includes('s'), altKey: mods.includes('a'), metaKey: false });
  assert.deepEqual(z('Equal', '='), ['zoom', 1]);
  assert.deepEqual(z('Equal', '+', 'cs'), ['zoom', 1]); // US Shift+= is +
  assert.deepEqual(z('BracketRight', '+'), ['zoom', 1]); // the Spanish keyboard's + key
  assert.deepEqual(z('Minus', '-'), ['zoom', -1]);
  assert.deepEqual(z('Slash', '-'), ['zoom', -1]); // the Spanish keyboard's - key
  assert.deepEqual(z('Digit0', '0'), ['zoom', 0]);
  assert.deepEqual([z('NumpadAdd', '+'), z('NumpadSubtract', '-'), z('Numpad0', '0')], [['zoom', 1], ['zoom', -1], ['zoom', 0]]);
  assert.deepEqual(z('Digit0', '=', 'cs'), ['zoom', 1]); // Spanish Shift+0 is =
  assert.equal(z('Minus', '-', ''), null); // no Ctrl: typed
  assert.equal(z('Minus', '-', 'ca'), null); // AltGr
  assert.equal(z('Minus', '_', 'cs'), null);
});

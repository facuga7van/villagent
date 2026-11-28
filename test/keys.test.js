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
  for (const c of ['KeyR', 'KeyW', 'KeyT', 'KeyO', 'KeyB', 'KeyL', 'KeyC', 'KeyV', 'Digit0']) assert.equal(k(c, 'c'), null, c);
  assert.equal(k('Tab', 's'), null); // Shift+Tab
  assert.equal(k('Digit1', 'cs'), null);
  assert.equal(k('Digit1', 'ca'), null); // AltGr = Ctrl+Alt
  assert.equal(k('KeyC', 'cs'), null);
  assert.equal(k('Digit1', ''), null);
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHold, HOLD_MS } from '../src/renderer/plates.js';

const key = (type, code, o = {}) => ({ type, code, key: code.startsWith('Control') ? 'Control' : code, ctrlKey: type === 'keydown' ? true : !code.startsWith('Control'), repeat: false, ...o });

test('Task 71: no plates by default; Ctrl down shows them, Ctrl up hides them (both Ctrl keys)', () => {
  for (const side of ['ControlLeft', 'ControlRight']) {
    const h = createHold();
    assert.equal(h.shown(0), false);
    assert.equal(h.key(key('keydown', side), 0), true);
    assert.equal(h.shown(100), true);
    assert.equal(h.key(key('keyup', side, { ctrlKey: false }), 200), true);
    assert.equal(h.shown(200), false);
  }
});

test('Task 71: window blur hides them', () => {
  const h = createHold();
  h.key(key('keydown', 'ControlLeft'), 0);
  assert.equal(h.blur(), true);
  assert.equal(h.shown(10), false);
  assert.equal(h.blur(), false); // nothing changed
});

test('Task 71: they hide after 3 s with no other key; Ctrl auto-repeat is not another key', () => {
  const h = createHold();
  h.key(key('keydown', 'ControlLeft'), 0);
  assert.equal(h.deadline(), HOLD_MS);
  h.key(key('keydown', 'ControlLeft', { repeat: true }), 2000);
  assert.equal(h.shown(HOLD_MS - 1), true);
  assert.equal(h.shown(HOLD_MS), false);
  // another key (Ctrl+3) while held restarts the 3 s, and shows them again after the timeout
  h.key(key('keydown', 'Digit3'), 4000);
  assert.equal(h.shown(4000 + HOLD_MS - 1), true);
  assert.equal(h.shown(4000 + HOLD_MS), false);
});

test('Task 71: a key without Ctrl, or the other key up, changes nothing; Ctrl up after the timeout is still a hide', () => {
  const h = createHold();
  assert.equal(h.key({ type: 'keydown', code: 'KeyA', key: 'a', ctrlKey: false, repeat: false }, 0), false);
  assert.equal(h.shown(0), false);
  h.key(key('keydown', 'ControlRight'), 0);
  h.key({ type: 'keyup', code: 'Digit3', key: '3', ctrlKey: true, repeat: false }, 10);
  assert.equal(h.shown(10), true);
  h.key(key('keyup', 'ControlRight', { ctrlKey: false }), 5000);
  assert.equal(h.shown(5000), false);
  assert.equal(h.deadline(), Infinity);
});

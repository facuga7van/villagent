import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pick, closesOnBlur } from '../src/shared/panel-rule.js';

test('closed: a click on any villager opens the panel on it, focused or not', () => {
  for (const focused of [true, false]) for (const id of ['t1', 't2']) assert.equal(pick({ open: false, active: 't1', id, focused }), 'open');
  assert.equal(pick({ open: false, active: null, id: 't1', focused: false }), 'open');
});

test('open on another terminal: a click switches to it', () => {
  for (const focused of [true, false]) assert.equal(pick({ open: true, active: 't1', id: 't2', focused }), 'switch');
});

test('open on it: closes only when Aldea had the focus at the press, else it takes the focus (never closes what was being read)', () => {
  assert.equal(pick({ open: true, active: 't1', id: 't1', focused: true }), 'close');
  assert.equal(pick({ open: true, active: 't1', id: 't1', focused: false }), 'focus');
});

test('stream l: open on a dead active terminal (no process), a click wakes it (switch = goId) instead of closing', () => {
  for (const focused of [true, false]) assert.equal(pick({ open: true, active: 't1', id: 't1', focused, dead: true }), 'switch');
  assert.equal(pick({ open: false, active: 't1', id: 't1', focused: true, dead: true }), 'open');
});

// stream w (the owner's decision, 2026-11-28): the panel closes on blur on a landscape monitor (over the editor), never on
// a vertical one (the terminal's own) unless 'always'; never mid-rename or mid-grip
test('closesOnBlur: auto closes on landscape only; always and never as said; never while busy', () => {
  const at = (setting, vertical, busy = false) => closesOnBlur({ setting, vertical, busy });
  assert.deepEqual([at('auto', false), at('auto', true)], [true, false]);
  assert.deepEqual([at('always', false), at('always', true)], [true, true]);
  assert.deepEqual([at('never', false), at('never', true)], [false, false]);
  assert.deepEqual([at('always', false, true), at('auto', false, true)], [false, false]);
  assert.equal(at(undefined, false), true, 'no setting yet = auto');
});

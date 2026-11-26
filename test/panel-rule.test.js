import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../src/shared/panel-rule.js';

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

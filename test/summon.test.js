import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summon } from '../src/main/summon.js';

const S = (o) => summon({ hidden: false, panelOpen: false, focused: false, pending: null, last: 't1', ...o });

test('panel closed: opens on the next one that needs you, else on the last active', () => {
  assert.deepEqual(S({ pending: 't3' }), ['open:t3']);
  assert.deepEqual(S({}), ['open:t1']);
});

test('panel open without focus: takes the focus, and jumps to the next one that needs you when there is one', () => {
  assert.deepEqual(S({ panelOpen: true }), ['focus']);
  assert.deepEqual(S({ panelOpen: true, pending: 't3' }), ['open:t3']);
});

test('panel open with focus: closes it (with or without pending)', () => {
  assert.deepEqual(S({ panelOpen: true, focused: true }), ['close']);
  assert.deepEqual(S({ panelOpen: true, focused: true, pending: 't3' }), ['close']);
});

test('hidden from the tray: shows it, then goes on as above', () => {
  assert.deepEqual(S({ hidden: true }), ['show', 'open:t1']);
  assert.deepEqual(S({ hidden: true, pending: 't3' }), ['show', 'open:t3']);
  assert.deepEqual(S({ hidden: true, panelOpen: true }), ['show', 'focus']);
  assert.deepEqual(S({ hidden: true, panelOpen: true, pending: 't3' }), ['show', 'open:t3']);
});

test('no terminals at all: opens the panel on nothing (the first-run card)', () => {
  assert.deepEqual(S({ last: null }), ['open']);
  assert.deepEqual(S({ last: null, hidden: true }), ['show', 'open']);
  assert.deepEqual(S({ last: null, panelOpen: true }), ['focus']);
});

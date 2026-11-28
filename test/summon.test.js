import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summon } from '../src/main/summon.js';

// r1 (decided): back where you were. attn = the oldest attn other than the panel's active one (main's oldestAttn); only it
// may win over `last`, and only with prefer 'attn' (Opciones, the default)
const S = (o) => summon({ hidden: false, panelOpen: false, focused: false, attn: null, last: 't1', prefer: 'attn', ...o });

test('panel closed: back to the last active one; an attn wins over it (prefer attn, the default)', () => {
  assert.deepEqual(S({}), ['open:t1']);
  assert.deepEqual(S({ attn: 't3' }), ['open:t3']);
  assert.deepEqual(S({ attn: 't3', prefer: 'last' }), ['open:t1']); // "volver a la última": never
});

test('panel open without focus: takes the focus, or goes to a waiting attn', () => {
  assert.deepEqual(S({ panelOpen: true }), ['focus']);
  assert.deepEqual(S({ panelOpen: true, attn: 't3' }), ['open:t3']);
  assert.deepEqual(S({ panelOpen: true, attn: 't3', prefer: 'last' }), ['focus']);
});

test('panel open with focus: another attn pending = go there instead of closing; else close', () => {
  assert.deepEqual(S({ panelOpen: true, focused: true }), ['close']);
  assert.deepEqual(S({ panelOpen: true, focused: true, attn: 't3' }), ['open:t3']);
  assert.deepEqual(S({ panelOpen: true, focused: true, attn: 't3', prefer: 'last' }), ['close']);
});

test('hidden from the tray: shows it, then goes on as above', () => {
  assert.deepEqual(S({ hidden: true }), ['show', 'open:t1']);
  assert.deepEqual(S({ hidden: true, attn: 't3' }), ['show', 'open:t3']);
  assert.deepEqual(S({ hidden: true, panelOpen: true }), ['show', 'focus']);
  assert.deepEqual(S({ hidden: true, panelOpen: true, attn: 't3' }), ['show', 'open:t3']);
});

test('no terminals at all: opens the panel on nothing (the first-run card)', () => {
  assert.deepEqual(S({ last: null }), ['open']);
  assert.deepEqual(S({ last: null, hidden: true }), ['show', 'open']);
  assert.deepEqual(S({ last: null, panelOpen: true }), ['focus']);
});

test('the new-terminal hotkey (groups design 4.1): a claude beside the last active one; never toggles; picker or welcome without one; 600 ms guard', async () => {
  const { newSteps } = await import('../src/main/summon.js');
  const N = (o) => newSteps({ hidden: false, active: 't1', count: 3, now: 10000, ...o });
  assert.deepEqual(N({}), ['new:t1']); // visible, the panel open and focused or not: the same, never 'close'
  assert.deepEqual(N({ hidden: true }), ['show', 'new:t1']);
  assert.deepEqual(N({ active: null }), ['pick']); // the active one closed: never a guess
  assert.deepEqual(N({ active: null, count: 0, hidden: true }), ['show', 'welcome']);
  assert.deepEqual(N({ last: 9500 }), []); // held: one terminal, not one per repeat
  assert.deepEqual(N({ last: 9400 }), ['new:t1']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIPS, createTips } from '../src/shared/tips.js';

test('Task 34: the four tip ids', () => {
  assert.deepEqual(TIPS, ['first-terminal', 'first-attn', 'first-hide', 'first-drag']);
});

test('Task 34: a tip shows once: wanted unseen -> shown and seen; seen -> never again', () => {
  const t = createTips();
  assert.deepEqual(t.want('first-terminal', []), { show: 'first-terminal', seen: ['first-terminal'] });
  assert.equal(t.current(), 'first-terminal');
  assert.equal(t.done(['first-terminal']).show, null);
  assert.equal(t.current(), null);
  assert.equal(t.want('first-terminal', ['first-terminal']), null);
  assert.equal(t.want('nope', []), null); // unknown ids never show
});

test('Task 34: one plate at a time; the others wait their turn, and a queued one seen meanwhile is skipped', () => {
  const t = createTips();
  t.want('first-terminal', []);
  assert.equal(t.want('first-attn', ['first-terminal']), null); // queued
  assert.equal(t.want('first-attn', ['first-terminal']), null); // queued once
  assert.equal(t.want('first-drag', ['first-terminal']), null);
  assert.deepEqual(t.done(['first-terminal']), { show: 'first-attn', seen: ['first-terminal', 'first-attn'] });
  // first-drag got seen elsewhere while waiting (another window, a patch): skipped
  assert.deepEqual(t.done(['first-terminal', 'first-attn', 'first-drag']), { show: null, seen: ['first-terminal', 'first-attn', 'first-drag'] });
  assert.equal(t.current(), null);
});

test('Task 34: "Volver a mostrarlos" (seen emptied) lets every tip show again', () => {
  const t = createTips();
  t.want('first-attn', []); t.done(['first-attn']);
  assert.equal(t.want('first-attn', ['first-attn']), null);
  assert.deepEqual(t.want('first-attn', []), { show: 'first-attn', seen: ['first-attn'] });
});

test('Task 34: while it can\'t show (hidden island), a wanted tip waits; flush shows it', () => {
  const t = createTips();
  assert.equal(t.want('first-attn', [], false), null);
  assert.equal(t.current(), null);
  assert.deepEqual(t.flush([]), { show: 'first-attn', seen: ['first-attn'] });
  assert.equal(t.flush(['first-attn']).show, null); // one at a time: already showing
});

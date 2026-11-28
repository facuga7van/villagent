import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIPS, createTips } from '../src/shared/tips.js';

test('Task 34: the four tip ids', () => {
  assert.deepEqual(TIPS, ['first-terminal', 'first-attn', 'first-hide', 'first-drag']);
});

test('Task 34 + b3: a tip shows once: wanted unseen -> shown (not seen yet); done seen -> in the list, never again', () => {
  const t = createTips();
  assert.deepEqual(t.want('first-terminal', []), { show: 'first-terminal', seen: [] });
  assert.equal(t.current(), 'first-terminal');
  assert.deepEqual(t.done([], true), { show: null, seen: ['first-terminal'] });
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
  assert.deepEqual(t.done(['first-terminal'], true), { show: 'first-attn', seen: ['first-terminal'] });
  // first-drag got seen elsewhere while waiting (another window, a patch): skipped
  assert.deepEqual(t.done(['first-terminal', 'first-drag'], true), { show: null, seen: ['first-terminal', 'first-drag', 'first-attn'] });
  assert.equal(t.current(), null);
});

test('Task 34: "Volver a mostrarlos" (seen emptied) lets every tip show again', () => {
  const t = createTips();
  t.want('first-attn', []); t.done([], true);
  assert.equal(t.want('first-attn', ['first-attn']), null);
  assert.deepEqual(t.want('first-attn', []), { show: 'first-attn', seen: [] });
});

test('Task 34: while it can\'t show (hidden island), a wanted tip waits; flush shows it', () => {
  const t = createTips();
  assert.equal(t.want('first-attn', [], false), null);
  assert.equal(t.current(), null);
  assert.deepEqual(t.flush([]), { show: 'first-attn', seen: [] });
  assert.equal(t.flush([]).show, null); // one at a time: already showing
});

// b3: a plate that went without anyone seeing it (the tips turned off) stays unseen: it can show again
test('b3: done unseen keeps the list; the tip can be wanted again', () => {
  const t = createTips();
  t.want('first-drag', []);
  assert.deepEqual(t.done([], false), { show: null, seen: [] });
  assert.deepEqual(t.want('first-drag', []), { show: 'first-drag', seen: [] });
});

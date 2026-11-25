import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideSound, pendingCount } from '../src/shared/signals.js';

const mem = () => ({ byTerm: {}, lastAny: 0 });
const o = (extra = {}) => ({ id: 't1', now: 10000, isActive: false, windowFocused: true, muted: false, ...extra });

test('bell on entering attn, soft on entering listo', () => {
  assert.equal(decideSound('working', 'attn', o(), mem()), 'bell');
  assert.equal(decideSound('working', 'listo', o(), mem()), 'soft');
});
test('null when it does not ENTER attn or listo', () => {
  assert.equal(decideSound('idle', 'working', o(), mem()), null);
  assert.equal(decideSound('attn', 'attn', o(), mem()), null); // a tool change inside attn
  assert.equal(decideSound('listo', 'listo', o(), mem()), null);
  assert.equal(decideSound('attn', 'idle', o(), mem()), null);
});
test('null when muted', () => {
  assert.equal(decideSound('working', 'attn', o({ muted: true }), mem()), null);
});
test('null only when active AND the window is focused', () => {
  assert.equal(decideSound('working', 'attn', o({ isActive: true, windowFocused: true }), mem()), null);
  assert.equal(decideSound('working', 'attn', o({ isActive: true, windowFocused: false }), mem()), 'bell');
  assert.equal(decideSound('working', 'listo', o({ isActive: false, windowFocused: true }), mem()), 'soft');
});
test('3 s debounce per terminal', () => {
  const m = mem();
  assert.equal(decideSound('working', 'attn', o({ now: 10000 }), m), 'bell');
  assert.equal(decideSound('working', 'attn', o({ now: 12999 }), m), null);
  assert.equal(decideSound('working', 'attn', o({ now: 13000 }), m), 'bell');
});
test('at most one sound per second overall: three finishing together = one sound', () => {
  const m = mem();
  assert.equal(decideSound('working', 'listo', o({ id: 'a', now: 10000 }), m), 'soft');
  assert.equal(decideSound('working', 'listo', o({ id: 'b', now: 10200 }), m), null);
  assert.equal(decideSound('working', 'listo', o({ id: 'c', now: 10999 }), m), null);
  assert.equal(decideSound('working', 'listo', o({ id: 'c', now: 11000 }), m), 'soft');
});
test('a bell right after a soft skips the 1 s limit (attn matters more); bell after bell does not', () => {
  const m = mem();
  assert.equal(decideSound('working', 'listo', o({ id: 'a', now: 10000 }), m), 'soft');
  assert.equal(decideSound('working', 'attn', o({ id: 'b', now: 10200 }), m), 'bell');
  assert.equal(decideSound('working', 'attn', o({ id: 'c', now: 10500 }), m), null);
  assert.equal(decideSound('working', 'attn', o({ id: 'a', now: 12000 }), m), null); // a's 3 s debounce still holds
});
test('a silenced decision does not arm the debounce', () => {
  const m = mem();
  assert.equal(decideSound('working', 'attn', o({ muted: true }), m), null);
  assert.deepEqual(m, mem());
  assert.equal(decideSound('working', 'attn', o({ now: 10001 }), m), 'bell');
});
test('pendingCount = attn + listo', () => {
  const s = (state) => ({ state });
  assert.equal(pendingCount({ a: s('attn'), b: s('listo'), c: s('working'), d: s('idle'), e: s('error'), f: s('dormido') }), 2);
  assert.equal(pendingCount({}), 0);
  assert.equal(pendingCount([s('attn'), s('attn')]), 2);
});

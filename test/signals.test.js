import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideSound, pendingCount, groupMuted, toastText, PLAZA } from '../src/shared/signals.js';
import { setLang } from '../src/shared/i18n.js';

const mem = () => ({ lastAny: 0 });
// listo: ui.soundOn === 'both' (the default is 'attn': only a terminal waiting on you sounds)
const o = (extra = {}) => ({ id: 't1', now: 10000, isActive: false, windowFocused: true, muted: false, listo: true, ...extra });

test('bell on entering attn, soft on entering listo', () => {
  assert.equal(decideSound('working', 'attn', o(), mem()), 'bell');
  assert.equal(decideSound('working', 'listo', o(), mem()), 'soft');
});
test('"Sonar por: solo cuando espera" (the default): listo never sounds, attn does', () => {
  assert.equal(decideSound('working', 'listo', o({ listo: false }), mem()), null);
  assert.equal(decideSound('working', 'listo', { now: 10000 }, mem()), null); // the default
  assert.equal(decideSound('working', 'attn', o({ listo: false }), mem()), 'bell');
  const m = mem(); // a silenced listo arms nothing: the attn right after it still sounds
  decideSound('working', 'listo', o({ listo: false }), m);
  assert.equal(decideSound('working', 'attn', o({ id: 't2', now: 10100, listo: false }), m), 'bell');
});
test('null when it does not ENTER attn or listo', () => {
  assert.equal(decideSound('idle', 'working', o(), mem()), null);
  assert.equal(decideSound('attn', 'attn', o(), mem()), null); // a tool change inside attn
  assert.equal(decideSound('listo', 'listo', o(), mem()), null);
  assert.equal(decideSound('attn', 'idle', o(), mem()), null);
});
test('null when muted (all, or its group)', () => {
  assert.equal(decideSound('working', 'attn', o({ muted: true }), mem()), null);
});
test('null only when active AND the window is focused', () => {
  assert.equal(decideSound('working', 'attn', o({ isActive: true, windowFocused: true }), mem()), null);
  assert.equal(decideSound('working', 'attn', o({ isActive: true, windowFocused: false }), mem()), 'bell');
  assert.equal(decideSound('working', 'listo', o({ isActive: false, windowFocused: true }), mem()), 'soft');
});
test('a burst inside a 3 s window plays one sound, whatever terminals it comes from', () => {
  const m = mem();
  assert.equal(decideSound('working', 'attn', o({ id: 'a', now: 10000 }), m), 'bell');
  assert.equal(decideSound('working', 'attn', o({ id: 'b', now: 10200 }), m), null);
  assert.equal(decideSound('working', 'attn', o({ id: 'c', now: 12999 }), m), null);
  assert.equal(decideSound('working', 'attn', o({ id: 'a', now: 13000 }), m), 'bell');
  const n = mem(); // three finishing together = one sound
  assert.deepEqual(['a', 'b', 'c'].map((id, i) => decideSound('working', 'listo', o({ id, now: 10000 + 100 * i }), n)), ['soft', null, null]);
});
test('a bell right after a soft skips the window once (attn matters more); bell after bell does not', () => {
  const m = mem();
  assert.equal(decideSound('working', 'listo', o({ id: 'a', now: 10000 }), m), 'soft');
  assert.equal(decideSound('working', 'attn', o({ id: 'b', now: 10200 }), m), 'bell');
  assert.equal(decideSound('working', 'attn', o({ id: 'c', now: 10500 }), m), null);
  assert.equal(decideSound('working', 'listo', o({ id: 'd', now: 11000 }), m), null);
});
test('a silenced decision does not arm the window', () => {
  const m = mem();
  assert.equal(decideSound('working', 'attn', o({ muted: true }), m), null);
  assert.deepEqual(m, mem());
  assert.equal(decideSound('working', 'attn', o({ now: 10001 }), m), 'bell');
});
test('groupMuted: "Silenciar el grupo" by group id, the loose ones (and a gone group) as the plaza', () => {
  const groups = [{ id: 'g1' }, { id: 'g2' }], ui = { mutedGroups: ['g1', PLAZA] };
  assert.equal(groupMuted(ui, groups, { group: 'g1' }), true);
  assert.equal(groupMuted(ui, groups, { group: 'g2' }), false);
  assert.equal(groupMuted(ui, groups, { group: null }), true);
  assert.equal(groupMuted(ui, groups, { group: 'gone' }), true);
  assert.equal(groupMuted({}, groups, { group: 'g1' }), false);
  assert.equal(groupMuted(ui, groups, null), false);
});
test('toastText: one waiting terminal by name; several in ONE toast, "3 esperan: api, web, infra"', () => {
  setLang('es');
  assert.deepEqual(toastText(['api']), { title: 'api', body: 'Claude espera una respuesta' });
  assert.deepEqual(toastText(['api', 'web', 'infra']), { title: '3 esperan', body: 'api, web, infra' });
  assert.deepEqual(toastText(['a', 'b', 'c', 'd', 'e']), { title: '5 esperan', body: 'a, b, c +2' });
  setLang('en');
  assert.deepEqual(toastText(['api', 'web']), { title: '2 waiting', body: 'api, web' });
  setLang('es');
});
test('pendingCount = attn + listo', () => {
  const s = (state) => ({ state });
  assert.equal(pendingCount({ a: s('attn'), b: s('listo'), c: s('working'), d: s('idle'), e: s('error'), f: s('dormido') }), 2);
  assert.equal(pendingCount({}), 0);
  assert.equal(pendingCount([s('attn'), s('attn')]), 2);
});

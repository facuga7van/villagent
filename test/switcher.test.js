import { test } from 'node:test';
import assert from 'node:assert/strict';
import { switchRows } from '../src/shared/switcher.js';

// a1: the quick switcher's rows, pure. items in Aldea order: { id, label, cwd, group (its name, null = sin grupo), word
// (the state word), state }
const I = [
  { id: 'a', label: 'api', cwd: 'D:\code\api', group: 'Backend', word: 'libre', state: 'idle' },
  { id: 'b', label: 'web', cwd: 'D:\code\web', group: 'Frontend', word: 'listo', state: 'listo', wait: 1 },
  { id: 'c', label: 'docs', cwd: 'D:\code\docs', group: 'Frontend', word: 'te necesita', state: 'attn', wait: 0 },
  { id: 'd', label: 'horno', cwd: 'D:\code\horno-api', group: null, word: 'dormido', state: 'dormido' },
  { id: 'e', label: 'notas', cwd: 'D:\notas', group: 'Backend', word: 'trabajando', state: 'working' },
];
const ids = (rows) => rows.map((r) => r.id);

test('no query: the attention queue on top (wait: its place), then Aldea order; the active one last', () => {
  assert.deepEqual(ids(switchRows(I, '', 'a')), ['c', 'b', 'd', 'e', 'a']);
  assert.deepEqual(ids(switchRows(I, '  ', null)), ['c', 'b', 'a', 'd', 'e']);
  assert.deepEqual(ids(switchRows(I.map((x) => (x.id === 'b' ? { ...x, wait: 0 } : x.id === 'c' ? { ...x, wait: 1 } : x)), '', null)), ['b', 'c', 'a', 'd', 'e']);
});

test('the label scores like the picker (prefix > substring > subsequence > folder); hits underline the label', () => {
  const r = switchRows(I, 'api', null);
  assert.deepEqual(ids(r), ['a', 'd']); // a: label prefix; d: only its folder says api
  assert.deepEqual(r[0].hits, [0, 1, 2]);
  assert.deepEqual(r[1].hits, []);
  assert.deepEqual(ids(switchRows(I, 'nts', null)), ['e']); // n-o-t-a-s subsequence
});

test('a group or a state word matches too, under a label match', () => {
  assert.deepEqual(ids(switchRows(I, 'front', null)), ['c', 'b']); // both Frontend: the waiting order inside
  assert.deepEqual(ids(switchRows(I, 'dorm', null)), ['d']);
  assert.deepEqual(ids(switchRows(I, 'necesita', null)), ['c']);
  // "do": docs by its label (prefix) before horno and notas by their state words (dormido, trabajando)
  assert.deepEqual(ids(switchRows(I, 'do', null)), ['c', 'd', 'e']);
});

test('nothing matches: no rows; case does not matter', () => {
  assert.deepEqual(switchRows(I, 'zzz', null), []);
  assert.deepEqual(ids(switchRows(I, 'WEB', null)), ['b']);
});

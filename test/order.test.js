import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordered, numberOf, label, nextNeedsYou, cycle } from '../src/shared/order.js';

const groups = [{ id: 'g2', order: 1 }, { id: 'g1', order: 0 }];
const terms = [
  { id: 'a', group: 'g2', order: 0, cwd: 'D:\\code\\westock' },
  { id: 'b', group: 'g1', order: 1, cwd: 'D:\\code\\primatech\\' },
  { id: 'c', group: 'g1', order: 0, cwd: 'D:/code/primatech' },
  { id: 'd', group: 'gone', order: 0, cwd: 'D:\\x', label: 'manual' },
];
test('ordered by group order then terminal order, orphans last', () => {
  assert.deepEqual(ordered(groups, terms).map((t) => t.id), ['c', 'b', 'a', 'd']);
});
test('numberOf 1-based, null after 9', () => {
  const list = ordered(groups, terms);
  assert.equal(numberOf(list, 'c'), 1); assert.equal(numberOf(list, 'd'), 4);
  const many = Array.from({ length: 11 }, (_, i) => ({ id: 'x' + i }));
  assert.equal(numberOf(many, 'x9'), null);
});
test('label: manual, basename, dedupe suffix', () => {
  const list = ordered(groups, terms);
  assert.equal(label(list[0], list), 'primatech');
  assert.equal(label(list[1], list), 'primatech 2');
  assert.equal(label(list[2], list), 'westock');
  assert.equal(label(list[3], list), 'manual');
});
test('nextNeedsYou: oldest attn first, then oldest listo', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(nextNeedsYou(list, { a: { state: 'listo', since: 1 }, b: { state: 'attn', since: 9 }, c: { state: 'attn', since: 5 } }), 'c');
  assert.equal(nextNeedsYou(list, { a: { state: 'listo', since: 7 }, b: { state: 'idle', since: 0 }, c: { state: 'listo', since: 3 } }), 'c');
  assert.equal(nextNeedsYou(list, { a: { state: 'idle', since: 0 } }), null);
});
test('cycle skips dormido and wraps', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const st = { a: { state: 'idle' }, b: { state: 'dormido' }, c: { state: 'working' } };
  assert.equal(cycle(list, st, 'a', 1), 'c');
  assert.equal(cycle(list, st, 'c', 1), 'a');
  assert.equal(cycle(list, st, 'a', -1), 'c');
  assert.equal(cycle(list, { a: { state: 'idle' }, b: { state: 'dormido' }, c: { state: 'dormido' } }, 'a', 1), null);
  assert.equal(cycle(list, st, null, 1), 'a');
  assert.equal(cycle([{ id: 'a' }], { a: { state: 'idle' } }, null, 1), 'a');
});
test('label: manual label equal to derived name takes the first slot', () => {
  const l = [{ id: 'm', cwd: 'D:\\x', label: 'primatech' }, { id: 'p', cwd: 'D:\\code\\primatech' }];
  assert.equal(label(l[1], l), 'primatech 2');
});
test('label tolerates a missing cwd', () => {
  assert.equal(label({ id: 'z', cwd: null }, [{ id: 'z', cwd: null }]), '');
});

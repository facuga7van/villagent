import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordered, numberOf, label, nextNeedsYou, cycle, goTarget, waiting, oldestAttn, groupTarget, foldSummary } from '../src/shared/order.js';

const groups = [{ id: 'g2', order: 1 }, { id: 'g1', order: 0 }];
const terms = [
  { id: 'a', group: 'g2', order: 0, cwd: 'C:\\work\\colmena' },
  { id: 'b', group: 'g1', order: 1, cwd: 'C:\\work\\demo\\' },
  { id: 'c', group: 'g1', order: 0, cwd: 'C:/work/demo' },
  { id: 'd', group: 'gone', order: 0, cwd: 'D:\\x', label: 'manual' },
];
test('ordered by group order then terminal order, orphans last', () => {
  assert.deepEqual(ordered(groups, terms).map((t) => t.id), ['c', 'b', 'a', 'd']);
});
test('numberOf 1-based up to 8; 9 = the last one (as in browsers), null between', () => {
  const list = ordered(groups, terms);
  assert.equal(numberOf(list, 'c'), 1); assert.equal(numberOf(list, 'd'), 4);
  const many = Array.from({ length: 11 }, (_, i) => ({ id: 'x' + i }));
  assert.equal(numberOf(many, 'x7'), 8);
  assert.equal(numberOf(many, 'x8'), null);
  assert.equal(numberOf(many, 'x9'), null);
  assert.equal(numberOf(many, 'x10'), 9);
  const nine = many.slice(0, 9);
  assert.equal(numberOf(nine, 'x8'), 9);
  assert.equal(numberOf(many, 'nope'), null);
});
test('goTarget: Ctrl+1..8 the n-th, Ctrl+9 the last', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ id: 'x' + i }));
  assert.equal(goTarget(many, 1).id, 'x0');
  assert.equal(goTarget(many, 8).id, 'x7');
  assert.equal(goTarget(many, 9).id, 'x10');
  assert.equal(goTarget(many.slice(0, 3), 9).id, 'x2');
  assert.equal(goTarget(many.slice(0, 3), 5), null);
  assert.equal(goTarget([], 9), null);
});
test('label: manual, basename, dedupe suffix', () => {
  const list = ordered(groups, terms);
  assert.equal(label(list[0], list), 'demo');
  assert.equal(label(list[1], list), 'demo 2');
  assert.equal(label(list[2], list), 'colmena');
  assert.equal(label(list[3], list), 'manual');
});
test('nextNeedsYou (a5): after the active one, cyclic; any attn before any listo; never the active one', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const st = { a: { state: 'attn' }, b: { state: 'listo' }, c: { state: 'idle' }, d: { state: 'attn' } };
  assert.equal(nextNeedsYou(list, st, 'b'), 'd'); // after b: c, d (attn)
  assert.equal(nextNeedsYou(list, st, 'd'), 'a'); // wraps
  assert.equal(nextNeedsYou(list, st, 'a'), 'd'); // a itself is skipped: the other attn
  assert.equal(nextNeedsYou(list, { ...st, d: { state: 'idle' } }, 'a'), 'b'); // no other attn: the listo
  assert.equal(nextNeedsYou(list, { a: { state: 'attn' } }, 'a'), null); // only the active one waits
  assert.equal(nextNeedsYou(list, st, null), 'a'); // none active: from the start
  assert.equal(nextNeedsYou(list, { c: { state: 'idle' } }, 'a'), null);
});
test('waiting: how many others wait (attn or listo), never the active one', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const st = { a: { state: 'attn' }, b: { state: 'listo' }, c: { state: 'idle' }, d: { state: 'attn' } };
  assert.equal(waiting(list, st, 'a'), 2);
  assert.equal(waiting(list, st, 'c'), 3);
  assert.equal(waiting(list, {}, 'a'), 0);
});
test('oldestAttn: the oldest attn (never a listo), skipping one id', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const st = { a: { state: 'listo', since: 1 }, b: { state: 'attn', since: 9 }, c: { state: 'attn', since: 5 } };
  assert.equal(oldestAttn(list, st), 'c');
  assert.equal(oldestAttn(list, st, 'c'), 'b');
  assert.equal(oldestAttn(list, { a: { state: 'listo', since: 1 } }), null);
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
test('cycle with all (a2: Ctrl+Tab): every terminal, the dormant ones too, both ways', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const st = { a: { state: 'idle' }, b: { state: 'dormido' }, c: { state: 'dormido' } };
  assert.equal(cycle(list, st, 'a', 1, true), 'b');
  assert.equal(cycle(list, st, 'a', -1, true), 'c');
  assert.equal(cycle(list, {}, 'c', 1, true), 'a'); // after a restart nobody is awake: it still moves
  assert.equal(cycle(list, {}, null, -1, true), 'c');
  assert.equal(cycle([{ id: 'a' }], {}, 'a', 1, true), null); // alone: nowhere to go
});
test('label: manual label equal to derived name takes the first slot', () => {
  const l = [{ id: 'm', cwd: 'D:\\x', label: 'demo' }, { id: 'p', cwd: 'C:\\work\\demo' }];
  assert.equal(label(l[1], l), 'demo 2');
});
test('label tolerates a missing cwd', () => {
  assert.equal(label({ id: 'z', cwd: null }, [{ id: 'z', cwd: null }]), '');
});

test('groupTarget: the one that asks for you, else the first of the group, else null', () => {
  const l = [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c', group: 'h' }];
  assert.equal(groupTarget(l, { b: { state: 'attn' }, c: { state: 'attn' } }, 'g'), 'b');
  assert.equal(groupTarget(l, { a: { state: 'listo' } }, 'g'), 'a');
  assert.equal(groupTarget(l, {}, 'none'), null);
});

test('foldSummary: one asking for you first, then an error, then one done; asleep only when all are; null when empty', () => {
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(foldSummary(l, { a: { state: 'listo' }, b: { state: 'working' }, c: { state: 'attn' } }), { state: 'attn', id: 'c' });
  assert.deepEqual(foldSummary(l, { a: { state: 'listo' }, b: { state: 'error' } }), { state: 'error', id: 'b' });
  assert.deepEqual(foldSummary(l, { a: { state: 'working' }, c: { state: 'listo' } }), { state: 'listo', id: 'c' });
  assert.deepEqual(foldSummary(l, {}), { state: 'dormido', id: 'a' });
  assert.equal(foldSummary([], {}), null);
});

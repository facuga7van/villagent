import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordered, numberOf, label, nextNeedsYou, cycle, goTarget, firstAttn, groupTarget, foldSummary, queue, needs, blocking } from '../src/shared/order.js';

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
// the attention queue (spec 2026-12-11-attention)
const ql = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }];
test('queue: "!" before an error before a ✓, the longest waiting first inside each; a tie keeps the strip order', () => {
  const st = { a: { state: 'listo', since: 1 }, b: { state: 'attn', since: 9 }, c: { state: 'error', since: 2 }, d: { state: 'attn', since: 5 }, e: { state: 'working', since: 0 } };
  assert.deepEqual(queue(ql, st).map((t) => t.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(queue(ql, { a: { state: 'attn', since: 3 }, b: { state: 'attn', since: 3 } }).map((t) => t.id), ['a', 'b']);
  assert.deepEqual(queue(ql, { c: { state: 'error', since: 1, seen: true }, a: { state: 'idle' } }), []); // a seen error is out
  assert.deepEqual(queue(ql, {}), []);
});
test('needs and blocking: what blocks is a "!" or an unseen error, a ✓ only waits', () => {
  assert.equal(needs({ state: 'attn' }), 0);
  assert.equal(needs({ state: 'error' }), 1);
  assert.equal(needs({ state: 'error', seen: true }), null);
  assert.equal(needs({ state: 'listo' }), 2);
  for (const s of ['working', 'idle', 'dormido']) assert.equal(needs({ state: s }), null);
  assert.equal(needs(undefined), null);
  assert.equal(blocking({ a: { state: 'attn' }, b: { state: 'listo' }, c: { state: 'error' }, d: { state: 'error', seen: true } }), 2);
  assert.equal(blocking([{ state: 'listo' }]), 0);
});
test('nextNeedsYou (Ctrl+Shift+A): the queue\'s next after the active one, its head when the active is out of it, never the active', () => {
  const st = { a: { state: 'listo', since: 1 }, b: { state: 'attn', since: 9 }, c: { state: 'error', since: 2 }, d: { state: 'attn', since: 5 } };
  assert.equal(nextNeedsYou(ql, st, 'e'), 'd'); // the active one waits on nothing: the head
  assert.equal(nextNeedsYou(ql, st, null), 'd');
  assert.equal(nextNeedsYou(ql, st, 'd'), 'b'); // walking it: d, b, c, a, d...
  assert.equal(nextNeedsYou(ql, st, 'b'), 'c');
  assert.equal(nextNeedsYou(ql, st, 'a'), 'd'); // wraps
  assert.equal(nextNeedsYou(ql, { a: { state: 'attn' } }, 'a'), null); // only the active one waits
  assert.equal(nextNeedsYou(ql, { c: { state: 'idle' } }, 'a'), null);
});
test('firstAttn (the summon): the queue\'s first "!" (never a ✓ or an error), skipping one id', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const st = { a: { state: 'listo', since: 1 }, b: { state: 'attn', since: 9 }, c: { state: 'attn', since: 5 } };
  assert.equal(firstAttn(list, st), 'c');
  assert.equal(firstAttn(list, st, 'c'), 'b');
  assert.equal(firstAttn(list, { a: { state: 'listo', since: 1 }, b: { state: 'error', since: 0 } }), null);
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

test('groupTarget: the group\'s head of the queue, else its first, else null', () => {
  const l = [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c', group: 'h' }];
  assert.equal(groupTarget(l, { b: { state: 'attn' }, c: { state: 'attn' } }, 'g'), 'b');
  assert.equal(groupTarget(l, { a: { state: 'listo', since: 1 }, b: { state: 'error', since: 5 } }, 'g'), 'b'); // an error before a ✓
  assert.equal(groupTarget(l, {}, 'g'), 'a');
  assert.equal(groupTarget(l, {}, 'none'), null);
});

test('foldSummary: the group\'s head of the queue, else a seen error, working, idle; asleep only when all are; null when empty', () => {
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(foldSummary(l, { a: { state: 'listo' }, b: { state: 'working' }, c: { state: 'attn' } }), { state: 'attn', id: 'c' });
  assert.deepEqual(foldSummary(l, { a: { state: 'listo' }, b: { state: 'error' } }), { state: 'error', id: 'b' });
  assert.deepEqual(foldSummary(l, { a: { state: 'working' }, c: { state: 'listo' } }), { state: 'listo', id: 'c' });
  assert.deepEqual(foldSummary(l, { a: { state: 'working' }, b: { state: 'error', seen: true } }), { state: 'error', id: 'b' });
  assert.deepEqual(foldSummary(l, {}), { state: 'dormido', id: 'a' });
  assert.equal(foldSummary([], {}), null);
});
test('nextNeedsYou with a walk: a visited ✓ left the queue, the next press goes on to the next one, then around', () => {
  const st = { a: { state: 'attn', since: 1 }, c: { state: 'listo', since: 2 }, d: { state: 'listo', since: 3 } };
  assert.equal(nextNeedsYou(ql, st, 'a'), 'c');
  const walk = queue(ql, st).map((t) => t.id); // ['a', 'c', 'd']
  const st2 = { ...st, c: { state: 'idle' } }; // c visited: read
  assert.equal(nextNeedsYou(ql, st2, 'c'), 'a'); // no walk: back to the head
  assert.equal(nextNeedsYou(ql, st2, 'c', walk), 'd'); // the walk goes on
  const st3 = { ...st2, d: { state: 'idle' } };
  assert.equal(nextNeedsYou(ql, st3, 'd', walk), 'a'); // around to the "!" left for later
  assert.equal(nextNeedsYou(ql, { a: { state: 'attn' } }, 'a', walk), null); // only the active one waits
  assert.equal(nextNeedsYou(ql, { e: { state: 'attn' } }, 'd', walk), 'e'); // nothing of the walk waits: the queue's head
});

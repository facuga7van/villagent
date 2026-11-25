import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextGroup, nextOrder, deleteGroupError, moveTo } from '../src/shared/groups.js';
import { PALETTE, BUILDINGS } from '../src/shared/palette.js';

const G = (id, i, extra = {}) => ({ id, name: `n${id}`, color: PALETTE[i], building: BUILDINGS[i], order: i, ...extra });

test('nextGroup: Grupo N, first unused color and building, last order', () => {
  assert.deepEqual(nextGroup([G('g1', 0)]), { name: 'Grupo 2', color: PALETTE[1], building: BUILDINGS[1], order: 1 });
  // a gap is reused; a taken name is skipped
  const gs = [G('a', 0), G('b', 2, { name: 'Grupo 3', order: 7 })];
  assert.deepEqual(nextGroup(gs), { name: 'Grupo 4', color: PALETTE[1], building: BUILDINGS[1], order: 8 });
  // all 8 taken: cycles
  const all = PALETTE.map((_, i) => G(`g${i}`, i));
  assert.equal(nextGroup(all).color, PALETTE[0]); assert.equal(nextGroup(all).building, BUILDINGS[0]);
  assert.deepEqual(nextGroup([]), { name: 'Grupo 1', color: PALETTE[0], building: BUILDINGS[0], order: 0 });
});

test('deleteGroupError: only an empty group, never the last one', () => {
  const data = { groups: [G('g1', 0), G('g2', 1)], terminals: [{ id: 't1', group: 'g1', order: 0 }] };
  assert.match(deleteGroupError(data, 'g1'), /terminales/);
  assert.equal(deleteGroupError(data, 'g2'), null);
  assert.match(deleteGroupError(data, 'zz'), /no existe/);
  assert.match(deleteGroupError({ groups: [G('g1', 0)], terminals: [] }, 'g1'), /último/);
});

test('moveTo: last in the target, the source stays dense', () => {
  const ts = [
    { id: 'a', group: 'g1', order: 0 }, { id: 'b', group: 'g1', order: 1 }, { id: 'c', group: 'g1', order: 2 },
    { id: 'x', group: 'g2', order: 0 }, { id: 'y', group: 'g2', order: 4 },
  ];
  assert.deepEqual(moveTo(ts, 'a', 'g2'), [{ id: 'a', group: 'g2', order: 5 }, { id: 'b', order: 0 }, { id: 'c', order: 1 }]);
  assert.deepEqual(moveTo(ts, 'c', 'g2'), [{ id: 'c', group: 'g2', order: 5 }]); // the last one leaves no gap
  assert.deepEqual(moveTo(ts, 'a', 'g3'), [{ id: 'a', group: 'g3', order: 0 }, { id: 'b', order: 0 }, { id: 'c', order: 1 }]);
  assert.deepEqual(moveTo(ts, 'a', 'g1'), []);
  assert.deepEqual(moveTo(ts, 'zz', 'g2'), []);
  assert.equal(nextOrder(ts, 'g1'), 3); assert.equal(nextOrder(ts, 'none'), 0);
});

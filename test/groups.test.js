import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextGroup, nextOrder, deleteGroupError, moveTo, afterDelete, nameFor } from '../src/shared/groups.js';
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

test('deleteGroupError: any group that exists can go (with terminals, the last one too)', () => {
  const data = { groups: [G('g1', 0), G('g2', 1)], terminals: [{ id: 't1', group: 'g1', order: 0 }] };
  assert.equal(deleteGroupError(data, 'g1'), null);
  assert.equal(deleteGroupError(data, 'g2'), null);
  assert.match(deleteGroupError(data, 'zz'), /no existe/);
  assert.equal(deleteGroupError({ groups: [G('g1', 0)], terminals: [] }, 'g1'), null);
});

test('afterDelete: its terminals go to sin grupo (last there, in their order) or are closed', () => {
  const ts = [{ id: 'a', group: 'g1', order: 1 }, { id: 'b', group: 'g1', order: 0 }, { id: 'l', group: null, order: 0 }, { id: 'x', group: 'g2', order: 0 }];
  assert.deepEqual(afterDelete(ts, 'g1'), { moves: [{ id: 'b', group: null, order: 1 }, { id: 'a', group: null, order: 2 }], close: [] });
  assert.deepEqual(afterDelete(ts, 'g1', 'close'), { moves: [], close: ['b', 'a'] });
  assert.deepEqual(afterDelete(ts, 'g3'), { moves: [], close: [] });
});

test('nameFor: a new group named after the folder, else Grupo N', () => {
  assert.equal(nameFor([], 'D:\\code\\horno\\'), 'horno');
  assert.equal(nameFor([], 'D:/work/colmena-web'), 'colmena-web');
  assert.equal(nameFor([G('g1', 0)], null), 'Grupo 2');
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
  // sin grupo is a place to move to and from
  const loose = [...ts, { id: 'l', group: null, order: 0 }];
  assert.deepEqual(moveTo(loose, 'a', null), [{ id: 'a', group: null, order: 1 }, { id: 'b', order: 0 }, { id: 'c', order: 1 }]);
  assert.deepEqual(moveTo(loose, 'l', 'g2'), [{ id: 'l', group: 'g2', order: 5 }]);
});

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

// a3: a group squeezed in the strip shows what tells it apart, never "Grup..." three times
test('shortName: the number of a numbered name, the initials of several words, the end after a shared start', async () => {
  const { shortName } = await import('../src/shared/groups.js');
  const names = ['Grupo 6', 'Grupo 7', 'Grupo 10', 'Mi Proyecto Web', 'horno', 'colmena-api', 'colmena-web', 'Personal'];
  assert.equal(shortName('Grupo 6', names), 'G6');
  assert.equal(shortName('Grupo 10', names), 'G10');
  assert.equal(shortName('Mi Proyecto Web', names), 'MPW');
  assert.equal(shortName('horno', names), 'horno'); // short already: as it is
  assert.equal(shortName('colmena-api', names), '...api'); // the shared start goes
  assert.equal(shortName('colmena-web', names), '...web');
  assert.equal(shortName('Personal', names), 'Personal'); // unique start: CSS cuts it ("Perso...") and that tells it apart
  // the same short twice: the shortest end (3+ characters) no other name has
  assert.equal(shortName('Grupo 6', ['Grupo 6', 'Gente 6']), '...o 6');
  assert.equal(shortName('Gente 6', ['Grupo 6', 'Gente 6']), '...e 6');
  assert.equal(shortName('Alfa Beta', ['Alfa Beta', 'Aire Bajo']), '...eta');
});

// a4 + groups design 3.D: drag in the strip. Patch entries only for what changed; dense 0..n-1 in every group touched
test('dropTo: reorder inside a group, move to another group or to "sin grupo" at an index', async () => {
  const { dropTo } = await import('../src/shared/groups.js');
  const T = [
    { id: 'a', group: 'g1', order: 0 }, { id: 'b', group: 'g1', order: 1 }, { id: 'c', group: 'g1', order: 2 },
    { id: 'd', group: 'g2', order: 0 }, { id: 'e', group: 'g2', order: 1 }, { id: 'l', group: null, order: 0 },
  ];
  assert.deepEqual(dropTo(T, 'c', 'g1', 0), [{ id: 'c', order: 0 }, { id: 'a', order: 1 }, { id: 'b', order: 2 }]);
  assert.deepEqual(dropTo(T, 'a', 'g1', 2), [{ id: 'b', order: 0 }, { id: 'c', order: 1 }, { id: 'a', order: 2 }]);
  assert.deepEqual(dropTo(T, 'b', 'g1', 1), []); // where it was
  assert.deepEqual(dropTo(T, 'a', 'g1', 99), [{ id: 'b', order: 0 }, { id: 'c', order: 1 }, { id: 'a', order: 2 }]); // clamped: last
  // to g2 between d and e: the source closes its gap
  assert.deepEqual(dropTo(T, 'a', 'g2', 1), [{ id: 'a', group: 'g2', order: 1 }, { id: 'e', order: 2 }, { id: 'b', order: 0 }, { id: 'c', order: 1 }]);
  // to "sin grupo" first
  assert.deepEqual(dropTo(T, 'e', null, 0), [{ id: 'e', group: null, order: 0 }, { id: 'l', order: 1 }]);
  // a loose one into a group (a missing order counts as 0, sparse orders come out dense)
  assert.deepEqual(dropTo([{ id: 'x', group: 'g', order: 4 }, { id: 'y', group: null }], 'y', 'g', 1), [{ id: 'x', order: 0 }, { id: 'y', group: 'g', order: 1 }]);
  assert.deepEqual(dropTo(T, 'zz', 'g1', 0), []);
});

test('reorderGroups: a group label dropped at an index; dense orders, only the changed ones', async () => {
  const { reorderGroups } = await import('../src/shared/groups.js');
  const G = [{ id: 'g1', order: 0 }, { id: 'g2', order: 1 }, { id: 'g3', order: 2 }];
  assert.deepEqual(reorderGroups(G, 'g3', 0), [{ id: 'g3', order: 0 }, { id: 'g1', order: 1 }, { id: 'g2', order: 2 }]);
  assert.deepEqual(reorderGroups(G, 'g1', 2), [{ id: 'g2', order: 0 }, { id: 'g3', order: 1 }, { id: 'g1', order: 2 }]);
  assert.deepEqual(reorderGroups(G, 'g2', 1), []);
  assert.deepEqual(reorderGroups([{ id: 'a', order: 5 }, { id: 'b', order: 9 }], 'b', 0), [{ id: 'b', order: 0 }, { id: 'a', order: 1 }]);
  assert.deepEqual(reorderGroups(G, 'nope', 0), []);
});

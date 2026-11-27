// The organic town generator (Task 67): groups and terminals in, the island out. The 9 invariants, the realism lint and
// the reach rule (every spot and sleep spot walkable from the plaza) hold over sparse sites and plots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../../src/shared/village/generate.js';
import { rngFor } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';
import { catalog, input, faults } from './village.js';

test('clean (check, lint, reach): 1-8 groups x 0-12 terminals, and sparse sites and plots', () => {
  for (const seed of [7, 42]) for (const [n, k] of [[1, 1], [1, 12], [2, 3], [4, 6], [8, 3], [8, 12]]) {
    const { groups, terminals } = input([...Array(n).keys()].map((s) => [s, [...Array(k).keys()]]));
    assert.deepEqual(faults(generate(groups, terminals, seed, measure, catalog)), [], `${seed} ${n} x ${k}`);
  }
  for (let i = 0; i < 6; i++) {
    const r = rngFor(i, 'sparse'), spec = [...Array(8).keys()].filter(() => r() < 0.6).map((s) => [s, [...Array(13).keys()].filter(() => r() < 0.4)]);
    const { groups, terminals } = input(spec);
    assert.deepEqual(faults(generate(groups, terminals, 7 + i, measure, catalog)), [], JSON.stringify(spec));
  }
});

test('the same input gives the same town; need is the island and its cliff', () => {
  const { groups, terminals } = input([[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]]);
  const a = generate(groups, terminals, 7, measure, catalog), b = generate(groups, terminals, 7, measure, catalog), s = a.ground.island;
  assert.deepEqual(a, b);
  assert.deepEqual(a.need, { w: 16 * s.cols, h: 16 * (s.rows + s.cliffRows) });
});

test('a missing or repeated site or plot takes the lowest free one; a 9th group is not drawn', () => {
  const { groups, terminals } = input([[0, [0, 1]], [1, [0]]]);
  const fixed = generate(groups, terminals, 7, measure, catalog);
  const raw = generate(groups.map((g, i) => ({ ...g, site: i ? 0 : undefined })), terminals.map((t) => ({ ...t, plot: t.group === 'g0' ? 0 : t.plot })), 7, measure, catalog);
  assert.deepEqual(raw.lots.map((l) => [l.group, l.site]), [['g0', 0], ['g1', 1]]);
  assert.deepEqual(raw.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]), fixed.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]));
  const nine = input([...Array(9).keys()].map((s) => [Math.min(s, 7), [0]]));
  assert.equal(generate(nine.groups.map((g, i) => ({ ...g, id: `x${i}`, site: i })), nine.terminals.map((t, i) => ({ ...t, group: `x${i}` })), 7, measure, catalog).lots.length, 8);
});

test("every villager's spot, sleep spot and home is its own terminal's plot, in the terminals' order", () => {
  const { groups } = input([[0, []]]), terminals = [{ id: 'b', group: 'g0', plot: 3 }, { id: 'a', group: 'g0', plot: 0 }];
  const G = generate(groups, terminals, 7, measure, catalog), lot = G.lots[0], own = (k) => G.town.groups[0].plots.find((p) => p.k === k);
  assert.deepEqual(G.walkAreas.g0.spots.map((s) => [s.x, s.y]), [own(3).spot, own(0).spot].map((s) => [s.x, s.y]));
  assert.deepEqual(lot.homes.map((h) => h.x), [own(3).door.x, own(0).door.x]);
  assert.deepEqual(lot.sleep.map((s) => s.of), ['0.3', '0.0']);
});

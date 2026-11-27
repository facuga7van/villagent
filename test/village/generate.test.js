// The organic town generator (Task 67): groups and terminals in, the island out. The 9 invariants, the realism lint and
// the reach rule (every spot and sleep spot walkable from the plaza) hold over sparse sites and plots.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { generate, cropped, EDGE } from '../../src/shared/village/generate.js';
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

test('the same input gives the same town; need is what it draws: the island, its cliff and every sprite hanging past them, plus a margin', () => {
  const { groups, terminals } = input([[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]]);
  const a = generate(groups, terminals, 7, measure, catalog), b = generate(groups, terminals, 7, measure, catalog);
  assert.deepEqual(a, b);
  for (const T of [a, cropped(a, measure, 0)]) {
    const s = T.ground.island, B = T.bounds, isle = { x: s.x0, y: s.yb - 16 * s.rows, w: 16 * s.cols, h: 16 * (s.rows + s.cliffRows) };
    assert.deepEqual(T.need, { w: B.w, h: B.h });
    const sprite = (o) => { const z = measure.size(o.name); return { x: o.x - (z.w >> 1), y: o.y - z.foot - (o.lift ?? 0), w: z.w, h: z.h }; };
    // the island inside, every sprite and label EDGE px clear of the edge; tight: no more than that
    const grown = [...T.objects.map(sprite), ...T.labels].map((r) => ({ x: r.x - EDGE, y: r.y - EDGE, w: r.w + 2 * EDGE, h: r.h + 2 * EDGE })), all = [isle, ...grown];
    for (const r of all) assert.ok(r.x >= B.x && r.y >= B.y && r.x + r.w <= B.x + B.w && r.y + r.h <= B.y + B.h, `${JSON.stringify(r)} in ${JSON.stringify(B)}`);
    assert.deepEqual([B.x, B.y, B.x + B.w, B.y + B.h], [Math.min(...all.map((r) => r.x)), Math.min(...all.map((r) => r.y)), Math.max(...all.map((r) => r.x + r.w)), Math.max(...all.map((r) => r.y + r.h))]);
  }
  // Facu's town: some crown hangs above the island's top (what used to touch the box's edge)
  const s = a.ground.island;
  assert.ok(a.bounds.y < s.yb - 16 * s.rows, 'a crown hangs above the island');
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

test('Task 52: a season changes only crops and flats; every season stays clean; same season, same town', () => {
  const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')), S = M.ambience.seasons;
  const { groups, terminals } = input([[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]]);
  const base = generate(groups, terminals, 7, measure, catalog), keep = (G) => G.objects.filter((o) => o.kind !== 'crop' && o.kind !== 'flat').map((o) => `${o.name}@${o.x},${o.y}`);
  const by = {};
  for (const [name, spec] of Object.entries(S)) {
    const G = by[name] = generate(groups, terminals, 7, measure, catalog, { season: spec });
    assert.deepEqual(faults(G), [], name);
    assert.deepEqual(keep(G), keep(base), `${name}: nothing but crops and flats changes`);
    assert.deepEqual(G.decals, base.decals, `${name}: the soil stays`);
    assert.deepEqual(generate(groups, terminals, 7, measure, catalog, { season: spec }).objects, G.objects, `${name}: seeded`);
    for (const o of G.objects.filter((q) => q.kind === 'crop')) assert.ok(spec.crops.includes(+o.name.split('.')[2]), `${name}: ${o.name}`);
  }
  const n = (G, kind) => G.objects.filter((o) => o.kind === kind).length;
  assert.equal(n(by.winter, 'crop'), 0);
  assert.ok(n(by.summer, 'crop') > 0 && n(by.summer, 'crop') === n(base, 'crop'));
  assert.ok(by.autumn.objects.some((o) => o.name.startsWith('crop.pumpkin')) && n(by.spring, 'flat') > n(by.summer, 'flat') && n(by.winter, 'flat') < n(by.summer, 'flat'));
});

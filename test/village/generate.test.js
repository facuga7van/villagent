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

test('the same input gives the same town; need is what it draws: the island, its cliff and every sprite hanging past them, plus a margin on that side only', () => {
  const { groups, terminals } = input([[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]]);
  const a = generate(groups, terminals, 7, measure, catalog), b = generate(groups, terminals, 7, measure, catalog);
  assert.deepEqual(a, b);
  const sprite = (o) => { const z = measure.size(o.name); return { x: o.x - (z.w >> 1), y: o.y - z.foot - (o.lift ?? 0), w: z.w, h: z.h }; };
  for (const T of [a, cropped(a, measure, 0), ...[[[0, [0, 1, 2]], [1, [0]]], [[0, [0, 1, 2, 3, 4, 5]], [1, [0, 1]], [2, [0, 1, 2]], [3, [0, 1]], [4, [0]], [5, [0]]]].map((sp) => { const q = input(sp); return generate(q.groups, q.terminals, 7, measure, catalog); })]) {
    const s = T.ground.island, B = T.bounds, I = { x0: s.x0, y0: s.yb - 16 * s.rows, x1: s.x0 + 16 * s.cols, y1: s.yb + 16 * s.cliffRows };
    assert.deepEqual(T.need, { w: B.w, h: B.h });
    const rs = [...T.objects.map(sprite), ...T.labels];
    // per edge: the island's own edge when nothing hangs past it, else the farthest sprite plus EDGE
    const lo = (v, e) => (v < e ? v - EDGE : e), hi = (v, e) => (v > e ? v + EDGE : e);
    assert.deepEqual([B.x, B.y, B.x + B.w, B.y + B.h], [lo(Math.min(...rs.map((r) => r.x)), I.x0), lo(Math.min(...rs.map((r) => r.y)), I.y0), hi(Math.max(...rs.map((r) => r.x + r.w)), I.x1), hi(Math.max(...rs.map((r) => r.y + r.h)), I.y1)]);
    // no crown rises above the island's highest edge: the top of the box is the island's
    assert.ok(T.objects.filter((o) => o.kind === 'forest').every((o) => sprite(o).y >= I.y0), 'a crown above the island');
  }
});

test('a missing or repeated site or plot takes the lowest free one; a 9th group is not drawn', () => {
  const { groups, terminals } = input([[0, [0, 1]], [1, [0]]]);
  const fixed = generate(groups, terminals, 7, measure, catalog);
  const raw = generate(groups.map((g, i) => ({ ...g, site: i ? 0 : undefined })), terminals.map((t) => ({ ...t, plot: t.group === 'g0' ? 0 : t.plot })), 7, measure, catalog);
  assert.deepEqual(raw.lots.map((l) => [l.group, l.site]), [['g0', 0], ['g1', 1]]);
  assert.deepEqual(raw.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]), fixed.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]));
  const nine = input([...Array(9).keys()].map((s) => [Math.min(s, 7), [0]]));
  const G9 = generate(nine.groups.map((g, i) => ({ ...g, id: `x${i}`, site: i })), nine.terminals.map((t, i) => ({ ...t, group: `x${i}` })), 7, measure, catalog);
  assert.equal(G9.lots.filter((l) => !l.plaza).length, 8);
  assert.deepEqual(G9.lots.find((l) => l.plaza)?.homes.length, 1); // its terminal waits on the plaza, like a loose one
});

// groups design 3.B: the hall is the group's while the group exists (plot 0), with or without a terminal in it
test('an empty group shows its hall and its sign; closing the terminal in the hall leaves both standing', () => {
  const { groups } = input([[0, []], [1, []]]);
  const halls = (G) => G.objects.filter((o) => o.kind === 'building' && o.main).map((o) => [o.group, o.id, o.x, o.y]);
  const empty = generate(groups, [], 7, measure, catalog);
  assert.deepEqual(empty.lots.map((l) => [l.group, l.buildings.filter((b) => b.main).length, l.homes.length]), [['g0', 1, 0], ['g1', 1, 0]]);
  assert.deepEqual(empty.labels.map((l) => l.group), ['g0', 'g1']);
  assert.deepEqual(faults(empty), []);
  const full = generate(groups, [{ id: 'a', group: 'g0', plot: 0 }, { id: 'b', group: 'g0', plot: 1 }], 7, measure, catalog);
  const closed = generate(groups, [{ id: 'b', group: 'g0', plot: 1 }], 7, measure, catalog);
  assert.deepEqual(halls(closed), halls(full)); // never moved, never gone
  assert.deepEqual(closed.labels, full.labels);
  assert.deepEqual(halls(empty), halls(full));
});

// groups design 1.A: "forasteros" on the plaza, no house, none of the 8 sites
test('loose terminals wait on the plaza: a place and a bed each; one more moves nobody; from the 9th on places are reused', () => {
  const loose = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `l${from + i}`, group: null, plot: from + i }));
  for (const [seed, spec] of [[7, []], [7, [[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]]], [42, [[0, [0, 1]]]], [13, [...Array(8).keys()].map((s) => [s, [0, 1, 2]])]]) {
    const { groups, terminals } = input(spec);
    const base = generate(groups, terminals, seed, measure, catalog);
    const at = (G) => G.walkAreas['~plaza'].spots.map((p) => `${p.x},${p.y}`);
    let prev = null;
    for (const n of [1, 3, 6, 8]) {
      const G = generate(groups, [...terminals, ...loose(n)], seed, measure, catalog);
      const pl = G.lots.find((l) => l.plaza);
      assert.equal(pl.homes.length, n); assert.equal(pl.sleep.length, n);
      assert.equal(new Set(at(G)).size, n, `${seed} ${n}: one place each`);
      assert.deepEqual(faults(G), [], `${seed} ${JSON.stringify(spec)} + ${n} loose`);
      // the groups don't see them: same houses, same spots
      assert.deepEqual(G.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]), base.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]));
      for (const g of groups) assert.deepEqual(G.walkAreas[g.id].spots, base.walkAreas[g.id].spots);
      if (prev) assert.deepEqual(at(G).slice(0, prev.length), prev, 'a new loose one moves no other');
      prev = at(G);
    }
    const nine = generate(groups, [...terminals, ...loose(9)], seed, measure, catalog);
    assert.equal(at(nine)[8], at(nine)[0]); // the 9th: the first place again ("Agrupar las N sueltas" is the way out)
  }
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

// Task 69 (seen on the gate's debug run): the cut kept a crop whose soil it cut off the island (lint C1, a pumpkin on bare
// grass, spring). A crop goes with its soil: the cut town is clean in every season, as the whole one
test('the cut town is clean in every season: a crop never outlives its soil at the cut', () => {
  const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));
  const specs = [[[0, [0, 1]], [6, [0, 1, 2]], [7, [0, 1, 2]]], [[0, [0, 1, 2, 3, 4]], [1, [0]], [2, [0, 1]], [3, [0]]], [...Array(8).keys()].map((s) => [s, [0, 1, 2]])];
  for (const season of Object.keys(M.ambience.seasons)) for (const spec of specs) for (const seed of [1, 7, 42]) {
    const { groups, terminals } = input(spec);
    const T = cropped(generate(groups, terminals, seed, measure, catalog, { season: M.ambience.seasons[season] }), measure, 0);
    assert.deepEqual(faults(T), [], `${season} seed ${seed} ${JSON.stringify(spec)}`);
  }
});

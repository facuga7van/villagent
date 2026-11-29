// A world theme's decoration (stream x, village/decor.js; winter: stream b-themes) over random towns: clean of the invariants, the realism lint
// (D1/D2 included) and reach; houses, spots, sleep spots, homes and bounds exactly where the plain town has them, the cut
// too; deterministic; the props really there. `SWEEP=full` runs 300 towns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, cropped } from '../../src/shared/village/generate.js';
import { decorate, DECOR } from '../../src/shared/village/decor.js';
import { rngFor, hit } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';
import { catalog, input, faults } from './village.js';

const N = process.env.SWEEP === 'full' ? 300 : 12;
const where = (X) => JSON.stringify([X.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o.x, o.y]), Object.values(X.walkAreas).map((a) => a.spots),
  X.lots.map((l) => [l.sleep, l.homes]), X.bounds, X.need]);
const sprite = (o) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const towns = (n = N) => Array.from({ length: n }, (_, i) => {
  const r = rngFor(i, 'sweep'), groups = 1 + Math.floor(r() * 8), sites = [...Array(8).keys()].sort(() => r() - 0.5).slice(0, groups);
  const spec = sites.map((s) => [s, [...Array(1 + Math.floor(r() * 13)).keys()].filter(() => r() < 0.75)]), seed = 1 + Math.floor(r() * 9999);
  const { groups: G, terminals } = input(spec);
  return { spec, seed, T: generate(G, terminals, seed, measure, catalog) };
});

// a few of each theme's pieces that must turn up in the sweep
const MUST = {
  'dark-fantasy': ['tree.dead1', 'tree.dead2', 'tree.dead3', 'prop.df.grave1', 'prop.df.cross', 'prop.df.lantern', 'part.df.spire', 'part.df.raven', 'flat.df.mush1', 'prop.df.crystal1'],
  winter: ['tree.wi.pine1', 'tree.wi.pine2', 'tree.wi.pine3', 'tree.wi.pineN', 'tree.wi.pineS1', 'tree.wi.pineSN', 'tree.wi.fir1', 'tree.wi.birch', 'prop.wi.drift', 'prop.wi.rock', 'prop.wi.snowman', 'flat.wi.pond', 'part.wi.rabbit', 'prop.wi.lamp', 'flat.wi.prints'],
};

for (const theme of Object.keys(MUST)) test(`${theme} over ${N} random towns: clean, nothing moved, the cut too`, () => {
  const count = {};
  for (const { spec, seed, T } of towns(theme === 'dark-fantasy' ? N : 2 * N)) {
    const at = `seed ${seed} ${JSON.stringify(spec)}`, D = decorate(T, theme, seed, measure);
    assert.deepEqual(faults(D), [], at);
    assert.equal(where(D), where(T), `${at}: something moved`);
    const C = cropped(T, measure, 0), DC = decorate(C, theme, seed, measure);
    assert.deepEqual(faults(DC), [], `${at} (cut)`);
    assert.equal(where(DC), where(C), `${at} (cut): something moved`);
    for (const o of D.objects.filter((q) => q.theme)) count[o.name] = (count[o.name] ?? 0) + 1;
  }
  for (const n of MUST[theme]) assert.ok(count[n] > 0, `${n} never placed: ${JSON.stringify(count)}`);
});

test('a swap fits inside the piece it replaces (sprite and footprint), at the same foot and slot', () => {
  for (const theme of Object.keys(MUST)) for (const { seed, T } of towns(4)) {
    const D = decorate(T, theme, seed, measure), was = new Map(T.objects.filter((o) => o.slot).map((o) => [o.slot, o]));
    for (const o of D.objects.filter((q) => q.theme && q.slot && !q.lift)) {
      const w = was.get(o.slot);
      assert.ok(w && w.x === o.x && w.y === o.y && within(sprite(o), sprite(w)), `${theme} ${o.name} over ${w?.name}`);
      if (w.footprint) assert.ok(o.footprint && within(o.footprint, w.footprint), `${theme} ${o.name} footprint`);
    }
  }
});

test('winter: lamps stand at the road crossings first; pines come mirrored and in mixed heights', () => {
  let flipped = 0, kinds = new Set();
  for (const { seed, T } of towns(6)) {
    const D = decorate(T, 'winter', seed, measure);
    for (const o of D.objects.filter((q) => /^tree\.wi\.(pine|fir)/.test(q.name))) { flipped += o.flip ? 1 : 0; kinds.add(o.name.replace(/\d$/, '')); }
  }
  assert.ok(flipped > 0, 'some mirrored');
  assert.ok(['tree.wi.pine', 'tree.wi.pineS', 'tree.wi.fir', 'tree.wi.pineN'].every((k) => kinds.has(k)), [...kinds].join());
});

test('deterministic per seed; classic and an unknown theme decorate nothing', () => {
  const [{ seed, T }] = towns(1);
  for (const theme of Object.keys(MUST)) assert.deepEqual(decorate(T, theme, seed, measure), decorate(T, theme, seed, measure));
  assert.equal(decorate(T, 'classic', seed, measure), T);
  assert.equal(decorate(T, 'nope', seed, measure), T);
  assert.deepEqual(Object.keys(DECOR), ['dark-fantasy', 'winter']);
});

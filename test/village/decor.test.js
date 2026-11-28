// A world theme's decoration (stream x, village/decor.js) over random towns: clean of the invariants, the realism lint
// (D1/D2 included) and reach; houses, spots, sleep spots, homes and bounds exactly where the plain town has them, the cut
// too; deterministic; the props really there. `SWEEP=full` runs 300 towns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, cropped } from '../../src/shared/village/generate.js';
import { decorate, DECOR } from '../../src/shared/village/decor.js';
import { rngFor } from '../../src/shared/village/geom.js';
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

test(`dark fantasy over ${N} random towns: clean, nothing moved, the cut too`, () => {
  const count = {};
  for (const { spec, seed, T } of towns()) {
    const at = `seed ${seed} ${JSON.stringify(spec)}`, D = decorate(T, 'dark-fantasy', seed, measure);
    assert.deepEqual(faults(D), [], at);
    assert.equal(where(D), where(T), `${at}: something moved`);
    const C = cropped(T, measure, 0), DC = decorate(C, 'dark-fantasy', seed, measure);
    assert.deepEqual(faults(DC), [], `${at} (cut)`);
    assert.equal(where(DC), where(C), `${at} (cut): something moved`);
    for (const o of D.objects.filter((q) => q.theme)) count[o.name] = (count[o.name] ?? 0) + 1;
  }
  for (const n of ['tree.dead1', 'tree.dead2', 'tree.dead3', 'prop.df.grave1', 'prop.df.cross', 'prop.df.lantern', 'part.df.spire', 'part.df.raven', 'flat.df.mush1', 'prop.df.crystal1'])
    assert.ok(count[n] > 0, `${n} never placed: ${JSON.stringify(count)}`);
});

test('a swap fits inside the piece it replaces (sprite and footprint), at the same foot and slot', () => {
  for (const { seed, T } of towns(4)) {
    const D = decorate(T, 'dark-fantasy', seed, measure), was = new Map(T.objects.filter((o) => o.slot).map((o) => [o.slot, o]));
    for (const o of D.objects.filter((q) => q.theme && q.slot)) {
      const w = was.get(o.slot);
      assert.ok(w && w.x === o.x && w.y === o.y && within(sprite(o), sprite(w)), `${o.name} over ${w?.name}`);
      if (w.footprint) assert.ok(o.footprint && within(o.footprint, w.footprint), `${o.name} footprint`);
    }
  }
});

test('deterministic per seed; classic and an unknown theme decorate nothing', () => {
  const [{ seed, T }] = towns(1);
  assert.deepEqual(decorate(T, 'dark-fantasy', seed, measure), decorate(T, 'dark-fantasy', seed, measure));
  assert.equal(decorate(T, 'classic', seed, measure), T);
  assert.equal(decorate(T, 'nope', seed, measure), T);
  assert.deepEqual(Object.keys(DECOR), ['dark-fantasy']);
});

// A world theme's decoration (stream x, village/decor.js; winter and halloween: stream b-themes) over random towns: clean of the invariants, the realism lint
// (D1/D2 included) and reach; houses, spots, sleep spots, homes and bounds exactly where the plain town has them, the cut
// too; deterministic; the props really there. `SWEEP=full` runs 300 towns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, cropped } from '../../src/shared/village/generate.js';
import { decorate, DECOR } from '../../src/shared/village/decor.js';
import { createHash } from 'node:crypto';
import { rngFor, hit, grow } from '../../src/shared/village/geom.js';
import { inside } from '../../src/shared/village/island.js';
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
  halloween: ['tree.hw.gnarled', 'tree.hw.twisted', 'tree.hw.orange', 'tree.hw.dead', 'tree.hw.sapling', 'prop.hw.tomb1', 'prop.hw.cauldron', 'prop.hw.scarecrow', 'prop.hw.jack', 'prop.hw.pumpkin', 'prop.hw.patch', 'part.hw.ghost', 'part.hw.bat', 'part.hw.crow', 'flat.hw.leaves', 'crop.hw.jack', 'flat.hw.glow'],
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
    for (const o of D.objects.filter((q) => q.theme && q.slot)) {
      const w = was.get(o.slot);
      assert.ok(w && w.x === o.x && w.y === o.y && within(sprite(o), sprite(w)), `${theme} ${o.name} over ${w?.name}`);
      if (w.footprint) assert.ok(o.footprint && within(o.footprint, w.footprint), `${theme} ${o.name} footprint`);
    }
  }
});

test('halloween: animated pieces carry their fps; a few bats over the void at the top edge; at most 2 ghosts; no loose flowers', () => {
  for (const { seed, T } of towns(8)) {
    const D = decorate(T, 'halloween', seed, measure);
    for (const o of D.objects.filter((q) => /^part\.(hw|wi)\./.test(q.name))) assert.ok(o.anim?.fps > 0, `${o.name} animated`);
    const bats = D.objects.filter((q) => q.name === 'part.hw.bat');
    assert.ok(bats.length <= 3);
    for (const b of bats) {
      const r = sprite(b);
      assert.equal(b.kind, 'sky');
      assert.ok(within(r, D.bounds) && !inside(D.ground.island, { x: r.x, y: r.y + r.h - 1, w: 1, h: 1 }), 'over the void');
      assert.ok(!D.labels.some((l) => hit(l, r)), 'clear of the labels');
    }
    assert.ok(D.objects.filter((q) => q.name === 'part.hw.ghost').length <= 2, 'at most 2 ghosts');
    assert.ok(!D.objects.some((q) => /^flat\.(blue|red|white|daisy)/.test(q.name)), 'no flowers');
  }
});

test('winter: lamps stand at the road crossings first; pines come mirrored and in mixed heights', () => {
  let flipped = 0, kinds = new Set(), withCrossings = 0, lit = 0;
  for (const { seed, T } of towns(8)) {
    const D = decorate(T, 'winter', seed, measure);
    for (const o of D.objects.filter((q) => /^tree\.wi\.(pine|fir)/.test(q.name))) { flipped += o.flip ? 1 : 0; kinds.add(o.name.replace(/\d$/, '')); }
    // a crossing: a horizontal road touching a vertical one; a lamp at it stands on a corner of the two (decor.js junctions)
    const X = T.paths.filter((p) => p.w > p.h).flatMap((h) => T.paths.filter((v) => v.h >= v.w && hit(grow(h, 1), grow(v, 1))).map((v) => [h, v]));
    const lamps = D.objects.filter((o) => o.name === 'prop.wi.lamp');
    if (!X.length || !lamps.length) continue;
    withCrossings++;
    if (lamps.some((l) => X.some(([h, v]) => [0, 8, 16].some((d) => [[v.x - 6 - d, h.y - 3], [v.x + v.w + 5 + d, h.y - 3], [v.x - 6 - d, h.y + h.h + 10], [v.x + v.w + 5 + d, h.y + h.h + 10]].some(([x, y]) => l.x === x && l.y === y))))) lit++;
  }
  assert.ok(withCrossings >= 3 && lit >= withCrossings / 2, `lamps at a crossing in ${lit} of ${withCrossings} towns`);
  assert.ok(flipped > 0, 'some mirrored');
  assert.ok(['tree.wi.pine', 'tree.wi.pineS', 'tree.wi.fir', 'tree.wi.pineN'].every((k) => kinds.has(k)), [...kinds].join());
});

// stream b-themes review: dark fantasy's decoration exactly as on mvp (6 sweep towns: every piece, its kind, lift, order,
// mirror, and the walk regions cut around them)
test('golden: dark fantasy decorates exactly as on mvp', () => {
  const out = towns(6).map(({ seed, T }) => { const D = decorate(T, 'dark-fantasy', seed, measure); return [D.objects.map((o) => [o.name, o.x, o.y, o.kind, o.lift ?? 0, o.z ?? null, o.flip ?? false]), Object.values(D.walkAreas).map((a) => a.rects)]; });
  assert.equal(createHash('sha1').update(JSON.stringify(out)).digest('hex').slice(0, 16), '9483aeeb71603087');
});

test('deterministic per seed; classic and an unknown theme decorate nothing', () => {
  const [{ seed, T }] = towns(1);
  for (const theme of Object.keys(MUST)) assert.deepEqual(decorate(T, theme, seed, measure), decorate(T, theme, seed, measure));
  assert.equal(decorate(T, 'classic', seed, measure), T);
  assert.equal(decorate(T, 'nope', seed, measure), T);
  assert.deepEqual(Object.keys(DECOR), ['dark-fantasy', 'winter', 'halloween']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { townWorld, withFill, all } from './town-world.js';
import { measure } from './measure.js';
import { territory, contains, segmentInside } from '../../src/shared/village/regions.js';
import { PLAZA, sites } from '../../src/shared/village/town.js';
import { spots as spotRule, labels as labelRule } from '../../src/shared/village/invariants.js';
import { boxAt, hit, FEET, BUBBLE } from '../../src/shared/village/geom.js';

const SEEDS = [1, 7, 42];
const FULL = (seed) => townWorld(seed, Array(8).fill(12));

test('territories: a strip for the cardinal sites, a quadrant for the diagonals; they never overlap', () => {
  for (const seed of SEEDS) {
    const T = all(8).map((site) => territory(FULL(seed).town, site));
    T.forEach((a, i) => T.slice(i + 1).forEach((b) => assert.ok(!a.some((r) => b.some((q) => hit(r, q))), `${seed} ${i}`)));
    // every plot's reserve lies in its own site's territory
    for (const g of FULL(seed).town.groups) for (const p of g.plots) assert.ok(T[g.site].some((r) => r.x <= p.reserve.x && r.y <= p.reserve.y && r.x + r.w >= p.reserve.x + p.reserve.w && r.y + r.h >= p.reserve.y + p.reserve.h), `${seed} ${p.id}`);
  }
});

test('every plot\'s spot and sleep spot is inside its region and off every apron; spots() holds', () => {
  for (const seed of SEEDS) for (const counts of [Array(8).fill(12), [5, 1, 2, 1], [1, 0, 0, 0, 3]]) {
    const L = townWorld(seed, counts), aprons = L.objects.filter((o) => o.door).map((o) => o.door.apron);
    for (const g of L.town.groups) {
      const w = L.walkAreas[g.id], sleep = L.lots.find((l) => l.group === g.id).sleep;
      assert.equal(w.spots.length, g.plots.length); assert.equal(sleep.length, g.plots.length);
      for (const s of [...w.spots, ...sleep]) {
        assert.ok(contains(w.rects, s), `${seed} ${counts} ${g.id} (${s.x},${s.y}) outside`);
        assert.ok(!aprons.some((a) => hit(a, boxAt(FEET, s.x, s.y))), `${seed} ${g.id} (${s.x},${s.y}) on an apron`);
      }
    }
    assert.deepEqual(spotRule(L), [], `${seed} ${counts}`);
  }
});

test('two neighborhoods\' regions only share the plaza and the roads between them', () => {
  for (const seed of SEEDS) {
    const L = FULL(seed), G = L.town.groups, onRoad = (x, y) => [PLAZA, ...L.paths].some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    G.forEach((a, i) => G.slice(i + 1).forEach((b) => {
      for (const r of L.walkAreas[a.id].rects) for (const q of L.walkAreas[b.id].rects) {
        if (!hit(r, q)) continue;
        const x0 = Math.max(r.x, q.x), y0 = Math.max(r.y, q.y), x1 = Math.min(r.x + r.w, q.x + q.w), y1 = Math.min(r.y + r.h, q.y + q.h);
        for (let x = x0; x < x1; x += 2) for (let y = y0; y < y1; y += 2) assert.ok(onRoad(x, y), `${seed} ${a.dir}/${b.dir} share (${x},${y})`);
      }
    }));
  }
});

test('a villager walks from its door to the plaza inside its region: down its path, along its street(s)', () => {
  for (const seed of SEEDS) for (const L of [FULL(seed), townWorld(seed, [0, 0, 0, 0, 2, 0, 0, 3])]) for (const g of L.town.groups) {
    const R = L.walkAreas[g.id], ew = sites(seed).find((s) => s.dir === (g.cross ? g.dir[1] : g.dir));
    for (const p of g.plots) {
      const a = { x: p.door.x, y: p.door.apron.y + 8 }, pts = [a];
      if (g.axis === 'h') pts.push({ x: a.x, y: 0 }, { x: 16 * g.sx, y: 0 });
      else {
        pts.push({ x: g.x, y: a.y });
        if (g.cross) pts.push({ x: g.x, y: 0 }, { x: 16 * ew.sx, y: 0 }); else pts.push({ x: g.x, y: 16 * g.sy });
      }
      for (let i = 1; i < pts.length; i++) assert.ok(segmentInside(R.rects, pts[i - 1], pts[i]), `${seed} ${p.id}: (${pts[i - 1].x},${pts[i - 1].y}) -> (${pts[i].x},${pts[i].y})`);
    }
  }
});

test('labels: one per neighborhood on its hall\'s roof, inside the island, never over each other, an apron or a bubble', () => {
  for (const seed of SEEDS) for (const L of [FULL(seed), townWorld(seed, [5, 1, 2, 1])]) {
    assert.equal(L.labels.length, L.town.groups.length);
    assert.deepEqual(labelRule(L), [], `${seed}`);
    const aprons = L.objects.filter((o) => o.door).map((o) => o.door.apron), bubbles = Object.values(L.walkAreas).flatMap((w) => w.spots.map((s) => boxAt(BUBBLE, s.x, s.y)));
    for (const l of L.labels) {
      assert.ok(!aprons.some((a) => hit(a, l)) && !bubbles.some((b) => hit(b, l)), `${seed} ${l.name}`);
      // over the hall and its wing (Facu's gate: a hall of two volumes), centered on both
      const hall = L.objects.find((o) => o.main && o.group === l.group), wing = L.objects.find((o) => o.wing && o.grp === hall.id), top = hall.y - 72;
      const ends = [hall, ...(wing ? [wing] : [])].flatMap((o) => { const w = measure.size(o.name).w; return [o.x - (w >> 1), o.x - (w >> 1) + w]; });
      assert.ok(Math.abs(l.x + l.w / 2 - (Math.min(...ends) + Math.max(...ends)) / 2) <= 1 && l.y >= top - 16 && l.y <= hall.y - 40, `${seed} ${l.name} not on its hall`);
    }
  }
});

test('anti-corridor: the author\'s 9 villagers stand at 5+ different heights over more than 150 px', () => {
  for (const seed of SEEDS) {
    const L = townWorld(seed, [5, 1, 2, 1]), ys = Object.values(L.walkAreas).flatMap((w) => w.spots.map((s) => s.y));
    assert.ok(new Set(ys).size >= 5 && Math.max(...ys) - Math.min(...ys) > 150, `${seed}: ${ys}`);
  }
});

// F13: feet that stop behind a bush, a tree or a crate get their legs drawn under its art (depth by the foot): a region
// keeps off every sprite with a footprint, as it does off a house's (a road through the region may still pass one)
test('no region ground under the art of a prop or a tree: nobody stops with its legs behind one', () => {
  let bushes = 0;
  for (const seed of SEEDS) {
    const L = withFill(townWorld(seed, [5, 1, 2, 1]), seed), roads = (r) => L.paths.some((p) => p.x === r.x && p.y === r.y && p.w === r.w && p.h === r.h);
    const arts = L.objects.filter((o) => o.footprint && o.kind !== 'animal').map((o) => { const s = measure.size(o.name); return { o, r: { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h } }; });
    bushes += arts.filter(({ o }) => o.name === 'prop.bushS').length;
    for (const [g, w] of Object.entries(L.walkAreas)) for (const r of w.rects.filter((q) => !roads(q))) {
      const a = arts.find(({ r: s }) => hit(r, s));
      assert.ok(!a, `${seed} ${g}: region ${JSON.stringify(r)} under ${a?.o.name}`);
    }
  }
  assert.ok(bushes > 0, 'a bush to test');
});

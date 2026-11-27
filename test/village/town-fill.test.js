import { test } from 'node:test';
import assert from 'node:assert/strict';
import { townWorld, withFill, blockedOf, aheadOf, catalog, all } from './town-world.js';
import { check } from '../../src/shared/village/invariants.js';
import { lint } from '../../src/shared/village/lint.js';
import { coverage } from '../../src/shared/village/fill.js';
import { hit } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';

const SEEDS = [1, 7, 42];
const STAGES = [[2], [3, 1], [5, 1, 2, 1], [6, 2, 3, 2, 1, 1], [6, 3, 3, 2, 2, 2, 1, 1]];
const filled = (F) => F.objects.filter((o) => o.slot);
const bySlot = (F) => Object.fromEntries(filled(F).map((o) => [o.slot, o]));
const piece = (o) => (o.kind === 'crop' ? o.slot.split(':').slice(0, -1).join(':') : o.slot);
const boxes = (o) => o.kind === 'crop' ? [...rects(o), { x: o.x - 8, y: o.y - 9, w: 16, h: 12 }] : rects(o);
const rects = (o) => { const s = measure.size(o.name); return [{ x: o.x - (s.w >> 1), y: o.y - s.foot, w: s.w, h: s.h }, ...(o.footprint ? [o.footprint] : [])]; };

test('nothing the fill adds breaks check() or the realism lint: the growth stages and a full town', () => {
  for (const seed of SEEDS) for (const c of [...STAGES, Array(8).fill(12), [0, 0, 0, 0, 3]]) {
    const L = withFill(townWorld(seed, c), seed);
    assert.deepEqual(check(L, measure).map((v) => v.msg), [], `${seed} ${c}`);
    assert.deepEqual(lint(L, measure, catalog).map((v) => `${v.id} ${v.msg}`), [], `${seed} ${c}`);
  }
});

test('density: visible coverage stays in band (12 %-60 %) for the 5 growth stages', () => {
  for (const seed of SEEDS) for (const c of STAGES) {
    const d = coverage(withFill(townWorld(seed, c), seed), measure);
    assert.ok(d >= 0.12 && d <= 0.6, `${seed} ${c}: ${d.toFixed(3)}`);
  }
});

test('growth only removes fill under what is new (a plot, its next free plots, a closing, a road, a label) and moves none', () => {
  for (const seed of SEEDS) {
    const counts = [1, 0, 0, 0, 0, 0, 0, 0], order = [0, 1, 0, 2, 3, 0, 1, 4, 2, 5, 0, 6, 7, 3, 0, 4];
    let L = townWorld(seed, counts), F = withFill(L, seed);
    for (const site of order) {
      counts[site]++;
      const L2 = townWorld(seed, counts), F2 = withFill(L2, seed), a = bySlot(F), b = bySlot(F2);
      // new: what is newly built (core) or newly reserved (the next free plots); a flower on a next free plot goes when it is built
      const same = (r) => (q) => q.x === r.x && q.y === r.y && q.w === r.w && q.h === r.h;
      const fresh = [...L2.built.filter((r) => !L.built.some(same(r))), ...aheadOf(L2).filter((r) => !aheadOf(L).some(same(r)))];
      for (const [slot, o] of Object.entries(a)) {
        if (b[slot]) { assert.deepEqual(b[slot], o, `${seed} ${counts}: ${slot} changed`); continue; }
        // a field or a garden column goes whole: one of its crops (or their soil) is under something new
        const mine = Object.values(a).filter((q) => piece(q) === piece(o)).flatMap(boxes);
        assert.ok(mine.some((r) => fresh.some((q) => hit(q, r))), `${seed} ${counts}: ${slot} removed though nothing new is there`);
      }
      L = L2; F = F2;
    }
  }
});

test('the plots in use stay clear of fill; the next 2 free ones of trees (crops and flowers go when a house comes)', () => {
  for (const seed of SEEDS) for (const c of [[5, 1, 2, 1], [1, 0, 0, 0, 2, 0, 0, 1]]) {
    const L = townWorld(seed, c), F = withFill(L, seed), next = aheadOf(L);
    assert.ok(next.length === 2 * L.town.groups.length);
    for (const o of filled(F)) for (const r of boxes(o)) {
      assert.ok(!L.town.groups.some((g) => g.plots.some((p) => hit(p.reserve, r))), `${seed} ${o.slot} on a plot in use`);
      if (o.kind === 'forest') assert.ok(!next.some((q) => hit(q, r)), `${seed} ${o.slot}: a tree on a next free plot`);
    }
  }
});

test('the cross street\'s gap and the meadow get gardens, groves and flowers: the town is not left bare', () => {
  for (const seed of SEEDS) {
    const F = withFill(townWorld(seed, [5, 1, 2, 1]), seed), kinds = new Set(filled(F).map((o) => o.slot.split(':')[0]));
    assert.ok(['tree', 'flat'].every((k) => kinds.has(k)), `${seed}: ${[...kinds]}`);
    assert.ok(kinds.has('gap') || kinds.has('field'), `${seed}: no garden or field`);
  }
});

test('growing a neighborhood never moves a house, and every tree it removes is under a new house, path, closing or next free plot', () => {
  for (const seed of SEEDS) {
    const counts = [1, 1, 1, 1, 0, 0, 0, 0];
    let L = townWorld(seed, counts), F = withFill(L, seed);
    for (let step = 0; step < 24; step++) {
      counts[(step * 3) % 4]++;
      const L2 = townWorld(seed, counts), F2 = withFill(L2, seed);
      const houses = (Z) => Object.fromEntries(Z.objects.filter((o) => o.kind === 'building').map((o) => [o.id, o]));
      for (const [id, h] of Object.entries(houses(F))) assert.deepEqual(houses(F2)[id], h, `${seed} ${counts}: ${id} moved`);
      const same = (r) => (q) => q.x === r.x && q.y === r.y && q.w === r.w && q.h === r.h;
      const fresh = [...L2.built.filter((r) => !L.built.some(same(r))), ...aheadOf(L2).filter((r) => !aheadOf(L).some(same(r)))];
      const now = new Set(F2.objects.filter((o) => o.kind === 'forest').map((o) => o.slot));
      for (const t of F.objects.filter((o) => o.kind === 'forest' && !now.has(o.slot))) assert.ok(boxes(t).some((r) => fresh.some((q) => hit(q, r))), `${seed} ${counts}: ${t.slot} cut with nothing new there`);
      L = L2; F = F2;
    }
  }
});

test("the forest frames the town like the mock: 18+ trees on average around the author's 9 houses, mixed, with bushes at the groves' edges", () => {
  const counts = SEEDS.map((seed) => {
    const L = withFill(townWorld(seed, [5, 1, 2, 1]), seed), trees = L.objects.filter((o) => o.kind === 'forest');
    // a tight island (seed 1) has room for ~14 since no crown may rise above the island's top edge (it would make the box
    // taller: the author's 9 must stay whole at the landscape Normal preset)
    assert.ok(trees.length >= 14, `${seed}: ${trees.length} trees`);
    assert.ok(new Set(trees.map((t) => t.name)).size >= 3, `${seed}: one kind of tree`);
    assert.ok(L.objects.some((o) => o.slot?.startsWith('bush:')), `${seed}: no bush`);
    return trees.length;
  });
  assert.ok(counts.reduce((a, b) => a + b) / counts.length >= 18, `${counts}`);
});

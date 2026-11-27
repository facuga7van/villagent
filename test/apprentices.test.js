import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowd, field, slots, seat, path, step, SHOW, SPRITE } from '../src/shared/apprentices.js';
import { walkGrid } from '../src/shared/villagers.js';
import { STAND } from '../src/shared/village/nav.js';
import { CELL } from '../src/shared/village/nav.js';
import { boxAt, hit, BODY, BENCH, FEET, FIGURE } from '../src/shared/village/geom.js';
import { FACU, BOX, NAMES, windowLayout, sceneMeasure as measure } from './village/village.js';
import { RULES } from '../src/shared/village/lint.js';
import { BUILDINGS, PALETTE } from '../src/shared/palette.js';

// the scene's towns: the author's 4 groups (5 terminals in Personal) in a few boxes and seeds, as village.js places them
const COUNTS = { g1: 5, g2: 1, g3: 2, g4: 1 };
const TOWNS = [[BOX, 7], [{ ...BOX, boxW: 1075, boxH: 361 }, 7], [{ ...BOX, boxW: 720, boxH: 500 }, 42], [BOX, 3]];
const town = ([box, seed]) => windowLayout(FACU.groups, COUNTS, box, seed);
const name = ([box, seed]) => `${box.boxW}x${box.boxH} seed ${seed}`;

test('Task 70: at most 3 show; the rest is the +N counter', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  assert.equal(SHOW, 3);
  assert.deepEqual(crowd(five), { shown: five.slice(0, 3), more: 2 });
  assert.deepEqual(crowd(five.slice(0, 2)), { shown: five.slice(0, 2), more: 0 });
  assert.deepEqual(crowd(undefined), { shown: [], more: 0 });
});

// the author's 4 groups at the sizes the scene draws: apprentices stand on free cells beside the bench, none in a doorway, an
// apron or a gate (lint V1's ways), on a bench or a villager's place, under a name, or on another. A yard boxed in by
// houses, fences and the island's edge seats fewer (its "+N" grows), but most seat at least one
for (const tw of TOWNS) {
  test(`Task 70: apprentices stand on free cells beside the bench, clear of V1's ways, spots and names (${name(tw)})`, () => {
    const L = town(tw), F = field(L, measure.size);
    const spots = Object.values(L.walkAreas).flatMap((a) => a.spots);
    const ways = [...L.lots.flatMap((l) => l.buildings.filter((b) => b.door).flatMap((b) => [b.door.rect, b.door.apron])), ...L.pens.flatMap((p) => [p.gate, p.front])];
    const taken = [], sides = [];
    let seated = 0;
    for (const s of spots) {
      const got = slots(s, F.free, SHOW, taken);
      if (got.length) seated++;
      for (const p of got) {
        const feet = boxAt(FEET, p.x, p.y), at = `${p.x},${p.y} (spot ${s.x},${s.y})`;
        assert.ok(F.cellsFree(feet), `feet on a blocked cell ${at}`);
        assert.ok(!ways.some((r) => hit(r, feet)), `in a doorway or gate ${at}`);
        assert.ok(!spots.some((o) => hit(boxAt(BODY, o.x, o.y), feet) || hit(boxAt(BENCH[o.side], o.x, o.y), feet)), `on a workspot ${at}`);
        assert.ok(!L.labels.some((l) => hit(l, boxAt(SPRITE, p.x, p.y))), `under a name ${at}`);
        assert.ok(Math.abs(p.x - s.x) <= 64 && Math.abs(p.y - s.y) <= 26, `not beside its bench ${at}`);
        sides.push(Math.sign(p.x - s.x) === (s.side === 'left' ? -1 : 1));
        assert.ok(!taken.some((q) => hit(boxAt(SPRITE, q.x, q.y), boxAt(SPRITE, p.x, p.y))), `over another apprentice ${at}`);
        taken.push(p);
      }
    }
    assert.ok(sides.filter(Boolean).length >= sides.length * 0.75, `mostly on the bench's side: ${sides}`); // the other side only at an edge
    assert.ok(seated >= spots.length * 0.6, `most yards seat one: ${seated} of ${spots.length}`);
  });
}

test('Task 70: the walk in follows the grid around what blocks it, then stops on its spot', () => {
  const L = town(TOWNS[0]), F = field(L, measure.size);
  const lot = L.lots[0], door = lot.buildings.find((b) => b.main).door, s = L.walkAreas[lot.group].spots[0];
  const to = slots(s, F.free)[0], from = { x: door.x, y: door.side === 'front' ? lot.buildings.find((b) => b.main).y + 2 : door.apron.y + 8 };
  const pts = path(F.g, from, to);
  assert.deepEqual(pts[0], from); assert.deepEqual(pts.at(-1), to);
  const mv = { x: from.x, y: from.y, path: pts.slice(1), leg: 0 };
  let k = 0;
  while (step(mv, 0.1, 24)) assert.ok(++k < 1000, 'never arrives');
  assert.deepEqual([mv.x, mv.y, mv.path], [to.x, to.y, null]);
  assert.equal(step(mv, 0.1, 24), false); // standing: nothing to do
});

test('Task 70: step moves at its speed and faces where it goes; no grid = a straight walk', () => {
  const mv = { x: 0, y: 0, path: path(null, { x: 0, y: 0 }, { x: -10, y: 0 }).slice(1), leg: 0 };
  assert.equal(step(mv, 0.25, 24), true);
  assert.deepEqual([mv.x, mv.face], [-6, -1]);
  assert.equal(step(mv, 1, 24), false);
  assert.equal(mv.x, -10);
});

// a yard pressed against a pen: no apprentice's feet box touches a blocked cell of its nav grid, its feet keep the
// villagers' STAND clearance off every footprint, and no figure is drawn over a fence, a prop or any other solid thing
test('Task 70: in a tight yard next to a pen, no feet box touches a blocked cell and no figure covers a fence or a prop', () => {
  let checked = 0;
  for (const tw of TOWNS) {
    const L = town(tw), F = field(L, measure.size), g = walkGrid(L), w = name(tw), h = '';
    const solid = L.objects.filter((o) => o.footprint && o.kind !== 'animal').map((o) => { const z = measure.size(o.name); return { x: o.x - (z.w >> 1), y: o.y - (z.foot ?? z.h) - (o.lift ?? 0), w: z.w, h: z.h, name: o.name }; });
    const near = (s) => L.pens.some((p) => Math.abs(p.rect.x + p.rect.w / 2 - s.x) < p.rect.w / 2 + 70 && Math.abs(p.rect.y + p.rect.h / 2 - s.y) < p.rect.h / 2 + 30);
    const spots = Object.values(L.walkAreas).flatMap((a) => a.spots).filter(near), taken = [];
    for (const s of spots) for (const p of slots(s, F.free, SHOW, taken)) {
      taken.push(p); checked++;
      const f = boxAt(FEET, p.x, p.y), at = `${p.x},${p.y} (${w}x${h}, spot ${s.x},${s.y})`;
      for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
        const cx = Math.floor((x - g.x0) / CELL), cy = Math.floor((y - g.y0) / CELL);
        assert.ok(g.cost[cy * g.cols + cx] > 0, `feet on a blocked cell ${at}`);
      }
      const fp = L.objects.find((q) => q.footprint && q.kind !== 'animal' && hit(q.footprint, { x: p.x - STAND, y: p.y - STAND, w: 2 * STAND, h: 2 * STAND }));
      assert.ok(!fp, `feet within STAND of ${fp?.name} ${at}`);
      const o = solid.find((r) => hit(r, boxAt(SPRITE, p.x, p.y)));
      assert.ok(!o, `drawn over ${o?.name} ${at}`);
    }
  }
  assert.ok(checked >= 6, `too few yards by a pen checked: ${checked}`);
});

test('Task 70: no room = fewer seats and a bigger +N; 5 with room = 3 seats and +2', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })), spot = { x: 100, y: 100, side: 'right' };
  assert.deepEqual(seat(five, spot, () => false), { seats: [], more: 5 });
  const one = (p) => p.x === 134 && p.y === 102; // a single free place
  assert.deepEqual(seat(five, spot, one), { seats: [{ a: five[0], p: { x: 134, y: 102 } }], more: 4 });
  const r = seat(five, spot, () => true);
  assert.deepEqual([r.seats.map((x) => x.a.id), r.more], [['a', 'b', 'c'], 2]);
});

// the realism rule (lint V4): no two apprentices' 16x11 figures ever touch, every terminal with 5 subagents at once (3
// seated each, the rest in "+N"), in the author's town, in 8 groups x 3 and beside a cramped bench
test('Task 70: no two apprentice figures intersect (Facu, 8x3, a cramped bench), and lint V4 agrees', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: NAMES[i], color: PALETTE[i], building: BUILDINGS[i], order: i }));
  const towns = { facu: town(TOWNS[0]), '8x3': windowLayout(eight, Object.fromEntries(eight.map((g) => [g.id, 3])), BOX, 7) };
  const apart = (ps, at) => ps.forEach((p, i) => ps.slice(i + 1).forEach((q) => assert.ok(!hit(boxAt(SPRITE, p.x, p.y), boxAt(SPRITE, q.x, q.y)), `${at}: ${p.x},${p.y} over ${q.x},${q.y}`)));
  for (const [w, L] of Object.entries(towns)) {
    const F = field(L, measure.size), taken = [];
    let seated = 0;
    for (const s of Object.values(L.walkAreas).flatMap((a) => a.spots)) {
      const r = seat(five, s, F.free, taken);
      assert.equal(r.seats.length + r.more, 5, w);
      for (const { p } of r.seats) taken.push(p);
      seated += r.seats.length;
    }
    assert.ok(seated >= 3, `${w}: ${seated} seated`);
    apart(taken, w);
    assert.deepEqual(RULES.find((x) => x.id === 'V4').check({ ...L, crew: taken }, measure, {}), [], w); // the scene's layout: V4 alone (the rest read the town's own frame)
  }
  // a cramped bench: free ground for one figure and a half beside it -> one seat, the other four in "+4"
  const spot = { x: 100, y: 100, side: 'right' }, room = (p) => p.x >= 120 && p.x <= 140 && Math.abs(p.y - 102) <= 4;
  const r = seat(five, spot, room);
  assert.deepEqual([r.seats.length, r.more], [1, 4]);
  // a strip two figures wide: two side by side, 17 px or more apart
  const two = seat(five, spot, (p) => p.x >= 120 && p.x <= 154 && p.y === 102);
  assert.equal(two.seats.length, 2); apart(two.seats.map((x) => x.p), 'strip');
});

// the realism rule (lint V5): an apprentice's figure never covers a villager's. Their feet never shared ground, but a
// villager standing a step below a seat (feet apart) had its figure drawn over the goblin. Now the scene hands field.free
// the figures of whoever stands still (geom FIGURE) and of the parent at its bench (a parent with no spot: where it
// stands), and no seat lands under one; V5 agrees
test('Task 70: a seat never puts its figure over a standing villager or over its parent at the bench (lint V5)', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: NAMES[i], color: PALETTE[i], building: BUILDINGS[i], order: i }));
  const V5 = RULES.find((x) => x.id === 'V5');
  for (const [w, L] of [['facu', town(TOWNS[0])], ['8x3', windowLayout(eight, Object.fromEntries(eight.map((g) => [g.id, 3])), BOX, 7)]]) {
    const F = field(L, measure.size), spots = Object.values(L.walkAreas).flatMap((a) => a.spots);
    // where the seats went with nobody about: a villager now stands a step below each (its feet clear of the goblin's)
    const bare = [];
    for (const s of spots) for (const { p } of seat(five, s, F.free, bare).seats) bare.push(p);
    const people = bare.map((p) => ({ x: p.x, y: p.y + 12 }));
    assert.ok(people.every((q, i) => !hit(boxAt(FEET, q.x, q.y), boxAt(FEET, bare[i].x, bare[i].y)) && hit(boxAt(FIGURE, q.x, q.y), boxAt(SPRITE, bare[i].x, bare[i].y))), `${w}: feet apart, figures over`);
    const feet = people.map((q) => boxAt(FEET, q.x, q.y)), figs = people.map((q) => boxAt(FIGURE, q.x, q.y));
    const taken = [];
    let seated = 0;
    for (const s of spots) {
      const mine = [...figs, boxAt(FIGURE, s.x, s.y)];
      for (const { p } of seat(five, s, (p, o) => F.free(p, [...o, ...feet], mine), taken).seats) { taken.push(p); seated++; }
    }
    assert.ok(seated >= 3, `${w}: ${seated} seated`);
    for (const p of taken) for (const r of figs) assert.ok(!hit(boxAt(SPRITE, p.x, p.y), r), `${w}: ${p.x},${p.y} over a villager`);
    // (these made-up villagers may stand over each other: only the apprentices' faults are this test's)
    const mine = (crew) => V5.check({ ...L, crew, people }, measure, {}).filter((f) => f.msg.startsWith('the apprentice'));
    assert.deepEqual(mine(taken), [], w);
    assert.ok(mine(bare).length, `${w}: V5 sees the old seats`);
  }
  // a parent with no spot of its own works where it stands: its seats keep clear of its figure (the old ring started
  // 12 px out, under its body)
  const spot = { x: 100, y: 100, side: 'right' }, me = boxAt(FIGURE, spot.x, spot.y), open = () => true;
  assert.ok(seat(five, spot, open).seats.some(({ p }) => hit(boxAt(SPRITE, p.x, p.y), me)), 'with no figures handed, the ring reaches under the parent');
  const clear = seat(five, spot, (p) => !hit(boxAt(SPRITE, p.x, p.y), me)).seats;
  assert.equal(clear.length, 3);
  for (const { p } of clear) assert.ok(!hit(boxAt(SPRITE, p.x, p.y), me), `${p.x},${p.y} under its parent`);
});

// seats stay put: one an apprentice already has is kept while it is free (a villager wandering by moves nobody), and
// given up only when someone now stands on it
test('Task 70: an apprentice keeps its seat while it stays free; one taken moves it', () => {
  const three = ['a', 'b', 'c'].map((id) => ({ id })), spot = { x: 100, y: 100, side: 'right' };
  const first = seat(three, spot, () => true).seats, prev = new Map(first.map(({ a, p }) => [a.id, p]));
  // b on a farther free place of the ring than slots() would pick now
  prev.set('b', { x: 100 + 60, y: 100 + 24 });
  const again = seat(three, spot, () => true, [], prev).seats;
  assert.deepEqual(again.map(({ a, p }) => [a.id, p]), [['a', prev.get('a')], ['b', prev.get('b')], ['c', prev.get('c')]]);
  // someone stands on a's seat now: a moves, b and c stay
  const gone = prev.get('a'), next = seat(three, spot, (p) => !(p.x === gone.x && p.y === gone.y), [], prev).seats;
  assert.notDeepEqual(next[0].p, gone);
  assert.deepEqual([next[1].p, next[2].p], [prev.get('b'), prev.get('c')]);
  // a place off this bench's ring (its parent moved) is not kept
  const far = seat(three, spot, () => true, [], new Map([['a', { x: 400, y: 400 }]])).seats;
  assert.notDeepEqual(far[0].p, { x: 400, y: 400 });
});

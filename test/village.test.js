// village.js (Task 67): the town fitted to a box by the ladder (organic town spec §7) and placed in window space.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepare, ladder, place, layout } from '../src/shared/village.js';
import { inside } from '../src/shared/village/island.js';
import { EDGE } from '../src/shared/village/generate.js';
import { FACU, BOX, sceneMeasure as measure, terminalsOf } from './village/village.js';

const groups = FACU.groups.map((g, i) => ({ ...g, site: i })), terminals = terminalsOf(FACU.groups, FACU.counts);
const T = prepare(groups, terminals, 22, measure);   // a seed where the cut saves a column's worth (on most it saves nothing: Task 69, a cut must still walk)
const box = (w, h) => ({ ...BOX, boxW: w, boxH: h });

test('ladder 1: the largest scale in the villager range where the whole island fits', () => {
  const f = ladder(BOX, T);
  assert.deepEqual([f.S, f.crop, f.pan], [2, false, false]);
  assert.ok(T.need.w * 2 <= BOX.boxW && T.need.h * 2 <= BOX.boxH);
  assert.equal(ladder(box(T.need.w * 3, T.need.h * 3), T).S, 3);
});

test('ladder 2: else the island with the least meadow around what is built that still walks, at a scale in range', () => {
  const cut = T.cut().need;
  assert.ok(cut.w < T.need.w || cut.h < T.need.h, `${JSON.stringify(cut)} vs ${JSON.stringify(T.need)}`);
  const f = ladder(box(2 * cut.w, 2 * cut.h), T);
  assert.deepEqual([f.S, f.crop, f.pan], [2, true, false]);
  assert.deepEqual(f.need, cut);
  for (const r of T.core) assert.ok(inside(T.cut().ground.island, r), 'the cut keeps everything built');
});

test('ladder 3-4: else the floor scale, the cut island\'s need reported, and it pans on the focus neighborhood', () => {
  const f = ladder(box(600, 400), T);
  assert.deepEqual([f.S, f.crop, f.pan, f.w, f.h], [2, true, true, 300, 200]);
  assert.deepEqual(f.need, T.cut().need);
  const L = place(T, f, { focus: 'g4', measure }), core = L.lots.find((l) => l.group === 'g4').core;
  // centered on it, unless that would bring an island edge inside the box
  const left = L.bounds.x, right = L.bounds.x + L.bounds.w;
  assert.ok(Math.abs(core.x - 150) <= 1 || left === 0 || right === 300, `x: ${core.x}, town ${left}..${right}`);
  assert.ok(core.x >= 0 && core.x < 300 && core.y >= 0 && core.y < 200, `the focus is on screen: ${JSON.stringify(core)}`);
  assert.equal(ladder(box(100, 90), T).S, 0, 'too small for anything: strip only');
});

test('place: what the town draws rests on the bottom of the box, centered; window mode puts the sea under all of it', () => {
  const f = ladder(BOX, T), L = place(T, f, { measure }), B = L.bounds;
  assert.equal(B.x, Math.round((f.w - T.need.w) / 2));
  assert.equal(B.y + B.h, f.h);
  // nothing drawn touches the box's edge: every sprite (a tree's crown above the island) is inside it, EDGE px clear
  const sprite = (o) => { const z = measure.size(o.name); return { x: o.x - (z.w >> 1), y: o.y - z.foot - (o.lift ?? 0), w: z.w, h: z.h }; };
  for (const r of L.objects.map(sprite)) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= f.w && r.y + r.h <= f.h, `${JSON.stringify(r)} in ${f.w}x${f.h}`);
  // a sprite past the island's side keeps EDGE px from the box's edge
  const I = L.island, past = L.objects.map(sprite).filter((r) => r.x < I.x0 || r.x + r.w > I.x0 + 16 * I.cols);
  for (const r of past) assert.ok(r.x >= EDGE && r.x + r.w <= f.w - EDGE, JSON.stringify(r));
  const all = [...L.objects.map((o) => [o.x, o.y]), ...L.paths.map((p) => [p.x, p.y])];
  for (const [x, y] of all) assert.ok(x >= 0 && x < f.w && y >= 0 && y <= f.h, `${x},${y}`);
  const full = place(T, f, { measure, full: true });
  // Facu's gate: the sea under the whole window (a floating island), its 64 px tile covering every pixel, first in paint order
  const sea = full.ground.filter((t) => t.name === 'island.sea'), covered = (x, y) => sea.some((t) => x >= t.x && x < t.x + 64 && y >= t.y && y < t.y + 64);
  assert.ok([[0, 0], [f.w - 1, 0], [0, f.h - 1], [f.w - 1, f.h - 1], [f.w >> 1, f.h >> 1]].every(([x, y]) => covered(x, y)) && full.ground.slice(0, sea.length).every((t) => t.name === 'island.sea'));
  assert.ok(sea.every((t) => (t.x - full.offset.x) % 64 === 0 && (t.y - full.offset.y) % 64 === 0), 'the sea is laid from the town origin');
  assert.ok(!full.ground.some((t) => t.name === 'island.grass' && !L.ground.some((q) => q.name === t.name && q.x === t.x && q.y === t.y)), 'no grass but the island');
  assert.deepEqual(layout(groups, terminals, BOX, 22, measure).objects, L.objects);
});

test("the author's 9 at the landscape Normal preset (864x877 DIP at 100 %): whole at 2x, crowns and all, no crop", () => {
  for (const seed of [1, 7, 42]) {
    const T2 = prepare(groups, terminals, seed, measure), f = ladder({ ...BOX, boxW: 864, boxH: 877 }, T2);
    assert.deepEqual([f.S, f.crop, f.pan], [2, false, false], `seed ${seed}: need ${JSON.stringify(T2.need)}`);
  }
});

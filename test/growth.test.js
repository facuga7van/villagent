// Growth on screen (src/renderer/scene/growth.js, Task 68): the timeline between two real layouts of the author's town placed
// at the same offset, the refit decision and the pan steps. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, between, keepPlace, panAt, scrollTo, keyOf, STEP, leanOf, fitShift } from '../src/renderer/scene/growth.js';
import { legal, notch, NOTCH } from '../src/shared/village/island.js';
import { prepare, ladder, place } from '../src/shared/village.js';
import { FACU, BOX, sceneMeasure as measure, terminalsOf } from './village/village.js';
import { townView } from '../src/renderer/scene/town-view.js';
import { BUILDINGS, PALETTE } from '../src/shared/palette.js';

const G5 = { id: 'g5', name: 'blog', color: PALETTE[4], building: BUILDINGS[4], order: 4 };
const groupsOf = (n) => [...FACU.groups, G5].slice(0, n).map((g, i) => ({ ...g, site: i }));
const town = (counts, n = 4) => prepare(groupsOf(n), terminalsOf(groupsOf(n), counts), 7, measure);
const FACU9 = { g1: 5, g2: 1, g3: 2, g4: 1 };
// the old town fitted to BOX, and the new one held at its offset (what the scene draws during the animation)
function pair(c0, c1, n0 = 4, n1 = n0) {
  const T0 = town(c0, n0), f = ladder(BOX, T0), L0 = place(T0, f, { measure });
  return { L0, L1: place(town(c1, n1), f, { measure, offset: L0.offset }), f };
}
const dirt = (ts) => ts.filter((t) => t.name.startsWith('path.dirt'));
const cell = (t) => `${t.x},${t.y},${t.w},${t.h}`;
const touch = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
const houses = (L) => L.objects.filter((o) => o.kind === 'building').map(keyOf).sort();
// the island's grass cells drawn in a ground list, by position; a road cell is on ground when the grass is under all of it
const islandOf = (g) => new Set(g.filter((t) => /^island\.(t|tl|tr|l|r|b|bl|br|grass)$/.test(t.name)).map((t) => `${t.x},${t.y}`));
const onGround = (isle, c) => {
  const [gx, gy] = [...isle][0].split(',').map(Number), f = (v, g) => v - ((((v - g) % 16) + 16) % 16);   // the island's own 16 px grid
  for (let x = f(c.x, gx); x < c.x + c.w; x += 16) for (let y = f(c.y, gy); y < c.y + c.h; y += 16) if (!isle.has(`${x},${y}`)) return false;
  return true;
};

test('a new terminal: every old house stays on its pixel, only its own house rises, and it ends on the new town', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g1: 6 }), P = plan(L0, L1, measure.size);
  const before = new Set(houses(L0));
  assert.ok(houses(L0).every((k) => houses(L1).includes(k)), 'an old house moved');
  assert.deepEqual(P.born.filter((o) => o.kind === 'building').map(keyOf), houses(L1).filter((k) => !before.has(k)));
  assert.equal(P.born.filter((o) => o.kind === 'building').length, 1);
  assert.equal(P.gone.filter((o) => o.kind === 'building').length, 0);
  assert.deepEqual(P.ground(P.end), L1.ground, 'the last frame is the new town');
  assert.deepEqual(P.labels(P.end), L1.labels);
  assert.ok(P.end > 0 && P.end < 3, `${P.end} s: short`);
});

test('a new neighborhood: its road draws first, cell by cell from the network, then the hall rises; its label once it stands', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L0, L1, measure.size);
  const old = new Set(dirt(L0.ground).map(cell)), fresh = dirt(L1.ground).filter((c) => !old.has(cell(c)));
  assert.ok(fresh.length >= 3, `${fresh.length} new road cells`);
  const [a, b] = P.phases.in;
  assert.ok(b - a >= 3 * STEP, 'at least 3 steps of road');
  // the cells shown at each step all touch a cell shown before it: the road grows, it never appears in pieces
  let shown = dirt(L1.ground).filter((c) => old.has(cell(c)));
  for (let t = a; t < b - 1e-9; t += STEP) {
    const g = P.ground(t + 1e-6), now = dirt(g).filter((c) => !shown.includes(c) && fresh.includes(c)), isle = islandOf(g);
    for (const c of now) assert.ok(shown.some((s) => touch(s, c)), `${cell(c)} appears away from the road`);
    for (const c of [...shown, ...now]) assert.ok(onGround(isle, c), `${cell(c)} drawn off the island's ground at ${t}`);
    shown = [...shown, ...now];
  }
  assert.equal(shown.length, dirt(L1.ground).length);
  const hall = P.born.find((o) => o.kind === 'building' && o.group === 'g5');
  assert.ok(hall?.main);
  const A = P.anim.get(hall);
  assert.equal(P.sinkAt(A, b - 1e-6), null, 'no hall before its road');
  assert.deepEqual([0, 1, 2, 3].map((k) => P.sinkAt(A, b + k * STEP + 1e-6)), [A.h - 3, 2, 0, 0]);
  assert.ok(!P.labels(P.built - 1e-6).some((l) => l.group === 'g5') && P.labels(P.built).some((l) => l.group === 'g5'), 'its label once it stands');
  // its chimney (if any) moves with it
  for (const o of P.born.filter((q) => q.kind === 'part' && q.grp === hall.id)) assert.deepEqual(P.anim.get(o), { ...A, kind: 'born' });
});

test('a closed terminal: its house sinks first, then its road retracts from the far end; the end is the old town', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L1, L0, measure.size);
  const hall = P.gone.find((o) => o.kind === 'building');
  assert.equal(hall.group, 'g5');
  const A = P.anim.get(hall);
  assert.deepEqual([0, 1, 2].map((k) => P.sinkAt(A, k * STEP + 1e-6)), [2, A.h - 3, null]);
  assert.equal(P.sinkAt(A, -0.01), 0, 'before the change starts (a slide first): in place');
  const [a, b] = P.phases.out, kept = new Set(dirt(L0.ground).map(cell));
  assert.ok(b > a && a === P.phases.sink[1]);
  let left = dirt(P.ground(a - 1e-6)).filter((c) => !kept.has(cell(c)));
  for (let t = a; t < b - 1e-9; t += STEP) {
    const now = dirt(P.ground(t + 1e-6)).filter((c) => !kept.has(cell(c)));
    assert.ok(now.length < left.length, `step ${t}: nothing went`);
    // what is still drawn always hangs from the road that stays: it retracts from its far end, never cut in the middle
    let reach = dirt(L0.ground), rest = now;
    for (let grew = true; grew;) { const r = rest.filter((c) => reach.some((k) => touch(k, c))); grew = r.length > 0; reach = [...reach, ...r]; rest = rest.filter((c) => !r.includes(c)); }
    assert.deepEqual(rest, [], `step ${t}: a piece of road left hanging`);
    left = now;
  }
  assert.equal(left.length, 0);
  assert.deepEqual(P.ground(P.end), L0.ground);
  assert.ok(!P.labels(P.phases.sink[1]).some((l) => l.group === 'g5'));
});

test('nothing changed: an empty timeline', () => {
  const { L0 } = pair(FACU9, FACU9), P = plan(L0, L0, measure.size);
  assert.equal(P.end, 0);
  assert.deepEqual(P.events, []);
});

test('keepPlace: the same box and scale with the grown town whole inside it keeps the offset; else the ladder re-fits', () => {
  const { L1, f } = pair(FACU9, { ...FACU9, g1: 6 });
  assert.ok(keepPlace(f, f, L1));
  assert.ok(!keepPlace(f, { ...f, S: 1 }, L1));
  assert.ok(!keepPlace(f, { ...f, w: f.w - 1 }, L1));
  assert.ok(!keepPlace(f, { ...f, pan: true }, L1));
  const B = L1.bounds;
  assert.ok(!keepPlace(f, f, { ...L1, bounds: { ...B, x: f.w - B.w + 1 } }), 'past the right edge');
  assert.ok(!keepPlace(f, f, { ...L1, bounds: { ...B, y: B.y + f.h } }), 'past the bottom');
  assert.ok(!keepPlace(f, f, { ...L1, bounds: { ...B, y: -1 } }), 'a crown past the top');
  assert.ok(!keepPlace(null, f, L1));
  // what it draws decides, not the fit's need (the old town's): a town that grew past the box doesn't stay
  assert.ok(!keepPlace(f, f, { ...L1, bounds: { ...B, w: f.w + 1, x: 0 } }), 'wider than the box');
});

test('panAt: whole pixels, 6 steps over 250 ms, then there', () => {
  const p = { from: { x: 0, y: 10 }, to: { x: 100, y: -50 }, t0: 1 };
  const xs = [];
  for (let t = 1; t <= 1.3; t += 0.01) { const s = panAt(p, t); assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y)); if (xs.at(-1) !== s.x) xs.push(s.x); }
  assert.deepEqual(xs, [0, 17, 33, 50, 67, 83, 100]);
  assert.deepEqual(panAt(p, 1), { x: 0, y: 10, done: false, next: 1 + 0.25 / 6 });
  assert.deepEqual(panAt(p, 1.25), { x: 100, y: -50, done: true, next: Infinity });
});

test('scrollTo centers the core, its edges never inside the view', () => {
  assert.deepEqual(scrollTo({ x: 300, y: 200 }, 200, 100, 800, 400), { x: 200, y: 150 });
  assert.deepEqual(scrollTo({ x: 10, y: 10 }, 200, 100, 800, 400), { x: 0, y: 0 });
  assert.deepEqual(scrollTo({ x: 790, y: 399 }, 200, 100, 800, 400), { x: 600, y: 300 });
  assert.deepEqual(scrollTo({ x: 50, y: 50 }, 200, 100, 100, 50), { x: -50, y: -25 }, 'narrower than the view: centered');
  assert.deepEqual(scrollTo({ x: 50, y: 300 }, 720, 118, 400, 432), { x: -160, y: 241 }, 'a short wide box: centered across, panned down');
});

test('the new ground grows a ring per frame: every frame a whole legal island holding the last one, its cliff right under its own edge', () => {
  for (const c1 of [{ ...FACU9, g5: 1 }, { ...FACU9, g1: 6 }, { ...FACU9, g3: 3 }]) {
    const { L0, L1 } = pair(FACU9, c1, 4, Object.keys(c1).length), F = between(L0.island, L1.island);
    assert.ok(F && F.length >= 2, `${JSON.stringify(c1)}: ${F?.length} frames`);
    assert.equal(F.at(-1), L1.island);
    const ground = (s) => { const out = new Set(); for (let c = 0; c < s.cols; c++) for (let j = s.bottom[c]; j < s.rows - s.top[c]; j++) out.add(`${s.x0 + 16 * c},${s.yb - 16 * (j + 1)}`); return out; };
    let prev = ground(L0.island);
    for (const s of F) {
      assert.ok(legal(s.top) && legal(s.bottom), 'a legal profile');
      assert.ok(notch(s.top) <= NOTCH && notch(s.bottom) <= NOTCH, `one landmass: ${s.top} | ${s.bottom}`);
      const now = ground(s);
      for (const k of prev) assert.ok(now.has(k), `ground ${k} went away`);
      // one ring: every new cell touches (8-neighbor) the ground of the frame before
      for (const k of now) if (!prev.has(k)) { const [x, y] = k.split(',').map(Number); assert.ok([-16, 0, 16].some((dx) => [-16, 0, 16].some((dy) => prev.has(`${x + dx},${y + dy}`))), `${k} jumps a ring`); }
      for (let c = 0; c < s.cols; c++) assert.ok(s.rows - s.top[c] - s.bottom[c] >= 1, 'no empty column');
      prev = now;
    }
  }
});

test('the ground drawn at each frame: grass in one run per column, the cliff right under it, never under meadow', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L0, L1, measure.size), [a, b] = P.phases.in;
  for (let t = a; t <= b; t += STEP) {
    const g = P.ground(t + 1e-6), isle = islandOf(g), cliff = g.filter((x) => x.name.startsWith('island.cliff'));
    for (const c of cliff) assert.ok(!isle.has(`${c.x},${c.y}`), `cliff under meadow at ${c.x},${c.y} (${t})`);
    const cols = new Map();
    for (const k of isle) { const [x, y] = k.split(',').map(Number); cols.set(x, [...(cols.get(x) ?? []), y]); }
    for (const [x, ys] of cols) {
      ys.sort((p, q) => p - q);
      assert.ok(ys.every((y, i) => !i || y === ys[i - 1] + 16), `column ${x}: floating grass (${t})`);
      const under = cliff.filter((c) => c.x === x).map((c) => c.y).sort((p, q) => p - q);
      assert.deepEqual(under, [ys.at(-1) + 16, ys.at(-1) + 32], `column ${x}: its cliff (${t})`);
    }
  }
});

test('small fill pops in whole after the house stands, nearest it first, a few per frame; big things keep the rise', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L0, L1, measure.size);
  const pops = P.born.filter((o) => P.anim.get(o)?.kind === 'pop'), hall = P.born.find((o) => o.kind === 'building');
  assert.ok(pops.length >= 10 && pops.every((o) => !['building', 'part', 'fence', 'animal'].includes(o.kind)));
  assert.ok(P.born.filter((o) => o.kind === 'fence').every((o) => P.anim.get(o).kind === 'born'), 'a pen rises');
  for (const o of pops) {
    const A = P.anim.get(o);
    assert.ok(A.at >= P.built, 'after the house stands');
    for (let t = 0; t <= P.end; t += STEP / 2) assert.ok([null, 0].includes(P.sinkAt(A, t)), 'whole or not at all');
    assert.equal(P.sinkAt(A, P.end), 0);
  }
  const byFrame = new Map();
  for (const o of pops) byFrame.set(P.anim.get(o).at, [...(byFrame.get(P.anim.get(o).at) ?? []), o]);
  assert.ok([...byFrame.values()].every((l) => l.length <= Math.max(4, Math.ceil(pops.length / 8))), 'a few per frame');
  const d = (o) => Math.hypot(o.x - hall.x, o.y - hall.y), frames = [...byFrame.keys()].sort((p, q) => p - q);
  for (let i = 1; i < frames.length; i++) assert.ok(Math.min(...byFrame.get(frames[i]).map(d)) >= Math.min(...byFrame.get(frames[i - 1]).map(d)) - 1e-9, 'nearest first');
  // what goes and is small (the flowers on the plot): gone from the first frame
  for (const o of P.gone.filter((q) => P.anim.get(q).kind === 'out')) assert.equal(P.sinkAt(P.anim.get(o), 0), null);
});

test('leanOf and fitShift: the side a grown island sticks out of its box, and the one slide that puts it whole in it', () => {
  const I = (x0, cols, top, rows) => ({ x: x0, y: top, w: 16 * cols, h: 16 * (rows + 2) });   // what a town draws (bounds)
  assert.deepEqual(leanOf(I(0, 20, 0, 10), 320, 192), { x: 0, y: 0 });
  assert.deepEqual(leanOf(I(16, 20, 0, 10), 320, 192), { x: 1, y: 0 }, 'past the right edge');
  assert.deepEqual(leanOf(I(-16, 20, -16, 10), 320, 192), { x: -1, y: -1 }, 'past the left and the top');
  assert.deepEqual(leanOf(I(-16, 30, 0, 10), 320, 192), { x: 0, y: 0 }, 'past both sides: no side');
  assert.deepEqual(fitShift(I(48, 20, 0, 10), 360, 192), { x: -8, y: 0 });
  assert.deepEqual(fitShift(I(-32, 20, 8, 10), 360, 192), { x: 32, y: -8 }, 'right and up a little');
  assert.deepEqual(fitShift(I(0, 30, 0, 14), 360, 192), { x: 0, y: 0 }, "too big for the box: no slide (it can't fit)");
});

test('a change whose build waits for a slide: before its clock nothing new shows and what goes stays in place', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L0, L1, measure.size);
  const k = (t) => `${t.name}|${t.x},${t.y},${t.w},${t.h},${t.sx},${t.sy}`;
  assert.deepEqual(new Set(P.ground(-0.2).map(k)), new Set(L0.ground.map(k)), "the old town's ground");
  for (const o of P.born) assert.equal(P.sinkAt(P.anim.get(o), -0.2), null);
  for (const o of P.gone) assert.equal(P.sinkAt(P.anim.get(o), -0.2), 0);
  assert.equal(P.stage(-0.2), 0);
});

// full screen (the owner's decision, stream u): no backdrop under the town, so its island grows ring by ring as in a box,
// and no frame of the change lays a tile around it (a transparent window shows only the island at every step)
test('full screen: the island grows ring by ring and no frame lays ground outside the towns', () => {
  const v = townView(measure), m0 = { groups: groupsOf(4), list: terminalsOf(groupsOf(4), FACU9) }, m1 = { groups: groupsOf(5), list: terminalsOf(groupsOf(5), { ...FACU9, g5: 1 }) };
  const f = v.fit(m0, { ...BOX }), L0 = v.layout(m0, f, f.w, f.h, true).L, L1 = v.layout(m1, f, f.w, f.h, true, L0.offset).L, P = plan(L0, L1, measure.size);
  assert.ok(P.frames >= 2, `${P.frames} island frames`);
  const B = [L0.bounds, L1.bounds], x0 = Math.min(...B.map((b) => b.x)), y0 = Math.min(...B.map((b) => b.y)), x1 = Math.max(...B.map((b) => b.x + b.w)), y1 = Math.max(...B.map((b) => b.y + b.h)) + 1;
  for (const t of P.events) for (const g of P.ground(t + 1e-6)) {
    const z = measure.size(g.name), w = g.w ?? z.w, h = g.h ?? z.h;
    assert.ok(g.x >= x0 && g.y >= y0 && g.x + w <= x1 && g.y + h <= y1, `${t}: ${JSON.stringify(g)}`);
  }
});

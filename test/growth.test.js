// Growth on screen (src/renderer/scene/growth.js, Task 68): the timeline between two real layouts of Facu's town placed
// at the same offset, the refit decision and the pan steps. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, keepPlace, panAt, scrollTo, keyOf, STEP } from '../src/renderer/scene/growth.js';
import { prepare, ladder, place } from '../src/shared/village.js';
import { FACU, BOX, sceneMeasure as measure, terminalsOf } from './village/village.js';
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
    const now = dirt(P.ground(t + 1e-6)).filter((c) => !shown.includes(c) && fresh.includes(c));
    assert.ok(now.length > 0, `step ${t}: no cell`);
    for (const c of now) assert.ok(shown.some((s) => touch(s, c)), `${cell(c)} appears away from the road`);
    shown = [...shown, ...now];
  }
  assert.equal(shown.length, dirt(L1.ground).length);
  const hall = P.born.find((o) => o.kind === 'building' && o.group === 'g5');
  assert.ok(hall?.main);
  const A = P.anim.get(hall);
  assert.equal(P.sinkAt(A, b - 1e-6), null, 'no hall before its road');
  assert.deepEqual([0, 1, 2, 3].map((k) => P.sinkAt(A, b + k * STEP + 1e-6)), [A.h - 3, 2, 0, 0]);
  assert.ok(!P.labels(P.end - 1e-6).some((l) => l.group === 'g5') && P.labels(P.end).some((l) => l.group === 'g5'));
  // its chimney (if any) moves with it
  for (const o of P.born.filter((q) => q.kind === 'part' && q.grp === hall.id)) assert.deepEqual(P.anim.get(o), { ...A, kind: 'born' });
});

test('a closed terminal: its house sinks first, then its road retracts from the far end; the end is the old town', () => {
  const { L0, L1 } = pair(FACU9, { ...FACU9, g5: 1 }, 4, 5), P = plan(L1, L0, measure.size);
  const hall = P.gone.find((o) => o.kind === 'building');
  assert.equal(hall.group, 'g5');
  const A = P.anim.get(hall);
  assert.deepEqual([0, 1, 2].map((k) => P.sinkAt(A, k * STEP + 1e-6)), [2, A.h - 3, null]);
  assert.equal(P.sinkAt(A, -0.01), 2, 'a frame a hair early: still drawn');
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
  const I = L1.island;
  assert.ok(!keepPlace(f, f, { ...L1, island: { ...I, x0: f.w - L1.need.w + 1 } }), 'past the right edge');
  assert.ok(!keepPlace(f, f, { ...L1, island: { ...I, yb: I.yb + f.h } }), 'past the bottom');
  assert.ok(!keepPlace(null, f, L1));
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

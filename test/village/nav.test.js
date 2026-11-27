import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELL, FEET, grid, withBlockers, reachable, clear, route, smooth, cellAt } from '../../src/shared/village/nav.js';
import { silhouette } from '../../src/shared/village/island.js';
import { hit, grow, rngFor } from '../../src/shared/village/geom.js';
import { village, FACU } from './village.js';

// a hand-built layout on a full island w x h (no cliff): objects are { kind, name, footprint }
const flat = (w, h, more = {}) => ({ ground: { island: silhouette(w / 16, h / 16, 0, { full: true, x0: 0, yb: h }) }, objects: [], paths: [], pens: [], decals: [], ...more });
const box = (x, y, w, h, kind = 'prop', name = 'prop.bench') => ({ kind, name, x, y, footprint: { x, y, w, h } });
const at = (g, x, y) => g.cost[cellAt(g, x, y)];
const center = (g, i) => ({ x: g.x0 + CELL * (i % g.cols) + CELL / 2, y: g.y0 + CELL * Math.floor(i / g.cols) + CELL / 2 });
const onRoad = (g, p) => at(g, p.x, p.y) === 1;
const facu = village(FACU.groups, FACU.counts, 360, 326, 7);

test('grid: footprints, fences, trunks, soil, the well, a notch and off the hull are blocked; a road is 1, grass 2', () => {
  const L = facu, g = grid(L), fp = (pred) => L.objects.find(pred).footprint, mid = (r) => [r.x + (r.w >> 1), r.y + (r.h >> 1)];
  assert.equal(g.cost.length, g.cols * g.rows);
  assert.equal(at(g, ...mid(fp((o) => o.kind === 'building'))), 0, 'building');
  assert.equal(at(g, ...mid(fp((o) => o.name === 'fence.run'))), 0, 'fence run');
  assert.equal(at(g, ...mid(fp((o) => o.kind === 'tree' || o.kind === 'forest'))), 0, 'trunk');
  assert.equal(at(g, ...mid(fp((o) => /^prop\.well/.test(o.name)))), 0, 'well');
  const s = L.decals.find((d) => d.name.startsWith('decal.soil'));
  assert.equal(at(g, s.x + 8, s.y + 6), 0, 'soil');
  const sil = L.ground.island, n = sil.bottom.findIndex((b, c) => b > 0 && c > 0 && c < sil.cols - 1 && sil.bottom[c - 1] === 0);
  assert.ok(n > 0, 'the author has a notch');
  assert.equal(at(g, sil.x0 + 16 * n + 8, sil.yb - 8), 0, 'notch');
  assert.equal(cellAt(g, sil.x0 - 20, sil.yb - 40), -1, 'off the grid');
  assert.equal(at(g, sil.x0 + 2, sil.yb - 40), 0, 'the edge, inside the grid');
  const st = L.paths.find((p) => p.id === 'street.W');
  assert.equal(at(g, st.x + 30, st.y + 8), 1, 'street');
  // blockers grow by FEET: a cell FEET - 1 px off a bench is blocked, one FEET + CELL px off is not
  const b = flat(160, 160, { objects: [box(80, 80, 16, 8)] }), h = grid(b);
  assert.equal(at(h, 80 - FEET + 1, 84), 0);
  assert.equal(at(h, 96 + FEET - 1, 84), 0);
  assert.equal(at(h, 80 - FEET - CELL, 84), 2);
  assert.equal(at(h, 1, 84), 0, "the island edge grows by FEET too");
  assert.equal(at(h, CELL + 1, 84), 2);
});

test('grid: a pen\'s gate is blocked unless opts.pen is that pen; animals never block', () => {
  const p = facu.pens[0], gate = facu.objects.find((o) => o.name === 'fence.gate' && o.grp === p.id).footprint, x = gate.x + (gate.w >> 1), y = gate.y + (gate.h >> 1);
  assert.equal(at(grid(facu), x, y), 0);
  assert.equal(at(grid(facu, { pen: 'other' }), x, y), 0);
  assert.ok(at(grid(facu, { pen: p.id }), x, y) > 0);
  const L = flat(160, 160, { objects: [box(60, 60, 16, 8, 'animal', 'animal.cow')] });
  assert.equal(at(grid(L), 68, 64), 2);
});

test('grid: opts.body keeps a whole box on the island (a head never hangs over the top edge)', () => {
  const L = flat(160, 160), body = { dx: -8, dy: -21, w: 17, h: 34 }, g = grid(L, { body });
  assert.equal(at(grid(L), 80, 10), 2);
  assert.equal(at(g, 80, 10), 0);
  assert.equal(at(g, 80, 26), 2);
  assert.equal(at(g, 80, 150), 0, '13 px of number plate under the feet');
  assert.equal(at(g, 4, 80), 0);
});

test('reachable: the inside of a pen is not reachable from outside it, unless the gate is open for it', () => {
  const st = facu.paths.find((p) => p.id === 'street.W'), from = { x: st.x + 30, y: st.y + 8 };
  for (const p of facu.pens) {
    const inner = { x: p.inner.x + (p.inner.w >> 1), y: p.inner.y + (p.inner.h >> 1) };
    const g = grid(facu), R = reachable(g, from);
    assert.equal(R.length, g.cost.length);
    assert.equal(R[cellAt(g, from.x, from.y)], 1);
    assert.ok(at(g, inner.x, inner.y) > 0, `the middle of ${p.id} is free ground`);
    assert.equal(R[cellAt(g, inner.x, inner.y)], 0, p.id);
    assert.equal(route(g, from, inner), null, `no route into ${p.id}`);
    const o = grid(facu, { pen: p.id });
    assert.equal(reachable(o, from)[cellAt(o, inner.x, inner.y)], 1, `${p.id} open`);
  }
});

test('clear: false across a wall one cell thick, at any angle (no tunnelling between diagonal cells)', () => {
  const g = grid(flat(256, 256)), c = (x, y) => g.cost[cellAt(g, x, y)];
  // a straight wall at x = 128, and a staircase that only touches at its corners
  const straight = { ...g, cost: g.cost.slice() }, stairs = { ...g, cost: g.cost.slice() };
  for (let y = 0; y < 256; y += CELL) straight.cost[cellAt(g, 128, y)] = 0;
  for (let k = 0; k < g.cols; k++) stairs.cost[cellAt(g, CELL * k, CELL * k)] = 0;
  assert.equal(c(128, 128), 2);
  for (let a = -80; a <= 80; a += 5) {
    const t = (a * Math.PI) / 180, d = 60;
    const A = { x: 128 - d * Math.cos(t), y: 128 - d * Math.sin(t) }, B = { x: 128 + d * Math.cos(t), y: 128 + d * Math.sin(t) };
    assert.equal(clear(straight, A, B), false, `straight wall, ${a} deg`);
    // across the staircase: perpendicular to it and around that
    const u = ((a + 135) * Math.PI) / 180, P = { x: 128 + d * Math.cos(u), y: 128 + d * Math.sin(u) }, Q = { x: 128 - d * Math.cos(u), y: 128 - d * Math.sin(u) };
    assert.equal(clear(stairs, P, Q), false, `staircase, ${a + 135} deg`);
  }
  assert.equal(clear(straight, { x: 20, y: 20 }, { x: 100, y: 200 }), true);
  assert.equal(clear(g, { x: 20, y: 20 }, { x: 230, y: 230 }), true);
});

test('route: around a bench, never through it nor across a blocked corner', () => {
  const L = flat(160, 160, { objects: [box(72, 40, 16, 60)] }), g = grid(L), A = { x: 40, y: 70 }, B = { x: 120, y: 70 };
  assert.equal(clear(g, A, B), false);
  const r = route(g, A, B);
  assert.ok(r && r.length > 2);
  assert.deepEqual(r[0], A); assert.deepEqual(r.at(-1), B);
  const bench = grow(L.objects[0].footprint, FEET);
  for (let i = 1; i < r.length; i++) {
    assert.ok(clear(g, r[i - 1], r[i]), `step ${i}`);
    assert.ok(!hit({ x: r[i].x, y: r[i].y, w: 1, h: 1 }, bench));
  }
  // a 1-cell-thick diagonal staircase corner to corner (its cells touch only at their corners): a wall, with no corner cutting
  const k = grid(flat(160, 160)), sq = { ...k, cost: k.cost.slice() };
  for (let i = 0; i < k.cols; i++) sq.cost[i * k.cols + i] = 0;
  const P = { x: 120, y: 30 }, Q = { x: 30, y: 120 };
  assert.equal(route(sq, P, Q), null, 'the staircase is a wall: no route across it');
  assert.ok(route(sq, P, { x: 150, y: 60 }), 'same side: routed');
});

test('route: takes the road when it is at most twice the meadow, the meadow when the road is longer', () => {
  // A and B 96 px apart over grass; a U road under them: 2 x down + 96 across
  const U = (down) => flat(256, 256, { paths: [
    { id: 'a', x: 32, y: 32, w: 16, h: down + 16 }, { id: 'c', x: 32, y: 32 + down, w: 112, h: 16 }, { id: 'b', x: 128, y: 32, w: 16, h: down + 16 }] });
  const A = { x: 40, y: 40 }, B = { x: 136, y: 40 };
  const share = (L) => { const g = grid(L), r = route(g, A, B); return r.filter((p) => onRoad(g, p)).length / r.length; };
  assert.ok(share(U(32)) > 0.9, 'road 160 px vs meadow 96: road');     // 160 < 192
  assert.ok(share(U(80)) < 0.3, 'road 256 px vs meadow 96: meadow');   // 256 > 192
});

test('smooth: every segment is clear; a route along an L-shaped road around a house is 2 segments', () => {
  // the L: down x = 32..48, then right along y = 192..208; a house fills the elbow's inside
  const L = flat(256, 256, { paths: [{ id: 'v', x: 32, y: 32, w: 16, h: 176 }, { id: 'h', x: 32, y: 192, w: 192, h: 16 }],
    objects: [box(51, 0, 205, 186, 'building', 'bld.big'), box(0, 211, 256, 45, 'building', 'bld.long'), box(0, 0, 29, 211, 'building', 'bld.left')] });
  const g = grid(L), r = route(g, { x: 40, y: 40 }, { x: 216, y: 200 }), s = smooth(g, r);
  assert.ok(r.length > 10);
  assert.equal(s.length, 3, JSON.stringify(s));
  assert.deepEqual(s[0], r[0]); assert.deepEqual(s.at(-1), r.at(-1));
  for (let i = 1; i < s.length; i++) assert.ok(clear(g, s[i - 1], s[i]));
  // on the author's village, smoothed routes stay clear and never get longer than the raw ones
  const f = grid(facu), R = reachable(f, { x: 40, y: 150 }), cells = [...R.keys()].filter((i) => R[i]), rng = rngFor(1, 'smooth');
  for (let k = 0; k < 40; k++) {
    const a = center(f, cells[Math.floor(rng() * cells.length)]), b = center(f, cells[Math.floor(rng() * cells.length)]);
    const raw = route(f, a, b), sm = smooth(f, raw), len = (p) => p.slice(1).reduce((t, q, i) => t + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0);
    for (let i = 1; i < sm.length; i++) assert.ok(clear(f, sm[i - 1], sm[i]));
    assert.ok(len(sm) <= len(raw) + 1e-9);
  }
});

test('withBlockers: a copy with the dynamic layer, the base grid untouched', () => {
  const g = grid(flat(160, 160)), h = withBlockers(g, [{ x: 60, y: 60, w: 14, h: 5 }]);
  assert.equal(at(g, 66, 62), 2);
  assert.equal(at(h, 66, 62), 0);
  assert.equal(at(h, 60 - FEET + 1, 62), 0);
  assert.equal(route(h, { x: 20, y: 62 }, { x: 120, y: 62 }).some((p) => hit({ x: p.x, y: p.y, w: 1, h: 1 }, grow({ x: 60, y: 60, w: 14, h: 5 }, FEET))), false);
});

// Task 67's golden of the author's town doesn't exist yet: the benchmark runs on today's generator at its largest box
// (1024 x 640: 256 x 160 = 40960 cells, ~4x the ~11000 of the town the spec measures), so the budget holds with room.
// ponytail: re-point it at Task 67's golden when it lands
test('cost: route across the author\'s village under 2 ms on average over 200 random pairs', () => {
  for (const [w, h] of [[360, 326], [1024, 640]]) {
    const L = village(FACU.groups, FACU.counts, w, h, 7), g = grid(L), st = L.paths.find((p) => p.id === 'street.W');
    const R = reachable(g, { x: st.x + 30, y: st.y + 8 }), cells = [...R.keys()].filter((i) => R[i]), rng = rngFor(7, 'bench', w);
    const pairs = Array.from({ length: 200 }, () => [center(g, cells[Math.floor(rng() * cells.length)]), center(g, cells[Math.floor(rng() * cells.length)])]);
    for (const [a, b] of pairs.slice(0, 20)) route(g, a, b);   // warm up the JIT
    const t0 = performance.now();
    let found = 0;
    for (const [a, b] of pairs) if (route(g, a, b)) found++;
    const avg = (performance.now() - t0) / pairs.length;
    console.log(`nav bench ${w}x${h}: ${g.cols}x${g.rows} cells, ${cells.length} reachable, ${avg.toFixed(3)} ms/route`);
    assert.equal(found, pairs.length);
    assert.ok(avg < 2, `${avg.toFixed(3)} ms`);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zones } from '../src/shared/layout-scene.js';
import { mulberry32, init, step, clampTo } from '../src/shared/wander.js';

const G = (n) => Array.from({ length: n }, (_, i) => ({ id: `g${i}` }));
const inside = (v, r) => v.x >= r.x && v.x <= r.x + r.w && v.y >= r.y && v.y <= r.y + r.h;

test('zones cover the width in order, respect minimum, integers, building on top, walk inside', () => {
  const { zones: zs, scrollWidth } = zones(G(3), { g0: 1, g1: 5, g2: 10 }, 360, 186, { street: 12 });
  assert.equal(scrollWidth, 360);
  let x = 0;
  for (const z of zs) {
    assert.equal(z.x, x);
    assert.ok(z.w >= 64);
    x += z.w;
    for (const r of [z, z.building, z.walk]) for (const k of 'xywh') assert.ok(Number.isInteger(r[k]));
    assert.equal(z.building.y, z.y);
    assert.ok(z.building.x >= z.x && z.building.x + z.building.w <= z.x + z.w);
    assert.ok(z.walk.y >= z.building.y + z.building.h + 12);
    assert.ok(z.walk.x >= z.x && z.walk.x + z.walk.w <= z.x + z.w && z.walk.y + z.walk.h <= z.y + z.h);
  }
  assert.equal(x, 360);
  assert.ok(zs[2].w > zs[1].w && zs[1].w >= zs[0].w);
});

test('zones: opts.weight replaces max(2, count); without it nothing changes', () => {
  const w = (opts) => zones(G(2), { g0: 1, g1: 5 }, 300, 100, opts).zones.map((z) => z.w);
  assert.deepEqual(w({ minZone: 10 }), [85, 215]);                                  // 2 : 5
  assert.deepEqual(w({ minZone: 10, weight: (c) => 3 + c }), [100, 200]);           // 4 : 8
});

test('scrollWidth grows when minimums overflow', () => {
  const r = zones(G(6), {}, 360, 186);
  assert.ok(r.zones.every((z) => z.w === 64));
  assert.equal(r.scrollWidth, 384);
});

const zone = zones(G(1), [3], 200, 186, { street: 8 }).zones[0];

test('wander: legs <= 2.5s, waits 5-12s, facing follows x, stays in walk rect', () => {
  const rng = mulberry32(42);
  let v = { ...init({}, zone, rng), wait: 0 };
  let walkT = 0, legs = 0;
  const waits = [];
  for (let i = 0; i < 600; i++) {
    const p = v;
    v = step(v, 0.1, zone, rng);
    assert.ok(inside(v, zone.walk));
    if (v.walking) walkT += 0.1;
    else if (p.walking) { assert.ok(walkT <= 2.5, `leg ${walkT}`); legs++; walkT = 0; waits.push(v.wait); }
    if (v.x > p.x + 1e-9) assert.equal(v.facing, 'right');
    if (v.x < p.x - 1e-9) assert.equal(v.facing, 'left');
  }
  assert.ok(legs >= 3);
  assert.ok(waits.every((w) => w >= 5 - 1e-9 && w <= 12 + 1e-9));
});

test('frozen never moves', () => {
  const rng = mulberry32(1);
  let v = { ...init({}, zone, rng), wait: 0 };
  const { x, y } = v;
  for (let i = 0; i < 100; i++) {
    v = step(v, 0.1, zone, rng, { frozen: true });
    assert.deepEqual([v.x, v.y, v.walking], [x, y, false]);
  }
});

test('targets avoid frozen positions', () => {
  const rng = mulberry32(7);
  const avoid = [{ x: zone.walk.x + 100, y: zone.walk.y + 40 }];
  let walked = 0;
  for (let n = 0; n < 200; n++) {
    const v = step({ x: avoid[0].x + 20, y: avoid[0].y, tx: 0, ty: 0, walking: false, wait: 0, facing: 'left' }, 0.1, zone, rng, { avoid });
    if (v.walking) { walked++; assert.ok(Math.hypot(v.tx - avoid[0].x, v.ty - avoid[0].y) >= 14); }
  }
  assert.ok(walked > 0);
});

test('after 8 failed tries it stays put', () => {
  let n = 0;
  const rng = () => (n++, 0.5);
  const v0 = { x: 50, y: zone.walk.y + 20, tx: 0, ty: 0, walking: false, wait: 0, facing: 'left' };
  const v = step(v0, 0.1, zone, rng, { avoid: [{ x: 50, y: v0.y }], avoidRadius: 9999 });
  assert.equal(v.walking, false);
  assert.deepEqual([v.x, v.y], [50, v0.y]);
  assert.equal(n, 16);
});

test('consecutive inits get different waits; clampTo keeps inside', () => {
  const rng = mulberry32(3);
  const a = init({}, zone, rng), b = init({}, zone, rng);
  assert.notEqual(a.wait, b.wait);
  assert.ok(a.wait >= 0 && a.wait <= 12);
  const c = clampTo({ x: 9999, y: -5, tx: 1, ty: 1, walking: true }, zone);
  assert.ok(inside(c, zone.walk));
  assert.deepEqual([c.walking, c.tx, c.ty], [false, c.x, c.y]);
});

test('margin of 10 px holds on all 4 edges', () => {
  const w = zone.walk, rng = mulberry32(11);
  let v = { ...init({}, zone, rng), wait: 0 };
  for (let i = 0; i < 3000; i++) {
    v = step(v, 0.1, zone, rng);
    assert.ok(v.x >= w.x + 10 - 1e-9 && v.x <= w.x + w.w - 10 + 1e-9);
    assert.ok(v.y >= w.y + 10 - 1e-9 && v.y <= w.y + w.h - 10 + 1e-9);
  }
});

test('an unclamped leg lasts >= 1 s at ~24 px/s; wait counts down', () => {
  const big = zones(G(1), {}, 1000, 600).zones[0];
  const rng = mulberry32(5);
  let v = { x: 500, y: 350, tx: 500, ty: 350, walking: false, wait: 0, facing: 'left' };
  v = step(v, 0.1, big, rng);
  assert.ok(v.walking);
  let t = 0;
  while (v.walking) {
    const p = v;
    v = step(v, 0.1, big, rng);
    t += 0.1;
    if (v.walking) assert.ok(Math.abs(Math.hypot(v.x - p.x, v.y - p.y) - 2.4) < 1e-6);
  }
  assert.ok(t >= 0.9 && t <= 2.2, `leg ${t}`);
  const w0 = v.wait;
  assert.ok(Math.abs(step(v, 0.5, big, rng).wait - (w0 - 0.5)) < 1e-9);
});

test('degenerate walk rect, dt spike, NaN and negative dt', () => {
  const flat = { ...zone, walk: { ...zone.walk, h: 0 } };
  const rng = mulberry32(9);
  let v = { ...init({}, flat, rng), wait: 0 };
  for (let i = 0; i < 200; i++) { v = step(v, 0.1, flat, rng); assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y)); }
  const s = step({ x: 50, y: 60, tx: 100, ty: 60, walking: true, wait: 0, facing: 'right' }, 5, zone, rng);
  assert.deepEqual([s.x, s.y, s.walking], [100, 60, false]);
  for (const dt of [NaN, -3, undefined]) {
    const a = { x: 50, y: 60, tx: 100, ty: 60, walking: true, wait: 0, facing: 'right' };
    const r = step(a, dt, zone, rng);
    assert.deepEqual([r.x, r.y], [50, 60]);
  }
});

// sprites.js size (Task 48 Step 1): recipes and strips measured like the generator does; an unknown name never throws
test('sprites sizeOf: a recipe, a strip, and an unknown name (16x16, one warning per name)', async () => {
  const warns = [], orig = console.warn;
  // sprites.js imports island.js, which opens the island window at import: a stub window/document so it loads under node
  globalThis.window ??= { open: () => null };
  globalThis.document ??= { implementation: { createHTMLDocument: () => ({ createElement: () => ({}), head: { append() {} }, body: { append() {}, classList: { add() {} } } }) }, querySelectorAll: () => [], getElementById: () => null };
  console.warn = (m) => warns.push(m);
  try {
    const { sizeOf } = await import('../src/renderer/scene/sprites.js');
    assert.deepEqual([sizeOf('bld.flat-3x2.blue').w, sizeOf('bld.flat-3x2.blue').h], [64, 56]);
    assert.deepEqual([sizeOf('bld.hut-door.orange').w, sizeOf('bld.hut-door.orange').h], [32, 56]);
    assert.ok(sizeOf('mill.blades').w > 0 && sizeOf('tree.oak').h > 0);
    assert.ok(sizeOf('house').h > 0);
    assert.deepEqual(['w', 'h', 'foot'].map((k) => sizeOf('nope.nothing')[k]), [16, 16, 16]);
    sizeOf('nope.nothing');
    assert.equal(warns.filter((m) => m.includes('nope.nothing')).length, 1);
  } finally { console.warn = orig; }
});

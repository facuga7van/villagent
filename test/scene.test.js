import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zones, scale } from '../src/shared/layout-scene.js';
import { mulberry32, init, step, clampTo } from '../src/shared/wander.js';

const G = (n) => Array.from({ length: n }, (_, i) => ({ id: `g${i}` }));
const inside = (v, r) => v.x >= r.x && v.x <= r.x + r.w && v.y >= r.y && v.y <= r.y + r.h;

test('scale uses device pixels', () => {
  assert.equal(scale(1080, 1), 3);
  assert.equal(scale(1440, 1), 4);
  assert.equal(scale(864, 1.25), 3);
  assert.equal(scale(100, 1), 2);
});

test('zones cover the width in order, respect minimum, integers, building on top, walk inside', () => {
  const { zones: zs, scrollWidth } = zones(G(3), [1, 5, 10], 360, 186, { street: 12 });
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

test('scrollWidth grows when minimums overflow', () => {
  const r = zones(G(6), [1, 1, 1, 1, 1, 1], 360, 186);
  assert.ok(r.zones.every((z) => z.w === 64));
  assert.equal(r.scrollWidth, 384);
});

const zone = zones(G(1), [3], 200, 186, { street: 8 }).zones[0];

test('wander: stays in walk rect, legs <= 2.5s, waits 5-12s, facing follows x', () => {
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

test('same seed sequence gives different initial waits; clampTo keeps inside', () => {
  const rng = mulberry32(3);
  const a = init({}, zone, rng), b = init({}, zone, rng);
  assert.notEqual(a.wait, b.wait);
  assert.ok(a.wait >= 0 && a.wait <= 12);
  assert.ok(inside(clampTo({ x: 9999, y: -5 }, zone), zone.walk));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUR, EASE, SPRING, INERTIA, ART_FPS, bezier, spring, inertia, quantize, gridKeyframes, bayer, markerExit } from '../src/shared/motion.js';

// the owner, 2026-11-28: "todo suave". Easing is allowed, but every value a frame shows lands on a whole grid unit.

test('tokens: durations short enough for a tool, the art at 8 fps', () => {
  assert.ok(Object.values(DUR).every((d) => d > 0 && d <= 360));
  assert.equal(ART_FPS, 8);
  assert.ok(SPRING.camera.w > 0 && SPRING.snap.w > 0 && SPRING.edge.w > 0);
});

test('bezier: endpoints exact, monotonic in between, ease-out ahead of linear', () => {
  for (const e of Object.values(EASE)) {
    const f = bezier(e);
    assert.equal(f(0), 0); assert.equal(f(1), 1);
    let prev = 0;
    for (let i = 1; i <= 100; i++) { const y = f(i / 100); assert.ok(y >= prev - 1e-9, `monotonic at ${i}`); prev = y; }
  }
  assert.ok(bezier(EASE.out)(0.3) > 0.6, 'out: most of the way early');
  const io = bezier(EASE.inOut);
  assert.ok(io(0.2) < 0.2 && io(0.8) > 0.8 && Math.abs(io(0.5) - 0.5) < 0.01, 'inOut: slow, fast, slow, symmetric');
});

// the spring's whole path at 4 ms steps
const run = (s, to, w, ms) => { const xs = []; for (let t = 0; t < ms; t += 4) { s = spring(s, to, 0.004, w); xs.push(s.x); } return { xs, s }; };

test('spring: critically damped, 24 -> 0 never crosses 0 and lands by 250 ms (the dock snap)', () => {
  const { xs, s } = run({ x: 24, v: 0 }, 0, SPRING.snap, 400);
  assert.ok(xs.every((x) => x >= 0), 'no overshoot into the taskbar');
  assert.ok(xs.every((x, i) => i === 0 || x <= xs[i - 1] + 1e-9), 'monotonic');
  assert.ok(Math.abs(xs[Math.floor(250 / 4)]) < 0.5, `|x| < 0.5 by 250 ms (${xs[62]})`);
  assert.ok(s.done && s.x === 0 && s.v === 0, 'done lands exactly on the target');
});

test('spring: settle times per token (camera 50 px ~250 ms, 200 px under 400 ms; edge faster than snap)', () => {
  const at = (from, w) => { let s = { x: from, v: 0 }, t = 0; while (!s.done && t < 2) { s = spring(s, 0, 0.004, w); t += 0.004; } return t; };
  assert.ok(at(50, SPRING.camera) > 0.2 && at(50, SPRING.camera) < 0.3);
  assert.ok(at(200, SPRING.camera) < 0.4);
  assert.ok(at(24, SPRING.edge) < at(24, SPRING.snap));
});

test('spring: a retarget mid-flight is continuous (velocity kept: the step per 4 ms never jumps)', () => {
  let s = { x: 0, v: 0 }, prev = 0, step = 0, jerk = 0;
  for (let t = 0; t < 0.6; t += 0.004) {
    s = spring(s, t < 0.1 ? 100 : -50, 0.004, SPRING.camera);
    const d = s.x - prev; jerk = Math.max(jerk, Math.abs(d - step)); step = d; prev = s.x;
  }
  assert.ok(jerk < 2, `largest change of the 4 ms step ${jerk}`);
});

test('spring: a long frame (a stalled main thread) never explodes', () => {
  const s = spring({ x: 100, v: 0 }, 0, 0.5, SPRING.snap);
  assert.ok(s.done && s.x === 0);
});

test('inertia: decays, stops below `stop`, glides at most v0 * tau', () => {
  let s = { x: 0, v: 1000 }, t = 0;
  while (!s.done && t < 3) { s = inertia(s, 1 / 60, INERTIA); t += 1 / 60; }
  assert.ok(s.done && Math.abs(s.v) < INERTIA.stop && s.v === 0);
  assert.ok(s.x > 0 && s.x <= 1000 * INERTIA.tau + 1e-9, `glide ${s.x}`);
  assert.ok(t < 1.5, `stops within 1.5 s (${t})`);
});

test('quantize: whole units, base-relative for a rigid move on device pixels', () => {
  assert.equal(quantize(2.4, 1), 2);
  assert.equal(quantize(2.6, 2), 2);
  assert.equal(quantize(3.1, 2), 4);
  assert.equal(quantize(0.3, 0.8), 0.8 * 0 + 0); // round(0.375) = 0
});

test('gridKeyframes: first = from, last = to, offsets monotonic in [0, 1], values whole units, held with steps(1, end)', () => {
  const unit = 1 / 1.25; // one device px at 125 %
  const k = gridKeyframes('translate', 0, -200, { dur: 180, ease: EASE.out, unit, fmt: (v) => `0 ${v}px` });
  assert.equal(k[0].offset, 0); assert.equal(k[0].translate, '0 0px');
  assert.equal(k.at(-1).offset, 1); assert.equal(k.at(-1).translate, '0 -200px');
  assert.ok(k.every((f, i) => f.offset >= 0 && f.offset <= 1 && (i === 0 || f.offset > k[i - 1].offset)));
  assert.ok(k.every((f) => f.easing === 'steps(1, end)'));
  const vals = k.map((f) => parseFloat(f.translate.split(' ')[1]));
  assert.ok(vals.every((v) => Math.abs(v / unit - Math.round(v / unit)) < 1e-6), 'every value a whole device px');
  assert.ok(vals.every((v, i) => i === 0 || v < vals[i - 1] || (i === vals.length - 1 && v === vals[i - 1])), 'monotonic, no repeated value (but the end held)');
  assert.ok(k.length <= 180 / (1000 / 240) + 2, `count ${k.length}`);
  assert.ok(k.length >= 6, 'eased: many distinct values, not 4 steps');
});

test('gridKeyframes: a base puts the values on the absolute grid; two axes quantize each', () => {
  const k = gridKeyframes('translate', [0, 0], [30, -7], { dur: 140, ease: EASE.out, unit: 1, base: [0.4, 0.25], fmt: ([x, y]) => `${x}px ${y}px` });
  for (const f of k.slice(1, -1)) {
    const [x, y] = f.translate.split(' ').map(parseFloat);
    assert.ok(Math.abs((x + 0.4) - Math.round(x + 0.4)) < 1e-9 && Math.abs((y + 0.25) - Math.round(y + 0.25)) < 1e-9);
  }
  assert.equal(k.at(-1).translate, '30px -7px');
});

test('gridKeyframes: no duration or no distance = one keyframe (the end)', () => {
  assert.equal(gridKeyframes('translate', 0, 10, { dur: 0, ease: EASE.out, unit: 1, fmt: String }).length, 1);
  assert.equal(gridKeyframes('translate', 5, 5, { dur: 180, ease: EASE.out, unit: 1, fmt: String }).length, 1);
});

test('bayer: the 4x4 ordered dither split in levels, pairwise disjoint, together every cell', () => {
  for (const n of [4, 8]) {
    const L = bayer(n), all = L.flat().map(([x, y]) => `${x},${y}`);
    assert.equal(L.length, n);
    assert.ok(L.every((l) => l.length === 16 / n));
    assert.equal(new Set(all).size, 16);
  }
  // the first level is spread over the tile (a regular grid), never a clump
  assert.deepEqual(bayer(4)[0].map(([x, y]) => `${x},${y}`).sort(), ['0,0', '0,2', '2,0', '2,2']);
});

test('markerExit: frame 0 lifted 1 art px, frame 1 gone', () => {
  assert.equal(markerExit(0), -1);
  assert.equal(markerExit(1), null);
  assert.equal(markerExit(5), null);
});

test('gridKeyframes: fmt may give several properties (a line that moves and widens)', () => {
  const k = gridKeyframes('x', [0, 10], [40, 20], { dur: 140, ease: EASE.out, unit: 2, fmt: ([x, w]) => ({ left: `${x}px`, width: `${w}px` }) });
  assert.deepEqual(k.at(-1), { offset: 1, left: '40px', width: '20px', easing: 'steps(1, end)' });
  assert.ok(k.every((f) => !('x' in f)));
});

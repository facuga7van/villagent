import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dragKind, dragged, clampAxis, clampScroll, dragScroll, wheelPan, followStep, SLOP, STEP, cameraStep, flingVelocity, glideStep } from '../src/shared/pan.js';
import { INERTIA } from '../src/shared/motion.js';

// the terminal's window is its own now: only the town's pan (drag, wheel, follow) and motion remain here

test('drag rule: a cut town pans from its ground, a whole one moves the window, the title bar always moves it; < 4 px is a click', () => {
  assert.equal(dragKind({ bar: false, ground: true, cut: true, noDrag: false }), 'move'); // a cut island moves too (2026-12-18)
  assert.equal(dragKind({ bar: false, ground: true, cut: true, noDrag: true }), 'pan'); // full screen: the window can't move, the view can
  assert.equal(dragKind({ bar: false, ground: true, cut: false, noDrag: false }), 'move');
  assert.equal(dragKind({ bar: false, ground: true, cut: false, noDrag: true }), null);
  assert.equal(dragKind({ bar: true, ground: false, cut: true, noDrag: false }), 'move'); // never a pan from the title bar
  assert.equal(dragKind({ bar: true, ground: false, cut: false, noDrag: true }), null);
  assert.equal(dragKind({ bar: false, ground: false, cut: true, noDrag: false }), null); // a villager, a house: a click
  assert.equal(SLOP, 4);
  assert.equal(dragged(3, 2), false); // 3.6 px
  assert.equal(dragged(0, 4), true);
  assert.equal(dragged(-3, -3), true); // 4.2 px
});

test('pan clamp: whole logical px, from 0 to the town edge; a town narrower than the view stays centered', () => {
  assert.equal(clampAxis(-10, 300, 500), 0);
  assert.equal(clampAxis(250, 300, 500), 200);
  assert.equal(clampAxis(57.6, 300, 500), 58);
  assert.equal(clampAxis(40, 300, 300), 0);
  assert.equal(clampAxis(40, 300, 280), -10);
  assert.deepEqual(clampScroll({ x: 999, y: -5 }, { W: 400, H: 200 }, { w: 640, h: 450 }), { x: 240, y: 0 });
  // a drag: the ground under the press stays under the pointer (k = logical px per CSS px = dpr / S: 1.25 / 2)
  const view = { W: 432, H: 223 }, town = { w: 562, h: 520 };
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, 40, -32, 0.625, view, town), { x: 35, y: 120 });
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, 1000, 1000, 0.625, view, town), { x: 0, y: 0 });
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, -1000, -1000, 0.625, view, town), { x: 130, y: 297 });
  for (const dx of [-7, -3, 1, 5, 13]) for (const k of [0.5, 0.625, 1 / 3]) {
    const s = dragScroll({ x: 60, y: 100 }, dx, dx, k, view, town);
    assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y), JSON.stringify({ dx, k, s }));
  }
});

test('wheel: up and down pans vertically, Shift sideways (as deltaX or deltaY); an axis with no room hands it over', () => {
  const both = { x: true, y: true };
  assert.deepEqual(wheelPan({ dy: 100 }, both), { x: 0, y: STEP });
  assert.deepEqual(wheelPan({ dy: -100 }, both), { x: 0, y: -STEP });
  assert.deepEqual(wheelPan({ dy: 100, shift: true }, both), { x: STEP, y: 0 });
  assert.deepEqual(wheelPan({ dx: -100, shift: true }, both), { x: -STEP, y: 0 });
  assert.deepEqual(wheelPan({ dx: 30 }, both), { x: STEP, y: 0 }); // a touchpad's sideways swipe
  assert.deepEqual(wheelPan({ dy: 100 }, { x: true, y: false }), { x: STEP, y: 0 }); // cut only sideways
  assert.deepEqual(wheelPan({ dy: 100, shift: true }, { x: false, y: true }), { x: 0, y: STEP }); // cut only up and down
  assert.deepEqual(wheelPan({ dy: 100 }, { x: false, y: false }), { x: 0, y: 0 });
});

test('a pan by hand holds until the active terminal changes; then the view follows it, as before', () => {
  const m = { active: 't1' };
  // the same terminal: held, whatever the group or the villager's place
  assert.equal(followStep({ manual: m, active: 't1', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'hold');
  assert.equal(followStep({ manual: m, active: 't1', gid: 'g2', focus: 'g1', seen: 't1', offView: false }), 'hold');
  // another terminal: the auto-follow takes over, even in the same group with its villager in view
  assert.equal(followStep({ manual: m, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: false }), 'follow');
  // no pan by hand: the old rule (a new group), plus a new active villager out of the view (its strip mark clicked)
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g2', focus: 'g1', seen: 't1', offView: false }), 'follow');
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: false }), 'stay');
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'follow');
  // the same terminal walking out of the view never drags the view after it
  assert.equal(followStep({ manual: null, active: 't1', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'stay');
});

// ---- motion (the owner, 2026-11-28: "todo suave"): the camera springs, a flick glides, both whole px on screen ----

test('camera: critically damped toward the target on both axes, |x - target| < 0.5 by 400 ms for 200 px', () => {
  let c = { x: 0, y: 300, vx: 0, vy: 0, to: { x: 200, y: 250 } }, t = 0;
  const xs = [];
  while (t < 0.4) { c = cameraStep(c, 1 / 60); t += 1 / 60; xs.push(c.x); }
  assert.ok(xs.every((x, i) => x <= 200 && (i === 0 || x >= xs[i - 1])), 'monotonic, never past the target');
  assert.ok(c.done && c.x === 200 && c.y === 250);
});

test('fling: the velocity over the last 80 ms; a slow drag none; capped', () => {
  const at = (x, ms) => ({ x, y: 0, t: ms / 1000 });
  const fast = flingVelocity([at(0, 0), at(10, 20), at(30, 40), at(60, 60), at(100, 80)], 0.08);
  assert.ok(fast.vx > 1000 && fast.vy === 0, `fast ${fast.vx}`);
  assert.deepEqual(flingVelocity([at(0, 0), at(1, 40), at(2, 80)], 0.08), { vx: 0, vy: 0 }); // 25 px/s < minStart
  assert.ok(Math.hypot(...Object.values(flingVelocity([at(0, 0), at(400, 50)], 0.05))) <= INERTIA.cap + 1e-9);
  assert.deepEqual(flingVelocity([at(0, 0), at(100, 20)], 0.3), { vx: 0, vy: 0 }, 'released after a rest: no glide');
});

test('glide: stops below `stop`, never past a clamp (that axis loses its velocity), total under v0 * tau', () => {
  const view = { W: 100, H: 100 }, town = { w: 400, h: 150 }, clamp = (s) => clampScroll(s, view, town);
  let g = { x: 50, y: 20, vx: 1000, vy: 900 }, t = 0, xs = [];
  while (!g.done && t < 3) { g = glideStep(g, 1 / 60, clamp); t += 1 / 60; xs.push(g); }
  assert.ok(g.done && t < 1.5);
  assert.ok(xs.every((s) => s.y <= 50 && s.x <= 300), 'clamped: y stops at the town edge (150 - 100)');
  assert.equal(xs.at(-1).y, 50);
  assert.ok(g.x - 50 <= 1000 * INERTIA.tau + 1e-9);
});

test('wheelPan with k (a precision touchpad): its deltas 1:1 in logical px, the same axis rules', () => {
  assert.deepEqual(wheelPan({ dx: 0, dy: 6 }, { x: true, y: true }, 0.5), { x: 0, y: 3 });
  assert.deepEqual(wheelPan({ dx: 0, dy: -5 }, { x: true, y: false }, 0.4), { x: -2, y: 0 }); // no room down: sideways
});

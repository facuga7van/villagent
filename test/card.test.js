import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeCard, clampTo, fontOf, rectOk, MIN, FONT } from '../src/main/card.js';

const D1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const D2 = { id: 2, bounds: { x: 1920, y: -400, width: 1080, height: 1920 }, workArea: { x: 1920, y: -400, width: 1080, height: 1872 } };
const displays = [D1, D2];

test('a saved rect comes back on its monitor, whole', () => {
  const r = { x: 2100, y: 100, width: 420, height: 600 };
  assert.deepEqual(placeCard({ saved: r, displays, primary: 1 }), r);
  // past the bottom of monitor 2's work area: pulled in, same size
  assert.deepEqual(placeCard({ saved: { x: 2100, y: 1300, width: 420, height: 600 }, displays, primary: 1 }), { x: 2100, y: 872, width: 420, height: 600 });
});

test('no saved rect: the last one; none: the primary right side; a monitor that is gone: the primary', () => {
  const last = { x: 50, y: 60, width: 300, height: 200 };
  assert.deepEqual(placeCard({ saved: null, last, displays, primary: 1 }), last);
  assert.deepEqual(placeCard({ displays, primary: 1 }), { x: 1920 - 380 - 24, y: 240, width: 380, height: 560 });
  assert.deepEqual(placeCard({ saved: { x: 5000, y: 50, width: 300, height: 200 }, displays, primary: 1 }), { x: 1620, y: 50, width: 300, height: 200 });
  assert.deepEqual(placeCard({ saved: { x: 'a' }, last: { x: 10, y: 10, width: 0, height: 5 }, displays: [D2, D1], primary: 1 }).x, 1516);
});

test('an open card on the same spot pushes the new one 24 px down-right; sizes clamp to the minimum and the work area', () => {
  const r = { x: 100, y: 100, width: 300, height: 200 };
  assert.deepEqual(placeCard({ saved: r, displays, primary: 1, taken: [r, { ...r, x: 124, y: 124 }] }), { ...r, x: 148, y: 148 });
  assert.deepEqual(clampTo({ x: 10, y: 10, width: 50, height: 20 }, D1.workArea), { x: 10, y: 10, width: MIN.width, height: MIN.height });
  assert.deepEqual(clampTo({ x: -50, y: -50, width: 5000, height: 5000 }, D1.workArea), D1.workArea);
});

test('fontOf and rectOk', () => {
  assert.deepEqual([fontOf(undefined), fontOf(3), fontOf(99), fontOf(17.4), fontOf(NaN)], [FONT.def, FONT.min, FONT.max, 17, FONT.def]);
  assert.equal(rectOk({ x: 0, y: 0, width: 1, height: 1 }), true);
  assert.equal(rectOk({ x: 0, y: 0, width: 1 }), false);
  assert.equal(rectOk(null), false);
});

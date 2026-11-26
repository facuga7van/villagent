import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, solid } from '../src/shared/mask.js';

// 4x3 alpha: an L of solid pixels
const A = [
  255, 0, 0, 0,
  255, 0, 0, 1,
  255, 255, 0, 0,
];

test('mask: alpha > 0 is solid, 0 is not', () => {
  const m = build(A, 4, 3);
  assert.equal(solid(m, 0, 0), true);
  assert.equal(solid(m, 1, 0), false);
  assert.equal(solid(m, 3, 1), true); // alpha 1 counts
  assert.equal(solid(m, 1, 2), true);
  assert.equal(solid(m, 2, 2), false);
});

test('mask: RGBA data (ImageData) reads the alpha channel', () => {
  const rgba = A.flatMap((a) => [9, 9, 9, a]);
  const m = build(rgba, 4, 3);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) assert.equal(solid(m, x, y), A[y * 4 + x] > 0, `${x},${y}`);
  assert.equal(solid(build([200, 0, 0, 0], 1, 1), 0, 0), false); // a red pixel with alpha 0 is not solid
});

test('mask: outside, fractional and empty', () => {
  const m = build(A, 4, 3);
  for (const [x, y] of [[-1, 0], [4, 0], [0, -1], [0, 3], [NaN, 0]]) assert.equal(solid(m, x, y), false, `${x},${y}`);
  assert.equal(solid(m, 0.9, 2.5), true); // floors to (0, 2)
  assert.equal(solid(m, 1.99, 1.2), false); // (1, 1)
  assert.equal(solid(null, 0, 0), false);
  assert.equal(solid(build([], 0, 0), 0, 0), false);
});

test('mask: 1 bit a pixel', () => {
  assert.equal(build(new Array(64 * 8).fill(255), 64, 8).bits.length, 64);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, pickScale, floorScale } from '../src/shared/scale.js';

const need = { minW: 360, minH: 176 };
// boxes are DIP; the plan's examples are physical px, so they're written px / scaleFactor
const pick = (pxW, pxH, scaleFactor, n = need) => pickScale({ boxW: pxW / scaleFactor, boxH: pxH / scaleFactor, scaleFactor, figureH: 18, size: 'normal', need: n });

test('candidates: the integer scales that put an 18 px villager in the size range', () => {
  assert.deepEqual(candidates(1.25, 18, 'normal'), [3]);
  assert.deepEqual(candidates(1.0, 18, 'normal'), [2, 3]);
  assert.deepEqual(candidates(1.5, 18, 'normal'), [3, 4]);
  assert.deepEqual(candidates(1.0, 18, 'chico'), [2]); // 36
  assert.deepEqual(candidates(1.0, 18, 'grande'), [3, 4]); // 54, 72
});

test('pickScale: the largest candidate that fits the need', () => {
  assert.deepEqual(pick(1080, 744, 1.25), { S: 3, w: 360, h: 248 });
  assert.deepEqual(pick(1075, 361, 1.0), { S: 2, w: 537, h: 180 }); // at 3 it would be 120 tall
  assert.deepEqual(pick(1920, 1032, 1.0), { S: 3, w: 640, h: 344 });
});

test('pickScale: below the range when no candidate fits, S 0 when nothing does', () => {
  assert.deepEqual(pick(700, 300, 1.0), { S: 1, w: 700, h: 300 }); // 2 gives 350x150
  assert.deepEqual(pick(300, 100, 1.0), { S: 0, w: 0, h: 0 });
});

test('floorScale: the smallest S with a villager of 24 DIP or more, never above the smallest candidate', () => {
  assert.equal(floorScale(1.0, 18, 'normal'), 2);  // 36 DIP (= the smallest candidate)
  assert.equal(floorScale(1.25, 18, 'normal'), 2); // 28.8 DIP, below the [3] range
  assert.equal(floorScale(1.5, 18, 'normal'), 2);  // exactly 24 DIP
  assert.equal(floorScale(2.0, 18, 'normal'), 3);  // 27 DIP
  assert.equal(floorScale(1.0, 18, 'grande'), 2);  // 36: below grande's [3, 4]
  assert.equal(floorScale(1.0, 30, 'chico'), 1);   // a 30 px figure at 1x
});

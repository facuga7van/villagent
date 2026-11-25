import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowBounds } from '../src/main/bounds.js';

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const right = { x: 1920, y: -400, width: 1080, height: 1880 }; // a portrait monitor to the right

test('saved bounds on a display are kept', () => {
  assert.deepEqual(windowBounds({ x: 2000, y: -300, w: 900, h: 1600 }, [primary, right], primary), { x: 2000, y: -300, width: 900, height: 1600 });
});
test('off every display -> default size centered on the primary, clamped to it', () => {
  assert.deepEqual(windowBounds({ x: -10000, y: -10000, w: 900, h: 1600 }, [primary, right], primary), { x: 510, y: 0, width: 900, height: 1040 });
});
test('less than 100 px visible counts as off-screen', () => {
  const b = windowBounds({ x: 1850, y: 100, w: 900, h: 800 }, [primary], primary); // 70 px on the primary
  assert.equal(b.x, 510);
  assert.equal(windowBounds({ x: 1800, y: 100, w: 900, h: 800 }, [primary], primary).x, 1800); // 120 px
});
test('no saved bounds or garbage -> default', () => {
  for (const s of [null, { x: 'a', y: 0, w: 900, h: 900 }, { x: 0, y: 0, w: 0, h: 900 }]) assert.equal(windowBounds(s, [primary], primary).width, 900);
});

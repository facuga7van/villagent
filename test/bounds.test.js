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
test('the title strip needs 100 px side to side on a display', () => {
  assert.equal(windowBounds({ x: 1850, y: 100, w: 900, h: 800 }, [primary], primary).x, 510); // 70 px
  assert.equal(windowBounds({ x: 1800, y: 100, w: 900, h: 800 }, [primary], primary).x, 1800); // 120 px
});
test('title strip above or below the display -> default, even if the body shows', () => {
  assert.equal(windowBounds({ x: 100, y: -500, w: 900, h: 1000 }, [primary], primary).x, 510); // body visible, title above
  assert.equal(windowBounds({ x: 100, y: 1030, w: 900, h: 800 }, [primary], primary).x, 510); // 10 px of title at the bottom
  assert.equal(windowBounds({ x: 100, y: -8, w: 900, h: 800 }, [primary], primary).y, -8); // the invisible border is fine
});
test('the saved size is clamped to the display it lands on', () => {
  const b = windowBounds({ x: 100, y: 0, w: 2400, h: 1600 }, [primary, right], primary);
  assert.deepEqual([b.x, b.y, b.width, b.height], [100, 0, 1920, 1040]);
});
test('no saved bounds or garbage -> default', () => {
  for (const s of [null, { x: 'a', y: 0, w: 900, h: 900 }, { x: 0, y: 0, w: 0, h: 900 }]) assert.equal(windowBounds(s, [primary], primary).width, 900);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gripSize, toggleFrac, gripRect } from '../src/shared/grip.js';

// a panel 600 tall above the island (side up, beside): its bottom (y 700) stays, the top edge is the grip
const up = { side: 'up', over: false, panel: { x: 100, y: 100, width: 800, height: 600 }, panelMax: { x: 100, y: 0, width: 960, height: 700 } };

test('beside, above the island: the top edge sets the height, the bottom (island side) stays', () => {
  assert.deepEqual(gripSize(up, 'far', 500, 300), { axis: 'h', size: 400, frac: 0.571, line: 300 });
  assert.deepEqual(gripSize(up, 'far', 500, -50), { axis: 'h', size: 700, frac: 1, line: 0 }, 'never past the maximum');
  assert.deepEqual(gripSize(up, 'far', 500, 690), { axis: 'h', size: 160, frac: 0.229, line: 540 }, 'never under 160');
});

test('beside, below the island (side down): the bottom edge sets the height, the top stays', () => {
  const down = { ...up, side: 'down' };
  assert.deepEqual(gripSize(down, 'far', 0, 450), { axis: 'h', size: 350, frac: 0.5, line: 450 });
});

test('over the island: the inner edge. Up = anchored at the top (grip at the bottom), down = anchored at the bottom', () => {
  assert.equal(gripSize({ ...up, over: true, side: 'up' }, 'far', 0, 400).size, 300);
  assert.equal(gripSize({ ...up, over: true, side: 'down' }, 'far', 0, 400).size, 300);
});

test('over a landscape island (right column): the left edge sets the width, the right edge stays', () => {
  const col = { side: 'right', over: true, panel: { x: 960, y: 0, width: 960, height: 1032 }, panelMax: { x: 960, y: 0, width: 960, height: 1032 } };
  assert.deepEqual(gripSize(col, 'far', 1400, 0), { axis: 'w', size: 520, frac: 0.542, line: 1400 });
});

test('beside a corner box (Task 27a): its far edge sets the width; the island side stays', () => {
  // left of the island: the left edge moves, the right one stays
  const left = { side: 'left', over: false, panel: { x: 88, y: 232, width: 960, height: 800 }, panelMax: { x: 88, y: 232, width: 960, height: 800 } };
  assert.deepEqual(gripSize(left, 'far', 548, 0), { axis: 'w', size: 500, frac: 0.521, line: 548 });
  // right of it: the right edge moves, the left one stays
  const right = { side: 'right', over: false, panel: { x: 104, y: 232, width: 960, height: 800 }, panelMax: { x: 104, y: 232, width: 960, height: 800 } };
  assert.deepEqual(gripSize(right, 'far', 604, 0), { axis: 'w', size: 500, frac: 0.521, line: 604 });
  assert.equal(gripSize(right, 'far', 5000, 0).size, 960);
  assert.equal(gripSize(right, 'far', 0, 0).size, 160);
});

test('side edges beside a landscape island: the width, symmetric around the center (the panel stays centered)', () => {
  assert.deepEqual(gripSize(up, 'right', 750, 0), { axis: 'w', size: 500, frac: 0.521, line: 750 });
  assert.deepEqual(gripSize(up, 'left', 250, 0), { axis: 'w', size: 500, frac: 0.521, line: 250 });
  assert.equal(gripSize(up, 'right', 2000, 0).size, 960);
});

test('double click: to the maximum remembering the size, back to it from the maximum', () => {
  assert.deepEqual(toggleFrac(0.5, null), { to: 1, last: 0.5 });
  assert.deepEqual(toggleFrac(1, 0.5), { to: 0.5, last: 0.5 });
  assert.deepEqual(toggleFrac(1, null), { to: null, last: null });
});

// the live grip (spec §5.4): the panel's rect while the edge follows the pointer, the fixed edge where it was
test('gripRect: the rect a drag shows live, the fixed edge kept, the moving one at the line', () => {
  const r = (g, grip, x, y) => gripRect(g, grip, gripSize(g, grip, x, y));
  assert.deepEqual(r(up, 'far', 500, 300), { x: 100, y: 300, width: 800, height: 400 }, 'up: the bottom stays');
  assert.deepEqual(r({ ...up, side: 'down' }, 'far', 0, 450), { x: 100, y: 100, width: 800, height: 350 }, 'down: the top stays');
  assert.deepEqual(r({ ...up, over: true, side: 'up' }, 'far', 0, 400), { x: 100, y: 100, width: 800, height: 300 }, 'over, up: anchored at the top');
  const col = { side: 'right', over: true, panel: { x: 960, y: 0, width: 960, height: 1032 }, panelMax: { x: 960, y: 0, width: 960, height: 1032 } };
  assert.deepEqual(r(col, 'far', 1400, 0), { x: 1400, y: 0, width: 520, height: 1032 }, 'a right column: the right edge stays');
  const beside = { ...col, over: false, panel: { x: 200, y: 0, width: 400, height: 500 }, panelMax: { x: 200, y: 0, width: 800, height: 500 } };
  assert.deepEqual(r(beside, 'far', 450, 0), { x: 200, y: 0, width: 250, height: 500 }, 'right of the island: the left edge stays');
  const land = { side: 'up', over: false, panel: { x: 100, y: 0, width: 800, height: 300 }, panelMax: { x: 0, y: 0, width: 1000, height: 300 } };
  assert.deepEqual(r(land, 'left', 300, 0), { x: 300, y: 0, width: 400, height: 300 }, 'a side grip: symmetric, centered');
});

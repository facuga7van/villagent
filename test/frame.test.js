import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeEdges, edgeAt, frameRect, placeOfRect } from '../src/shared/frame.js';

// landscape 1920x1032 work area at the window's origin, Normal in the right corner, docked at the bottom
const AREA = { x: 0, y: 0, width: 1920, height: 1032 };
const NORMAL = { x: 1056, y: 155, width: 864, height: 877 };
const PRESETS = { chica: { width: 720, height: 619 }, normal: { width: 864, height: 877 }, grande: { width: 1152, height: 1032 }, full: { width: 1920, height: 1032 } };

test('freeEdges: every edge but the docked one', () => {
  assert.deepEqual(freeEdges('bottom', true), ['top', 'left', 'right']);
  assert.deepEqual(freeEdges('top', true), ['bottom', 'left', 'right']);
  assert.deepEqual(freeEdges('bottom', false), ['top', 'bottom', 'left', 'right']);
});

test('edgeAt: the 6 px band inside a free edge, else null', () => {
  const free = freeEdges('bottom', true);
  assert.equal(edgeAt(NORMAL, 1058, 500, free), 'left');
  assert.equal(edgeAt(NORMAL, 1061, 500, free), 'left');
  assert.equal(edgeAt(NORMAL, 1062, 500, free), null);
  assert.equal(edgeAt(NORMAL, 1500, 157, free), 'top');
  assert.equal(edgeAt(NORMAL, 1500, 1030, free), null); // the docked edge
  assert.equal(edgeAt(NORMAL, 1050, 500, free), null); // outside the island
  assert.equal(edgeAt(NORMAL, 1917, 500, free), 'right');
});

test('frameRect: the dragged edge follows the pointer, the opposite one stays; a percent of the work area', () => {
  const r = frameRect(NORMAL, 'top', { x: 0, y: 300 }, AREA, PRESETS);
  assert.deepEqual(r, { rect: { x: 1056, y: 300, width: 864, height: 732 }, preset: null, pct: 71 });
  const l = frameRect(NORMAL, 'left', { x: 900, y: 0 }, AREA, PRESETS);
  assert.deepEqual(l, { rect: { x: 900, y: 155, width: 1020, height: 877 }, preset: null, pct: 53 });
});

test('frameRect: snaps within 12 to a preset size and to the work area edges; names the preset when both sizes match', () => {
  // 8 px from Normal's width (from a custom 904 wide): Normal
  const custom = { ...NORMAL, x: 1016, width: 904 };
  assert.deepEqual(frameRect(custom, 'left', { x: 1048, y: 0 }, AREA, PRESETS), { rect: NORMAL, preset: 'normal', pct: 45 });
  // 10 from the work area's top: the edge; the height is then Grande's, but not the width
  assert.deepEqual(frameRect(NORMAL, 'top', { x: 0, y: 10 }, AREA, PRESETS).rect, { x: 1056, y: 0, width: 864, height: 1032 });
  assert.equal(frameRect(NORMAL, 'top', { x: 0, y: 10 }, AREA, PRESETS).preset, null);
  // the whole work area: Pantalla completa
  const wide = { x: 0, y: 0, width: 1910, height: 1032 };
  assert.equal(frameRect(wide, 'right', { x: 1915, y: 0 }, AREA, PRESETS).preset, 'full');
});

test('frameRect: never past the work area, never under MIN_BOX (200x140 DIP), never inverted', () => {
  assert.deepEqual(frameRect(NORMAL, 'top', { x: 0, y: -500 }, AREA, PRESETS).rect, { x: 1056, y: 0, width: 864, height: 1032 });
  assert.deepEqual(frameRect(NORMAL, 'top', { x: 0, y: 5000 }, AREA, PRESETS).rect, { x: 1056, y: 892, width: 864, height: 140 });
  assert.deepEqual(frameRect(NORMAL, 'left', { x: 5000, y: 0 }, AREA, PRESETS).rect, { x: 1720, y: 155, width: 200, height: 877 });
  assert.deepEqual(frameRect(NORMAL, 'left', { x: -300, y: 0 }, AREA, PRESETS).rect, { x: 0, y: 155, width: 1920, height: 877 });
});

test('placeOfRect: fractions of the work area; x null where null would put it (right corner, or centered on vertical); y only loose', () => {
  assert.deepEqual(placeOfRect({ x: 1016, y: 155, width: 904, height: 877 }, AREA, false, true), { w: 904 / 1920, h: 877 / 1032, x: null });
  assert.deepEqual(placeOfRect({ x: 900, y: 155, width: 904, height: 877 }, AREA, false, true), { w: 904 / 1920, h: 877 / 1032, x: 900 });
  assert.deepEqual(placeOfRect({ x: 900, y: 100, width: 904, height: 800 }, AREA, false, false), { w: 904 / 1920, h: 800 / 1032, x: 900, y: 100 });
  // vertical: centered is null
  const V = { x: 0, y: 0, width: 864, height: 1488 };
  assert.equal(placeOfRect({ x: 216, y: 800, width: 432, height: 688 }, V, true, true).x, null);
  // the area is relative to the window: x and y are relative to the area
  assert.deepEqual(placeOfRect({ x: 1116, y: 255, width: 904, height: 877 }, { ...AREA, x: 100, y: 100 }, false, false), { w: 904 / 1920, h: 877 / 1032, x: null, y: 155 });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dock, islandBox, presetSize, defaultPlace, placeOnDrop, reconcile, panelRect, miniPanel, autoFold, stripBox, windowRect, key, snapGuide, stepPreset, termMin, SIZES } from '../src/main/placement.js';
import { pickScale } from '../src/shared/scale.js';

// a display in DIP; the taskbar (t DIP) on one side, or none
const D = (id, w, h, sf = 1, bar = 'bottom', x = 0, y = 0, t = 48) => ({
  id, scaleFactor: sf, bounds: { x, y, width: w, height: h },
  workArea: { x: x + (bar === 'left' ? t : 0), y: y + (bar === 'top' ? t : 0), width: w - (bar === 'left' ? t : 0), height: h - (bar === 'top' || bar === 'bottom' ? t : 0) },
});
const V = D(1, 864, 1536, 1.25);           // 1080x1920 @125 %: work area 864x1488
const L = D(2, 1920, 1080);                // 1920x1080 @100 %: work area 1920x1032
const QHD = D(3, 2560, 1440);              // 2560x1440 @100 %
const UHD = D(4, 2560, 1440, 1.5);         // 3840x2160 @150 %
const SMALL = D(5, 1366, 768);             // the 1366x768 notebook
const NEED = { minW: 360, minH: 176 }, NONE = { minW: 0, minH: 0 };
const SC = { figureH: 18, size: 'normal' };
const at = (d, preset, need = NEED, extra = {}) => islandBox(d, { ...defaultPlace(d), preset, ...extra }, need, SC);
const logical = (d, b) => pickScale({ boxW: b.width, boxH: b.height, scaleFactor: d.scaleFactor, figureH: 18, size: 'normal', need: NEED });
const inside = (r, a) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const rect = (r) => ({ x: r.x, y: r.y, width: r.width, height: r.height });

test("Normal on the vertical 1080x1920 @125 % is 48 % tall: the author's 9-house town fits whole at S 2", () => {
  const b = at(V, 'normal');
  assert.deepEqual(rect(b), { x: 0, y: 774, width: 864, height: 714 });
  assert.deepEqual(logical(V, b), { S: 3, w: 360, h: 297 });
  // the organic town plan (Task 21/27a note): vertical Normal 100 % x 48 %, so the 9 houses (421x432 logical) need no crop
  assert.deepEqual(pickScale({ boxW: b.width, boxH: b.height, scaleFactor: 1.25, figureH: 18, size: 'normal', need: { minW: 421, minH: 432 } }), { S: 2, w: 540, h: 446 });
});

test("landscape presets are near-square boxes in the bottom-right corner; the author's 9-house town fits Normal at S 2", () => {
  // organic town decision (2026-11-27): Normal = 45 % x 85 % of the work area, against the right corner
  assert.deepEqual(rect(at(L, 'normal', NONE)), { x: 1056, y: 155, width: 864, height: 877 });
  assert.deepEqual(logical(L, at(L, 'normal')), { S: 2, w: 432, h: 438 });
  // the town asks 384x460 logical: 877 DIP is 438 at S 2, so the box grows to the need at the floor scale (920)
  const town = islandBox(L, defaultPlace(), { minW: 384, minH: 460 }, SC);
  assert.deepEqual(rect(town), { x: 1056, y: 112, width: 864, height: 920 });
  assert.deepEqual(pickScale({ boxW: town.width, boxH: town.height, scaleFactor: 1, figureH: 18, size: 'normal', need: { minW: 384, minH: 460 } }), { S: 2, w: 432, h: 460 });
  assert.ok(logical(QHD, at(QHD, 'normal')).h >= 240);
  assert.ok(logical(UHD, at(UHD, 'normal')).h >= 240);
  assert.deepEqual(logical(L, at(L, 'grande')), { S: 3, w: 384, h: 344 });
  assert.ok(logical(V, at(V, 'grande')).h >= 240);
});

test('landscape 1080p at 125 % and 150 %: Chica < Normal < Grande, all in the right corner (floor villager 24 DIP)', () => {
  for (const d of [D(13, 1536, 864, 1.25), D(14, 1280, 720, 1.5)]) {
    const [c, n, g] = ['chica', 'normal', 'grande'].map((p) => at(d, p));
    const msg = JSON.stringify({ sf: d.scaleFactor, c, n, g });
    assert.ok(c.height < n.height && n.height < g.height && c.width <= n.width && n.width < g.width, msg);
    for (const b of [c, n, g]) assert.equal(b.x + b.width, d.workArea.width, msg);
  }
  // Chica's width is the need at S 2 (360 logical); the heights are the preset's
  const wh = (d) => ['chica', 'normal', 'grande'].map((p) => [at(d, p).width, at(d, p).height]);
  assert.deepEqual(wh(D(13, 1536, 864, 1.25)), [[576, 490], [691, 694], [922, 816]]);
  assert.deepEqual(wh(D(14, 1280, 720, 1.5)), [[480, 403], [576, 571], [768, 672]]);
});

test('every preset on both orientations, as fractions of the work area', () => {
  const sizes = (d) => Object.fromEntries(SIZES.map((p) => { const b = at(d, p, NONE); return [p, [b.width, b.height, b.full]]; }));
  assert.deepEqual(sizes(V), { chica: [864, 446, false], normal: [864, 714, false], grande: [864, 818, false], full: [864, 1488, true] });
  assert.deepEqual(sizes(L), { chica: [614, 619, false], normal: [864, 877, false], grande: [1152, 1032, false], full: [1920, 1032, true] });
  assert.deepEqual(rect(at(L, 'full')), L.workArea);
  // preset null = the place's own fractions (x null: the right corner on landscape)
  assert.deepEqual(rect(at(L, null, NONE, { w: 0.5, h: 0.25 })), { x: 960, y: 774, width: 960, height: 258 });
  assert.deepEqual(rect(at(L, null, NONE)), rect(at(L, 'normal', NONE))); // no fractions: Normal, never a NaN rect
  assert.deepEqual(presetSize(L, { preset: 'grande' }), { width: 1152, height: 1032 });
  assert.deepEqual(presetSize(L, { preset: 'full' }), { width: 1920, height: 1032 });
});

test('the need grows a preset (1366x768): never below the village at the smallest candidate scale', () => {
  // smallest candidate at 1.0 is S 2: 360x176 logical = 720x352 DIP
  assert.deepEqual([at(SMALL, 'chica', NONE).width, at(SMALL, 'chica', NONE).height], [437, 432]);
  assert.deepEqual([at(SMALL, 'chica').width, at(SMALL, 'chica').height], [720, 432]);
  assert.deepEqual([at(SMALL, 'normal').width, at(SMALL, 'normal').height], [720, 612]);
  // never past the work area, even for a huge need
  assert.deepEqual(rect(at(SMALL, 'normal', { minW: 5000, minH: 5000 })), SMALL.workArea);
});

test('dock: the taskbar side; left, right or hidden -> bottom', () => {
  assert.equal(dock(L), 'bottom');
  assert.equal(dock(D(9, 1920, 1080, 1, 'top')), 'top');
  assert.equal(dock(D(9, 1920, 1080, 1, 'left')), 'bottom');
  assert.equal(dock(D(9, 1920, 1080, 1, 'none')), 'bottom');
  assert.equal(dock(D(9, 1920, 1080, 1, 'top', 0, 0, 1)), 'bottom'); // a 1 px gap is rounding, not a taskbar
  assert.equal(dock(D(9, 1920, 1080, 1, 'top', 0, 0, 2)), 'top');
  // gaps on both sides (an odd work area): the bigger one wins
  assert.equal(dock({ bounds: { x: 0, y: 0, width: 100, height: 100 }, workArea: { x: 0, y: 10, width: 100, height: 60 } }), 'bottom');
  assert.equal(dock({ bounds: { x: 0, y: 0, width: 100, height: 100 }, workArea: { x: 0, y: 30, width: 100, height: 60 } }), 'top');
  // docked islands sit on that edge, in the right corner (landscape) or centered (vertical)
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'top'), 'normal')), { x: 1056, y: 48, width: 864, height: 877 });
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'left'), 'normal')), { x: 1078, y: 162, width: 842, height: 918 });
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'none'), 'normal')), { x: 1056, y: 160, width: 864, height: 918 }); // 2 px over a hidden taskbar's edge
  assert.equal(islandBox(V, { ...defaultPlace(), preset: null, w: 0.5, h: 0.3 }, NONE, SC).x, 216); // narrow on the vertical: centered
});

test('defaultPlace: docked, centered, Normal, the biggest panel', () => {
  assert.deepEqual(defaultPlace(L), { docked: true, x: null, y: null, preset: 'normal', panel: { w: 1, h: 1 }, panelFull: { w: 1, h: 1 } });
  assert.equal(key(L), '2');
});

test('placeOnDrop: no magnet (F2): exactly where dropped, clamped; docked only touching or past the dock edge', () => {
  const r = (x, y) => ({ x, y, width: 1075, height: 361 });
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 - 24), [L]), { displayId: 2, key: '2', x: 100, y: 647, docked: false }); // 24 from the edge: stays
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 - 1), [L]), { displayId: 2, key: '2', x: 100, y: 670, docked: false });
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361), [L]), { displayId: 2, key: '2', x: 100, y: 671, docked: true }); // touching
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 + 40), [L]), { displayId: 2, key: '2', x: 100, y: 671, docked: true }); // past the edge
  assert.deepEqual(placeOnDrop(r(-200, -50), [L]), { displayId: 2, key: '2', x: 0, y: 0, docked: false });
  assert.deepEqual(placeOnDrop(r(1800, 300), [L]), { displayId: 2, key: '2', x: 845, y: 300, docked: false });
  // a top dock: touching or past its edge only
  const T = D(9, 1920, 1080, 1, 'top');
  assert.equal(placeOnDrop(r(0, 60), [T]).docked, false);
  assert.deepEqual(placeOnDrop(r(0, 40), [T]), { displayId: 9, key: '9', x: 0, y: 0, docked: true });
  // an auto-hidden taskbar (the work area is the monitor): the edge is 2 px in (reveal), so a drop there never moves
  const H = D(6, 1920, 1080, 1, 'none');
  assert.deepEqual(placeOnDrop(r(100, 1080 - 361 - 2), [H]), { displayId: 6, key: '6', x: 100, y: 717, docked: true });
  assert.deepEqual(placeOnDrop(r(100, 1080 - 361 - 3), [H]), { displayId: 6, key: '6', x: 100, y: 716, docked: false });
  // a second display: the one under the island's center, relative to its work area
  const R = D(7, 1920, 1080, 1, 'bottom', 1920, 0);
  assert.deepEqual(placeOnDrop(r(1920 + 300, 200), [L, R]), { displayId: 7, key: '7', x: 300, y: 200, docked: false });
  assert.deepEqual(placeOnDrop(r(1920 - 500, 200), [L, R]), { displayId: 7, key: '7', x: 0, y: 200, docked: false }); // center at 1957
  // a center on no display: the nearest one
  assert.equal(placeOnDrop(r(5000, 200), [L, R]).displayId, 7);
  // displays left of and above the primary: negative coordinates, relative to their own work area
  const W = D(8, 1920, 1080, 1, 'bottom', -1920, 0), N = D(9, 1920, 1080, 1, 'top', 0, -1080);
  assert.deepEqual(placeOnDrop(r(-1920 + 200, 1032 - 361), [L, W, N]), { displayId: 8, key: '8', x: 200, y: 671, docked: true });
  assert.deepEqual(placeOnDrop(r(-1000, 300), [L, W, N]), { displayId: 8, key: '8', x: 845, y: 300, docked: false }); // center at -462
  assert.deepEqual(placeOnDrop(r(300, -1080 + 48), [L, W, N]), { displayId: 9, key: '9', x: 300, y: 0, docked: true });
  assert.deepEqual(placeOnDrop(r(300, -1080 + 48 + 10), [L, W, N]), { displayId: 9, key: '9', x: 300, y: 10, docked: false });
  assert.deepEqual(placeOnDrop(r(300, -700), [L, W, N]), { displayId: 9, key: '9', x: 300, y: 332, docked: false });
  // docked, x stays where dropped; only a drop touching the right edge is the corner: x null on landscape (it stays in the
  // corner when the size changes), the right edge's x on the vertical (null centers there)
  assert.equal(placeOnDrop(r(20, 671), [L]).x, 20);
  assert.equal(placeOnDrop(r(1920 - 1075 - 20, 671), [L]).x, 825);
  assert.deepEqual(placeOnDrop(r(1920 - 1075, 671), [L]), { displayId: 2, key: '2', x: null, y: 671, docked: true });
  assert.deepEqual(placeOnDrop(r(1920 - 1075 + 30, 671), [L]), { displayId: 2, key: '2', x: null, y: 671, docked: true }); // past it: clamped
  assert.equal(placeOnDrop(r(1920 - 1075, 300), [L]).x, 845); // loose: no corner
  assert.deepEqual(placeOnDrop({ x: 450, y: 1190, width: 400, height: 300 }, [V]), { displayId: 1, key: '1', x: 450, y: 1188, docked: true });
  assert.deepEqual(placeOnDrop({ x: 500, y: 1190, width: 400, height: 300 }, [V]), { displayId: 1, key: '1', x: 464, y: 1188, docked: true });
});

test('reconcile: saved display by id, by bounds, else the primary; never mutates', () => {
  const R = D(7, 1920, 1080, 1, 'bottom', 1920, 0);
  const loose = { docked: false, x: 300, y: 500, preset: 'chica', panel: { w: 1, h: 0.5 }, bounds: R.bounds };
  const layout = { display: '7', places: { 7: loose, 2: { preset: 'grande' } } };
  const frozen = JSON.stringify(layout);

  // by id
  let r = reconcile(layout, [L, R], 2);
  assert.equal(r.display, R); assert.equal(r.key, '7'); assert.equal(r.from, '7'); assert.deepEqual(r.place, { ...defaultPlace(R), ...loose });
  // removed -> the primary with its own saved place, merged over the default
  r = reconcile(layout, [L], 2);
  assert.equal(r.display, L); assert.equal(r.key, '2'); assert.equal(r.from, '2'); assert.equal(r.place.preset, 'grande'); assert.equal(r.place.docked, true);
  // the primary with nothing saved -> the default
  assert.deepEqual(reconcile({ display: '7', places: {} }, [L], 2).place, defaultPlace(L));
  assert.equal(reconcile({ display: '7', places: {} }, [L], 2).from, null);
  // it comes back: the island goes back (reconcile never saved the fallback)
  assert.equal(reconcile(layout, [L, R], 2).display, R);
  // a new id with the same bounds (Windows re-enumerated): found by bounds
  const R2 = { ...R, id: 8 };
  r = reconcile(layout, [L, R2], 2);
  assert.equal(r.display, R2); assert.equal(r.key, '8'); assert.equal(r.from, '7'); assert.equal(r.place.x, 300);
  // moved (same id, new bounds): the place is relative, so the island moves with its display
  const left = D(7, 1920, 1080, 1, 'bottom', -1920, 0);
  r = reconcile(layout, [L, left], 2);
  assert.equal(islandBox(r.display, r.place, NEED, SC).x, -1920 + 300);
  // metrics changed: docked stays on the new edge, loose is clamped
  const short = D(7, 1920, 600, 1, 'top', 1920, 0);
  r = reconcile(layout, [L, short], 2);
  const b = islandBox(r.display, r.place, NEED, SC);
  assert.ok(inside(b, short.workArea), JSON.stringify(b));
  const docked = reconcile({ display: '7', places: { 7: { ...loose, docked: true } } }, [L, short], 2);
  assert.equal(islandBox(docked.display, docked.place, NEED, SC).y, 48);
  // no saved display at all: the primary
  assert.equal(reconcile({ display: null, places: {} }, [R, L], 2).display, L);
  // a display named that has no place of its own yet (a drop or "Mover a" onto it): the default, from null
  r = reconcile({ display: '7', places: { 2: { preset: 'grande' } } }, [L, R], 2);
  assert.equal(r.display, R); assert.equal(r.from, null); assert.deepEqual(r.place, defaultPlace(R));
  assert.equal(JSON.stringify(layout), frozen);
});

test('reconcile: a saved partial panel is merged over the default panel (never a NaN size)', () => {
  const r = reconcile({ display: '2', places: { 2: { panel: { w: 0.5 } } } }, [L], 2);
  assert.deepEqual(r.place.panel, { w: 0.5, h: 1 });
  const p = panelRect(L, islandBox(L, r.place, NEED, SC), r.place.panel).rect;
  assert.ok(Object.values(p).every(Number.isFinite), JSON.stringify(p));
});

test('panelRect: beside the island when a free side has 320, else over it (each preset, both orientations)', () => {
  const p = (d, preset, panel = { w: 1, h: 1 }, extra) => { const r = panelRect(d, at(d, preset, NEED, extra), panel); return [r.side, r.over, rect(r.rect)]; };
  // vertical 864x1488: every box preset leaves less than the cap (F4: the work area but the strip's 28, 1460), so the
  // panel is anchored at the top and may grow over the island up to it (stream v); auto, the room beside it
  assert.deepEqual(p(V, 'chica'), ['up', true, { x: 0, y: 0, width: 864, height: 1034 }]);
  assert.deepEqual(p(V, 'normal'), ['up', true, { x: 0, y: 0, width: 864, height: 766 }]);
  assert.deepEqual(p(V, 'grande'), ['up', true, { x: 0, y: 0, width: 864, height: 662 }]);
  assert.deepEqual(p(V, 'normal', { w: 1, h: 1, fit: false }), ['up', true, { x: 0, y: 0, width: 864, height: 1460 }]);
  assert.deepEqual(p(V, 'grande', { w: 1, h: 1, fit: false }), ['up', true, { x: 0, y: 0, width: 864, height: 1460 }]);
  assert.deepEqual(p(V, 'chica', { w: 1, h: 1, fit: false }), ['up', true, { x: 0, y: 0, width: 864, height: 1460 }]);
  // full: a top block over the island, up to all of it (F4)
  assert.deepEqual(p(V, 'full'), ['up', true, { x: 0, y: 0, width: 864, height: 1488 }]);
  // landscape 1920x1032, boxes in the right corner: chica (619 tall) leaves 413 above, but beside it on the left the panel
  // is bigger (stream w: the terminal wins); normal (877) and grande (1032) leave < 320 above: beside on the left (the
  // free side), up to 960 x the whole height (F4), level with the island's bottom
  assert.deepEqual(p(L, 'chica'), ['left', false, { x: 232, y: 0, width: 960, height: 1032 }]);
  assert.deepEqual(p(L, 'normal'), ['left', false, { x: 88, y: 0, width: 960, height: 1032 }]);
  assert.deepEqual(p(L, 'grande'), ['left', false, { x: 0, y: 0, width: 760, height: 1032 }]);
  // full: a right column over the island, min(960, 50 %)
  assert.deepEqual(p(L, 'full'), ['right', true, { x: 960, y: 0, width: 960, height: 1032 }]);
  // a big custom island leaves < 320 on both sides: over
  assert.deepEqual(p(L, null, undefined, { w: 1, h: 0.8 }), ['right', true, { x: 960, y: 206, width: 960, height: 826 }]);
  // top dock: the panel goes down
  assert.deepEqual(p(D(9, 1920, 1080, 1, 'top'), 'chica'), ['left', false, { x: 232, y: 48, width: 960, height: 1032 }]);
  assert.deepEqual(p(D(9, 1920, 1080, 1, 'top'), 'normal'), ['left', false, { x: 88, y: 48, width: 960, height: 1032 }]); // level with the top
  // a loose wide island near the top of a bottom-dock display (no room beside it): the side with room
  assert.deepEqual(p(L, null, undefined, { w: 0.9, h: 0.3, docked: false, x: 0, y: 50 }), ['down', false, { x: 0, y: 410, width: 1728, height: 622 }]);
  // over on a top-dock vertical display: mirrored, the block sits at the island's bottom
  const VT = D(12, 864, 1536, 1.25, 'top');
  assert.deepEqual(p(VT, 'full'), ['down', true, { x: 0, y: 48, width: 864, height: 1488 }]);
  // a narrow island in the left corner: the free side is its right
  const narrow = islandBox(L, { ...defaultPlace(), preset: null, w: 0.05, h: 0.95, docked: false, x: 0 }, NONE, SC);
  assert.deepEqual(rect(narrow), { x: 0, y: 52, width: 96, height: 980 });
  assert.deepEqual(panelRect(L, narrow, { w: 1, h: 1 }), { rect: { x: 104, y: 0, width: 960, height: 1032 }, side: 'right', over: false });
  // over a narrow island on the vertical: 160 wide at least, inside the work area
  const tallV = islandBox(V, { ...defaultPlace(), preset: null, w: 0.05, h: 0.95, docked: false, x: 0 }, NONE, SC);
  const pv = panelRect(V, tallV, { w: 0.01, h: 1 });
  assert.ok(pv.over && pv.rect.width === 160 && pv.rect.x === 0, JSON.stringify(pv));
  // panel.w/h are fractions of the maximum, 160 at least, centered on the island
  assert.deepEqual(p(L, 'chica', { w: 0.5, h: 0.5 })[2], { x: 712, y: 516, width: 480, height: 516 });
  assert.deepEqual(p(L, 'chica', { w: 0.01, h: 0.01 })[2], { x: 1032, y: 872, width: 160, height: 160 });
});

test('panelRect, full + vertical (Facu, 2026-11-27): the panel lowers so the town fits whole below it, never under termMin', () => {
  // the town's height in DIP at the floor scale S 2 on 125 % (overlay.geometry passes it)
  const town = (minH, font = 14) => ({ h: Math.ceil(minH * 2 / 1.25), min: termMin(font, 1.25) });
  const full = at(V, 'full'), P = { w: 1, h: 1 };
  // Facu's 9 houses (cut need 421x432): 692 DIP of town, the panel 1488 - 692 = 796 (was the 70 %, 1042), at the top
  const nine = panelRect(V, full, P, town(432)).rect;
  assert.deepEqual(nine, { x: 0, y: 0, width: 864, height: 796 });
  // the free rect below it holds the town whole at S 2: no crop past the cut, no pan
  assert.deepEqual(pickScale({ boxW: 864, boxH: full.height - nine.height, scaleFactor: 1.25, figureH: 18, size: 'normal', need: { minW: 421, minH: 432 } }), { S: 2, w: 540, h: 432 });
  // a small town (Facu, 2026-11-28: the terminal always wins): the AUTOMATIC height reaches the town (1488 - 240), never
  // ~79 DIP of empty box under it. A chosen height goes up to the cap: the whole island (F4)
  assert.equal(panelRect(V, full, P, town(150)).rect.height, 1488 - 240);
  assert.equal(panelRect(V, full, { w: 1, h: 1, fit: false }, town(150)).rect.height, 1488); // the grips' max: the cap
  // a town too tall for even the smallest panel: the panel at its minimum (the town pans in what is left)
  assert.equal(panelRect(V, full, P, town(900)).rect.height, termMin(14, 1.25));
  assert.equal(panelRect(V, full, P, town(900, 20)).rect.height, termMin(20, 1.25)); // the minimum follows the font
  // a size the person chose (h < 1) stays theirs, the town or not
  assert.equal(panelRect(V, full, { w: 1, h: 0.5 }, town(432)).rect.height, panelRect(V, full, { w: 1, h: 0.5 }).rect.height);
  // top dock: mirrored, the lowered panel sits at the bottom and the town above it
  const VT = D(12, 864, 1536, 1.25, 'top'), vt = panelRect(VT, at(VT, 'full'), P, town(432));
  assert.deepEqual(vt, { rect: { x: 0, y: 48 + 1488 - 796, width: 864, height: 796 }, side: 'down', over: true, fit: vt.rect, auto: true });
});

test('termMin: 12 whole xterm rows at 100/125/150 % and fonts 12/14/18, Cascadia Mono or its Consolas fallback', () => {
  // the font's height (ascent + descent, whole CSS px) as Chromium measures it in Electron 45 (xterm's CharSizeService:
  // fontBoundingBoxAscent + fontBoundingBoxDescent): Cascadia Mono 8..32, Consolas 14 (Consolas' other sizes from its
  // win metrics, ascent and descent each rounded: 1884 / 514 per 2048)
  const cascadia = [9, 10, 11, 13, 14, 15, 16, 18, 19, 20, 21, 22, 24, 24, 25, 26, 28, 29, 30, 31, 33, 34, 35, 36, 38];
  const consolas = (f) => Math.round(f * 1884 / 2048) + Math.round(f * 514 / 2048);
  assert.equal(consolas(14), 17);
  // xterm's math: a row is the font height rounded up to device px; the fit floors the .term box (the panel less the
  // chrome: 34 --px and the 4 px inset) and divides
  const rows = (panel, fontH, sf) => {
    const px = Math.max(1, Math.round(2 * sf)) / sf, row = Math.ceil(fontH * sf) / sf;
    return Math.floor(Math.floor(panel - 34 * px - 8) / row);
  };
  for (const sf of [1, 1.25, 1.5]) for (const font of [12, 14, 18]) {
    const min = termMin(font, sf);
    for (const [name, h] of [['cascadia', cascadia[font - 8]], ['consolas', consolas(font)]]) {
      const n = rows(min, h, sf), msg = JSON.stringify({ sf, font, name, min, n });
      assert.ok(n >= 12, msg); // never 11
      assert.ok(n <= 13, msg); // and not a much bigger panel than needed
    }
  }
  // every font size the settings allow (8..32), on Cascadia Mono's measured heights
  for (const sf of [1, 1.25, 1.5]) for (let f = 8; f <= 32; f++) assert.ok(rows(termMin(f, sf), cascadia[f - 8], sf) >= 12, `${sf} ${f}`);
});

test('panelRect: the town-fit rule never touches landscape full or any non-full preset', () => {
  const town = { h: 900, min: termMin(14) };
  for (const d of [V, L, SMALL, D(9, 1920, 1080, 1, 'top')]) for (const preset of ['chica', 'normal', 'grande', ...(d === V ? [] : ['full'])]) {
    for (const panel of [{ w: 1, h: 1 }, { w: 0.4, h: 0.6 }]) {
      const b = at(d, preset);
      assert.deepEqual(panelRect(d, b, panel, town), panelRect(d, b, panel), JSON.stringify({ id: d.id, preset, panel }));
    }
  }
});

test('windowRect: the island + the biggest panel, with both relative to it; full = the work area', () => {
  const island = at(L, 'chica'), panel = panelRect(L, island, { w: 1, h: 1 }).rect;
  assert.deepEqual(windowRect(L, island, panel), {
    rect: { x: 232, y: 0, width: 1688, height: 1032 },
    island: { x: 968, y: 413, width: 720, height: 619 }, panel: { x: 0, y: 0, width: 960, height: 1032 },
  });
  // the panel beside a corner box (landscape Normal): the window spans both
  const n = at(L, 'normal');
  assert.deepEqual(windowRect(L, n, panelRect(L, n, { w: 1, h: 1 }).rect), {
    rect: { x: 88, y: 0, width: 1832, height: 1032 },
    island: { x: 968, y: 155, width: 864, height: 877 }, panel: { x: 0, y: 0, width: 960, height: 1032 },
  });
  const full = at(L, 'full');
  assert.deepEqual(windowRect(L, full, panelRect(L, full, { w: 1, h: 1 }).rect).rect, L.workArea);
});

test('the window, the island and the panel never leave the work area', () => {
  const displays = [V, L, QHD, UHD, SMALL, D(9, 1920, 1080, 1, 'top'), D(10, 1920, 1080, 1, 'left', -1920, -200), D(11, 1080, 1920, 1, 'none')];
  const places = [{}, { docked: false, x: -500, y: -500 }, { docked: false, x: 99999, y: 99999 }, { docked: false, x: 200, y: 300 }, { docked: true, x: 5000 },
    { preset: null, w: 0.05, h: 0.95 }, { preset: null, w: 0.05, h: 0.95, docked: false, x: 99999 }];
  const presets = [...SIZES, null];
  for (const d of displays) for (const preset of presets) for (const pl of places) for (const need of [NEED, NONE, { minW: 900, minH: 400 }]) {
    const island = islandBox(d, { ...defaultPlace(d), preset, w: 0.7, h: 0.6, ...pl }, need, SC);
    const pr = panelRect(d, island, { w: 1, h: 1 }), w = windowRect(d, island, pr.rect), small = panelRect(d, island, { w: 0.01, h: 0.01 });
    const msg = JSON.stringify({ d: d.id, preset, pl, island, panel: pr.rect, win: w.rect });
    assert.ok(inside(island, d.workArea) && inside(pr.rect, d.workArea) && inside(w.rect, d.workArea), msg);
    assert.ok(pr.rect.width >= 160 && pr.rect.height >= 160 && small.rect.width >= 160 && small.rect.height >= 160 && inside(small.rect, d.workArea), msg);
    assert.ok(inside(w.island, { ...w.rect, x: 0, y: 0 }) && inside(w.panel, { ...w.rect, x: 0, y: 0 }), msg);
  }
});

test('stripBox: the isla mini, the strip\'s height at the dock edge', () => {
  assert.deepEqual(stripBox(V, defaultPlace(V)), { x: 0, y: 1488 - 28, width: 864, height: 28 });
  assert.deepEqual(stripBox(L, defaultPlace(L)), { x: 1056, y: 1032 - 28, width: 864, height: 28 });
  assert.deepEqual(stripBox(D(9, 1920, 1080, 1, 'top'), defaultPlace(L)).y, 48);
  assert.deepEqual(stripBox(L, { ...defaultPlace(L), docked: false, x: 10, y: 20 }), { x: 10, y: 20, width: 864, height: 28 });
});

test('stepPreset: Ctrl+wheel goes to the next or previous preset; a custom size to the first bigger or smaller', () => {
  const P = (preset, o) => ({ ...defaultPlace(), preset, ...o });
  assert.equal(stepPreset(L, P('normal'), 1), 'grande');
  assert.equal(stepPreset(L, P('normal'), -1), 'chica');
  assert.equal(stepPreset(L, P('grande'), 1), 'full');
  assert.equal(stepPreset(L, P('full'), 1), 'full'); // the ends stay
  assert.equal(stepPreset(L, P('chica'), -1), 'chica');
  assert.equal(stepPreset(L, P(null, { w: 0.4, h: 0.7 }), 1), 'normal'); // 768x722: between chica and normal
  assert.equal(stepPreset(L, P(null, { w: 0.4, h: 0.7 }), -1), 'chica');
  assert.equal(stepPreset(L, P(null, { w: 0.1, h: 0.1 }), -1), null); // under chica: nothing below, stays custom
});

test('snapGuide: the nearest candidate within 12, else the value', () => {
  assert.equal(snapGuide(300, [100, 310, 500], 12), 310);
  assert.equal(snapGuide(300, [100, 313, 500], 12), 300);
  assert.equal(snapGuide(300, [], 12), 300);
});

// stream w (feedback items 1 and 5): a town that fits whole draws in a box its own size, so a drag moves what you see and
// the panel sits against the town. need.fullW/H = the uncut island (the renderer's report)
import { ladderFit } from '../src/shared/scale.js';
const SMALLTOWN = { minW: 120, minH: 140, fullW: 150, fullH: 170 };
test('townBox: a town that fits whole shrinks the box to what it draws, at the scale the scene picks there', () => {
  for (const d of [V, L, QHD, UHD, SMALL, D(13, 1536, 864, 1.25)]) for (const preset of ['chica', 'normal', 'grande']) {
    const pre = at(d, preset, { minW: SMALLTOWN.minW, minH: SMALLTOWN.minH }), b = at(d, preset, SMALLTOWN);
    const box = (r) => ({ boxW: r.width, boxH: r.height, scaleFactor: d.scaleFactor, ...SC });
    const f0 = ladderFit(box(pre), { w: 150, h: 170 }, () => ({ w: 120, h: 140 })), f1 = ladderFit(box(b), { w: 150, h: 170 }, () => ({ w: 120, h: 140 }));
    const msg = JSON.stringify({ d: d.id, preset, pre: rect(pre), b: rect(b), f0, f1 });
    assert.ok(b.width <= pre.width && b.height <= pre.height && b.width < pre.width, msg);
    // the scene in the small box: the same scale and the same town, whole, in at most one extra logical px
    assert.ok(f1.S === f0.S && !f1.crop && !f1.pan && f1.w - 150 <= 1 && f1.h - 170 <= 1 && f1.w >= 150 && f1.h >= 170, msg);
    assert.ok(inside(b, d.workArea), msg);
  }
  // docked: on the dock edge; landscape x null = the right corner, vertical x null = centered
  const v = at(V, 'normal', SMALLTOWN), l = at(L, 'normal', SMALLTOWN);
  assert.equal(v.y + v.height, V.workArea.height); assert.equal(v.x, Math.round((V.workArea.width - v.width) / 2));
  assert.equal(l.y + l.height, L.workArea.height); assert.equal(l.x + l.width, L.workArea.width);
});

test('townBox: a loose drop keeps its spot (feedback item 1); a town the preset cuts keeps the preset box', () => {
  const b = at(V, 'normal', SMALLTOWN, { docked: false, x: 500, y: 300 });
  assert.deepEqual([b.x, b.y], [500, 300]);
  // a preset change keeps the top-left
  const g = at(V, 'grande', SMALLTOWN, { docked: false, x: 500, y: 300 });
  assert.deepEqual([g.x, g.y], [500, 300]);
  // no uncut need reported yet: the preset box, as before
  assert.deepEqual(rect(at(V, 'normal', { minW: 120, minH: 140 })), { x: 0, y: 774, width: 864, height: 714 });
  // a town too big for the preset at the floor scale (it pans): the preset box, grown to the need, as before
  const big = { minW: 800, minH: 700, fullW: 820, fullH: 720 }; // wider than the work area at the floor scale
  assert.deepEqual(rect(at(V, 'normal', big)), rect(at(V, 'normal', { minW: 500, minH: 700 })));
  // full stays the work area
  assert.ok(at(V, 'full', SMALLTOWN).full);
});

test('panelRect, landscape: the bigger of above and beside (the terminal wins), tight against a small town', () => {
  const l = at(L, 'normal', SMALLTOWN), p = panelRect(L, l, { w: 1, h: 1 });
  assert.equal(p.side, 'left');
  assert.deepEqual([p.rect.width, p.rect.height, p.rect.x + p.rect.width + 8, p.rect.y + p.rect.height], [960, 1032, l.x, l.y + l.height]);
  // vertical: the panel's auto height reaches the town (8 px apart)
  const v = at(V, 'normal', SMALLTOWN), pv = panelRect(V, v, { w: 1, h: 1 });
  assert.equal(pv.rect.y + pv.rect.height + 8, v.y);
});

// audit item 17: an auto-hidden taskbar leaves the work area = the monitor; the island keeps 2 px free at the bottom edge
// (dock() can't see a hidden bar's side), so the mouse still reaches the row that reveals it
test('auto-hidden taskbar: 2 px free at the dock edge for every size, docked or dropped against it', () => {
  const H = D(20, 1920, 1080, 1, 'none'), HV = D(21, 864, 1536, 1.25, 'none');
  for (const d of [H, HV]) for (const preset of SIZES) {
    const b = at(d, preset);
    assert.equal(b.y + b.height, d.workArea.height - 2, JSON.stringify({ d: d.id, preset, b }));
  }
  assert.equal(at(H, 'normal', SMALLTOWN).y + at(H, 'normal', SMALLTOWN).height, 1078);
  // a loose drop past the bottom edge is clamped 2 px above it too; a visible taskbar changes nothing
  assert.equal(at(H, 'chica', NEED, { docked: false, x: 0, y: 5000 }).y + at(H, 'chica', NEED, { docked: false, x: 0, y: 5000 }).height, 1078);
  assert.equal(at(L, 'chica').y + at(L, 'chica').height, L.workArea.height);
  // the isla mini too
  const s = stripBox(H, defaultPlace());
  assert.equal(s.y + s.height, 1078);
});

test('miniPanel: with the town hidden the panel sits flush on the strip, one piece, at any height, either dock, loose too', () => {
  const T = D(6, 1920, 1080, 1, 'top'), VT = D(7, 864, 1536, 1.25, 'top');
  const touch = (s, p) => (p.side === 'up' ? p.rect.y + p.rect.height === s.y : p.rect.y === s.y + s.height);
  for (const d of [V, L, T, VT, SMALL]) for (const place of [defaultPlace(), { ...defaultPlace(), docked: false, x: 40, y: 300 }]) for (const h of [1, 0.5, 0.1]) {
    const s = stripBox(d, place), p = miniPanel(d, s, { w: 1, h, fit: false }), what = JSON.stringify({ d: d.id, place, h });
    assert.ok(touch(s, p) && p.over === false && inside(p.rect, d.workArea), what);
    assert.ok(p.rect.x <= s.x && p.rect.x + p.rect.width >= s.x + s.width, what); // over the strip's whole width
  }
  // away from the dock when it has room: above on a bottom taskbar, below on a top one; a loose strip near the top: below
  assert.equal(miniPanel(V, stripBox(V, defaultPlace()), { w: 1, h: 1 }).side, 'up');
  assert.equal(miniPanel(VT, stripBox(VT, defaultPlace()), { w: 1, h: 1 }).side, 'down');
  assert.equal(miniPanel(V, stripBox(V, { ...defaultPlace(), docked: false, y: 100 }), { w: 1, h: 1 }).side, 'down');
  // the sizes of a panel beside an island: vertical the whole room, landscape up to 960 x 800
  assert.deepEqual(miniPanel(V, stripBox(V, defaultPlace()), { w: 1, h: 1 }).rect, { x: 0, y: 0, width: 864, height: 1460 });
  assert.deepEqual(miniPanel(L, stripBox(L, defaultPlace()), { w: 1, h: 1 }).rect, { x: 960, y: 204, width: 960, height: 800 });
});

test('autoFold (F5): the town hides under a panel over 2/3 of it, comes back at 1/2 only if it hid itself', () => {
  // vertical Normal: the island 774..1488, the panel from the top up to 1460 (F4)
  const i = at(V, 'normal'), over = (h) => panelRect(V, i, { w: 1, h, fit: false }).rect;
  assert.deepEqual([over(1).height, over(0.8).height, over(0.7).height], [1460, 1168, 1022]); // 96 %, 55 %, 35 % of the town
  assert.equal(autoFold(i, over(1), false, false), true);
  assert.equal(autoFold(i, over(1), true, false), null); // already hidden
  // between 1/2 and 2/3: as it is, either way (no flicker at the edge)
  assert.equal(autoFold(i, over(0.8), false, false), null);
  assert.equal(autoFold(i, over(0.8), true, true), null);
  // shrunk: back only if it hid itself; hidden by hand (Ctrl+Alt+H) stays hidden
  assert.equal(autoFold(i, over(0.7), true, true), false);
  assert.equal(autoFold(i, over(0.7), true, false), null);
  // a panel beside the island (landscape) covers none of it, however tall
  const l = at(L, 'chica'), beside = panelRect(L, l, { w: 1, h: 1 }).rect;
  assert.equal(autoFold(l, beside, false, false), null);
  assert.equal(autoFold(l, beside, true, true), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dock, islandBox, presetSize, defaultPlace, placeOnDrop, reconcile, key, snapGuide, stepPreset, SIZES, MIN_BOX } from '../src/main/placement.js';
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
  // Chica is the preset's own fractions (never grown to the need: the town cuts and pans); the others grow to the need
  const wh = (d) => ['chica', 'normal', 'grande'].map((p) => [at(d, p).width, at(d, p).height]);
  assert.deepEqual(wh(D(13, 1536, 864, 1.25)), [[307, 245], [691, 694], [922, 816]]);
  assert.deepEqual(wh(D(14, 1280, 720, 1.5)), [[256, 202], [576, 571], [768, 672]]);
});

test('every preset on both orientations, as fractions of the work area', () => {
  const sizes = (d) => Object.fromEntries(SIZES.map((p) => { const b = at(d, p, NONE); return [p, [b.width, b.height, b.full]]; }));
  assert.deepEqual(sizes(V), { chica: [864, 327, false], normal: [864, 714, false], grande: [864, 818, false], full: [864, 1488, true] });
  assert.deepEqual(sizes(L), { chica: [384, 310, false], normal: [864, 877, false], grande: [1152, 1032, false], full: [1920, 1032, true] });
  assert.deepEqual(rect(at(L, 'full')), L.workArea);
  // preset null = the place's own fractions (x null: the right corner on landscape)
  assert.deepEqual(rect(at(L, null, NONE, { w: 0.5, h: 0.25 })), { x: 960, y: 774, width: 960, height: 258 });
  assert.deepEqual(rect(at(L, null, NONE)), rect(at(L, 'normal', NONE))); // no fractions: Normal, never a NaN rect
  assert.deepEqual(presetSize(L, { preset: 'grande' }), { width: 1152, height: 1032 });
  assert.deepEqual(presetSize(L, { preset: 'full' }), { width: 1920, height: 1032 });
});

test('the need grows Normal and Grande (1366x768), never Chica nor a size of your own (down to MIN_BOX)', () => {
  // smallest candidate at 1.0 is S 2: 360x176 logical = 720x352 DIP
  assert.deepEqual([at(SMALL, 'chica', NONE).width, at(SMALL, 'chica', NONE).height], [273, 216]);
  assert.deepEqual([at(SMALL, 'chica').width, at(SMALL, 'chica').height], [273, 216]);
  assert.deepEqual([at(SMALL, null, undefined, { w: 0.01, h: 0.01 }).width, at(SMALL, null, undefined, { w: 0.01, h: 0.01 }).height], [MIN_BOX.width, MIN_BOX.height]);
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

test('defaultPlace: docked, centered, Normal (no panel slots: the terminal has its own window)', () => {
  assert.deepEqual(defaultPlace(L), { docked: true, x: null, y: null, preset: 'normal' });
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
  const loose = { docked: false, x: 300, y: 500, preset: 'chica', bounds: R.bounds };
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
  // an old file's panel slots are not merged back in
  assert.deepEqual(Object.keys(reconcile({ display: '2', places: { 2: { preset: 'chica' } } }, [L], 2).place).sort(), ['docked', 'preset', 'x', 'y']);
});

test('the island never leaves the work area', () => {
  const displays = [V, L, QHD, UHD, SMALL, D(9, 1920, 1080, 1, 'top'), D(10, 1920, 1080, 1, 'left', -1920, -200), D(11, 1080, 1920, 1, 'none')];
  const places = [{}, { docked: false, x: -500, y: -500 }, { docked: false, x: 99999, y: 99999 }, { docked: false, x: 200, y: 300 }, { docked: true, x: 5000 },
    { preset: null, w: 0.05, h: 0.95 }, { preset: null, w: 0.05, h: 0.95, docked: false, x: 99999 }];
  const presets = [...SIZES, null];
  for (const d of displays) for (const preset of presets) for (const pl of places) for (const need of [NEED, NONE, { minW: 900, minH: 400 }]) {
    const island = islandBox(d, { ...defaultPlace(d), preset, w: 0.7, h: 0.6, ...pl }, need, SC);
    const msg = JSON.stringify({ d: d.id, preset, pl, island });
    assert.ok(inside(island, d.workArea), msg);
  }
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
// need.fullW/H = the uncut island (the renderer's report)
import { ladderFit } from '../src/shared/scale.js';
const SMALLTOWN = { minW: 120, minH: 140, fullW: 150, fullH: 170 };
test('townBox: a town that fits whole shrinks the box to what it draws, at the scale the scene picks there', () => {
  for (const d of [V, L, QHD, UHD, SMALL, D(13, 1536, 864, 1.25)]) for (const preset of ['normal', 'grande']) { // Chica: its own size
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
});

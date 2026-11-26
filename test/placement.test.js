import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dock, islandBox, presetSize, defaultPlace, placeOnDrop, reconcile, panelRect, stripBox, windowRect, key, snapGuide, SIZES } from '../src/main/placement.js';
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

test('Normal on the vertical 1080x1920 @125 % reaches the deep profile (248)', () => {
  const b = at(V, 'normal');
  assert.deepEqual(rect(b), { x: 0, y: 893, width: 864, height: 595 });
  assert.deepEqual(logical(V, b), { S: 3, w: 360, h: 248 });
});

test('Normal on landscape is the shallow profile on purpose; Grande is deep on both', () => {
  const n = logical(L, at(L, 'normal'));
  assert.deepEqual(n, { S: 2, w: 537, h: 180 });
  assert.ok(n.h >= 176 && n.h < 240);
  assert.ok(logical(QHD, at(QHD, 'normal')).h >= 176);
  assert.ok(logical(UHD, at(UHD, 'normal')).h >= 176);
  assert.deepEqual(logical(L, at(L, 'grande')), { S: 2, w: 768, h: 258 });
  assert.ok(logical(V, at(V, 'grande')).h >= 240);
});

test('landscape 1080p at 125 % and 150 %: Chica <= Normal < Grande, Normal at most 40 % (floor villager 24 DIP, S 2)', () => {
  for (const [d, strict] of [[D(13, 1536, 864, 1.25), true], [D(14, 1280, 720, 1.5), false]]) {
    const [c, n, g] = ['chica', 'normal', 'grande'].map((p) => at(d, p).height);
    // at 150 % Chica and Normal both sit on the floor (176 logical at S 2 = 235 DIP): equal, not smaller
    assert.ok((strict ? c < n : c <= n) && n < g, JSON.stringify({ sf: d.scaleFactor, c, n, g }));
    assert.ok(n <= 0.4 * d.workArea.height, JSON.stringify({ sf: d.scaleFactor, n, of: d.workArea.height }));
    assert.equal(logical(d, at(d, 'normal')).S, 2); // villagers of 28.8 / 24 DIP, below the 32-56 range on purpose
    assert.ok(logical(d, at(d, 'normal')).h >= 176);
  }
  assert.deepEqual([at(D(13, 1536, 864, 1.25), 'chica').height, at(D(13, 1536, 864, 1.25), 'normal').height], [282, 286]);
  assert.deepEqual([at(D(14, 1280, 720, 1.5), 'chica').height, at(D(14, 1280, 720, 1.5), 'normal').height], [235, 235]);
});

test('every preset on both orientations, as fractions of the work area', () => {
  const sizes = (d) => Object.fromEntries(SIZES.map((p) => { const b = at(d, p, NONE); return [p, [b.width, b.height, b.full]]; }));
  assert.deepEqual(sizes(V), { chica: [864, 446, false], normal: [864, 595, false], grande: [864, 818, false], full: [864, 1488, true] });
  assert.deepEqual(sizes(L), { chica: [768, 289, false], normal: [1075, 361, false], grande: [1536, 516, false], full: [1920, 1032, true] });
  assert.deepEqual(rect(at(L, 'full')), L.workArea);
  // preset null = the place's own fractions
  assert.deepEqual(rect(at(L, null, NONE, { w: 0.5, h: 0.25 })), { x: 480, y: 774, width: 960, height: 258 });
  assert.deepEqual(rect(at(L, null, NONE)), rect(at(L, 'normal', NONE))); // no fractions: Normal, never a NaN rect
  assert.deepEqual(presetSize(L, { preset: 'grande' }), { width: 1536, height: 516 });
  assert.deepEqual(presetSize(L, { preset: 'full' }), { width: 1920, height: 1032 });
});

test('the need grows a preset (1366x768): never below the village at the smallest candidate scale', () => {
  // smallest candidate at 1.0 is S 2: 360x176 logical = 720x352 DIP
  assert.deepEqual([at(SMALL, 'chica', NONE).width, at(SMALL, 'chica', NONE).height], [546, 202]);
  assert.deepEqual([at(SMALL, 'chica').width, at(SMALL, 'chica').height], [720, 352]);
  assert.deepEqual([at(SMALL, 'normal').width, at(SMALL, 'normal').height], [765, 352]);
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
  // docked islands sit on that edge, centered
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'top'), 'normal')), { x: 423, y: 48, width: 1075, height: 361 });
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'left'), 'normal')), { x: 460, y: 702, width: 1048, height: 378 });
  assert.deepEqual(rect(at(D(9, 1920, 1080, 1, 'none'), 'normal')), { x: 423, y: 702, width: 1075, height: 378 });
});

test('defaultPlace: docked, centered, Normal, the biggest panel', () => {
  assert.deepEqual(defaultPlace(L), { docked: true, x: null, y: null, preset: 'normal', panel: { w: 1, h: 1 } });
  assert.equal(key(L), '2');
});

test('placeOnDrop: magnet within 24 of the dock edge, else loose and clamped', () => {
  const r = (x, y) => ({ x, y, width: 1075, height: 361 });
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 - 24), [L]), { displayId: 2, key: '2', x: 100, y: 671, docked: true });
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 + 40), [L]), { displayId: 2, key: '2', x: 100, y: 671, docked: true }); // past the edge
  assert.deepEqual(placeOnDrop(r(100, 1032 - 361 - 30), [L]), { displayId: 2, key: '2', x: 100, y: 641, docked: false });
  assert.deepEqual(placeOnDrop(r(-200, -50), [L]), { displayId: 2, key: '2', x: 0, y: 0, docked: false });
  assert.deepEqual(placeOnDrop(r(1800, 300), [L]), { displayId: 2, key: '2', x: 845, y: 300, docked: false });
  // the top-dock magnet
  assert.equal(placeOnDrop(r(0, 60), [D(9, 1920, 1080, 1, 'top')]).docked, true);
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
  assert.deepEqual(placeOnDrop(r(300, -1080 + 48 + 10), [L, W, N]), { displayId: 9, key: '9', x: 300, y: 0, docked: true });
  assert.deepEqual(placeOnDrop(r(300, -700), [L, W, N]), { displayId: 9, key: '9', x: 300, y: 332, docked: false });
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

test('panelRect: beside the island when the free side has 320, else over it (each preset, both orientations)', () => {
  const p = (d, preset, panel = { w: 1, h: 1 }, extra) => { const r = panelRect(d, at(d, preset, NEED, extra), panel); return [r.side, r.over, rect(r.rect)]; };
  // vertical 864x1488: chica 446 tall leaves 1042, normal 893, grande 670 (45 %): all beside
  assert.deepEqual(p(V, 'chica'), ['up', false, { x: 0, y: 0, width: 864, height: 1034 }]);
  assert.deepEqual(p(V, 'normal'), ['up', false, { x: 0, y: 0, width: 864, height: 885 }]);
  assert.deepEqual(p(V, 'grande'), ['up', false, { x: 0, y: 0, width: 864, height: 662 }]);
  // full: a top block over the island, up to 70 %
  assert.deepEqual(p(V, 'full'), ['up', true, { x: 0, y: 0, width: 864, height: 1042 }]);
  // landscape 1920x1032: chica (grown to 352) leaves 680, normal 671, grande 516: beside, <= 800 tall, >= 960 wide
  assert.deepEqual(p(L, 'chica'), ['up', false, { x: 480, y: 0, width: 960, height: 672 }]);
  assert.deepEqual(p(L, 'normal'), ['up', false, { x: 423, y: 0, width: 1075, height: 663 }]);
  assert.deepEqual(p(L, 'grande'), ['up', false, { x: 192, y: 0, width: 1536, height: 508 }]);
  // full: a right column over the island, min(960, 50 %)
  assert.deepEqual(p(L, 'full'), ['right', true, { x: 960, y: 0, width: 960, height: 1032 }]);
  // a big custom island leaves < 320 on both sides: over
  assert.deepEqual(p(L, null, undefined, { w: 1, h: 0.8 }), ['right', true, { x: 960, y: 206, width: 960, height: 826 }]);
  // top dock: the panel goes down
  assert.deepEqual(p(D(9, 1920, 1080, 1, 'top'), 'normal'), ['down', false, { x: 423, y: 417, width: 1075, height: 663 }]);
  // a loose island near the top of a bottom-dock display: the side with room
  assert.equal(p(L, 'normal', undefined, { docked: false, x: 0, y: 100 })[0], 'down');
  // over on a top-dock vertical display: mirrored, the block sits at the island's bottom
  const VT = D(12, 864, 1536, 1.25, 'top');
  assert.deepEqual(p(VT, 'full'), ['down', true, { x: 0, y: 48 + 1488 - 1042, width: 864, height: 1042 }]);
  // over a narrow island: 160 wide at least, inside the work area (it was x -64)
  const narrow = islandBox(L, { ...defaultPlace(), preset: null, w: 0.05, h: 0.95, docked: false, x: 0 }, NONE, SC);
  assert.deepEqual(rect(narrow), { x: 0, y: 52, width: 96, height: 980 });
  assert.deepEqual(panelRect(L, narrow, { w: 1, h: 1 }), { rect: { x: 0, y: 52, width: 160, height: 980 }, side: 'right', over: true });
  const tallV = islandBox(V, { ...defaultPlace(), preset: null, w: 0.05, h: 0.95, docked: false, x: 0 }, NONE, SC);
  const pv = panelRect(V, tallV, { w: 0.01, h: 1 });
  assert.ok(pv.over && pv.rect.width === 160 && pv.rect.x === 0, JSON.stringify(pv));
  // panel.w/h are fractions of the maximum, 160 at least, centered on the island
  assert.deepEqual(p(L, 'normal', { w: 0.5, h: 0.5 })[2], { x: 692, y: 331, width: 538, height: 332 });
  assert.deepEqual(p(L, 'normal', { w: 0.01, h: 0.01 })[2], { x: 881, y: 503, width: 160, height: 160 });
});

test('windowRect: the island + the biggest panel, with both relative to it; full = the work area', () => {
  const island = at(L, 'normal'), panel = panelRect(L, island, { w: 1, h: 1 }).rect;
  assert.deepEqual(windowRect(L, island, panel), {
    rect: { x: 423, y: 0, width: 1075, height: 1032 },
    island: { x: 0, y: 671, width: 1075, height: 361 }, panel: { x: 0, y: 0, width: 1075, height: 663 },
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
  assert.deepEqual(stripBox(L, defaultPlace(L)), { x: 423, y: 1032 - 28, width: 1075, height: 28 });
  assert.deepEqual(stripBox(D(9, 1920, 1080, 1, 'top'), defaultPlace(L)).y, 48);
  assert.deepEqual(stripBox(L, { ...defaultPlace(L), docked: false, x: 10, y: 20 }), { x: 10, y: 20, width: 1075, height: 28 });
});

test('snapGuide: the nearest candidate within 12, else the value', () => {
  assert.equal(snapGuide(300, [100, 310, 500], 12), 310);
  assert.equal(snapGuide(300, [100, 313, 500], 12), 300);
  assert.equal(snapGuide(300, [], 12), 300);
});

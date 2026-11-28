import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dragKind, dragged, clampAxis, clampScroll, dragScroll, wheelPan, followStep, SLOP, STEP } from '../src/shared/pan.js';
import { fakeDisplays, geometry, placeFor } from '../src/main/overlay.js';
import { reconcile } from '../src/main/placement.js';
import { setPlace } from '../src/main/store.js';
import { gripSize, toggleFrac } from '../src/shared/grip.js';
import { sceneBox } from '../src/shared/panel-rule.js';
import { floorScale } from '../src/shared/scale.js';

// stream v: the terminal always wins. The panel's grip reaches the panel's maximum even where that cuts the town, and the
// cut town is moved by hand (a drag on its ground, the wheel), clamped, held until the active terminal changes.

const SC = { figureH: 18, size: 'normal' }, NINE = { minW: 421, minH: 432 }; // the author's 9 houses (cut need, logical px)
const DS = '1080x1920@1.25,bottom;1366x768@1,bottom';
const lay = (places = {}, display = '1') => ({ collapsed: false, display, places });
// the town is cut in a box (DIP) when even the floor scale can't hold its need there (village.js ladder: the pan fit)
const cutIn = (box, sf, need = NINE) => {
  const S = floorScale(sf, SC.figureH, SC.size);
  return Math.floor(Math.round(box.width * sf) / S) < need.minW || Math.floor(Math.round(box.height * sf) / S) < need.minH;
};
// a grip drag released at client (x, y) on geometry g: what layout.js sends, through main's placeIpc (placeFor, the slot of
// the island it lands on) and the store, back into geometry
function release(ds, places, g, x, y) {
  const d = gripSize(g, 'far', x, y), r = reconcile(lay(places), ds, 1);
  const panel = d.axis === 'h' ? { h: d.frac, fit: !!d.fit } : { w: d.frac };
  const data = { layout: lay(structuredClone(places)) };
  setPlace(data, r.key, placeFor(r, g.full ? { panelFull: panel } : { panel }));
  return { size: d, places: data.layout.places, g: geometry(data.layout, ds, 1, NINE, SC) };
}

test('the grip reaches panelMax in vertical Normal: over the island, the town cut there (it was whole beside the panel)', () => {
  const ds = fakeDisplays(DS), g0 = geometry(lay(), ds, 1, NINE, SC);
  // today's default stays: the room above the island, the town whole in its 48 % (no pan)
  assert.deepEqual(g0.panel, { x: 0, y: 0, width: 864, height: 766 });
  assert.equal(g0.panelAuto, true);
  assert.equal(cutIn(sceneBox(g0, true), 1.25), false);
  assert.equal(g0.panelMax.height, 1042); // the 70 %
  // dragged past the bottom of the work area: the 70 %, a size the person chose (fit false)
  const { size, places, g } = release(ds, {}, g0, 400, 1400);
  assert.deepEqual({ size: size.size, frac: size.frac, fit: !!size.fit }, { size: 1042, frac: 1, fit: false });
  assert.deepEqual(places['1'].panel, { w: 1, h: 1, fit: false });
  assert.deepEqual(g.panel, g.panelMax);
  assert.equal(g.panelAuto, false);
  // the panel now covers the island's top: the scene's box is the band below it, and the town is cut there
  const box = sceneBox(g, true);
  assert.deepEqual(box, { x: 0, y: 1042, width: 864, height: 446 });
  assert.equal(cutIn(box, 1.25), true);
  // closed, the island again: whole
  assert.deepEqual(sceneBox(g, false), g.island);
});

test('the grip reaches panelMax in vertical full screen (it used to snap back to the town fit at h 1)', () => {
  const ds = fakeDisplays(DS), full = { 1: { preset: 'full' } }, g0 = geometry(lay(full), ds, 1, NINE, SC);
  assert.equal(g0.panel.height, 796); // the town fit (stream r): stays the default
  assert.equal(g0.panelAuto, true);
  const { places, g } = release(ds, full, g0, 400, 1480);
  assert.deepEqual(places['1'].panelFull, { w: 1, h: 1, fit: false });
  assert.deepEqual(places['1'].panel, { w: 1, h: 1 }); // the box presets' size untouched
  assert.deepEqual(g.panel, g.panelMax);
  assert.equal(g.panel.height, 1042);
  assert.equal(cutIn(sceneBox(g, true), 1.25), true);
});

test('vertical Grande and a top dock: the same, mirrored; Chica already reaches its 70 % beside the island', () => {
  const ds = fakeDisplays('1080x1920@1.25,top;1080x1920@1.25,bottom');
  const top = geometry(lay(), ds, 1, NINE, SC);
  assert.deepEqual([top.side, top.over], ['down', true]); // anchored at the work area's bottom, the grip on its top edge
  assert.equal(top.panel.y + top.panel.height, 1488); // relative to the window (the work area, below the top taskbar)
  assert.equal(top.island.y, 0);
  const { g } = release(ds, {}, top, 400, 0);
  assert.deepEqual(g.panel, g.panelMax);
  assert.ok(cutIn(sceneBox(g, true), 1.25));
  const grande = { 1: { preset: 'grande' } }, gg = geometry(lay(grande), ds, 1, NINE, SC);
  assert.equal(release(ds, grande, gg, 400, 0).g.panel.height, 1042);
  // Chica (30 %, a small town): beside (over false), its maximum is the room above it, already about the 70 %: left alone
  const chica = geometry(lay({ 2: { preset: 'chica' } }, '2'), ds, 1, { minW: 360, minH: 176 }, SC);
  assert.equal(chica.over, false);
  assert.equal(chica.panel.height, chica.panelMax.height);
  assert.equal(chica.panelFit, null);
  // with the 9 houses Chica grows to the town's need (432 at S 2 / 1.25 = 692 DIP): then it is like Normal, past the room
  const chica9 = geometry(lay({ 2: { preset: 'chica' } }, '2'), ds, 1, NINE, SC);
  assert.deepEqual([chica9.over, chica9.panel.height, chica9.panelMax.height], [true, 1488 - 692 - 8, 1042]);
});

test('landscape presets already let the grip reach panelMax: nothing changes there', () => {
  const ds = fakeDisplays('1920x1080@1,bottom;1366x768@1,bottom');
  for (const display of ['1', '2']) for (const preset of ['normal', 'grande', 'full']) {
    const places = { [display]: { preset } }, g = geometry(lay(places, display), ds, 1, NINE, SC), msg = JSON.stringify({ display, preset });
    assert.deepEqual(g.panel, g.panelMax, msg); // the default is the maximum
    assert.equal(g.panelFit, null, msg);
    // the far edge dragged past the window: the maximum
    const d = gripSize(g, 'far', -5000, -5000);
    assert.equal(d.size, d.axis === 'h' ? g.panelMax.height : g.panelMax.width, msg);
  }
  // 1366x768 full with the panel open: the right column leaves 683 x 720, the 9 houses at the floor scale are cut there
  const g = geometry(lay({ 2: { preset: 'full' } }, '2'), ds, 1, NINE, SC);
  assert.ok(cutIn(sceneBox(g, true), 1));
});

test('the grip snaps back to the town fit (fit true, the auto height) within 12 px; the double click goes back to it too', () => {
  const ds = fakeDisplays(DS), g0 = geometry(lay(), ds, 1, NINE, SC);
  const big = release(ds, {}, g0, 400, 1400).g;
  // the bottom edge dragged to 8 px past the room: the auto height, fit true (h 1 = the town whole again)
  const snap = gripSize(big, 'far', 400, 766 + 8);
  assert.deepEqual(snap, { axis: 'h', size: 766, frac: 1, line: 766, fit: true });
  const back = release(ds, { 1: { panel: { w: 1, h: 1, fit: false } } }, big, 400, 766 + 8).g;
  assert.deepEqual(back.panel, g0.panel);
  assert.equal(back.panelAuto, true);
  // 13 px past it: a size of its own
  assert.equal(gripSize(big, 'far', 400, 766 + 13).fit, undefined);
  // the double click: auto -> the maximum, remembering 'fit'; from the maximum back to the fit
  assert.deepEqual(toggleFrac(766 / 1042, null, true), { to: 1, last: 'fit' });
  assert.deepEqual(toggleFrac(1, 'fit'), { to: 'fit', last: 'fit' });
});

test('drag rule: a cut town pans from its ground, a whole one moves the window, the title bar always moves it; < 4 px is a click', () => {
  assert.equal(dragKind({ bar: false, ground: true, cut: true, noDrag: false }), 'pan');
  assert.equal(dragKind({ bar: false, ground: true, cut: true, noDrag: true }), 'pan'); // full screen: the window can't move, the view can
  assert.equal(dragKind({ bar: false, ground: true, cut: false, noDrag: false }), 'move');
  assert.equal(dragKind({ bar: false, ground: true, cut: false, noDrag: true }), null);
  assert.equal(dragKind({ bar: true, ground: false, cut: true, noDrag: false }), 'move'); // never a pan from the title bar
  assert.equal(dragKind({ bar: true, ground: false, cut: false, noDrag: true }), null);
  assert.equal(dragKind({ bar: false, ground: false, cut: true, noDrag: false }), null); // a villager, a house: a click
  assert.equal(SLOP, 4);
  assert.equal(dragged(3, 2), false); // 3.6 px
  assert.equal(dragged(0, 4), true);
  assert.equal(dragged(-3, -3), true); // 4.2 px
});

test('pan clamp: whole logical px, from 0 to the town edge; a town narrower than the view stays centered', () => {
  assert.equal(clampAxis(-10, 300, 500), 0);
  assert.equal(clampAxis(250, 300, 500), 200);
  assert.equal(clampAxis(57.6, 300, 500), 58);
  assert.equal(clampAxis(40, 300, 300), 0);
  assert.equal(clampAxis(40, 300, 280), -10);
  assert.deepEqual(clampScroll({ x: 999, y: -5 }, { W: 400, H: 200 }, { w: 640, h: 450 }), { x: 240, y: 0 });
  // a drag: the ground under the press stays under the pointer (k = logical px per CSS px = dpr / S: 1.25 / 2)
  const view = { W: 432, H: 223 }, town = { w: 562, h: 520 };
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, 40, -32, 0.625, view, town), { x: 35, y: 120 });
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, 1000, 1000, 0.625, view, town), { x: 0, y: 0 });
  assert.deepEqual(dragScroll({ x: 60, y: 100 }, -1000, -1000, 0.625, view, town), { x: 130, y: 297 });
  for (const dx of [-7, -3, 1, 5, 13]) for (const k of [0.5, 0.625, 1 / 3]) {
    const s = dragScroll({ x: 60, y: 100 }, dx, dx, k, view, town);
    assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y), JSON.stringify({ dx, k, s }));
  }
});

test('wheel: up and down pans vertically, Shift sideways (as deltaX or deltaY); an axis with no room hands it over', () => {
  const both = { x: true, y: true };
  assert.deepEqual(wheelPan({ dy: 100 }, both), { x: 0, y: STEP });
  assert.deepEqual(wheelPan({ dy: -100 }, both), { x: 0, y: -STEP });
  assert.deepEqual(wheelPan({ dy: 100, shift: true }, both), { x: STEP, y: 0 });
  assert.deepEqual(wheelPan({ dx: -100, shift: true }, both), { x: -STEP, y: 0 });
  assert.deepEqual(wheelPan({ dx: 30 }, both), { x: STEP, y: 0 }); // a touchpad's sideways swipe
  assert.deepEqual(wheelPan({ dy: 100 }, { x: true, y: false }), { x: STEP, y: 0 }); // cut only sideways
  assert.deepEqual(wheelPan({ dy: 100, shift: true }, { x: false, y: true }), { x: 0, y: STEP }); // cut only up and down
  assert.deepEqual(wheelPan({ dy: 100 }, { x: false, y: false }), { x: 0, y: 0 });
});

test('a pan by hand holds until the active terminal changes; then the view follows it, as before', () => {
  const m = { active: 't1' };
  // the same terminal: held, whatever the group or the villager's place
  assert.equal(followStep({ manual: m, active: 't1', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'hold');
  assert.equal(followStep({ manual: m, active: 't1', gid: 'g2', focus: 'g1', seen: 't1', offView: false }), 'hold');
  // another terminal: the auto-follow takes over, even in the same group with its villager in view
  assert.equal(followStep({ manual: m, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: false }), 'follow');
  // no pan by hand: the old rule (a new group), plus a new active villager out of the view (its strip mark clicked)
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g2', focus: 'g1', seen: 't1', offView: false }), 'follow');
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: false }), 'stay');
  assert.equal(followStep({ manual: null, active: 't2', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'follow');
  // the same terminal walking out of the view never drags the view after it
  assert.equal(followStep({ manual: null, active: 't1', gid: 'g1', focus: 'g1', seen: 't1', offView: true }), 'stay');
});

test('store: the panel fit flag is kept (a boolean only)', () => {
  const data = { layout: lay() };
  assert.deepEqual(setPlace(data, '1', { panel: { h: 1, fit: false } }).panel, { h: 1, fit: false });
  assert.deepEqual(setPlace(data, '1', { panel: { fit: 'no' } }).panel, { h: 1, fit: false });
  assert.deepEqual(setPlace(data, '1', { panelFull: { h: 0.5, fit: true } }).panelFull, { h: 0.5, fit: true });
});

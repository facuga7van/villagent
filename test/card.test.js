import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeCard, clampTo, fontOf, rectOk, MIN, FONT, createCards } from '../src/main/card.js';

const fakeCards = ({ fg, fullscreen } = {}) => {
  const made = [], forced = [], lines = [];
  class BW {
    constructor() { this.calls = []; this.visible = false; this.once = (ev, fn) => { if (ev === 'ready-to-show') this.ready = fn; }; made.push(this); }
    setBounds() {} on() {} isDestroyed() { return false; } loadFile() {} isVisible() { return this.visible; }
    show() { this.visible = true; this.calls.push('show'); } showInactive() { this.visible = true; this.calls.push('showInactive'); } focus() { this.calls.push('focus'); }
    get webContents() { return { on() {}, setWindowOpenHandler() {} }; }
  }
  const w32 = { handle: () => 7, foreground: () => fg.now, forceForeground: (h) => { forced.push(h); return true; } };
  const cards = createCards({ BrowserWindow: BW, preload: '', page: '', auto: false, log: (l) => lines.push(l), w32, fullscreen, on: { bounds() {}, closed() {} } });
  return { cards, made, forced, lines };
};

test('an explicit open forces the focus past the foreground lock; an update never focuses', () => {
  const fg = { now: { hwnd: 42, pid: 1 } }; // the app in front at the press (the villager menu handed it back)
  const { cards, made, forced } = fakeCards({ fg });
  cards.open('t1', { x: 0, y: 0, width: 300, height: 300 }, { focus: true });
  made[0].ready(); // still that app in front when the card is ready
  assert.deepEqual(made[0].calls, ['show', 'focus']);
  assert.deepEqual(forced, [7]);
  cards.open('t1', null, { focus: false }); // an update: shown without focus, nothing forced
  assert.deepEqual(forced, [7]);
  fg.now = { hwnd: 99, pid: process.pid }; // a reopen with one of ours in front (the panel's pop-out): forced
  cards.open('t1', null, { focus: true });
  assert.deepEqual(forced, [7, 7]);
});

test('the forced focus never takes the foreground from an app clicked while the card loads, nor over a fullscreen app', () => {
  const fg = { now: { hwnd: 42, pid: 1 } };
  const a = fakeCards({ fg });
  a.cards.open('t1', { x: 0, y: 0, width: 300, height: 300 }, { focus: true });
  fg.now = { hwnd: 77, pid: 5 }; // the person clicked the browser before ready-to-show
  a.made[0].ready();
  assert.deepEqual(a.made[0].calls, ['show', 'focus']); // the plain calls only: the lock decides
  assert.deepEqual(a.forced, []);
  assert.ok(a.lines.includes('card-focus t1 not forced'));
  const fg2 = { now: { hwnd: 42, pid: 1 } };
  const b = fakeCards({ fg: fg2, fullscreen: () => true });
  b.cards.open('t2', { x: 0, y: 0, width: 300, height: 300 }, { focus: true });
  b.made[0].ready();
  assert.deepEqual(b.forced, []);
});

const D1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const D2 = { id: 2, bounds: { x: 1920, y: -400, width: 1080, height: 1920 }, workArea: { x: 1920, y: -400, width: 1080, height: 1872 } };
const displays = [D1, D2];

test('a saved rect comes back on its monitor, whole', () => {
  const r = { x: 2100, y: 100, width: 420, height: 600 };
  assert.deepEqual(placeCard({ saved: r, displays, primary: 1 }), r);
  // past the bottom of monitor 2's work area: pulled in, same size
  assert.deepEqual(placeCard({ saved: { x: 2100, y: 1300, width: 420, height: 600 }, displays, primary: 1 }), { x: 2100, y: 872, width: 420, height: 600 });
});

test('no saved rect: the last one; none: the primary right side; a monitor that is gone: the primary', () => {
  const last = { x: 50, y: 60, width: 300, height: 200 };
  assert.deepEqual(placeCard({ saved: null, last, displays, primary: 1 }), last);
  assert.deepEqual(placeCard({ displays, primary: 1 }), { x: 1920 - 380 - 24, y: 240, width: 380, height: 560 });
  assert.deepEqual(placeCard({ saved: { x: 5000, y: 50, width: 300, height: 200 }, displays, primary: 1 }), { x: 1620, y: 50, width: 300, height: 200 });
  assert.deepEqual(placeCard({ saved: { x: 'a' }, last: { x: 10, y: 10, width: 0, height: 5 }, displays: [D2, D1], primary: 1 }).x, 1516);
});

test('an open card on the same spot pushes the new one 24 px down-right; sizes clamp to the minimum and the work area', () => {
  const r = { x: 100, y: 100, width: 300, height: 200 };
  assert.deepEqual(placeCard({ saved: r, displays, primary: 1, taken: [r, { ...r, x: 124, y: 124 }] }), { ...r, x: 148, y: 148 });
  assert.deepEqual(clampTo({ x: 10, y: 10, width: 50, height: 20 }, D1.workArea), { x: 10, y: 10, width: MIN.width, height: MIN.height });
  assert.deepEqual(clampTo({ x: -50, y: -50, width: 5000, height: 5000 }, D1.workArea), D1.workArea);
});

test('fontOf and rectOk', () => {
  assert.deepEqual([fontOf(undefined), fontOf(3), fontOf(99), fontOf(17.4), fontOf(NaN)], [FONT.def, FONT.min, FONT.max, 17, FONT.def]);
  assert.equal(rectOk({ x: 0, y: 0, width: 1, height: 1 }), true);
  assert.equal(rectOk({ x: 0, y: 0, width: 1 }), false);
  assert.equal(rectOk(null), false);
});

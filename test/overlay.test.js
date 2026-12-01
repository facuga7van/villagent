import { test } from 'node:test';
import assert from 'node:assert/strict';
import { control, fakeDisplays, geometry, forRenderer, placeFor, dropPlace, shapeOf, TIP, TIPX, setRect, clampInto, nudgeFor, placeKey, MAX, stageRect } from '../src/main/overlay.js';
import { reconcile, islandBox, panelRect, miniPanel, windowRect, defaultPlace, stripBox } from '../src/main/placement.js';
import { toolStyle, leftButtonDown } from '../src/main/win32.js';

// a fake BrowserWindow that records every real call
function fake() {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  return {
    calls,
    setIgnoreMouseEvents: rec('setIgnoreMouseEvents'), setFocusable: rec('setFocusable'), setSkipTaskbar: rec('setSkipTaskbar'),
    setAlwaysOnTop: rec('setAlwaysOnTop'), setMinimizable: rec('setMinimizable'), focus: rec('focus'),
    setPosition: rec('setPosition'), setShape: rec('setShape'),
    webContents: { send: rec('send') },
  };
}
// a fake win32 with a real foreground: another app's window 42 at first (or ours, pid = process.pid); win.focus() makes
// it ours, a granted setForeground hands it to that window, steal() gives it to a third app. setForeground lands in
// win.calls. Timers are queued, never run by themselves: flush() runs them
const OURS = { hwnd: 99, pid: process.pid };
function fg32(win, start, ok = true) {
  const w = { now: start };
  const focus = win.focus;
  win.focus = (...a) => { focus(...a); w.now = OURS; };
  w.w32 = { foreground: () => w.now, setForeground: (h) => { win.calls.push(['setForeground', h]); if (ok) w.now = { hwnd: h, pid: 1 }; return ok; } };
  w.steal = () => { w.now = { hwnd: 77, pid: 5 }; };
  return w;
}
const make = (auto, pid = 1, ok = true) => {
  const win = fake(), lines = [], timers = [];
  const f = fg32(win, { hwnd: 42, pid }, ok);
  const ov = control(win, { auto, log: (s) => lines.push(s), w32: f.w32, later: (fn) => timers.push(fn) });
  return { win, lines, ov, steal: f.steal, flush: () => timers.splice(0).forEach((fn) => fn()) };
};
const DANGER = (c) => (c[0] === 'setIgnoreMouseEvents' && c[1] === false) || (c[0] === 'setFocusable' && c[1] === true)
  || (c[0] === 'setSkipTaskbar' && c[1] === false) || c[0] === 'setAlwaysOnTop' || c[0] === 'focus';

test('starts click-through with forward', () => {
  const { win, lines } = make(false);
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', true, { forward: true }]]);
  assert.deepEqual(lines, ['ignore 1']);
});

test('hit toggles ignore, deduped', () => {
  const { win, ov, lines } = make(false);
  ov.hit(true); ov.hit(true); ov.hit(false);
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', false], ['setIgnoreMouseEvents', true, { forward: true }]]);
  assert.deepEqual(lines, ['ignore 1', 'ignore 0', 'ignore 1']);
});

test('takeFocus puts skipTaskbar back after setFocusable(true)', () => {
  const { win, ov, flush } = make(false);
  ov.takeFocus();
  assert.deepEqual(win.calls.slice(1), [['setFocusable', true], ['setSkipTaskbar', true], ['focus']]);
  ov.takeFocus(); // already focusable: only focus again
  assert.deepEqual(win.calls.slice(4), [['focus']]);
  ov.releaseFocus({ restore: false });
  assert.equal(win.calls.length, 5, 'not inside the call (Electron would activate the next window in z-order)');
  flush();
  assert.deepEqual(win.calls.slice(5), [['setFocusable', false]]);
});

test('taskbar anchor: remember() is the app a release hands back to; releasedAgo only after a focused island let go', () => {
  const { win, ov, flush, steal } = make(false, process.pid); // the anchor (ours) in front: takeFocus saves nothing
  ov.remember(42);
  ov.takeFocus();
  ov.releaseFocus({ restore: true });
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 42]]);
  flush();
  assert.ok(ov.releasedAgo() > 1e9, 'the app took it back: no deactivation to guard');
  ov.takeFocus(); ov.releaseFocus({ restore: false }); flush();
  assert.ok(ov.releasedAgo() < 500, 'the island let go while in front');
  const b = make(false);
  b.ov.takeFocus(); b.steal(); b.ov.releaseFocus({ restore: false }); b.flush();
  assert.ok(b.ov.releasedAgo() > 1e9, 'a blur: another window already had it');
});

test('AUTO: the dangerous calls are logged, never made', () => {
  const { win, ov, lines } = make(true);
  ov.hit(true); ov.takeFocus(); ov.setMode('window'); ov.takeFocus(); ov.setMode('overlay'); ov.hit(true); ov.hit(false);
  assert.deepEqual(win.calls.filter(DANGER), []);
  for (const l of ['ignore 0 auto-skip', 'focusable 1 auto-skip', 'alwaysOnTop 0 auto-skip', 'alwaysOnTop 1 auto-skip', 'mode window', 'mode overlay'])
    assert.ok(lines.includes(l), l);
  assert.ok(lines.includes('focus auto-skip'));
});

// Electron's setFocusable(false) ends in HWNDMessageHandler::Deactivate(): SetForegroundWindow on the next visible window
// in z-order. Reproduced on the notebook: a second non-focusable window became the foreground (the geo never-foreground
// flake: another AUTO run's window over ours), and alone it handed the foreground to the terminal below. AUTO is born
// unfocusable and never becomes focusable, so the call is only that side effect: skipped both ways
test('AUTO: setFocusable is never called, not even false', () => {
  const { win, ov, lines, flush } = make(true);
  ov.takeFocus(); ov.releaseFocus({ restore: false }); flush();
  ov.setMode('window'); ov.setMode('overlay');
  ov.takeFocus(); ov.releaseFocus({ restore: true }); flush();
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setFocusable'), []);
  assert.ok(lines.includes('focusable 0 auto-skip'), lines.join(' | '));
});

test('AUTO: releaseFocus never hands the foreground anywhere', () => {
  const { win, ov } = make(true);
  ov.takeFocus(); ov.releaseFocus({ restore: true });
  assert.deepEqual(win.calls.filter(DANGER), []);
  assert.ok(!win.calls.some((c) => c[0] === 'setForeground'));
});

test('restore: the saved window gets the foreground BEFORE focusability goes', () => {
  const { win, ov, lines, flush } = make(false);
  ov.takeFocus(); ov.releaseFocus({ restore: true });
  const unfocusable = () => win.calls.findIndex((c) => c[0] === 'setFocusable' && c[1] === false);
  assert.equal(unfocusable(), -1, 'not while our activation change is pending (Electron would activate the next window)');
  ov.releaseFocus({ restore: false }); // the blur that follows: still not inside it
  assert.equal(unfocusable(), -1);
  flush();
  const i = win.calls.findIndex((c) => c[0] === 'setForeground' && c[1] === 42);
  assert.ok(i > 0 && unfocusable() > i, JSON.stringify(win.calls));
  assert.ok(lines.includes('restore ok'));
  assert.equal(win.calls.filter((c) => c[0] === 'setFocusable' && c[1] === false).length, 1, 'deduped');
});

test('restore: if unfocusing handed the foreground to another window, the saved one is put back once more', () => {
  const win = fake(), lines = [], timers = [];
  let fg = { hwnd: 42, pid: 1 };
  const w32 = { foreground: () => fg, setForeground: (h) => { win.calls.push(['setForeground', h]); fg = { hwnd: h, pid: 1 }; return true; }, className: (h) => (h === 7 ? 'Shell_TrayWnd' : 'App') };
  const ov = control(win, { auto: false, log: (s) => lines.push(s), w32, later: (fn) => timers.push(fn) });
  win.focus = () => { win.calls.push(['focus']); fg = OURS; };
  ov.takeFocus(); ov.releaseFocus({ restore: true }); ov.releaseFocus({ restore: false }); // F9, then the blur it causes
  win.setFocusable = (on) => { win.calls.push(['setFocusable', on]); if (!on) fg = { hwnd: 7, pid: 9 }; }; // Electron activates the taskbar
  timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 42], ['setForeground', 42]]);
  assert.ok(lines.includes('restore again ok'));
});

test('restore: an app the person clicked before the retry keeps the foreground (only what the deactivation moved is undone)', () => {
  const win = fake(), timers = [];
  let fg = { hwnd: 42, pid: 1 };
  const w32 = { foreground: () => fg, setForeground: (h) => { win.calls.push(['setForeground', h]); fg = { hwnd: h, pid: 1 }; return true; }, className: (h) => (h === 7 ? 'Shell_TrayWnd' : 'Chrome_WidgetWin_1') };
  const ov = control(win, { auto: false, log: () => {}, w32, later: (fn) => timers.push(fn) });
  win.focus = () => { fg = OURS; };
  ov.takeFocus(); ov.releaseFocus({ restore: true });
  fg = { hwnd: 88, pid: 4 }; // app B, clicked before the 100 ms retry
  timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 42]]);
  assert.equal(fg.hwnd, 88);
});

test('restore: a takeFocus before the timer cancels the release', () => {
  const { win, ov, flush } = make(false);
  ov.takeFocus(); ov.releaseFocus({ restore: true }); ov.takeFocus(); flush();
  assert.ok(!win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false));
});

test('restore refused: logged, focusability still goes', () => {
  const { win, ov, lines, flush } = make(false, 1, false);
  ov.takeFocus(); ov.releaseFocus({ restore: true }); flush();
  assert.ok(lines.includes('restore refused'));
  assert.ok(win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false));
});

test('restore: our own foreground window is never saved', () => {
  const { win, ov } = make(false, process.pid);
  ov.takeFocus(); ov.releaseFocus({ restore: true });
  assert.ok(!win.calls.some((c) => c[0] === 'setForeground'));
});

test('restore: a blur in between forgets the saved window', () => {
  const { win, ov } = make(false);
  ov.takeFocus(); ov.releaseFocus({ restore: false }); ov.releaseFocus({ restore: true });
  assert.ok(!win.calls.some((c) => c[0] === 'setForeground'));
});

test('mode window: on top off, interactive, focusable, in the taskbar, minimizable; and back', () => {
  const { win, ov } = make(false);
  ov.setMode('window');
  assert.deepEqual(win.calls.slice(1), [['setAlwaysOnTop', false], ['setIgnoreMouseEvents', false], ['setFocusable', true], ['setMinimizable', true]]);
  ov.hit(false); ov.rearm('x'); ov.releaseFocus({ restore: true }); // no click-through, no focus juggling in window mode
  assert.equal(win.calls.length, 5);
  ov.setMode('overlay');
  assert.deepEqual(win.calls.slice(5), [['setMinimizable', false], ['setFocusable', false], ['setIgnoreMouseEvents', true, { forward: true }], ['setAlwaysOnTop', true], ['send', 'rearm']]);
});

// stream u (the owner's decision): a full island is transparent around the island and passes clicks through there, the
// overlay's per-pixel rule; the rest of window mode stays (not on top, focusable, in the taskbar, minimizable)
test('mode window through: click-through by hit and rearm, yet focusable, in the taskbar, not on top; and back', () => {
  const { win, ov, lines, flush } = make(false);
  ov.setMode('window', { through: true });
  assert.deepEqual(win.calls.slice(1), [['setAlwaysOnTop', false], ['setFocusable', true], ['setMinimizable', true], ['send', 'rearm']], 'still ignoring (with forward): the renderer decides at the pointer');
  assert.ok(lines.includes('mode window through'));
  win.calls.length = 0;
  ov.hit(true); ov.hit(false); // over the island, then off it: ours, then the desktop's
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false], ['setIgnoreMouseEvents', true, { forward: true }]]);
  win.calls.length = 0;
  ov.rearm('unresponsive'); // a hung renderer can't say "pass through" here either
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  win.calls.length = 0;
  ov.takeFocus(); ov.releaseFocus({ restore: true }); flush(); // a normal app: focus() only, never unfocusable
  assert.deepEqual(win.calls, [['focus']]);
  win.calls.length = 0;
  ov.setMode('window'); // ui.windowMode switched on over the full island: opaque, all ours
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false]]);
  ov.hit(false); ov.rearm('x');
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false]], 'no click-through in the opaque fallback');
  ov.setMode('window', { through: true });
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  win.calls.length = 0;
  ov.setMode('overlay');
  assert.deepEqual(win.calls, [['setMinimizable', false], ['setFocusable', false], ['setAlwaysOnTop', true], ['send', 'rearm']]);
  ov.setMode('overlay', { through: true }); // through is window mode's only
  assert.equal(win.calls.length, 4);
});

test('mode window through, minimized and restored: hits wait while hidden, the restore rearms', () => {
  const { win, ov } = make(false);
  win.minimize = () => win.calls.push(['minimize']); win.showInactive = () => win.calls.push(['showInactive']);
  ov.setMode('window', { through: true }); ov.hideOverlay('tray'); win.calls.length = 0;
  ov.hit(true);
  assert.deepEqual(win.calls, [], 'a hidden island never takes the mouse');
  ov.showOverlay('tray');
  assert.deepEqual(win.calls, [['showInactive'], ['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
});

test('AUTO: window mode through only ever makes the safe ignore 1', () => {
  const { win, ov, lines } = make(true);
  ov.hit(true); ov.setMode('window', { through: true }); ov.hit(true); ov.hit(false); ov.setMode('overlay');
  assert.deepEqual(win.calls.filter(DANGER), []);
  assert.ok(lines.includes('mode window through') && lines.includes('ignore 0 auto-skip') && lines.includes('ignore 1'), lines.join(' | '));
});

test('rearm re-installs the mouse hook: ignore without, then with forward', () => {
  const { win, ov, lines } = make(true);
  ov.hit(true); ov.rearm('unresponsive');
  // the renderer is told to drop its cached hit (it still thinks the pointer is ours)
  // (AUTO: no forward, the person's real mouse never reaches the driver's renderer)
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: false }], ['send', 'rearm']]);
  assert.ok(lines.includes('rearm unresponsive'));
  ov.hit(false); // already ignoring after the rearm: deduped
  assert.equal(win.calls.length, 4);
  const real = make(false);
  real.ov.rearm('x');
  assert.deepEqual(real.win.calls.slice(1), [['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
});

test('move (the island drag): setPosition only, whole DIP; AUTO only logs it', () => {
  const real = make(false);
  real.ov.move(10.4, 20.6);
  assert.deepEqual(real.win.calls.slice(1), [['setPosition', 10, 21]]);
  assert.deepEqual(real.lines.slice(1), ['move 10,21']);
  const auto = make(true);
  auto.ov.move(10, 20);
  assert.equal(auto.win.calls.length, 1);
  assert.deepEqual(auto.lines.slice(1), ['move 10,20 auto-skip']);
});

test('shape: the window clipped to its rects, only when they change', () => {
  const { win, ov, lines } = make(true); // safe in AUTO: it only shrinks what the window covers
  const r = [{ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 20, width: 5.5, height: 4 }], all = [{ x: 0, y: 0, width: 10, height: 30 }];
  ov.shape(r); ov.shape(r.map((x) => ({ ...x }))); ov.shape(all); ov.shape(all);
  ov.shape(all, 1.25); // the same DIP rects on another scale: Windows keeps the region in physical px
  // whole DIP: Electron's Rectangle conversion rejects fractions
  assert.deepEqual(win.calls.slice(1), [['setShape', [r[0], { x: 0, y: 20, width: 6, height: 4 }]], ['setShape', all], ['setShape', all]]);
  assert.deepEqual(lines.slice(1), ['shape 0,0,10x10 0,20,6x4', 'shape 0,0,10x30', 'shape 0,0,10x30']);
  // [] = no clip (the drag: a region set at one DPI cuts the island on another), deduped like the rest
  ov.shape([], 1.25); ov.shape([], 1.25);
  assert.deepEqual(win.calls.at(-1), ['setShape', []]);
  assert.equal(win.calls.length, 5);
  assert.equal(lines.at(-1), 'shape none');
});

test('leftButtonDown without koffi: true, so the failsafe never ends a drag by itself', () => {
  assert.equal(leftButtonDown(), true); // node --test never loads koffi
});

test('toolStyle: TOOLWINDOW on drops APPWINDOW, off restores it', () => {
  assert.equal(toolStyle(0x08000020, true), 0x080000a0);
  assert.equal(toolStyle(0x080000a0, false), 0x08040020);
});

// ---- Task 23a: geometry from placement, the fake displays, setBounds verified ----
const V2 = '1080x1920@1.25,bottom;1920x1080@1,top';

test('fakeDisplays: physical px to DIP, side by side, a 48 DIP taskbar on its side; the first is the primary', () => {
  assert.deepEqual(fakeDisplays(V2), [
    { id: 1, scaleFactor: 1.25, bounds: { x: 0, y: 0, width: 864, height: 1536 }, workArea: { x: 0, y: 0, width: 864, height: 1488 } },
    { id: 2, scaleFactor: 1, bounds: { x: 864, y: 0, width: 1920, height: 1080 }, workArea: { x: 864, y: 48, width: 1920, height: 1032 } },
  ]);
  assert.deepEqual(fakeDisplays('1366x768@1,left')[0].workArea, { x: 48, y: 0, width: 1318, height: 768 });
  assert.deepEqual(fakeDisplays('1920x1080@1,none')[0].workArea, { x: 0, y: 0, width: 1920, height: 1080 });
  assert.equal(fakeDisplays(''), null);
  assert.equal(fakeDisplays(undefined), null);
  for (const bad of ['1080x1920', '1080x1920@0,bottom', 'axb@1,top', '1920x1080@1,bottom;', '1920x1080@1,middle']) assert.throws(() => fakeDisplays(bad), /ALDEA_FAKE_DISPLAY/, bad);
});

const SC23 = { figureH: 18, size: 'normal' }, NEED23 = { minW: 360, minH: 176 };
const lay = (o = {}) => ({ collapsed: false, display: null, places: {}, ...o });

test('geometry: reconcile -> islandBox -> panelRect -> windowRect; rects relative to the window', () => {
  const ds = fakeDisplays(V2), g = geometry(lay(), ds, 1, NEED23, SC23);
  const r = reconcile(lay(), ds, 1), island = islandBox(r.display, r.place, NEED23, SC23);
  const max = panelRect(r.display, island, MAX), w = windowRect(r.display, island, max.rect);
  assert.deepEqual(g.want, w.rect);
  assert.deepEqual(g.want, { x: 0, y: 0, width: 864, height: 1488 }); // vertical Normal: the island + the panel above it
  assert.deepEqual(g.island, w.island);
  assert.deepEqual(g.panelMax, w.panel); // the biggest one: all but the strip's row, over the island (stream v, F4)
  // the default panel is the room above the island (auto: the town whole), anchored at the top, the grip on its inner edge
  assert.deepEqual(g.panel, { x: 0, y: 0, width: 864, height: 766 });
  assert.deepEqual(g.panelFit, g.panel);
  assert.equal(g.panelAuto, true);
  assert.deepEqual({ side: g.side, over: g.over, dock: g.dock, full: g.full, scaleFactor: g.scaleFactor, key: g.r.key },
    { side: 'up', over: true, dock: 'bottom', full: false, scaleFactor: 1.25, key: '1' });
});

test('geometry: panelMax = the biggest panel (what the grips size against), vertical = the work area orientation', () => {
  const ds = fakeDisplays(V2);
  const small = geometry(lay({ display: '1', places: { 1: { panel: { w: 0.5, h: 0.5 } } } }), ds, 1, NEED23, SC23);
  const big = geometry(lay({ display: '1', places: { 1: { panel: { w: 1, h: 1, fit: false } } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(small.panelMax, big.panel); // h 1 chosen (fit false): the biggest, all but the strip's row (stream v, F4)
  assert.deepEqual(big.panel, { x: 0, y: 0, width: 864, height: 1488 - 28 });
  assert.equal(big.panelAuto, false);
  assert.ok(small.panel.height < small.panelMax.height);
  assert.equal(big.vertical, true);
  assert.equal(geometry(lay({ display: '2' }), ds, 1, NEED23, SC23).vertical, false);
});

test('geometry: the isla mini (layout.collapsed) is the strip at the island place, the panel flush on it', () => {
  const ds = fakeDisplays(V2);
  for (const display of ['1', '2']) {
    const l = lay({ display, collapsed: true }), g = geometry(l, ds, 1, NEED23, SC23);
    const r = reconcile(l, ds, 1), strip = stripBox(r.display, r.place);
    const w = windowRect(r.display, strip, miniPanel(r.display, strip, MAX).rect);
    assert.deepEqual(g.want, w.rect, display);
    assert.deepEqual(g.island, w.island, display);
    assert.equal(g.island.height, 28);
    assert.equal(g.full, false);
  }
  const big = geometry(lay({ collapsed: true, display: '1', places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  assert.equal(big.full, false, 'a full place in mini is still a strip, overlay mode');
});

test('geometry: the chosen panel (a fraction of the max) is sent, the window still holds the biggest one', () => {
  const ds = fakeDisplays(V2), small = geometry(lay({ display: '1', places: { 1: { panel: { w: 0.5, h: 0.5 } } } }), ds, 1, NEED23, SC23);
  const big = geometry(lay(), ds, 1, NEED23, SC23);
  assert.deepEqual(small.want, big.want);
  // vertical Normal is anchored at the work area's top (stream v): a smaller one keeps its top
  assert.ok(small.panel.height < big.panel.height && small.panel.y === big.panel.y, JSON.stringify(small.panel));
  const inWin = (q, w) => q.x >= 0 && q.y >= 0 && q.x + q.width <= w.width && q.y + q.height <= w.height;
  for (const d of [1, 2]) for (const preset of ['chica', 'normal', 'grande', 'full']) for (const p of [{ w: 1, h: 1 }, { w: 0.3, h: 0.2 }]) {
    const g = geometry(lay({ display: String(d), places: { [d]: { preset, panel: p } } }), ds, 1, NEED23, SC23);
    assert.ok(inWin(g.island, g.want) && inWin(g.panel, g.want), JSON.stringify({ d, preset, p, g }));
  }
});

test('geometry: full vertical sends the lowered panel (the town fits below it), panelMax is the whole island (F4); landscape as before', () => {
  const ds = fakeDisplays(V2), nine = { minW: 421, minH: 432 };
  const v = geometry(lay({ display: '1', places: { 1: { preset: 'full' } } }), ds, 1, nine, SC23);
  assert.deepEqual(v.panel, { x: 0, y: 0, width: 864, height: 796 });
  assert.deepEqual(v.panelMax, { x: 0, y: 0, width: 864, height: 1488 });
  assert.equal(v.island.height - v.panel.height, Math.ceil(432 * 2 / 1.25));
  // the town grows: the panel follows the need; landscape full ignores it
  assert.equal(geometry(lay({ display: '1', places: { 1: { preset: 'full' } } }), ds, 1, { minW: 421, minH: 500 }, SC23).panel.height, 1488 - 800);
  const l = (n) => geometry(lay({ display: '2', places: { 2: { preset: 'full' } } }), ds, 1, n, SC23).panel;
  assert.deepEqual(l(nine), l(NEED23));
});

test('geometry: the panel size per preset kind: a box resize never reaches full (auto-fit stays), a full one never the boxes', () => {
  const ds = fakeDisplays(V2), nine = { minW: 421, minH: 432 };
  const g = (place) => geometry(lay({ display: '1', places: { 1: place } }), ds, 1, nine, SC23).panel.height;
  const auto = g({ preset: 'full' });
  assert.equal(auto, 796);
  assert.equal(g({ preset: 'full', panel: { w: 1, h: 0.5 } }), auto); // resized in Normal: full still fits the town
  assert.equal(g({ preset: 'full', panelFull: { w: 1, h: 0.5 } }), 744); // resized in full: theirs (half the island, F4)
  assert.equal(g({ preset: 'normal', panelFull: { w: 1, h: 0.5 } }), g({ preset: 'normal' }));
  assert.ok(g({ preset: 'normal', panel: { w: 1, h: 0.5 } }) < g({ preset: 'normal' }));
});

test('geometry: the saved display wins over the primary; full = the work area, panel over it', () => {
  const ds = fakeDisplays(V2);
  const g = geometry(lay({ display: '2', places: { 2: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(g.want, ds[1].workArea);
  assert.deepEqual(g.island, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.deepEqual({ full: g.full, over: g.over, side: g.side, dock: g.dock, scaleFactor: g.scaleFactor }, { full: true, over: true, side: 'right', dock: 'top', scaleFactor: 1 });
});

test('geometry: a bigger need grows the island and changes the window', () => {
  const ds = fakeDisplays('1920x1080@1,bottom;1080x1920@1.25,bottom');
  // the vertical (2): the window already spans the work area's height (island + panel above): a taller island first eats
  // the panel's room, and once no side has 320 the panel goes over it and the window is the island alone
  const v = lay({ display: '2' });
  const a = geometry(v, ds, 1, NEED23, SC23), b = geometry(v, ds, 1, { minW: 360, minH: 800 }, SC23);
  assert.deepEqual(a.want, { x: 1920, y: 0, width: 864, height: 1488 });
  assert.deepEqual(b.want, { x: 1920, y: 208, width: 864, height: 1280 }); // minH 800 at the floor scale S 2 / 1.25 = 1280 DIP
  // a: anchored at the top (stream v) but at its auto size beside the island; b: over the island itself
  const meets = (g) => g.panel.y + g.panel.height > g.island.y;
  assert.ok(b.over && a.over && meets(b) && !meets(a));
  // the landscape (1), Chica: a wider need widens it (720x619 in the right corner -> 1400 wide), the panel above it
  const wide = geometry(lay({ display: '1', places: { 1: { preset: 'chica' } } }), ds, 1, { minW: 700, minH: 176 }, SC23);
  assert.equal(wide.want.width, 1400);
  assert.equal(wide.side, 'up');
});

test('geometry while the size frame shows (Task 27b): the window is the work area, the island where it was; presets and area for the guide', () => {
  const ds = fakeDisplays(V2), l = lay({ display: '2' }); // 2: landscape, x 864, work area y 48 1920x1032, dock top
  const g = geometry(l, ds, 1, NEED23, SC23), f = geometry(l, ds, 1, NEED23, SC23, true);
  assert.deepEqual(f.want, ds[1].workArea);
  assert.deepEqual(f.area, { x: 0, y: 0, width: 1920, height: 1032 });
  const abs = (w, r) => ({ x: w.x + r.x, y: w.y + r.y, width: r.width, height: r.height });
  assert.deepEqual(abs(f.want, f.island), abs(g.want, g.island)); // the island never moves on screen
  assert.deepEqual(abs(f.want, f.panel), abs(g.want, g.panel));
  assert.deepEqual(f.presets, { chica: { width: 720, height: 619 }, normal: { width: 864, height: 877 }, grande: { width: 1152, height: 1032 }, full: { width: 1920, height: 1032 } });
  assert.equal(f.framing, true);
  assert.equal(f.docked, true);
  assert.deepEqual(shapeOf(f), [{ x: 0, y: 0, width: 1920, height: 1032 }]); // no clip: the guide goes anywhere
  assert.deepEqual(Object.keys(forRenderer(f)).filter((k) => k === 'want' || k === 'r'), []);
});

test('dropPlace: the display under the island, that display\'s own place moved there, docked only on or past its dock edge (no magnet, F2)', () => {
  const ds = fakeDisplays(V2); // 1: vertical, work area 0,0 864x1488, dock bottom. 2: x 864, work area y 48 1920x1032, dock top
  const isl = (x, y, width = 600, height = 300) => ({ x, y, width, height });
  const layout = lay({ display: '1', places: { 1: { docked: true, x: null, y: null, preset: 'grande', panel: { w: 1, h: 0.5 } } } });
  // past the bottom edge of 1: docked, its preset and panel kept, x where it was dropped
  assert.deepEqual(dropPlace(layout, ds, 1, isl(100, 1488 - 290)), {
    key: '1', edge: 'bottom', place: { docked: true, x: 100, y: 1188, preset: 'grande', panel: { w: 1, h: 0.5 }, panelFull: { w: 1, h: 1 }, bounds: ds[0].bounds },
  });
  // the middle of 2 (nothing saved there): the default place, loose, relative to 2's work area
  assert.deepEqual(dropPlace(layout, ds, 1, isl(864 + 500, 400)), {
    key: '2', edge: null, place: { ...defaultPlace(), docked: false, x: 500, y: 352, bounds: ds[1].bounds },
  });
  // 24 from 2's top edge: loose, right there; on the edge: docked on top
  const near = dropPlace(layout, ds, 1, isl(864 + 500, 48 + 24));
  assert.equal(near.edge, null); assert.equal(near.place.docked, false); assert.equal(near.place.y, 24);
  const top = dropPlace(layout, ds, 1, isl(864 + 500, 48));
  assert.equal(top.edge, 'top'); assert.equal(top.place.docked, true); assert.equal(top.place.y, 0);
  // 2's own saved place comes along (each monitor keeps its own size)
  const both = lay({ display: '1', places: { ...layout.places, 2: { preset: 'chica', panel: { w: 0.4, h: 1 } } } });
  assert.deepEqual(dropPlace(both, ds, 1, isl(864 + 10, 500)).place, { docked: false, x: 10, y: 452, preset: 'chica', panel: { w: 0.4, h: 1 }, panelFull: { w: 1, h: 1 }, bounds: ds[1].bounds });
  // a drop on no display: the nearest, clamped
  assert.deepEqual(dropPlace(layout, ds, 1, isl(-900, -900)).place, { docked: false, x: 0, y: 0, preset: 'grande', panel: { w: 1, h: 0.5 }, panelFull: { w: 1, h: 1 }, bounds: ds[0].bounds });
});

test('shapeOf: the island grown by the tooltip margin on the side the tooltip and the settle draw (away from the dock), plus the panel while it is open; full = the window', () => {
  const ds = fakeDisplays(V2);
  const up = geometry(lay(), ds, 1, NEED23, SC23); // vertical Normal, bottom dock: the panel above the island, the tooltip above heads
  assert.equal(up.side, 'up');
  const i = up.island, grown = { x: i.x, y: i.y - TIP, width: i.width, height: i.height + TIP };
  assert.ok(TIP >= 8 && grown.y < up.panel.y + up.panel.height, 'the margin covers the gap to the panel');
  assert.deepEqual(shapeOf(up, true), [grown, up.panel]);
  assert.deepEqual(shapeOf(up), [grown, up.panel]); // open is the default
  assert.deepEqual(shapeOf(up, false), [grown]); // closed: the margin stays, or a tooltip over a head near the edge is cut
  // ui.windowMode (Task 33a): window mode at any size; without it only a full island is
  assert.deepEqual([up.window, geometry(lay(), ds, 1, NEED23, SC23, false, null, true).window, geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23).window], [false, true, true]);
  // opaque = ui.windowMode alone (no transparent pixel, no click-through): a full island without it is transparent around
  // the island (stream u)
  const fullG = geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23), fullWm = geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23, false, null, true);
  assert.deepEqual([up.opaque, geometry(lay(), ds, 1, NEED23, SC23, false, null, true).opaque, fullG.opaque, fullWm.opaque, forRenderer(fullG).opaque], [false, true, false, true, false]);
  // window mode at Normal (ui.windowMode, Task 33a): a normal opaque window, the whole of it, open or closed
  for (const open of [true, false]) assert.deepEqual(shapeOf({ ...up, window: true }, open), [{ x: 0, y: 0, width: up.want.width, height: up.want.height }]);
  const down = geometry(lay({ display: '2', places: { 2: { preset: null, w: 0.9, h: 0.4 } } }), ds, 1, NEED23, SC23); // top dock, a wide island: the panel below
  assert.equal(down.side, 'down');
  const d = down.island, dg = { ...d, height: d.height + TIP }; // the tooltip under the feet
  assert.deepEqual(shapeOf(down, true), [dg, down.panel]);
  assert.deepEqual(shapeOf(down, false), [dg]);
  // over (no side with 320 DIP): the same margin, clamped to the window; closed, nothing covers it but the margin
  const over = geometry(lay(), ds, 1, { minW: 360, minH: 800 }, SC23);
  assert.ok(over.over);
  const o = over.island, top = Math.max(0, o.y - TIP), og = { x: o.x, y: top, width: o.width, height: o.y + o.height - top };
  assert.deepEqual(shapeOf(over, true), [og, over.panel]);
  assert.deepEqual(shapeOf(over, false), [og]);
  assert.ok(og.y >= 0 && og.y + og.height <= over.want.height);
  // a grip drag in progress: the panel's room grows to its maximum, so a guide past the current edge is never cut
  const small = geometry(lay({ display: '1', places: { 1: { panel: { w: 1, h: 0.5 } } } }), ds, 1, NEED23, SC23);
  assert.ok(small.panel.height < small.panelMax.height);
  assert.deepEqual(shapeOf(small, true, true)[1], small.panelMax);
  assert.deepEqual(shapeOf(small, true, false)[1], small.panel);
  assert.equal(shapeOf(small, false, true).length, 1, 'closed: no panel room, drag or not');
  const full = geometry(lay({ display: '2', places: { 2: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  for (const open of [true, false]) assert.deepEqual(shapeOf(full, open), [{ x: 0, y: 0, width: full.want.width, height: full.want.height }]);
});

test('placeFor: setPlace writes the whole place, never the bare partial, with the display\'s bounds', () => {
  const ds = fakeDisplays(V2);
  // saved under another key, found by bounds: r.key has no place yet, so the rest of r.place must come along
  const saved = { docked: false, x: 10, y: 20, preset: 'grande', panel: { w: 0.5, h: 0.7 }, bounds: { ...ds[1].bounds } };
  const r = reconcile(lay({ display: '99', places: { 99: saved } }), ds, 1);
  assert.equal(r.key, '2');
  assert.deepEqual(placeFor(r, { preset: 'chica', panel: { h: 0.4 }, bounds: { x: 1, y: 1, width: 1, height: 1 } }),
    { docked: false, x: 10, y: 20, preset: 'chica', panel: { w: 0.5, h: 0.4 }, panelFull: { w: 1, h: 1 }, bounds: ds[1].bounds });
  const fresh = reconcile(lay(), ds, 1);
  assert.deepEqual(placeFor(fresh, {}), { ...defaultPlace(), bounds: ds[0].bounds });
  // the full screen's slot merges apart from the boxes' one
  assert.deepEqual(placeFor(r, { panelFull: { h: 0.6 } }).panelFull, { w: 1, h: 0.6 });
  assert.deepEqual(placeFor(r, { panelFull: { h: 0.6 } }).panel, { w: 0.5, h: 0.7 });
});

test('setRect: setBounds read back, re-applied at most twice when Windows changes it; 1 px is the same', () => {
  const want = { x: 0, y: 0, width: 800, height: 600 };
  // the window starts at `now`; each setBounds lands on the next answer (the last one repeats)
  const win = (now, answers) => {
    const calls = [];
    return { calls, setBounds: (r) => { calls.push(r); now = answers[Math.min(calls.length, answers.length) - 1]; }, getBounds: () => now };
  };
  const there = win({ ...want, width: 801 }, []); // 125 %: DIP rounding leaves it 1 px off -> already there
  assert.deepEqual(setRect(there, want), { ...want, width: 801 }); assert.equal(there.calls.length, 0);
  const ok = win({ x: 5, y: 5, width: 10, height: 10 }, [want]);
  assert.deepEqual(setRect(ok, want), want); assert.equal(ok.calls.length, 1);
  const dpi = win({ x: 5, y: 5, width: 10, height: 10 }, [{ ...want, width: 1000, height: 750 }, want]); // the mixed-DPI resize, then it sticks
  assert.deepEqual(setRect(dpi, want), want); assert.equal(dpi.calls.length, 2);
  const stuck = win({ x: 5, y: 5, width: 10, height: 10 }, [{ ...want, width: 640 }]);
  assert.deepEqual(setRect(stuck, want), { ...want, width: 640 }); assert.equal(stuck.calls.length, 3);
});

test('clampInto: the fake geometry\'s window kept on the real screen', () => {
  const a = { x: 0, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(clampInto({ x: 0, y: 0, width: 864, height: 1488 }, a), { x: 0, y: 0, width: 864, height: 1032 });
  assert.deepEqual(clampInto({ x: 2784, y: 48, width: 1920, height: 1032 }, a), { x: 0, y: 0, width: 1920, height: 1032 });
  assert.deepEqual(clampInto({ x: 100, y: 100, width: 50, height: 50 }, a), { x: 100, y: 100, width: 50, height: 50 });
});

// ---- Task 23b: visibility, the focus helper ----
// a fake window with what visibility and the focus helper touch; `focused` is what isFocused() answers
function fakeVis(auto) {
  const win = fake(), lines = [], timers = [];
  Object.assign(win, { focused: false, hide: () => win.calls.push(['hide']), showInactive: () => win.calls.push(['showInactive']),
    minimize: () => win.calls.push(['minimize']), setOpacity: (o) => win.calls.push(['setOpacity', o]), isFocused: () => win.focused });
  const f = fg32(win, { hwnd: 42, pid: 1 });
  const ov = control(win, { auto, log: (s) => lines.push(s), w32: f.w32, later: (fn) => timers.push(fn) });
  win.calls.length = 0; lines.length = 0;
  return { win, lines, ov, steal: f.steal, flush: () => timers.splice(0).forEach((fn) => fn()) };
}
const sent = (win) => win.calls.filter((c) => c[0] === 'send').map((c) => c[1]);
const named = (win) => win.calls.map((c) => c[0] + (['setFocusable', 'setOpacity', 'setIgnoreMouseEvents'].includes(c[0]) ? `:${c[1]}` : ''));

test('hide/show (G12): overlay mode never calls hide(): invisible and click-through, then back, on top and rearmed', () => {
  const { win, ov, lines } = fakeVis(false);
  ov.hideOverlay('tray'); ov.hideOverlay('fullscreen'); ov.hideOverlay('tray');
  ov.showOverlay('tray');
  assert.equal(ov.isHidden(), true);
  ov.showOverlay('fullscreen'); ov.showOverlay('fullscreen');
  assert.equal(ov.isHidden(), false);
  assert.deepEqual(named(win).filter((n) => n !== 'send'), ['setOpacity:0', 'setOpacity:1', 'setAlwaysOnTop', 'setIgnoreMouseEvents:true', 'setIgnoreMouseEvents:true']);
  assert.ok(!win.calls.some((c) => c[0] === 'hide' || c[0] === 'showInactive'));
  assert.deepEqual(sent(win), ['hidden', 'rearm', 'shown']);
  assert.ok(lines.includes('hide tray') && lines.includes('show fullscreen') && lines.includes('rearm shown'), lines.join(' | '));
});

test('hide while interactive: the mouse goes back to the desktop first, and stays there while hidden', () => {
  const { win, ov } = fakeVis(false);
  ov.hit(true); win.calls.length = 0;
  ov.hideOverlay('tray'); ov.hit(true);
  assert.deepEqual(named(win).filter((n) => n !== 'send'), ['setIgnoreMouseEvents:true', 'setOpacity:0']);
});

test('hide while focused: the saved window gets the foreground first, then focusability goes on the release timer', () => {
  const { win, ov, flush } = fakeVis(false);
  ov.takeFocus(); win.calls.length = 0;
  ov.hideOverlay('tray');
  assert.deepEqual(named(win).filter((n) => n !== 'send'), ['setForeground', 'setOpacity:0']);
  flush();
  assert.deepEqual(named(win).filter((n) => n !== 'send'), ['setForeground', 'setOpacity:0', 'setFocusable:false']);
});

test('hide in window mode: a normal window minimizes (its own minimize/restore events carry hidden/shown)', () => {
  const { win, ov } = fakeVis(false);
  ov.setMode('window'); win.calls.length = 0;
  ov.hideOverlay('tray'); ov.showOverlay('tray');
  assert.deepEqual(named(win), ['minimize', 'showInactive']);
});

test('hide in AUTO: opacity is made (safe), the always-on-top again is only logged', () => {
  const { win, ov, lines } = fakeVis(true);
  ov.hideOverlay('tray'); ov.showOverlay('tray');
  assert.ok(!win.calls.some((c) => c[0] === 'setAlwaysOnTop'));
  assert.ok(lines.includes('alwaysOnTop 1 again auto-skip'), lines.join(' | '));
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setOpacity').map((c) => c[1]), [0, 1]);
});

test('withFocus: takes the focus, runs, rearms, hands the foreground back; keeps it when it already had it', async () => {
  const { win, ov, lines, flush } = fakeVis(false);
  const order = [];
  const r = await ov.withFocus(async () => { order.push(win.calls.map((c) => c[0]).join(',')); return 7; });
  flush();
  assert.equal(r, 7);
  assert.equal(order[0], 'setFocusable,setSkipTaskbar,focus'); // focus taken before fn
  assert.deepEqual(named(win).slice(3), ['setIgnoreMouseEvents:true', 'setIgnoreMouseEvents:true', 'send', 'setForeground', 'setFocusable:false']);
  assert.ok(lines.includes('rearm withFocus'));
  const k = fakeVis(false); k.ov.takeFocus(); k.win.focused = true; k.win.calls.length = 0;
  await k.ov.withFocus(async () => {}); k.flush();
  assert.ok(!k.win.calls.some((c) => c[0] === 'setForeground' || (c[0] === 'setFocusable' && c[1] === false)), JSON.stringify(k.win.calls));
});

test('takeFocus: a refused focus is forced once only after a person input (force, withFocus); never otherwise', async () => {
  const run = async ({ granted = false, auto = false, how = 'menu', ret = true, hide = null } = {}) => {
    const win = fake(), lines = [], forced = [];
    win.setOpacity = (o) => win.calls.push(['setOpacity', o]);
    let now = { hwnd: 42, pid: 1 };
    const focus = win.focus;
    win.focus = (...a) => { focus(...a); if (granted) now = OURS; };
    const w32 = { foreground: () => now, setForeground: () => true, handle: () => 99, forceForeground: (h) => { forced.push(h); if (ret) now = OURS; return ret; } };
    const ov = control(win, { auto, log: (s) => lines.push(s), w32, later: () => {} });
    if (hide) ov.hideOverlay(hide);
    if (how === 'menu') await ov.withFocus(async () => {}); else if (how === 'press') ov.takeFocus({ force: true }); else ov.takeFocus();
    return { forced, lines, win };
  };
  const menu = await run();
  assert.deepEqual(menu.forced, [99]);
  assert.ok(menu.lines.includes('focus forced ok'), menu.lines.join(' | '));
  assert.deepEqual((await run({ how: 'press' })).forced, [99]);
  assert.deepEqual((await run({ how: 'plain' })).forced, []); // a delayed or programmatic open: the plain focus only
  assert.deepEqual((await run({ granted: true })).forced, []);
  assert.deepEqual((await run({ auto: true })).forced, []); // AUTO never takes the foreground
  const nokoffi = await run({ ret: null }); // no koffi: nothing tried, nothing logged
  assert.ok(!nokoffi.lines.some((l) => l.startsWith('focus forced')), nokoffi.lines.join(' | '));
  const game = await run({ how: 'press', hide: 'fullscreen' }); // hidden for a fullscreen game: never its foreground
  assert.deepEqual(game.forced, []);
  assert.ok(!game.win.calls.some((c) => c[0] === 'focus'), JSON.stringify(game.win.calls));
  assert.ok(game.lines.includes('focus skip fullscreen'));
});

test('releaseFocus: another of our windows in front (a reply card) keeps the foreground; the island itself hands it back', () => {
  const run = (fgHwnd) => {
    const win = fake(), lines = [];
    let now = { hwnd: 42, pid: 1 };
    const focus = win.focus;
    win.focus = (...a) => { focus(...a); now = { hwnd: 99, pid: process.pid }; };
    const w32 = { foreground: () => now, setForeground: (h) => { win.calls.push(['setForeground', h]); return true; }, handle: () => 99 };
    const ov = control(win, { auto: false, log: (s) => lines.push(s), w32, later: (fn) => fn() });
    ov.takeFocus();
    now = { hwnd: fgHwnd, pid: process.pid }; // the card (55) or the island (99) is in front now
    ov.releaseFocus({ restore: true });
    return win.calls.filter((c) => c[0] === 'setForeground');
  };
  assert.deepEqual(run(55), []); // the deactivation never moved it here: nothing to put back
  assert.deepEqual(run(99)[0], ['setForeground', 42]); // (and its retry: this fake never moves the foreground)
});

test('releaseFocus: when the deactivation hands the foreground on (to any window, e.g. the app below the card), the card is put back', () => {
  const win = fake();
  let now = { hwnd: 42, pid: 1 };
  win.focus = () => { now = { hwnd: 99, pid: process.pid }; };
  win.setFocusable = (on) => { win.calls.push(['setFocusable', on]); if (!on) now = { hwnd: 7, pid: 3 }; }; // Electron's Deactivate
  const w32 = { foreground: () => now, setForeground: (h) => { win.calls.push(['setForeground', h]); now = { hwnd: h, pid: process.pid }; return true; }, handle: () => 99, className: (h) => (h === 7 ? 'Shell_TrayWnd' : 'App') };
  const ov = control(win, { auto: false, log: () => {}, w32, later: (fn) => fn() });
  ov.takeFocus();
  now = { hwnd: 55, pid: process.pid }; // the card
  ov.releaseFocus({ restore: true });
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 55]]);
  assert.equal(now.hwnd, 55);
});

test('releaseFocus: the retry never takes the foreground from a card opened after the restore', () => {
  const win = fake();
  let now = { hwnd: 42, pid: 1 };
  win.focus = () => { now = { hwnd: 99, pid: process.pid }; };
  const timers = [];
  const w32 = { foreground: () => now, setForeground: (h) => { win.calls.push(['setForeground', h]); now = { hwnd: h, pid: 1 }; return true; }, handle: () => 99 };
  const ov = control(win, { auto: false, log: () => {}, w32, later: (fn) => timers.push(fn) });
  ov.takeFocus();
  ov.releaseFocus({ restore: true }); // the menu closed: back to 42
  now = { hwnd: 55, pid: process.pid }; // then the card the menu asked for took it
  timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 42]]);
  assert.equal(now.hwnd, 55);
});

test('withFocus: a throwing fn still rearms and releases', async () => {
  const { win, ov, flush } = fakeVis(false);
  await assert.rejects(ov.withFocus(async () => { throw new Error('x'); }), /x/);
  flush();
  assert.ok(win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false));
});

test('withFocus: the blur a modal dialog causes neither releases nor forgets the saved window; the end restores it', async () => {
  const { win, ov, flush } = fakeVis(false);
  await ov.withFocus(async () => { ov.releaseFocus({ restore: false }); flush(); assert.ok(!win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false)); });
  flush();
  assert.deepEqual(named(win).slice(-2), ['setForeground', 'setFocusable:false']);
});

test('a mode change while hidden converts the hidden form: never an invisible window that takes clicks', () => {
  const { win, ov } = fakeVis(false);
  ov.hideOverlay('tray'); win.calls.length = 0;
  ov.setMode('window'); // a display change onto a full place
  const w = named(win);
  assert.ok(w.includes('minimize') && w.indexOf('minimize') < w.indexOf('setOpacity:1'), w.join(',')); // minimized before it becomes opaque
  ov.setMode('overlay'); win.calls.length = 0;
  ov.showOverlay('tray');
  assert.ok(named(win).includes('setOpacity:1') && !named(win).includes('showInactive'), named(win).join(','));
});

// ---- Task 23b review: focus timers, restore only when ours ----
test('#1 a pending release timer never makes window mode unfocusable', () => {
  const { win, ov, flush } = make(false);
  ov.takeFocus(); ov.releaseFocus({ restore: false }); // the blur's timer is pending
  ov.setMode('window'); win.calls.length = 0;
  flush();
  assert.ok(!win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false), JSON.stringify(win.calls));
});

test('#2 restore only while the foreground is still ours: never steal it from a third app or a game', () => {
  const a = make(false);
  a.ov.takeFocus(); a.steal(); a.ov.releaseFocus({ restore: true }); a.flush();
  assert.ok(!a.win.calls.some((c) => c[0] === 'setForeground'), JSON.stringify(a.win.calls));
  assert.ok(a.win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false)); // focusability still goes
  const b = fakeVis(false); // the same through a hide (the fullscreen app took the foreground)
  b.ov.takeFocus(); b.steal(); b.ov.hideOverlay('fullscreen'); b.flush();
  assert.ok(!b.win.calls.some((c) => c[0] === 'setForeground'), JSON.stringify(b.win.calls));
});

test('#3 a blur swallowed during withFocus is replayed: another app took the foreground -> let go, no restore', async () => {
  const { win, ov, steal, flush } = fakeVis(false);
  await ov.withFocus(async () => { steal(); ov.releaseFocus({ restore: false }); });
  flush();
  assert.ok(!win.calls.some((c) => c[0] === 'setForeground'), JSON.stringify(win.calls));
  assert.ok(win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false));
  // even when the panel had the focus before: someone else has it now
  const k = fakeVis(false); k.ov.takeFocus(); k.win.focused = true; k.win.calls.length = 0;
  await k.ov.withFocus(async () => { k.steal(); }); k.flush();
  assert.ok(k.win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false), JSON.stringify(k.win.calls));
});

test('#3 overlapping withFocus calls: only the last one out releases', async () => {
  const { win, ov, flush } = fakeVis(false);
  let end1; const p1 = ov.withFocus(() => new Promise((r) => { end1 = r; }));
  await ov.withFocus(async () => {});
  flush();
  assert.ok(!win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false), 'released while the first still runs');
  end1(); await p1; flush();
  assert.equal(win.calls.filter((c) => c[0] === 'setForeground').length, 1);
  assert.ok(win.calls.some((c) => c[0] === 'setFocusable' && c[1] === false));
});

test('window mode drops the fullscreen hide reason; tray stays and becomes a minimize', () => {
  const a = fakeVis(false);
  a.ov.hideOverlay('fullscreen'); a.win.calls.length = 0;
  a.ov.setMode('window');
  assert.equal(a.ov.isHidden(), false);
  assert.ok(named(a.win).includes('setOpacity:1') && sent(a.win).includes('shown'), named(a.win).join(','));
  const b = fakeVis(false);
  b.ov.hideOverlay('tray'); b.ov.hideOverlay('fullscreen'); b.win.calls.length = 0;
  b.ov.setMode('window');
  const n = named(b.win);
  assert.ok(b.ov.isHidden() && n.indexOf('minimize') >= 0 && n.indexOf('minimize') < n.indexOf('setOpacity:1'), n.join(','));
});

// Task 68: a box that grows for the town grows toward the side the town grows, when its dock and the screen let it
test('nudge: the grown box keeps its far edge (toward the lean); a corner or the dock pins a side, then it grows the other way', () => {
  const ds = fakeDisplays(V2), abs = (g) => ({ x: g.island.x + g.want.x, y: g.island.y + g.want.y, width: g.island.width, height: g.island.height });
  const grow = (layout, lean) => {
    const before = abs(geometry(layout, ds, 1, NEED23, SC23)), big = { minW: 500, minH: 400 };
    const g0 = geometry(layout, ds, 1, big, SC23), n = { place: placeKey(g0.r), ...nudgeFor(before, abs(g0), lean) };
    return { before, after: abs(geometry(layout, ds, 1, big, SC23, false, n)) };
  };
  // a loose Chica box in the middle of the landscape display: right keeps its left edge, left its right edge; down its
  // top, up its bottom
  const loose = lay({ display: '2', places: { 2: { docked: false, x: 500, y: 200, preset: 'chica', panel: { w: 0.5, h: 0.5 } } } });
  const r = grow(loose, { x: 1, y: 1 }), l = grow(loose, { x: -1, y: -1 });
  assert.ok(r.after.width > r.before.width && r.after.height > r.before.height);
  assert.deepEqual([r.after.x, r.after.y], [r.before.x, r.before.y]);
  assert.deepEqual([l.after.x + l.after.width, l.after.y + l.after.height], [l.before.x + l.before.width, l.before.y + l.before.height]);
  // the docked corner (x null: the right one, the dock at the top): it can't grow right nor up; it grows left and down
  const c = grow(lay({ display: '2', places: { 2: { docked: true, x: null, y: null, preset: 'chica', panel: { w: 0.5, h: 0.5 } } } }), { x: 1, y: -1 });
  assert.ok(c.after.width > c.before.width);
  assert.equal(c.after.x + c.after.width, c.before.x + c.before.width);
  assert.equal(c.after.y, c.before.y);
  // a nudge for another place (a drag, a preset) is ignored
  const layout = loose, g0 = geometry(layout, ds, 1, NEED23, SC23);
  assert.deepEqual(geometry(layout, ds, 1, NEED23, SC23, false, { place: 'other', x: 300, y: 0 }).island, g0.island);
});

test('a release timer that fires after the window is destroyed touches nothing and throws nothing', () => {
  const win = fake(); // like Electron's: every call on a destroyed window throws "Object has been destroyed"
  const timers = [];
  const ov = control(win, { auto: false, log: () => {}, w32: { foreground: () => null, setForeground: () => false }, later: (fn) => timers.push(fn) });
  ov.takeFocus();
  ov.releaseFocus({ restore: false });
  let dead = true;
  win.isDestroyed = () => dead;
  for (const k of ['setIgnoreMouseEvents', 'setFocusable', 'setSkipTaskbar', 'setAlwaysOnTop', 'setMinimizable']) win[k] = () => { throw new TypeError('Object has been destroyed'); };
  win.webContents.send = () => { throw new TypeError('Object has been destroyed'); };
  assert.equal(timers.length, 1);
  assert.doesNotThrow(() => { timers.forEach((fn) => fn()); ov.rearm('late'); ov.onTop(); });
});

// the smoothness spec §5.9: a person's hide or show fades (~15 ms steps), the mouse goes first; fullscreen stays instant
test('hide/show ramp: a tray hide fades after ignoring the mouse, hidden at its end; fullscreen jumps; a show mid-hide reverses', () => {
  const win = fake(), lines = [], timers = [];
  Object.assign(win, { showInactive: () => {}, minimize: () => {}, setOpacity: (o) => win.calls.push(['setOpacity', o]), isFocused: () => false });
  const ov = control(win, { auto: false, log: (l) => lines.push(l), w32: fg32(win, { hwnd: 1, pid: 1 }).w32, later: (fn) => timers.push(fn), ramp: () => true });
  const flush = () => { while (timers.length) timers.shift()(); };
  ov.hit(true); win.calls.length = 0; // the pointer on the island: the mouse is ours
  ov.hideOverlay('tray');
  const ops = () => win.calls.filter((c) => c[0] === 'setOpacity').map((c) => c[1]);
  assert.equal(win.calls[0][0], 'setIgnoreMouseEvents', 'the mouse goes before the first fade step');
  assert.ok(!win.calls.some((c) => c[0] === 'send' && c[1] === 'hidden'), 'hidden only once it faded');
  flush();
  assert.ok(ops().length >= 4 && ops().at(-1) === 0 && ops().every((v, i) => i === 0 || v < ops()[i - 1]), ops().join());
  assert.ok(win.calls.some((c) => c[0] === 'send' && c[1] === 'hidden'));
  win.calls.length = 0;
  ov.showOverlay('tray'); timers.shift()(); timers.shift()();
  ov.hideOverlay('tray'); flush(); // reversed from where it was, never a jump to 1 first
  assert.ok(Math.max(...ops()) < 1, ops().join());
  win.calls.length = 0;
  ov.showOverlay('tray'); flush();
  win.calls.length = 0;
  ov.hideOverlay('fullscreen');
  assert.deepEqual(ops(), [0], 'a fullscreen app: one jump');
  assert.equal(timers.length, 0);
});

// the stage window (the smoothness spec §3.3, P2): the window is the work area, the clip is the content
test('stage: the window is the island monitor\'s work area, the clip the island and panel inside it; never in window mode', () => {
  const ds = fakeDisplays('1920x1080@1,bottom;1920x1080@1,none');
  const lay = { collapsed: false, display: '1', places: {} }, need = { minW: 384, minH: 416 }, sc = { figureH: 18, size: 'normal' };
  const g = geometry(lay, ds, 1, need, sc, false, null, false, true), g0 = geometry(lay, ds, 1, need, sc);
  assert.deepEqual(g.r.display.workArea, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.deepEqual(g.want, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.equal(g.stage, true);
  // the same island and panel on screen as without the stage (only relative to another window origin)
  const abs = (q, w) => ({ x: q.x + w.x, y: q.y + w.y, width: q.width, height: q.height });
  assert.deepEqual(abs(g.island, g.want), abs(g0.island, g0.want));
  assert.deepEqual(abs(g.panel, g.want), abs(g0.panel, g0.want));
  assert.equal(shapeOf(g).length, 2);
  assert.equal(geometry(lay, ds, 1, need, sc, false, null, true, true).stage, false, 'window mode: never the stage');
  // an auto-hidden taskbar: the work area is the whole monitor; the stage stays 1 DIP short (never "fullscreen")
  assert.deepEqual(stageRect(ds[1]), { x: 1920, y: 1, width: 1920, height: 1079 });
});

// stream w: on the stage a small town is its own box; the clip grows sideways too (TIPX), so a villager's tooltip at the
// town's edge isn't cut, never past the window
test('shapeOf: a town-sized island on the stage, the tooltip margin on both sides as well', () => {
  const ds = fakeDisplays(V2), g = geometry(lay(), ds, 1, { minW: 120, minH: 140, fullW: 150, fullH: 170 }, SC23, false, null, false, true);
  const i = g.island, [grown] = shapeOf(g, false);
  assert.ok(i.width < 864 && i.x > TIPX, JSON.stringify(i));
  assert.deepEqual(grown, { x: i.x - TIPX, y: i.y - TIP, width: i.width + 2 * TIPX, height: i.height + TIP });
});

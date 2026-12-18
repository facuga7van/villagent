import { test } from 'node:test';
import assert from 'node:assert/strict';
import { control, islandTop, zOf, meets, fakeDisplays, geometry, forRenderer, placeFor, dropPlace, shapeOf, TIP, TIPX, setRect, clampInto, nudgeFor, placeKey, stageRect } from '../src/main/overlay.js';
import { reconcile, islandBox, defaultPlace } from '../src/main/placement.js';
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
  const ov = control(win, { auto, log: (s) => lines.push(s), w32: f.w32, later: (fn) => timers.push(fn), send: (ch) => win.calls.push(['send', ch]) });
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
  ov.setTop(false); ov.setTop(true); // on top is its own (setTop), apart from the mode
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

test('mode window: interactive, on top untouched (setTop decides); never focusable, never in the taskbar, never minimizable; and back', () => {
  const { win, ov } = make(false);
  ov.setMode('window');
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', false]]);
  ov.hit(false); ov.rearm('x'); ov.releaseFocus({ restore: true }); // no click-through, no focus juggling in window mode
  assert.equal(win.calls.length, 2);
  ov.setMode('overlay');
  assert.deepEqual(win.calls.slice(2), [['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  assert.ok(!win.calls.some((c) => ['setFocusable', 'setSkipTaskbar', 'setMinimizable'].includes(c[0])), 'the island window is never made a normal one');
});

// stream u (the owner's decision): a full island is transparent around the island and passes clicks through there, the
// overlay's per-pixel rule; on top is setTop's (Facu, 2026-12-07: in every size)
test('mode window through: click-through by hit and rearm; and back', () => {
  const { win, ov, lines } = make(false);
  ov.setMode('window', { through: true });
  assert.deepEqual(win.calls.slice(1), [['send', 'rearm']], 'still ignoring (with forward): the renderer decides at the pointer');
  assert.ok(lines.includes('mode window through'));
  win.calls.length = 0;
  ov.hit(true); ov.hit(false); // over the island, then off it: ours, then the desktop's
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false], ['setIgnoreMouseEvents', true, { forward: true }]]);
  win.calls.length = 0;
  ov.rearm('unresponsive'); // a hung renderer can't say "pass through" here either
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  win.calls.length = 0;
  ov.setMode('window'); // ui.windowMode switched on over the full island: opaque, all ours
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false]]);
  ov.hit(false); ov.rearm('x');
  assert.deepEqual(win.calls, [['setIgnoreMouseEvents', false]], 'no click-through in the opaque fallback');
  ov.setMode('window', { through: true });
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  win.calls.length = 0;
  ov.setMode('overlay');
  assert.deepEqual(win.calls, [['send', 'rearm']]);
  ov.setMode('overlay', { through: true }); // through is window mode's only
  assert.equal(win.calls.length, 1);
});

test('mode window through, hidden and shown: hits wait while hidden, the show rearms (opacity, never minimize)', () => {
  const { win, ov } = fakeVis(false);
  ov.setMode('window', { through: true }); ov.hideOverlay('tray'); win.calls.length = 0;
  ov.hit(true);
  assert.deepEqual(win.calls, [], 'a hidden island never takes the mouse');
  ov.showOverlay('tray');
  assert.deepEqual(named(win), ['setOpacity:1', 'setAlwaysOnTop', 'setIgnoreMouseEvents:true', 'setIgnoreMouseEvents:true', 'send', 'send']);
  assert.deepEqual(sent(win), ['rearm', 'shown']);
  assert.ok(!win.calls.some((c) => c[0] === 'minimize' || c[0] === 'showInactive' || c[0] === 'hide'));
});

test('control(): the injected send carries rearm / hidden / shown; the default is the own webContents', () => {
  const win = fake(), got = [];
  Object.assign(win, { setOpacity: () => {} });
  const ov = control(win, { auto: false, log: () => {}, w32: fg32(win, { hwnd: 1, pid: 1 }).w32, later: () => {}, send: (ch, p) => got.push([ch, p]) });
  ov.rearm('x'); ov.hideOverlay('tray'); ov.showOverlay('tray');
  assert.deepEqual(got.map((c) => c[0]), ['rearm', 'hidden', 'rearm', 'shown']);
  assert.ok(!win.calls.some((c) => c[0] === 'send'), 'nothing went through the own webContents');
  const own = fake(); Object.assign(own, { setOpacity: () => {} });
  control(own, { auto: false, log: () => {}, w32: fg32(own, { hwnd: 1, pid: 1 }).w32, later: () => {} }).rearm('x');
  assert.deepEqual(own.calls.filter((c) => c[0] === 'send').map((c) => c[1]), ['rearm']);
  const bare = fake(); delete bare.webContents; // a window with no webContents: send is a no-op, not a throw
  control(bare, { auto: false, log: () => {}, w32: fg32(bare, { hwnd: 1, pid: 1 }).w32, later: () => {} }).rearm('x');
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
const lay = (o = {}) => ({ display: null, places: {}, ...o });

test('geometry: reconcile -> islandBox, grown by the tooltip margin (TIP up, TIPX sideways); rects relative to the window', () => {
  const ds = fakeDisplays(V2), g = geometry(lay(), ds, 1, NEED23, SC23);
  const r = reconcile(lay(), ds, 1), island = islandBox(r.display, r.place, NEED23, SC23);
  assert.deepEqual(island, { x: 0, y: 774, width: 864, height: 714, full: false });
  // vertical Normal on a bottom dock: the island spans the work area's width, so TIPX is cut by it; TIP grows it upward
  assert.deepEqual(g.want, { x: 0, y: 774 - TIP, width: 864, height: 714 + TIP });
  assert.deepEqual(g.island, { x: 0, y: TIP, width: 864, height: 714 });
  assert.deepEqual({ dock: g.dock, full: g.full, window: g.window, scaleFactor: g.scaleFactor, key: g.r.key }, { dock: 'bottom', full: false, window: false, scaleFactor: 1.25, key: '1' });
  // the panel is not part of it any more: the terminal has its own window
  for (const k of ['panel', 'panelMax', 'panelFit', 'panelAuto', 'side', 'over']) assert.equal(k in g, false, k);
  // landscape, top dock: it grows downward, and sideways by TIPX (inside the work area)
  const top = geometry(lay({ display: '2', places: { 2: { preset: null, w: 0.9, h: 0.4 } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(top.want, { x: 896, y: 48, width: 1888, height: 461 });
  assert.deepEqual(top.island, { x: 160, y: 0, width: 1728, height: 413 });
  assert.equal(top.dock, 'top');
});

test('geometry: vertical = the work area orientation; old panel slots and the isla mini flag change nothing', () => {
  const ds = fakeDisplays(V2);
  assert.equal(geometry(lay({ display: '1' }), ds, 1, NEED23, SC23).vertical, true);
  assert.equal(geometry(lay({ display: '2' }), ds, 1, NEED23, SC23).vertical, false);
  const plain = geometry(lay({ display: '1' }), ds, 1, NEED23, SC23);
  const old = geometry(lay({ display: '1', collapsed: true, places: { 1: { panel: { w: 0.5, h: 0.5 } } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(old.want, plain.want); assert.deepEqual(old.island, plain.island);
});

test('geometry: window mode (ui.windowMode) is the island itself, opaque; a full island the work area', () => {
  const ds = fakeDisplays(V2), w = geometry(lay(), ds, 1, NEED23, SC23, false, null, true);
  assert.deepEqual(w.want, { x: 0, y: 774, width: 864, height: 714 });
  assert.deepEqual(w.island, { x: 0, y: 0, width: 864, height: 714 });
  assert.deepEqual([w.window, w.opaque], [true, true]);
  const f = geometry(lay({ display: '1', places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(f.want, ds[0].workArea);
  assert.deepEqual([f.full, f.window, f.opaque], [true, true, false]);
});

test('geometry: the saved display wins over the primary; full = the work area', () => {
  const ds = fakeDisplays(V2);
  const g = geometry(lay({ display: '2', places: { 2: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(g.want, ds[1].workArea);
  assert.deepEqual(g.island, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.deepEqual({ full: g.full, dock: g.dock, scaleFactor: g.scaleFactor }, { full: true, dock: 'top', scaleFactor: 1 });
});

test('geometry: a bigger need grows the island and changes the window', () => {
  const ds = fakeDisplays('1920x1080@1,bottom;1080x1920@1.25,bottom');
  const v = lay({ display: '2' });
  const a = geometry(v, ds, 1, NEED23, SC23), b = geometry(v, ds, 1, { minW: 360, minH: 800 }, SC23);
  assert.deepEqual(a.want, { x: 1920, y: 726, width: 864, height: 762 });
  assert.deepEqual(b.want, { x: 1920, y: 160, width: 864, height: 1328 }); // minH 800 at the floor scale S 2 / 1.25 = 1280 DIP, plus TIP
  assert.deepEqual([a.island.height, b.island.height], [714, 1280]);
  // the landscape (1), Normal: a wider need widens it (864 in the right corner -> 1400 wide), TIPX on the left; Chica
  // never grows (the town cuts and pans)
  const wide = geometry(lay({ display: '1', places: { 1: { preset: 'normal' } } }), ds, 1, { minW: 700, minH: 176 }, SC23);
  assert.equal(wide.island.width, 1400);
  assert.deepEqual(wide.want, { x: 360, y: 107, width: 1560, height: 925 });
  assert.equal(geometry(lay({ display: '1', places: { 1: { preset: 'chica' } } }), ds, 1, { minW: 700, minH: 176 }, SC23).island.width, 384);
});

test('geometry while the size frame shows (Task 27b): the window is the work area, the island where it was; presets and area for the guide', () => {
  const ds = fakeDisplays(V2), l = lay({ display: '2' }); // 2: landscape, x 864, work area y 48 1920x1032, dock top
  const g = geometry(l, ds, 1, NEED23, SC23), f = geometry(l, ds, 1, NEED23, SC23, true);
  assert.deepEqual(f.want, ds[1].workArea);
  assert.deepEqual(f.area, { x: 0, y: 0, width: 1920, height: 1032 });
  const abs = (w, r) => ({ x: w.x + r.x, y: w.y + r.y, width: r.width, height: r.height });
  assert.deepEqual(abs(f.want, f.island), abs(g.want, g.island)); // the island never moves on screen
  assert.deepEqual(f.presets, { chica: { width: 384, height: 310 }, normal: { width: 864, height: 877 }, grande: { width: 1152, height: 1032 }, full: { width: 1920, height: 1032 } });
  assert.equal(f.framing, true);
  assert.equal(f.docked, true);
  assert.deepEqual(shapeOf(f), [{ x: 0, y: 0, width: 1920, height: 1032 }]); // no clip: the guide goes anywhere
  assert.deepEqual(Object.keys(forRenderer(f)).filter((k) => k === 'want' || k === 'r'), []);
});

test('dropPlace: the display under the island, that display\'s own place moved there, docked only on or past its dock edge (no magnet, F2)', () => {
  const ds = fakeDisplays(V2); // 1: vertical, work area 0,0 864x1488, dock bottom. 2: x 864, work area y 48 1920x1032, dock top
  const isl = (x, y, width = 600, height = 300) => ({ x, y, width, height });
  const layout = lay({ display: '1', places: { 1: { docked: true, x: null, y: null, preset: 'grande' } } });
  // past the bottom edge of 1: docked, its preset kept, x where it was dropped
  assert.deepEqual(dropPlace(layout, ds, 1, isl(100, 1488 - 290)), {
    key: '1', edge: 'bottom', place: { docked: true, x: 100, y: 1188, preset: 'grande', bounds: ds[0].bounds },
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
  const both = lay({ display: '1', places: { ...layout.places, 2: { preset: 'chica' } } });
  assert.deepEqual(dropPlace(both, ds, 1, isl(864 + 10, 500)).place, { docked: false, x: 10, y: 452, preset: 'chica', bounds: ds[1].bounds });
  // a drop on no display: the nearest, clamped
  assert.deepEqual(dropPlace(layout, ds, 1, isl(-900, -900)).place, { docked: false, x: 0, y: 0, preset: 'grande', bounds: ds[0].bounds });
});

test('shapeOf(g): the island grown by the tooltip margin (TIP away from the dock, TIPX sideways); full, window and framing = the window', () => {
  const ds = fakeDisplays(V2);
  const up = geometry(lay(), ds, 1, NEED23, SC23); // vertical Normal, bottom dock: the tooltip above the heads
  const i = up.island;
  assert.deepEqual(shapeOf(up), [{ x: Math.max(0, i.x - TIPX), y: i.y - TIP, width: 864, height: i.height + TIP }]);
  assert.ok(TIP >= 8 && TIPX > 0);
  // ui.windowMode (Task 33a): window mode at any size; without it only a full island is
  assert.deepEqual([up.window, geometry(lay(), ds, 1, NEED23, SC23, false, null, true).window, geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23).window], [false, true, true]);
  // opaque = ui.windowMode alone (no transparent pixel, no click-through): a full island without it is transparent around
  // the island (stream u)
  const fullG = geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23), fullWm = geometry(lay({ places: { 1: { preset: 'full' } } }), ds, 1, NEED23, SC23, false, null, true);
  assert.deepEqual([up.opaque, geometry(lay(), ds, 1, NEED23, SC23, false, null, true).opaque, fullG.opaque, fullWm.opaque, forRenderer(fullG).opaque], [false, true, false, true, false]);
  // window mode at Normal: a normal opaque window, the whole of it
  assert.deepEqual(shapeOf({ ...up, window: true }), [{ x: 0, y: 0, width: up.want.width, height: up.want.height }]);
  // top dock, a wide island: the tooltip under the feet, TIPX on the left (the right is the work area edge)
  const down = geometry(lay({ display: '2', places: { 2: { preset: null, w: 0.9, h: 0.4 } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(shapeOf(down), [{ x: 0, y: 0, width: 1888, height: 461 }]);
  // a tall island: the margin is clamped to the window
  const tall = geometry(lay(), ds, 1, { minW: 360, minH: 800 }, SC23);
  assert.deepEqual(shapeOf(tall), [{ x: 0, y: 0, width: 864, height: 1328 }]);
  const full = geometry(lay({ display: '2', places: { 2: { preset: 'full' } } }), ds, 1, NEED23, SC23);
  assert.deepEqual(shapeOf(full), [{ x: 0, y: 0, width: full.want.width, height: full.want.height }]);
  // a synthetic island away from the edges shows the margins on their own
  const free = { island: { x: 400, y: 300, width: 200, height: 100 }, want: { width: 1000, height: 800 }, dock: 'bottom' };
  assert.deepEqual(shapeOf(free), [{ x: 400 - TIPX, y: 300 - TIP, width: 200 + 2 * TIPX, height: 100 + TIP }]);
  assert.deepEqual(shapeOf({ ...free, dock: 'top' }), [{ x: 400 - TIPX, y: 300, width: 200 + 2 * TIPX, height: 100 + TIP }]);
});

test('placeFor: setPlace writes the whole place, never the bare partial, with the display bounds', () => {
  const ds = fakeDisplays(V2);
  // saved under another key, found by bounds: r.key has no place yet, so the rest of r.place must come along
  const saved = { docked: false, x: 10, y: 20, preset: 'grande', bounds: { ...ds[1].bounds } };
  const r = reconcile(lay({ display: '99', places: { 99: saved } }), ds, 1);
  assert.equal(r.key, '2');
  assert.deepEqual(placeFor(r, { preset: 'chica', bounds: { x: 1, y: 1, width: 1, height: 1 } }), { docked: false, x: 10, y: 20, preset: 'chica', bounds: ds[1].bounds });
  const fresh = reconcile(lay(), ds, 1);
  assert.deepEqual(placeFor(fresh, {}), { ...defaultPlace(), bounds: ds[0].bounds });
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
  const ov = control(win, { auto, log: (s) => lines.push(s), w32: f.w32, later: (fn) => timers.push(fn), send: (ch) => win.calls.push(['send', ch]) });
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

test('hide in window mode: opacity like the overlay, never minimize; invisible it never takes the mouse, shown (opaque) it takes it again', () => {
  const { win, ov } = fakeVis(false);
  ov.setMode('window'); win.calls.length = 0;
  ov.hideOverlay('tray'); ov.showOverlay('tray');
  assert.deepEqual(named(win), ['setIgnoreMouseEvents:true', 'setOpacity:0', 'send', 'setOpacity:1', 'setIgnoreMouseEvents:false', 'setAlwaysOnTop', 'send']);
  assert.deepEqual(sent(win), ['hidden', 'shown']);
  assert.ok(!win.calls.some((c) => c[0] === 'minimize' || c[0] === 'showInactive' || c[0] === 'hide'));
});

test('ui.windowMode turned on while hidden (tray): the invisible island keeps passing the mouse; shown, it takes it', () => {
  const { win, ov } = fakeVis(false);
  ov.hideOverlay('tray'); win.calls.length = 0;
  ov.setMode('window');
  assert.ok(!named(win).includes('setIgnoreMouseEvents:false'));
  ov.showOverlay('tray');
  assert.ok(named(win).includes('setIgnoreMouseEvents:false'));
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

test('a mode change while hidden: never minimized or shown inactive; through keeps the mouse on the desktop', () => {
  const { win, ov } = fakeVis(false);
  ov.hideOverlay('tray'); win.calls.length = 0;
  ov.setMode('window', { through: true }); // a display change onto a full place
  assert.ok(!win.calls.some((c) => ['minimize', 'showInactive', 'setOpacity'].includes(c[0])), named(win).join(','));
  assert.ok(!win.calls.some((c) => c[0] === 'setIgnoreMouseEvents' && c[1] === false), 'still click-through while invisible');
  ov.setMode('overlay'); win.calls.length = 0;
  ov.showOverlay('tray');
  assert.ok(named(win).includes('setOpacity:1') && !named(win).includes('showInactive'), named(win).join(','));
});

// ---- Task 23b review: focus timers, restore only when ours ----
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

test('window mode drops the fullscreen hide reason (shown at once, jump 1); tray stays hidden, no minimize', () => {
  const a = fakeVis(false);
  a.ov.hideOverlay('fullscreen'); a.win.calls.length = 0;
  a.ov.setMode('window');
  assert.equal(a.ov.isHidden(), false);
  assert.ok(named(a.win).includes('setOpacity:1') && sent(a.win).includes('shown'), named(a.win).join(','));
  assert.ok(!a.win.calls.some((c) => c[0] === 'minimize' || c[0] === 'showInactive'));
  const b = fakeVis(false);
  b.ov.hideOverlay('tray'); b.ov.hideOverlay('fullscreen'); b.win.calls.length = 0;
  b.ov.setMode('window');
  assert.ok(b.ov.isHidden() && !named(b.win).includes('setOpacity:1') && !named(b.win).includes('minimize'), named(b.win).join(','));
});

// Task 68: a box that grows for the town grows toward the side the town grows, when its dock and the screen let it
test('nudge: the grown box keeps its far edge (toward the lean); a corner or the dock pins a side, then it grows the other way', () => {
  const ds = fakeDisplays(V2), abs = (g) => ({ x: g.island.x + g.want.x, y: g.island.y + g.want.y, width: g.island.width, height: g.island.height });
  const grow = (layout, lean) => {
    const before = abs(geometry(layout, ds, 1, NEED23, SC23)), big = { minW: 500, minH: 470 };
    const g0 = geometry(layout, ds, 1, big, SC23), n = { place: placeKey(g0.r), ...nudgeFor(before, abs(g0), lean) };
    return { before, after: abs(geometry(layout, ds, 1, big, SC23, false, n)) };
  };
  // a loose Chica box in the middle of the landscape display: right keeps its left edge, left its right edge; down its
  // top, up its bottom
  const loose = lay({ display: '2', places: { 2: { docked: false, x: 500, y: 80, preset: 'normal', panel: { w: 0.5, h: 0.5 } } } });
  const r = grow(loose, { x: 1, y: 1 }), l = grow(loose, { x: -1, y: -1 });
  assert.ok(r.after.width > r.before.width && r.after.height > r.before.height);
  assert.deepEqual([r.after.x, r.after.y], [r.before.x, r.before.y]);
  assert.deepEqual([l.after.x + l.after.width, l.after.y + l.after.height], [l.before.x + l.before.width, l.before.y + l.before.height]);
  // the docked corner (x null: the right one, the dock at the top): it can't grow right nor up; it grows left and down
  const c = grow(lay({ display: '2', places: { 2: { docked: true, x: null, y: null, preset: 'normal', panel: { w: 0.5, h: 0.5 } } } }), { x: 1, y: -1 });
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
  const ov = control(win, { auto: false, log: (l) => lines.push(l), w32: fg32(win, { hwnd: 1, pid: 1 }).w32, later: (fn) => timers.push(fn), ramp: () => true, send: (ch) => win.calls.push(['send', ch]) });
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
test('stage: the window is the island monitor\'s work area, the clip the island inside it; never in window mode', () => {
  const ds = fakeDisplays('1920x1080@1,bottom;1920x1080@1,none');
  const lay = { collapsed: false, display: '1', places: {} }, need = { minW: 384, minH: 416 }, sc = { figureH: 18, size: 'normal' };
  const g = geometry(lay, ds, 1, need, sc, false, null, false, true), g0 = geometry(lay, ds, 1, need, sc);
  assert.deepEqual(g.r.display.workArea, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.deepEqual(g.want, { x: 0, y: 0, width: 1920, height: 1032 });
  assert.equal(g.stage, true);
  // the same island on screen as without the stage (only relative to another window origin)
  const abs = (q, w) => ({ x: q.x + w.x, y: q.y + w.y, width: q.width, height: q.height });
  assert.deepEqual(abs(g.island, g.want), abs(g0.island, g0.want));
  assert.equal(shapeOf(g).length, 1);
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

test('islandTop: a window among the others by default; on top under the focused terminal that meets it; a widget at the bottom', () => {
  assert.deepEqual(islandTop({}), { top: false, bottom: false, under: false });
  assert.deepEqual(islandTop({ z: 'normal', termFocused: true, overlap: true }), { top: false, bottom: false, under: false });
  assert.deepEqual(islandTop({ z: 'top', termFocused: true, overlap: false }), { top: true, bottom: false, under: false });
  assert.deepEqual(islandTop({ z: 'top', termFocused: false, overlap: true }), { top: true, bottom: false, under: false });
  assert.deepEqual(islandTop({ z: 'top', termFocused: true, overlap: true }), { top: false, bottom: false, under: true });
  assert.deepEqual(islandTop({ z: 'bottom', termFocused: true, overlap: true }), { top: false, bottom: true, under: false });
  assert.equal(zOf({}), 'normal'); assert.equal(zOf({ islandZ: 'top' }), 'top'); assert.equal(zOf({ islandZ: 'x' }), 'normal');
  assert.ok(meets({ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 5, height: 5 }));
  assert.ok(!meets({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 5, height: 5 }));
});

test('setTop: its own wish, any mode; a show re-asserts it only when wanted; bottom only with koffi and never in AUTO', () => {
  const bottoms = [];
  const { win, ov } = make(false);
  ov.setMode('window'); win.calls.length = 0;
  ov.setTop(false);
  assert.deepEqual(win.calls, [['setAlwaysOnTop', false]]);
  assert.equal(ov.top(), false);
  win.calls.length = 0; ov.onTop();
  assert.deepEqual(win.calls, [], 'not wanted: a show leaves it under');
  ov.setTop(true); ov.onTop();
  assert.deepEqual(win.calls, [['setAlwaysOnTop', true], ['setAlwaysOnTop', true]]);
  const w = fake(), o = control(w, { auto: false, log: () => {}, w32: { ...fg32(w, { hwnd: 1, pid: 1 }).w32, toBottom: (h) => bottoms.push(h), handle: () => 7 }, later: () => {} });
  o.setTop(false, { bottom: true });
  assert.equal(bottoms.length, 1);
  const a = fake(), oa = control(a, { auto: true, log: () => {}, w32: { ...fg32(a, { hwnd: 1, pid: 1 }).w32, toBottom: (h) => bottoms.push(h), handle: () => 7 }, later: () => {} });
  oa.setTop(false, { bottom: true });
  assert.equal(bottoms.length, 1, 'AUTO never moves a window under the author\'s');
});

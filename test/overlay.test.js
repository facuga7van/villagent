import { test } from 'node:test';
import assert from 'node:assert/strict';
import { control } from '../src/main/overlay.js';
import { toolStyle } from '../src/main/win32.js';

// a fake BrowserWindow that records every real call
function fake() {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  return {
    calls,
    setIgnoreMouseEvents: rec('setIgnoreMouseEvents'), setFocusable: rec('setFocusable'), setSkipTaskbar: rec('setSkipTaskbar'),
    setAlwaysOnTop: rec('setAlwaysOnTop'), setMinimizable: rec('setMinimizable'), focus: rec('focus'),
    webContents: { send: rec('send') },
  };
}
// a fake win32: the foreground is another app's window 42 (or ours, pid = process.pid); setForeground lands in win.calls
// timers are queued, never run by themselves: flush() runs them
const make = (auto, pid = 1, ok = true) => {
  const win = fake(), lines = [], timers = [];
  const w32 = { foreground: () => ({ hwnd: 42, pid }), setForeground: (h) => { win.calls.push(['setForeground', h]); return ok; } };
  const ov = control(win, { auto, log: (s) => lines.push(s), w32, later: (fn) => timers.push(fn) });
  return { win, lines, ov, flush: () => timers.splice(0).forEach((fn) => fn()) };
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

test('AUTO: the dangerous calls are logged, never made', () => {
  const { win, ov, lines } = make(true);
  ov.hit(true); ov.takeFocus(); ov.setMode('window'); ov.takeFocus(); ov.setMode('overlay'); ov.hit(true); ov.hit(false);
  assert.deepEqual(win.calls.filter(DANGER), []);
  for (const l of ['ignore 0 auto-skip', 'focusable 1 auto-skip', 'alwaysOnTop 0 auto-skip', 'alwaysOnTop 1 auto-skip', 'mode window', 'mode overlay'])
    assert.ok(lines.includes(l), l);
  assert.ok(lines.includes('focus auto-skip'));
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
  const w32 = { foreground: () => fg, setForeground: (h) => { win.calls.push(['setForeground', h]); fg = { hwnd: h, pid: 1 }; return true; } };
  const ov = control(win, { auto: false, log: (s) => lines.push(s), w32, later: (fn) => timers.push(fn) });
  ov.takeFocus(); ov.releaseFocus({ restore: true }); ov.releaseFocus({ restore: false }); // F9, then the blur it causes
  win.setFocusable = (on) => { win.calls.push(['setFocusable', on]); if (!on) fg = { hwnd: 7, pid: 9 }; }; // Electron activates the taskbar
  timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(win.calls.filter((c) => c[0] === 'setForeground'), [['setForeground', 42], ['setForeground', 42]]);
  assert.ok(lines.includes('restore again ok'));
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

test('rearm re-installs the mouse hook: ignore without, then with forward', () => {
  const { win, ov, lines } = make(true);
  ov.hit(true); ov.rearm('unresponsive');
  // the renderer is told to drop its cached hit (it still thinks the pointer is ours)
  assert.deepEqual(win.calls.slice(1), [['setIgnoreMouseEvents', true], ['setIgnoreMouseEvents', true, { forward: true }], ['send', 'rearm']]);
  assert.ok(lines.includes('rearm unresponsive'));
  ov.hit(false); // already ignoring after the rearm: deduped
  assert.equal(win.calls.length, 4);
});

test('toolStyle: TOOLWINDOW on drops APPWINDOW, off restores it', () => {
  assert.equal(toolStyle(0x08000020, true), 0x080000a0);
  assert.equal(toolStyle(0x080000a0, false), 0x08040020);
});

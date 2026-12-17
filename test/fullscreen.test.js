import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFullscreen, SHELL, watch } from '../src/main/fullscreen.js';

// a 1920x1080 monitor (id 1) with a 48 px taskbar, ours on it; monitor 2 is another one
const MON = { left: 0, top: 0, right: 1920, bottom: 1080 };
const ours = { pid: 100, monitor: 1 };
// a normal window of another app on our monitor: visible, not minimized, a caption, inside the work area
const fg = (o = {}) => ({ pid: 7, cls: 'Chrome_WidgetWin_1', visible: true, iconic: false, cloaked: false, zoomed: false, caption: true,
  rect: { left: 100, top: 100, right: 900, bottom: 700 }, monitor: { id: 1, rect: MON }, ...o });
const p = (f, quns = 5) => ({ quns, fg: f });
const COVER = { left: 0, top: 0, right: 1920, bottom: 1080 };

test('presentation mode is fullscreen, whatever is in front', () => {
  assert.equal(isFullscreen(p(null, 4), ours), true);
  assert.equal(isFullscreen(p(fg({ pid: 100 }), 4), ours), true);
});

test('no foreground, ours, the shell, cloaked, hidden or minimized: not fullscreen', () => {
  assert.equal(isFullscreen(p(null), ours), false);
  assert.equal(isFullscreen(p(fg({ pid: 100, rect: COVER, caption: false })), ours), false);
  assert.equal(SHELL.size, 10);
  for (const cls of SHELL) assert.equal(isFullscreen(p(fg({ cls, rect: COVER, caption: false })), ours), false, cls);
  for (const o of [{ cloaked: true }, { visible: false }, { iconic: true }]) {
    assert.equal(isFullscreen(p(fg({ ...o, rect: COVER, caption: false }), 3), ours), false, JSON.stringify(o));
  }
});

test('on another monitor: not fullscreen, even busy or covering it', () => {
  const other = { id: 2, rect: { left: 1920, top: 0, right: 3840, bottom: 1080 } };
  assert.equal(isFullscreen(p(fg({ monitor: other, rect: other.rect, caption: false })), ours), false);
  assert.equal(isFullscreen(p(fg({ monitor: other }), 2), ours), false);
  assert.equal(isFullscreen(p(fg({ monitor: other }), 3), ours), false);
});

test('busy or D3D (system-wide) with a normal window in front on our monitor: not fullscreen (F24); covering it: fullscreen', () => {
  assert.equal(isFullscreen(p(fg(), 2), ours), false);
  assert.equal(isFullscreen(p(fg(), 3), ours), false);
  assert.equal(isFullscreen(p(fg({ rect: COVER, caption: false }), 3), ours), true);
});

test('covers the monitor without a caption (Opera fullscreen video): fullscreen', () => {
  assert.equal(isFullscreen(p(fg({ rect: COVER, caption: false })), ours), true);
  // a few px past every edge counts too (borderless games often overshoot)
  assert.equal(isFullscreen(p(fg({ rect: { left: -8, top: -8, right: 1928, bottom: 1088 }, caption: false })), ours), true);
});

test('maximized with a caption covering the monitor (auto-hide taskbar): not fullscreen', () => {
  assert.equal(isFullscreen(p(fg({ rect: { left: -8, top: -8, right: 1928, bottom: 1088 }, zoomed: true, caption: true })), ours), false);
  // zoomed WITHOUT a caption is a fullscreen app that happens to be maximized
  assert.equal(isFullscreen(p(fg({ rect: COVER, zoomed: true, caption: false })), ours), true);
});

test('maximized with a visible taskbar (inside the work area): not fullscreen', () => {
  assert.equal(isFullscreen(p(fg({ rect: { left: -8, top: -8, right: 1928, bottom: 1040 }, zoomed: true })), ours), false);
  assert.equal(isFullscreen(p(fg({ rect: { left: 0, top: 0, right: 1920, bottom: 1032 }, caption: false })), ours), false);
});

// the watcher: driven by hand (tick), never by its own timer
const timers = () => { const t = { ids: [], cleared: [] }; t.setInterval = (fn, ms) => { t.ids.push(ms); return 7; }; t.clearInterval = (id) => t.cleared.push(id); return t; };
const make = (vals, enabled = () => true) => {
  const seen = [], errors = [], tm = timers();
  let i = 0;
  const read = () => { const v = vals[Math.min(i++, vals.length - 1)]; if (v instanceof Error) throw v; return v; };
  const w = watch({ read, enabled, onChange: (v) => seen.push(v), onError: (e) => errors.push(e.message), timers: tm });
  return { w, seen, errors, tm };
};

test('watch polls every 300 ms and reports changes only', () => {
  const { w, seen, tm } = make([false, true, true, true, false, false, true]);
  assert.deepEqual(tm.ids, [300]);
  for (let k = 0; k < 7; k++) w.tick();
  assert.deepEqual(seen, [true, false, true]);
});

test('watch: disabled reads as not fullscreen (shows it back) and never reads', () => {
  let on = true, reads = 0;
  const seen = [];
  const w = watch({ read: () => { reads++; return true; }, enabled: () => on, onChange: (v) => seen.push(v), timers: timers() });
  w.tick(); on = false; w.tick(); w.tick(); on = true; w.tick();
  assert.deepEqual(seen, [true, false, true]);
  assert.equal(reads, 2);
});

test('watch: a read that throws stops it for good, shows the island back and marks it unavailable', () => {
  const { w, seen, errors, tm } = make([true, new Error('no koffi'), true]);
  assert.equal(w.available(), true);
  w.tick(); w.tick(); w.tick();
  assert.deepEqual(seen, [true, false]);
  assert.deepEqual(errors, ['no koffi']);
  assert.deepEqual(tm.cleared, [7]);
  assert.equal(w.available(), false);
});

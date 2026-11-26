// The overlay window (overlay spec §2, §3, §8) and the ONE door for the setters that touch the desktop:
// setIgnoreMouseEvents, setFocusable, setSkipTaskbar, setAlwaysOnTop and setMinimizable are called here and nowhere else.
// control() is pure over the window object and the win32 module (unit-tested with fakes); createOverlay() builds the real one.
import * as win32 from './win32.js';
import { reconcile, islandBox, panelRect, windowRect, dock } from './placement.js';

// ---- geometry (overlay spec §2, §4; Task 23a): pure, main only applies the rect ----
// everything for now: `want` = the window (absolute DIP: the island + the BIGGEST panel, spec §2), island and the
// CHOSEN panel relative to it, `r` = reconcile's answer (setPlace writes to r.key). need = the renderer's minW/minH
export function geometry(layout, displays, primaryId, need, scale) {
  const r = reconcile(layout, displays, primaryId), d = r.display;
  const island = islandBox(d, r.place, need, scale);
  const p = panelRect(d, island, r.place.panel), w = windowRect(d, island, panelRect(d, island, { w: 1, h: 1 }).rect);
  const rel = (q) => ({ x: q.x - w.rect.x, y: q.y - w.rect.y, width: q.width, height: q.height });
  return { r, want: w.rect, island: w.island, panel: rel(p.rect), side: p.side, over: p.over, dock: dock(d), full: island.full, scaleFactor: d.scaleFactor };
}

// what setPlace stores: the whole place it was reconciled from, the change over it, and the display's bounds (so the
// by-bounds fallback works). Never the bare partial: found by bounds, r.key has no place of its own yet
export const placeFor = (r, partial) => ({
  ...r.place, ...partial, panel: { ...r.place.panel, ...partial.panel }, bounds: { ...r.display.bounds },
});

// 1 px apart is the same: at 125 % a DIP rect comes back rounded through physical px
const sameRect = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 1);

// setBounds, read back: across monitors with different DPI Windows may resize it (spec §4). Nothing when it is already
// there; at most two re-applies
export function setRect(win, rect) {
  let got = win.getBounds();
  for (let i = 0; i < 3 && !sameRect(got, rect); i++) { win.setBounds(rect); got = win.getBounds(); }
  return got;
}

// a rect moved and cut to fit inside a (the fake displays' window, kept on the real screen)
export function clampInto(r, a) {
  const width = Math.min(r.width, a.width), height = Math.min(r.height, a.height);
  const at = (v, lo, len, n) => Math.max(lo, Math.min(lo + len - n, v));
  return { x: at(r.x, a.x, a.width, width), y: at(r.y, a.y, a.height, height), width, height };
}

// ALDEA_FAKE_DISPLAY (AUTO): "1080x1920@1.25,bottom;1920x1080@1,top" = physical px @ scale factor, taskbar side
// (top, bottom, left, right, none; 48 DIP). Side by side from x 0, in DIP, ids 1..n, the first is the primary.
// Unset -> null; malformed -> throws (a typo must not silently run on the real screen)
export function fakeDisplays(s) {
  if (!s) return null;
  let x = 0;
  return s.split(';').map((part, i) => {
    const m = /^(\d+)x(\d+)@(\d+(?:\.\d+)?),(top|bottom|left|right|none)$/.exec(part.trim());
    if (!m || !(+m[3] > 0)) throw new Error(`ALDEA_FAKE_DISPLAY: bad display "${part}"`);
    const sf = +m[3], width = Math.round(m[1] / sf), height = Math.round(m[2] / sf), bar = m[4], t = bar === 'none' ? 0 : 48;
    const side = bar === 'left' || bar === 'right', d = {
      id: i + 1, scaleFactor: sf, bounds: { x, y: 0, width, height },
      workArea: { x: x + (bar === 'left' ? t : 0), y: bar === 'top' ? t : 0, width: width - (side ? t : 0), height: height - (side ? 0 : t) },
    };
    x += width;
    return d;
  });
}

// AUTO never makes a call that could cover Facu's screen, eat his mouse or take his focus: it logs it and skips it
const unsafe = (name, on) => name === 'alwaysOnTop' || (name === 'ignore' && !on) || (name === 'focusable' && on) || (name === 'skipTaskbar' && !on);

export function control(win, { auto, log, w32 = win32, later = setTimeout }) {
  const set = {
    ignore: (on) => (on ? win.setIgnoreMouseEvents(true, { forward: true }) : win.setIgnoreMouseEvents(false)),
    focusable: (on) => win.setFocusable(on),
    skipTaskbar: (on) => win.setSkipTaskbar(on),
    alwaysOnTop: (on) => win.setAlwaysOnTop(on),
    minimizable: (on) => win.setMinimizable(on),
  };
  // what the window is (or, in AUTO, would be): the constructor's options. alwaysOnTop is the overlay's wish even in
  // AUTO (built with false there), so the log tells the modes apart
  const state = { focusable: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false };
  function apply(name, on) {
    on = !!on;
    if (state[name] === on) return;
    state[name] = on;
    if (name === 'focusable') state.skipTaskbar = !on; // Electron's SetFocusable calls SetSkipTaskbar(!focusable)
    const skip = auto && unsafe(name, on);
    log(`${name} ${on ? 1 : 0}${skip ? ' auto-skip' : ''}`);
    if (!skip) set[name](on);
  }

  let mode = 'overlay', saved = 0, gen = 0, again = 0; // gen: a takeFocus cancels a pending release; again: see releaseFocus
  apply('ignore', true); // click-through from the first frame

  // re-installs the WH_MOUSE_LL hook `forward` needs: Windows drops it silently when the main thread stalls
  function rearm(why) {
    if (mode !== 'overlay') return;
    log(`rearm ${why}`);
    state.ignore = true;
    win.setIgnoreMouseEvents(true);
    win.setIgnoreMouseEvents(true, { forward: true });
    resync();
  }

  // main is ignoring again: the renderer drops its cached hit and re-decides at the last pointer position
  const resync = () => win.webContents?.send('rearm');

  // the renderer says whether the pointer is over something of ours
  const hit = (on) => { if (mode === 'overlay') apply('ignore', !on); };

  function focus() { if (auto) log('focus auto-skip'); else win.focus(); }

  function takeFocus() {
    gen++; again = 0;
    if (mode !== 'overlay') return focus();
    const fg = w32.foreground();
    if (fg && fg.pid !== process.pid) saved = fg.hwnd; // Windows won't hand the foreground back by itself
    apply('focusable', true);
    apply('skipTaskbar', true); // SetFocusable(true) just brought the taskbar button back
    focus();
  }

  function releaseFocus({ restore }) {
    if (mode !== 'overlay') return;
    const back = restore && !auto ? saved : 0;
    saved = 0;
    // before giving up focusability: only the foreground process may hand the foreground over
    if (back) { log(`restore ${w32.setForeground(back) ? 'ok' : 'refused'}`); again = back; }
    // Electron's SetFocusable(false) deactivates the window by activating the NEXT one in z-order (the taskbar, for a
    // topmost window) whenever our process may still set the foreground: right after our own SetForegroundWindow, and
    // inside the blur (WM_ACTIVATE) it causes. Gate G8 saw F9 hand the foreground to Shell_TrayWnd. So focusability goes
    // on a timer (a takeFocus before it cancels it), and the saved window is put back once more if the taskbar took it
    const g = ++gen;
    later(() => {
      if (g !== gen) return;
      apply('focusable', false);
      const b = again; again = 0; // kept past the blur's own release, which comes before this timer
      if (b && w32.foreground()?.hwnd !== b) log(`restore again ${w32.setForeground(b) ? 'ok' : 'refused'}`);
    }, back ? 100 : 0);
  }



  // window mode (full-screen island) is a normal app; overlay mode floats, passes clicks through and stays out of the taskbar
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    log(`mode ${m}`);
    if (m === 'window') {
      apply('alwaysOnTop', false); apply('ignore', false); apply('focusable', true); apply('skipTaskbar', false); apply('minimizable', true);
    } else {
      saved = 0;
      apply('minimizable', false); apply('focusable', false); apply('skipTaskbar', true); apply('ignore', true); apply('alwaysOnTop', true);
      resync();
    }
  }

  return { hit, rearm, takeFocus, releaseFocus, setMode, mode: () => mode };
}

export async function createOverlay({ preload, bounds, auto, log }) {
  const { BrowserWindow } = await import('electron'); // lazy: control() stays importable from node:test
  const win = new BrowserWindow({
    ...bounds, title: 'Aldea', show: false,
    transparent: true, frame: false, backgroundColor: '#00000000', hasShadow: false,
    alwaysOnTop: !auto, skipTaskbar: true, focusable: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    // backgroundThrottling off is mandatory: hidden xterms must keep parsing and acking, or flow control stalls claude
    webPreferences: { preload, sandbox: true, backgroundThrottling: false },
  });
  const ov = control(win, { auto, log });
  win.once('ready-to-show', () => win.showInactive());
  win.on('blur', () => ov.releaseFocus({ restore: false }));
  // a hung, dead or reloading renderer can't say "pass through": back to ignoring
  win.on('unresponsive', () => ov.rearm('unresponsive'));
  win.webContents.on('render-process-gone', () => ov.rearm('render-process-gone'));
  win.webContents.on('did-start-loading', () => ov.rearm('did-start-loading'));
  return { win, ...ov };
}

// ALDEA_GATE=1 only: Task 20b's triggers (removed in Task 23b). They fire only while the window has the keyboard.
// F6 mode overlay <-> window, F7 setShape to the two blocks / back to the full rect, F8 hide 2 s then showInactive,
// F9 release the focus back to the app that had it (panelFocus(false)).
export function gateKeys(ov, log) {
  const { win } = ov;
  let shaped = false;
  const blocks = () => win.webContents.executeJavaScript(`(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect(), a = r('#titlebar'), b = r('#terms'), v = r('#village');
    return [{ x: 0, y: a.top, width: innerWidth, height: b.bottom - a.top }, { x: 0, y: v.top, width: innerWidth, height: v.height }]
      .map((o) => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, Math.round(n)])));
  })()`);
  win.webContents.on('before-input-event', async (e, i) => {
    if (i.type !== 'keyDown' || !['F6', 'F7', 'F8', 'F9'].includes(i.key)) return;
    e.preventDefault();
    log(`gate ${i.key}`);
    if (i.key === 'F6') ov.setMode(ov.mode() === 'overlay' ? 'window' : 'overlay');
    if (i.key === 'F7') {
      shaped = !shaped;
      const [width, height] = win.getContentSize();
      const rects = shaped ? await blocks() : [{ x: 0, y: 0, width, height }];
      log(`gate shape ${JSON.stringify(rects)}`);
      win.setShape(rects);
    }
    if (i.key === 'F8') { win.hide(); setTimeout(() => { if (!win.isDestroyed()) win.showInactive(); }, 2000); }
    if (i.key === 'F9') ov.releaseFocus({ restore: true });
  });
}

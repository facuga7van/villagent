// The overlay window (overlay spec §2, §3, §8) and the ONE door for the setters that touch the desktop:
// setIgnoreMouseEvents, setFocusable, setSkipTaskbar, setAlwaysOnTop and setMinimizable are called here and nowhere else.
// control() is pure over the window object and the win32 module (unit-tested with fakes); createOverlay() builds the real one.
import * as win32 from './win32.js';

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

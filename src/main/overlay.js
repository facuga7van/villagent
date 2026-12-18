// The island's window (overlay spec §2, §3, §8) and the ONE door for the setters that touch the desktop:
// setIgnoreMouseEvents, setFocusable, setSkipTaskbar, setAlwaysOnTop and setMinimizable are called here and nowhere else.
// The terminal has its own normal window (spec 2026-12-07-terminal-window): its page opens this one with window.open
// (islandOptions) and main adopts it (adoptIsland). control() is pure over the window object and the win32 module
// (unit-tested with fakes).
import * as win32 from './win32.js';
import { reconcile, islandBox, dock, placeOnDrop, SIZES } from './placement.js';
import { bezier, EASE } from '../shared/motion.js';

// ---- geometry (overlay spec §2, §4; Task 23a): pure, main only applies the rect ----
// the renderer's need until it reports one (logical px): about the cut island of a 9-house town (village.js ladder)
export const NEED0 = { minW: 384, minH: 416 };

// everything for now: `want` = the island's window (absolute DIP: the island and its tooltips' margin), island relative
// to it, vertical = the work area's orientation (closeOnBlur 'auto' reads it), `r` = reconcile's answer (setPlace writes
// to r.key). need = the renderer's minW/minH.
// The size frame (Task 27b): area = the work area and presets = each preset's island size now (need included), both for
// its guide; framing = a frame is on screen: the window is the whole work area (a guide may go anywhere in it)
// nudge (Task 68): where a box that grew for the town sits off its place's own spot ({ x, y } DIP, for the place it was
// made for: nudgeFor), so it grew toward the side the town grows; clamped into the work area (a dock or the screen's
// edge pins a side: then it grows the other way)
// window = window mode: a full island, or any size with ui.windowMode (Task 33a, the transparency fallback). opaque =
// ui.windowMode: not one transparent pixel and no click-through. A full island alone is transparent around the island and
// passes clicks through there like the overlay (stream u, the owner's decision)
// stage (the smoothness spec §3.3, P2): the window is the island monitor's work area and the clip (shape) is the content,
// so a change inside the monitor moves nothing but CSS; never in window mode (an opaque work area would cover it all)
export function geometry(layout, displays, primaryId, need, scale, framing = false, nudge = null, windowMode = false, stage = false) {
  const r = reconcile(layout, displays, primaryId), d = r.display, a = d.workArea;
  // the size frame shows the room it sizes (stream w: outside it the box is the town, placement's townBox)
  let island = islandBox(d, r.place, need, scale, framing);
  if (nudge && !island.full && nudge.place === placeKey(r)) {
    const c = (v, lo, n) => Math.round(Math.max(lo, Math.min(lo + n, v)));
    island = { ...island, x: c(island.x + nudge.x, a.x, a.width - island.width), y: c(island.y + nudge.y, a.y, a.height - island.height) };
  }
  const staged = stage && !island.full && !windowMode;
  const want = framing || island.full ? { x: a.x, y: a.y, width: a.width, height: a.height } : staged ? stageRect(d) : windowMode ? { x: island.x, y: island.y, width: island.width, height: island.height } : grown(island, a);
  const rel = (q) => ({ x: q.x - want.x, y: q.y - want.y, width: q.width, height: q.height });
  const presets = Object.fromEntries(SIZES.map((preset) => {
    const b = islandBox(d, { ...r.place, preset }, need, scale, true);
    return [preset, { width: b.width, height: b.height }];
  }));
  return { r, want, island: rel(island), dock: dock(d),
    full: island.full, scaleFactor: d.scaleFactor, vertical: a.height > a.width, area: rel(a), presets, docked: !!r.place.docked, framing,
    window: !!island.full || windowMode, opaque: !!windowMode, stage: staged, sized: need.fullW > 0 }; // sized: the box knows the town (townBox)
}
// the tight window (no stage): the island and its tooltips' margin (TIP, TIPX), inside the work area
function grown(i, a) {
  const x = Math.max(a.x, i.x - TIPX), y = Math.max(a.y, i.y - TIP);
  return { x, y, width: Math.min(a.x + a.width, i.x + i.width + TIPX) - x, height: Math.min(a.y + a.height, i.y + i.height + TIP) - y };
}
// the stage's rect: the work area; with an auto-hidden taskbar (work area = the monitor) 1 DIP short on the edge away from
// the dock, so Windows never reads a focused stage as a fullscreen app (toasts held, the taskbar not showing)
export function stageRect(d) {
  const a = d.workArea, b = d.bounds, whole = a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  if (!whole) return { x: a.x, y: a.y, width: a.width, height: a.height };
  return dock(d) === 'top' ? { x: a.x, y: a.y, width: a.width, height: a.height - 1 } : { x: a.x, y: a.y + 1, width: a.width, height: a.height - 1 };
}

// the place a nudge belongs to: another display, a drag, a preset or a move ends it
export const placeKey = (r) => JSON.stringify([r.key, r.place]);
// the nudge that makes a box grow toward `lean` ({ x, y }: -1 left/up, 1 right/down, 0 as it was): the old box (absolute
// DIP) keeps its far edge, the default box (no nudge, the new size) is where the place puts it; was = the nudge before
export function nudgeFor(before, def, lean, was = { x: 0, y: 0 }) {
  const axis = (k, size, l, w) => (l > 0 ? before[k] - def[k] : l < 0 ? before[k] + before[size] - def[size] - def[k] : w);
  return { x: axis('x', 'width', lean.x, was.x), y: axis('y', 'height', lean.y, was.y) };
}

// the island in the z-order, ui.islandZ (Facu, 2026-12-18: "como cualquier ventana de Windows"): 'normal' (the default) =
// a window among the others: whatever you use goes over it, a press on it or a summon raises it; 'top' = on top of every
// window, but under the terminal's own while that one has the keyboard and meets the island; 'bottom' = a desktop
// widget, under every window. -> { top, bottom, under: under the terminal now }
export const Z = ['normal', 'top', 'bottom'];
export const zOf = (ui) => (Z.includes(ui?.islandZ) ? ui.islandZ : 'normal');
export function islandTop({ z = 'normal', termFocused = false, overlap = false } = {}) {
  if (z === 'bottom') return { top: false, bottom: true, under: false };
  if (z === 'top' && !(termFocused && overlap)) return { top: true, bottom: false, under: false };
  return { top: false, bottom: false, under: z === 'top' };
}
export const meets = (a, b) => !!a && !!b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// what the renderer gets (the 'geometry' event and the snapshot): everything but main's own want and r
export const forRenderer = ({ r, want, ...g }) => g;

// what setPlace stores: the whole place it was reconciled from, the change over it, and the display's bounds (so the
// by-bounds fallback works). Never the bare partial: found by bounds, r.key has no place of its own yet
export const placeFor = (r, partial) => ({ ...r.place, ...partial, bounds: { ...r.display.bounds } });

// a drag of the island (Task 25), at an absolute island rect: the display under it, THAT display's own place (or the
// default: each monitor keeps its own size) moved there, exactly (no magnet, F2). edge = the dock edge it sits on, or
// null. Used on drop for setPlace(key, place)
export function dropPlace(layout, displays, primaryId, island) {
  const p = placeOnDrop(island, displays);
  const r = reconcile({ ...layout, display: p.key }, displays, primaryId);
  return { key: p.key, edge: p.docked ? dock(r.display) : null, place: placeFor(r, { docked: p.docked, x: p.x, y: p.y }) };
}

// the margin past the island's edge where the hover tooltip (above the heads on a bottom dock, under the feet on a top
// one) draws. ponytail: a fixed 48 DIP (a tooltip is ~26 tall + its 4 px gap, over a head
// near the edge); measure the renderer's tooltip if a villager ever walks closer to the edge. Vertical only: a tooltip
// that sticks out sideways past the island is cut (as before Task 26a)
export const TIP = 48;
// and sideways (stream w: the box is the town itself now, so a villager at its edge has its tooltip half past it).
// ponytail: a fixed 160 DIP, about half the longest tooltip (group · label · state · Ctrl+n); measure it if one grows
export const TIPX = 160;

// the clip (gate G13), relative to the window: the island grown by TIP on the tooltip's side and TIPX sideways (clamped
// to the window). Full: the whole window (its click-through is per pixel)
export function shapeOf(g) {
  const { island: i } = g;
  // framing: the guide goes anywhere; window mode (full, or ui.windowMode at any size): no clip (a full island passes
  // clicks through per pixel, as the overlay does inside its clip: setMode's `through`)
  if (g.full || g.window || g.framing) return [{ x: 0, y: 0, width: g.want.width, height: g.want.height }];
  const top = g.dock === 'top' ? i.y : Math.max(0, i.y - TIP);
  const end = g.dock === 'top' ? Math.min(g.want.height, i.y + i.height + TIP) : i.y + i.height;
  const left = Math.max(0, i.x - TIPX), right = Math.min(g.want.width, i.x + i.width + TIPX);
  return [{ x: left, y: top, width: right - left, height: end - top }];
}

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

// AUTO never makes a call that could cover the author's screen, eat his mouse or take his focus: it logs it and skips it.
// setFocusable both ways: false ends in Electron's HWNDMessageHandler::Deactivate(), SetForegroundWindow on the next visible
// window in z-order (Task 30: it made another non-focusable window the foreground on the notebook, the geo never-foreground
// flake). The AUTO window is born unfocusable and never made focusable, so false is only that side effect
const unsafe = (name, on) => name === 'alwaysOnTop' || name === 'focusable' || (name === 'ignore' && !on) || (name === 'skipTaskbar' && !on);

// ramp() -> true when a user's hide or show may fade (the smoothness spec §5.9: not reduced motion)
// send(ch, payload): the renderer's channel. The island is a window.open child of the terminal's page: its own
// webContents has no listeners, the page's JS lives in the terminal's (the default is the window's own, for the tests)
export function control(win, { auto, log, w32 = win32, later = setTimeout, ramp = () => false, send = (ch, p) => win.webContents?.send(ch, p) }) {
  // AUTO never forwards the REAL mouse to the renderer: the driver's input is sendInputEvent, and the person using the
  // PC would steer its captured drags and hover waits (seen: the size frame's guide following the author's cursor)
  const fwd = { forward: !auto };
  const dead = () => !!win.isDestroyed?.(); // timers outlive the window at quit: no setter may touch a destroyed one
  const set = {
    ignore: (on) => (on ? win.setIgnoreMouseEvents(true, fwd) : win.setIgnoreMouseEvents(false)),
    focusable: (on) => win.setFocusable(on),
    skipTaskbar: (on) => win.setSkipTaskbar(on),
    alwaysOnTop: (on) => win.setAlwaysOnTop(on),
    minimizable: (on) => win.setMinimizable(on),
  };
  // what the window is (or, in AUTO, would be): the constructor's options. alwaysOnTop is the overlay's wish even in
  // AUTO (built with false there), so the log tells the modes apart
  const state = { focusable: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false };
  // force: made again even when the state says it is already so (always-on-top after a show or a resume)
  function apply(name, on, force = false) {
    if (dead()) return;
    on = !!on;
    if (state[name] === on && !force) return;
    state[name] = on;
    if (name === 'focusable') state.skipTaskbar = !on; // Electron's SetFocusable calls SetSkipTaskbar(!focusable)
    const skip = auto && unsafe(name, on);
    log(`${name} ${on ? 1 : 0}${force ? ' again' : ''}${skip ? ' auto-skip' : ''}`);
    if (!skip) set[name](on);
  }

  let mode = 'overlay', saved = 0, gen = 0, again = 0; // gen: a takeFocus cancels a pending release; again: see releaseFocus
  let through = false; // window mode that passes clicks through where nothing is drawn (a full island: setMode)
  let busy = 0; // withFocus calls in progress
  let released = 0; // when a release last made the focused island unfocusable (Windows may then activate the taskbar anchor)
  const hidden = new Set(); // the reasons the island is hidden now (tray, fullscreen): hidden while any is set. Never saved
  apply('ignore', true); // click-through from the first frame

  // re-installs the WH_MOUSE_LL hook `forward` needs: Windows drops it silently when the main thread stalls
  function rearm(why) {
    if ((mode !== 'overlay' && !through) || dead()) return;
    log(`rearm ${why}`);
    state.ignore = true;
    win.setIgnoreMouseEvents(true);
    win.setIgnoreMouseEvents(true, fwd);
    resync();
  }

  // main is ignoring again: the renderer drops its cached hit and re-decides at the last pointer position
  const resync = () => { if (!dead()) send('rearm'); };

  // the renderer says whether the pointer is over something of ours (a hidden island never takes the mouse)
  const hit = (on) => { if ((mode === 'overlay' || through) && !hidden.size) apply('ignore', !on); };

  function focus() { if (auto) log('focus auto-skip'); else win.focus(); }
  // the foreground is still one of our windows: only then may we hand it back (never steal it from a third app or a game)
  const ours = () => w32.foreground()?.pid === process.pid;
  // the foreground is the island's own window: only then is it ours to hand back. Another of our windows (a reply card
  // the person just opened from the panel) keeps it: the panel closing on that blur must not give it to the app before
  const onIsland = () => { const f = w32.foreground(); return f?.pid === process.pid && (!w32.handle || f.hwnd === w32.handle(win)); };

  function takeFocus({ force = false } = {}) {
    gen++; again = 0;
    if (mode !== 'overlay') return focus();
    // hidden for another app's fullscreen (a game): never take its foreground; the island isn't on screen to type into
    if (hidden.has('fullscreen')) return log('focus skip fullscreen');
    const fg = w32.foreground();
    if (fg && fg.pid !== process.pid) saved = fg.hwnd; // Windows won't hand the foreground back by itself
    apply('focusable', true);
    apply('skipTaskbar', true); // SetFocusable(true) just brought the taskbar button back
    focus();
    // force: only right after a person's own input (a press in the panel or on a villager, the size frame's menu entry,
    // a menu or a question through withFocus, the hotkey, the tray or a toast within 500 ms: main.js fresh()). When the
    // foreground lock refused the plain focus (notebook, real input: the island's menu over Explorer could not be clicked
    // or dismissed), force it once. A delayed or programmatic open (a restart, a reopen, second-instance) never forces
    if (force && !auto && !ours() && w32.forceForeground) {
      const r = w32.forceForeground(w32.handle(win));
      if (r !== null) log(`focus forced ${r ? 'ok' : 'refused'}`);
    }
  }

  function releaseFocus({ restore }) {
    if (mode !== 'overlay' || (busy && !restore)) return; // busy: a dialog's own blur, withFocus releases at its end
    const back = restore && !auto && onIsland() ? saved : 0;
    saved = 0;
    // before giving up focusability: only the foreground process may hand the foreground over
    if (back) { log(`restore ${w32.setForeground(back) ? 'ok' : 'refused'}`); again = back; }
    // another of our windows in front (the card the panel just opened): the deactivation below may hand the foreground to
    // the next window in z-order, so that card is put back after it, the same way as the saved one
    else if (!auto && ours() && !onIsland()) again = w32.foreground().hwnd;
    // Electron's SetFocusable(false) deactivates the window by activating the NEXT one in z-order (the taskbar, for a
    // topmost window) whenever our process may still set the foreground: right after our own SetForegroundWindow, and
    // inside the blur (WM_ACTIVATE) it causes. Gate G8 saw F9 hand the foreground to Shell_TrayWnd. So focusability goes
    // on a timer (a takeFocus before it cancels it), and the saved window is put back once more if the taskbar took it
    const g = ++gen;
    later(() => {
      if (g !== gen || dead()) return;
      const before = w32.foreground()?.hwnd;
      if (onIsland()) released = Date.now(); // only a deactivation that may hand the foreground on
      apply('focusable', false);
      const b = again; again = 0; // kept past the blur's own release, which comes before this timer
      // only what this very call's deactivation moved (synchronous: no click lands inside it), wherever it went (the
      // taskbar, or the app below a card in z-order): never an app the person clicked meanwhile, nor a card opened since
      const f = w32.foreground();
      if (b && f && f.hwnd !== before && f.hwnd !== b) log(`restore again ${w32.setForeground(b) ? 'ok' : 'refused'}`);
    }, back ? 100 : 0);
  }

  // ---- visibility (overlay spec §10, §11) ----
  // G12 (gate doc, re-test of Task 23b): after ANY hide() + showInactive() Windows sends WM_MOUSEACTIVATE on every click,
  // and Chromium answers MA_NOACTIVATEANDEAT for a window that can't activate: the left button-down is eaten. So overlay
  // mode never hides the window: it goes invisible (opacity 0) and click-through. Window mode is a normal, activatable
  // window: it minimizes (its own minimize/restore events send hidden/shown).
  // on top is the island's own wish, apart from its mode (Facu, 2026-12-07: "La aldea siempre arriba" in every size, and
  // under the terminal's window while that one has the keyboard over it): main sets it (setTop), a show re-asserts it
  let wantTop = true, wantBottom = false;
  const onTop = () => { if (wantTop) apply('alwaysOnTop', true, true); };
  // bottom: not on top and under every window (a desktop widget); else just not on top (a window among the others)
  function setTop(on, { bottom = false } = {}) {
    wantTop = !!on; wantBottom = !wantTop && bottom;
    apply('alwaysOnTop', wantTop);
    if (wantBottom && !auto && w32.toBottom && w32.handle) w32.toBottom(w32.handle(win));
  }
  // a window among the others comes to the front: the island can't be activated (a click never raises it), and
  // HWND_NOTOPMOST puts a window above every non-topmost one, so on top and back is the raise without the focus
  function raise() {
    if (wantTop || wantBottom) return;
    apply('alwaysOnTop', true, true);
    apply('alwaysOnTop', false, true);
  }
  // the window's opacity (a DWM attribute: no repaint, no stale frame), logged. fadeTo: ~15 ms steps on a curve (timer
  // jitter is invisible on opacity at this length), the first one now; a newer fade or a jump cancels it
  let op = 1, fadeGen = 0;
  const opacity = (v) => { op = v; win.setOpacity(v); log(`opacity ${Math.round(v * 100) / 100}`); };
  const jump = (v) => { fadeGen++; opacity(v); };
  function fadeTo(to, dur, done) {
    const g = ++fadeGen, from = op, n = Math.max(1, Math.round(dur / 15)), curve = bezier(EASE.out);
    let i = 0;
    const step = () => {
      if (g !== fadeGen || dead()) return;
      opacity(from + (to - from) * curve(++i / n));
      if (i < n) later(step, 15); else done?.();
    };
    step();
  }
  // the stage's re-rect veil (spec §3.2(b)): invisible while the renderer lays the new rect out; never shows a hidden island
  let veiled = false;
  function veil(on, { fade = false } = {}) {
    if (veiled === !!on) return;
    veiled = !!on;
    if (on) jump(0); else if (!hidden.size) { if (fade) fadeTo(1, 140); else jump(1); }
  }
  // a menu move's fade out (the window then re-stages behind the veil); hidden: nothing to fade, done at once
  const fadeOut = (ms, done) => { if (hidden.size) done(); else fadeTo(0, ms, done); };
  // a fade only for a person's hide or show in overlay mode; another app going fullscreen stays instant (never linger
  // over a game, spec §12)
  const fades = (reason) => reason !== 'fullscreen' && ramp();

  function hideOverlay(reason) {
    if (hidden.has(reason)) return;
    hidden.add(reason);
    log(`hide ${reason}`);
    if (hidden.size > 1) return;
    if (state.focusable) releaseFocus({ restore: true }); // the keyboard never stays in an invisible window
    apply('ignore', true); // the mouse and the keyboard go first, then it fades (100 ms)
    const gone = () => send('hidden');
    if (fades(reason)) fadeTo(0, 100, gone); else { jump(0); gone(); }
  }

  function showOverlay(reason) {
    if (!hidden.delete(reason)) return;
    log(`show ${reason}`);
    if (hidden.size) return;
    const fade = fades(reason);
    if (!fade) jump(1);
    if (mode === 'window' && !through) apply('ignore', false); // ui.windowMode: all of it is ours again
    if (wantTop) onTop(); else raise(); // shown is a person's doing (the tray, a summon): to the front
    rearm('shown');
    send('shown'); // the renderer draws while it fades in (120 ms)
    if (fade) fadeTo(1, 120);
  }

  // menus and dialogs (spec §8, gate G11): they need the focus first (or a click outside doesn't close a menu) and give
  // it back after, unless the panel had it. rearm: a dialog's modal loop may have stalled the mouse hook
  async function withFocus(fn) {
    const had = !!win.isFocused?.();
    takeFocus({ force: true });
    const back = saved;
    busy++;
    try { return await fn(); } finally {
      busy--;
      rearm('withFocus');
      // the last one out decides: someone else took the foreground meanwhile (the blur we swallowed) -> just let go;
      // still ours and we took it -> hand it back
      if (busy === 0) {
        if (!ours()) releaseFocus({ restore: false });
        else if (!had) { saved = back; releaseFocus({ restore: true }); }
      }
    }
  }

  // window mode (a full-screen island, or ui.windowMode) is not on top: apps cover it; overlay mode floats over them.
  // Neither is ever focusable or in the taskbar (the terminal's own window is the app: spec 2026-12-07-terminal-window).
  // through (window mode only): clicks pass through where nothing is drawn, the overlay's own per-pixel rule (a full
  // island, transparent around it: stream u). Without it (ui.windowMode, the opaque fallback) all is ours
  function setMode(m, opts = {}) {
    const thru = m === 'window' && !!opts.through;
    if (m === mode && thru === through) return;
    const was = mode;
    mode = m; through = thru;
    if (m === was) { // window mode, click-through on or off (ui.windowMode toggled on a full island)
      log(`mode ${m}${thru ? ' through' : ''}`);
      apply('ignore', thru);
      if (thru) resync();
      return;
    }
    log(`mode ${m}${thru ? ' through' : ''}`);
    // an invisible island never takes the mouse: while hidden it keeps ignoring, showOverlay gives the mode its own
    if (m === 'window') { apply('ignore', thru || hidden.size > 0); if (thru) resync(); } // the renderer decides at the pointer again
    else { apply('ignore', true); resync(); }
    // window mode is never hidden for a fullscreen app (spec §10): the game covers it. That reason goes
    if (m === 'window' && hidden.delete('fullscreen') && !hidden.size) {
      log('show fullscreen');
      jump(1);
      if (!thru) apply('ignore', false);
      send('shown');
    }
  }

  // the island drag (Task 25): the position only, never the size. A setBounds per tick fights Windows' own resize when
  // the window crosses to a monitor with another DPI (plan review 20): the full rect goes once, on drop. AUTO only logs it
  function move(x, y) {
    x = Math.round(x); y = Math.round(y);
    log(`move ${x},${y}${auto ? ' auto-skip' : ''}`);
    if (!auto) win.setPosition(x, y);
  }

  // the window clipped to its rects (gate G13: input and drawing outside them reach the desktop). Made only when they
  // change: SetWindowRgn flickers when changed often (the reference game). Whole DIP: Electron's Rectangle rejects fractions
  // scale: the display's scale factor (Windows keeps the region in physical px: a scale change must make it again).
  // [] = no clip at all (Chromium's SetShape: an empty list is SetRegion(nullptr), the plain rectangle)
  let shaped = '';
  function shape(rects, scale = 1) {
    const rs = rects.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }));
    const s = rs.map((r) => `${r.x},${r.y},${r.width}x${r.height}`).join(' ');
    if (`${s}@${scale}` === shaped) return;
    shaped = `${s}@${scale}`;
    log(`shape ${s || 'none'}`);
    win.setShape(rs);
  }

  return { hit, rearm, takeFocus, move, shape, veil, fadeOut, releaseFocus, setMode, mode: () => mode, ignoring: () => !!state.ignore,
    // the taskbar anchor's summon: the app in front before it (main's fullscreen probe) is the one a release hands back to
    remember: (hwnd) => { if (hwnd) saved = hwnd; }, releasedAgo: () => Date.now() - released, hideOverlay, showOverlay, isHidden: () => hidden.size > 0,
    hiddenFor: (reason) => hidden.has(reason), withFocus, onTop, setTop, raise, top: () => wantTop };
}

// the island's window, as main's setWindowOpenHandler hands it to the page's window.open: transparent, unfocusable, out of
// the taskbar. backgroundThrottling off as the page's own (one renderer: the town keeps drawing, the terminals parsing)
export const islandOptions = (bounds, auto) => ({
  ...bounds, title: 'Villagent', show: false,
  transparent: true, frame: false, backgroundColor: '#00000000', hasShadow: false,
  alwaysOnTop: !auto, skipTaskbar: true, focusable: false,
  resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
  webPreferences: { sandbox: true, backgroundThrottling: false },
});

// main's hold on the island the page just opened (did-create-window): the setters' door, shown without activation (the
// first paint, or 1 s: an about:blank page may never say ready), nothing navigates it nor opens from it (links are the
// terminal's). send = the terminal page's channel
export function adoptIsland(win, { auto, log, ramp, send, later = setTimeout }) {
  const ov = control(win, { auto, log, ramp, send });
  let shown = false;
  const show = () => { if (!shown && !win.isDestroyed()) { shown = true; win.showInactive(); } };
  win.once('ready-to-show', show);
  later(show, 1000);
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('blur', () => ov.releaseFocus({ restore: false }));
  // a hung, dead or reloading renderer can't say "pass through": back to ignoring
  win.on('unresponsive', () => ov.rearm('unresponsive'));
  win.webContents.on('render-process-gone', () => ov.rearm('render-process-gone'));
  win.webContents.on('did-start-loading', () => ov.rearm('did-start-loading'));
  return { win, ...ov };
}

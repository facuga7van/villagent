// The reply card (a user's need: read what Claude said while working in a browser, one monitor, no alt-tab): one small
// window per terminal with the last thing Claude said (main reads it from the transcript, shared/reply.js). A normal
// frameless window with the system's resize borders (thickFrame): Windows resizes it natively, the page only reflows.
// Always on top while pinned, out of the taskbar, never focused by an update (showInactive), only by an explicit open.
// AUTO never makes it topmost nor focuses it (it logs both, as overlay.js does). Placement helpers are pure (node:test).

export const MIN = { width: 220, height: 140 };
export const FONT = { min: 10, max: 40, def: 16 };
export const BG = '#181425'; // theme.css --bg: the color Windows paints a freshly exposed edge with before the page does
export const fontOf = (v) => (Number.isFinite(v) ? Math.min(FONT.max, Math.max(FONT.min, Math.round(v))) : FONT.def);
export const rectOk = (r) => !!r && typeof r === 'object' && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

// r inside the work area wa, its size at least MIN and at most wa's (whole DIPs)
export function clampTo(r, wa) {
  const width = Math.min(Math.max(Math.round(r.width), MIN.width), wa.width), height = Math.min(Math.max(Math.round(r.height), MIN.height), wa.height);
  return { x: Math.min(Math.max(Math.round(r.x), wa.x), wa.x + wa.width - width), y: Math.min(Math.max(Math.round(r.y), wa.y), wa.y + wa.height - height), width, height };
}

// where a card opens: its terminal's saved rect, else the last rect any card had, else the primary's right side, on the
// display it overlaps most (a monitor that's gone: the primary), inside that work area. An open card already on that very
// spot pushes it 24 px down and right (two cards never hide each other exactly). displays: Electron's { id, bounds, workArea }
export function placeCard({ saved, last, displays, primary, taken = [] }) {
  const p = displays.find((d) => d.id === primary) ?? displays[0], want = rectOk(saved) ? saved : rectOk(last) ? last : null;
  let d = p, r;
  if (want) {
    d = displays.reduce((b, x) => (overlap(want, x.bounds) > overlap(want, b.bounds) ? x : b), p);
    if (!overlap(want, d.bounds)) d = p;
    r = clampTo(want, d.workArea);
  } else {
    const wa = p.workArea, width = 380, height = Math.min(560, wa.height - 48);
    r = clampTo({ x: wa.x + wa.width - width - 24, y: wa.y + Math.round((wa.height - height) / 2), width, height }, wa);
  }
  for (let k = 0; k < 8 && taken.some((t) => t.x === r.x && t.y === r.y); k++) r = clampTo({ ...r, x: r.x + 24, y: r.y + 24 }, d.workArea);
  return r;
}

// the windows. BrowserWindow injected (main has Electron; node:test never builds one): open() is synchronous, so two quick
// opens can't make two windows. on = { bounds(id, rect), closed(id) }; w32 = win32.js (square corners on Windows 11)
// pinned = the pin (all cards); covered = a card whose monitor has another app fullscreen: it drops its topmost until that
// ends (a pinned card never floats over a game or a video), and nothing ever shows or focuses it for that
// fullscreen(w) = another app is fullscreen on w's monitor (main: fullscreen.js on the card's own probe)
export function createCards({ BrowserWindow, preload, page, auto, log, w32, on, fullscreen = () => false }) {
  const wins = new Map(), covered = new Set(); // terminal id -> BrowserWindow; ids whose monitor has a fullscreen app
  let pinned = true;
  const live = (id) => { const w = wins.get(id); return w && !w.isDestroyed() ? w : null; };
  // focus = an explicit open (a click, the menu, the shortcut): shown and focused; else shown without taking the focus
  // An explicit open is a person's press, pick or key: when Windows' foreground lock refuses the plain focus (the villager
  // menu's pick lands after the menu handed the foreground back; real input on the notebook), it is forced once. Only while
  // the foreground is still what it was at that press (pressFg) or one of ours: an app clicked while the card loads keeps
  // it. Never over a fullscreen app (a game). Else the plain show and focus, which the lock may refuse
  const forceOk = (w, pressFg) => {
    const f = w32?.foreground?.();
    return !!f && (f.pid === process.pid || f.hwnd === pressFg) && !fullscreen(w);
  };
  const reveal = (id, w, focus, pressFg) => {
    if (!focus || auto) { if (focus) log(`card-focus ${id} auto-skip`); if (!w.isVisible()) w.showInactive(); return; }
    w.show(); w.focus();
    if (!w32?.forceForeground) return;
    try {
      if (!forceOk(w, pressFg)) return log(`card-focus ${id} not forced`);
      if (w32.forceForeground(w32.handle(w)) === false) log(`card-focus ${id} refused`);
    } catch {}
  };
  const top = (id, w) => { const up = pinned && !covered.has(id); log(`card-top ${id} ${up ? 1 : 0}${auto ? ' auto-skip' : ''}`); if (!auto) w.setAlwaysOnTop(up); };
  const each = (fn) => { for (const id of [...wins.keys()]) { const w = live(id); if (w) fn(id, w); } };

  function open(id, rect, { pinned: pin = pinned, focus = true, title = 'Villagent' }) {
    pinned = pin;
    const pressFg = w32?.foreground?.()?.hwnd ?? null; // the foreground at the press: reveal's gate for the forced focus
    const had = live(id);
    if (had) { reveal(id, had, focus, pressFg); return had; }
    const w = new BrowserWindow({
      ...rect, minWidth: MIN.width, minHeight: MIN.height, show: false, title,
      frame: false, thickFrame: true, resizable: true, maximizable: false, minimizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: pinned && !auto, backgroundColor: BG,
      webPreferences: { preload, sandbox: true, spellcheck: false },
    });
    w.setBounds(rect); // a frameless window with a resize frame comes out a few px bigger than asked at 150 %: never grows per reopen
    wins.set(id, w);
    covered.delete(id);
    if (auto && pinned) log(`card-top ${id} 1 auto-skip`);
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.on('console-message', (e) => { if (e.level === 'error') log(`card-renderer ${id} ${e.message}`); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    try { w32?.squareCorners?.(w32.handle(w)); } catch {}
    const save = () => { if (!w.isDestroyed()) on.bounds(id, w.getBounds()); };
    w.on('moved', save);
    w.on('resized', save);
    w.on('close', save);
    w.on('closed', () => { if (wins.get(id) === w) { wins.delete(id); covered.delete(id); } on.closed(id); });
    w.once('ready-to-show', () => reveal(id, w, focus, pressFg));
    w.loadFile(page);
    return w;
  }

  return {
    open,
    has: (id) => !!live(id),
    win: live,
    ids: () => [...wins.keys()].filter(live),
    rects: () => [...wins.keys()].map(live).filter(Boolean).map((w) => w.getBounds()),
    idOf: (wc) => { for (const [id, w] of wins) if (!w.isDestroyed() && w.webContents.id === wc?.id) return id; return null; },
    close: (id) => live(id)?.close(),
    send: (id, p) => live(id)?.webContents.send('card:update', p),
    broadcast: (p) => each((_id, w) => w.webContents.send('card:update', p)),
    setTop: (pin) => { pinned = pin; each(top); },
    // a fullscreen app on this card's monitor came or went (main's watcher, every 300 ms): only a change acts
    cover: (id, on2) => { const w = live(id); if (!w || covered.has(id) === !!on2) return; if (on2) covered.add(id); else covered.delete(id); log(`card-cover ${id} ${on2 ? 1 : 0}`); top(id, w); },
    // back from sleep: Windows may have dropped the topmost bit (as the island's, overlay.onTop)
    reassert: () => each(top),
    // the displays changed: each card inside a work area again (fit(rect) -> the rect it should have), never shown
    refit: (fit) => each((id, w) => { const b = w.getBounds(), r = fit(b); if (['x', 'y', 'width', 'height'].some((k) => r[k] !== b[k])) { log(`card-refit ${id} ${r.x},${r.y},${r.width}x${r.height}`); w.setBounds(r); } }),
  };
}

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

// the windows. on = { bounds(id, rect), closed(id) }; w32 = win32.js (square corners on Windows 11)
export function createCards({ preload, page, auto, log, w32, on }) {
  const wins = new Map(); // terminal id -> BrowserWindow
  const live = (id) => { const w = wins.get(id); return w && !w.isDestroyed() ? w : null; };
  // focus = an explicit open (a click, the menu, the shortcut): shown and focused; else shown without taking the focus
  const reveal = (id, w, focus) => {
    if (!focus || auto) { if (focus) log(`card-focus ${id} auto-skip`); if (!w.isVisible()) w.showInactive(); return; }
    w.show(); w.focus();
  };
  const top = (id, w, pinned) => { log(`card-top ${id} ${pinned ? 1 : 0}${auto ? ' auto-skip' : ''}`); if (!auto) w.setAlwaysOnTop(pinned); };

  async function open(id, rect, { pinned, focus = true, title = 'Villagent' }) {
    const had = live(id);
    if (had) { reveal(id, had, focus); return had; }
    const { BrowserWindow } = await import('electron'); // lazy: the placement helpers stay importable from node:test
    const w = new BrowserWindow({
      ...rect, minWidth: MIN.width, minHeight: MIN.height, show: false, title,
      frame: false, thickFrame: true, resizable: true, maximizable: false, minimizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: pinned && !auto, backgroundColor: BG,
      webPreferences: { preload, sandbox: true, spellcheck: false },
    });
    w.setBounds(rect); // a frameless window with a resize frame comes out a few px bigger than asked at 150 %: never grows per reopen
    wins.set(id, w);
    if (auto && pinned) log(`card-top ${id} 1 auto-skip`);
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.on('console-message', (e) => { if (e.level === 'error') log(`card-renderer ${id} ${e.message}`); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    try { w32?.squareCorners?.(w32.handle(w)); } catch {}
    const save = () => { if (!w.isDestroyed()) on.bounds(id, w.getBounds()); };
    w.on('moved', save);
    w.on('resized', save);
    w.on('close', save);
    w.on('closed', () => { if (wins.get(id) === w) wins.delete(id); on.closed(id); });
    w.once('ready-to-show', () => reveal(id, w, focus));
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
    broadcast: (p) => { for (const id of wins.keys()) live(id)?.webContents.send('card:update', p); },
    setTop: (pinned) => { for (const id of wins.keys()) { const w = live(id); if (w) top(id, w, pinned); } },
  };
}

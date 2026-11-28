// xterm views (ported from the spike renderer): one visible at a time, ONE WebGL context, one shared cols x rows.
import { aldeaKey, fires } from './keys.js';

const termsEl = document.getElementById('terms');
const views = new Map(); // id -> { id, term, fit, el, webgl, lastSel, lastSelTs, pasteGuard }
let api, opts, onAction, intercept; // intercept(id, data) -> true: app.js took a key typed into a terminal without a process (stream l)
let activeId = null, shared = null, fitted = false, dragging = false, sent = '', rt = 0;

export function init(o) {
  ({ api, onAction, intercept } = o);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); // theme.css
  opts = {
    fontFamily: "'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace", fontSize: o.fontSize || 14,
    cursorBlink: false, scrollback: 5000, allowProposedApi: true, theme: { background: bg },
    ...(o.build ? { windowsPty: { backend: 'conpty', buildNumber: o.build } } : {}), // the reference terminal app f9c2cb6
  };
  // always ack, even with no view: unacked bytes pause the PTY (flow control)
  // ponytail: data for an id without a view is dropped; can't happen today (create's reply lands before the first 8 ms flush)
  api.on('data', ({ id, data }) => {
    const ack = () => api.send('ack', id, data.length);
    const v = views.get(id);
    if (v) v.term.write(data, ack); else ack();
  });
  new ResizeObserver(() => { if (!dragging) fitVisible(); }).observe(termsEl);
}

export const active = () => activeId;
export const view = (id) => views.get(id);
// fits held back while someone resizes (who: 'grip' = a panel grip drag, 'font' = the Ctrl+wheel debounce): one fit when
// the last one lets go, and one ending never releases the other
const holds = new Set();
export const setDragging = (b, who = 'grip') => {
  if (b) holds.add(who); else holds.delete(who);
  dragging = holds.size > 0;
  if (!dragging) fitVisible();
};
export const focusActive = () => views.get(activeId)?.term.focus();
// Ctrl+wheel (Task 26c): every view at once, without a fit (app.js holds the fit back until the last notch)
export const fontSize = () => opts.fontSize;
export function setFontSize(n) { opts.fontSize = n; for (const v of views.values()) v.term.options.fontSize = n; }

// the shared PTY size; before any view exists, measured with a throwaway xterm
export function size() {
  if (!shared) {
    const el = mount();
    const t = new Terminal(opts), f = new FitAddon.FitAddon();
    t.loadAddon(f); t.open(el);
    const d = f.proposeDimensions();
    t.dispose(); el.remove();
    shared = d?.cols > 0 && d?.rows > 0 ? { cols: d.cols, rows: d.rows } : { cols: 80, rows: 24 };
  }
  return { ...shared };
}

function mount() {
  const el = document.createElement('div');
  el.className = 'term';
  termsEl.appendChild(el);
  return el;
}

// created while VISIBLE (xterm can't measure inside display:none), then given the shared size and hidden
export function ensureView(id, kind) {
  if (views.has(id)) return views.get(id);
  const { cols, rows } = size();
  const el = mount();
  const term = new Terminal(opts), fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(el);
  term.resize(cols, rows);
  el.style.display = 'none';
  const v = { id, kind, term, fit, el, webgl: null, lastSel: null, lastSelTs: 0, pasteGuard: 0 };
  views.set(id, v);
  term.onData((d) => { if (!intercept?.(id, d)) api.send('write', id, d); });
  term.onBinary((d) => api.send('write', id, d));
  term.onSelectionChange(() => { const s = term.getSelection(); if (s) { v.lastSel = s; v.lastSelTs = Date.now(); } });
  // Claude emits OSC 52 when a drag-select is released (it owns the mouse): honor it (the reference terminal app 90cbfd4)
  term.parser.registerOscHandler(52, (data) => {
    // bad base64 throws inside xterm's parser: that terminal would stop forever and flow control would pause its PTY
    try {
      const b64 = data.slice(data.indexOf(';') + 1);
      if (b64 && b64 !== '?') api.send('clipWrite', new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    } catch {}
    return true;
  });
  term.attachCustomKeyEventHandler((ev) => onKey(v, ev));
  // xterm's own paste handler would send the clipboard a second time (the reference terminal app 797abe2)
  el.addEventListener('paste', (ev) => { if (Date.now() - v.pasteGuard < 400) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  return v;
}

function onKey(v, ev) {
  const k = aldeaKey(ev);
  if (k) {
    ev.preventDefault();
    if (fires(ev, k)) onAction(k);
    return false;
  }
  const plain = !ev.shiftKey && !ev.altKey && !ev.metaKey;
  // Shift+Enter: swallow keydown/keypress/keyup, write one '\n' (the reference terminal app fcf639b, a049c3b, 0a8dbed)
  if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.isComposing) {
    ev.preventDefault();
    if (ev.type === 'keydown') api.send('write', v.id, '\n');
    return false;
  }
  // Ctrl+C: copy (and consume) a selection, else let xterm send \x03 (the reference terminal app 6bcafbc)
  if (ev.ctrlKey && plain && ev.code === 'KeyC') {
    if (ev.type !== 'keydown') return true;
    const s = v.term.hasSelection() ? v.term.getSelection() : (Date.now() - v.lastSelTs < 5000 ? v.lastSel : '');
    if (s) { api.send('clipWrite', s); v.term.clearSelection(); v.lastSel = null; return false; }
    return true;
  }
  // Ctrl+V: explicit paste, trailing newline stripped, so a paste never submits (the reference terminal app 4e88a58).
  // Always bracketed for claude: xterm's ?2004h tracking can desync (minimize/restore) and a raw CRLF would submit.
  // Other kinds (PowerShell never turns 2004 on) only when xterm saw the mode, or they'd print a stray [200~
  if (ev.ctrlKey && !ev.altKey && ev.code === 'KeyV') {
    ev.preventDefault();
    if (ev.type === 'keydown') {
      v.pasteGuard = Date.now();
      api.invoke('clipRead').then((txt) => {
        const c = (txt || '').replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]+$/, ''); // the clipboard can't close the bracket early
        const bracket = v.kind === 'claude' || v.term.modes.bracketedPasteMode; // xterm's 2004 tracking desyncs (the reference terminal app 797abe2)
        if (c) api.send('write', v.id, bracket ? '\x1b[200~' + c + '\x1b[201~' : c);
      });
    }
    return false;
  }
  if (ev.type === 'keydown' && !ev.ctrlKey && ev.key.length === 1) v.lastSel = null; // typing invalidates the copy rescue
  return true;
}

// the ONE WebGL context lives on the active view only while the panel shows (overlay spec §7, §12: closed or hidden =
// no context; the terminals keep reading through xterm's model). gl = the panel allows it
let gl = false;
function load(v) {
  if (!v || v.webgl) return;
  let w = null;
  try {
    w = new WebglAddon.WebglAddon();
    w.onContextLoss(() => { w.dispose(); if (v.webgl === w) v.webgl = null; });
    v.term.loadAddon(w); v.webgl = w;
  } catch (e) { w?.dispose(); console.warn(`webgl-fail ${e.message}`); } // falls back to the DOM renderer
}
function unload(v) { v?.webgl?.dispose(); if (v) v.webgl = null; }
// the panel opened (or came back from hidden): the context on `id` (the active view). show() on an already-active id
// never recreates it, so open/close call these directly. Then a fit: a view first fitted with the DOM renderer (panel
// closed at boot) has cell metrics WebGL rounds differently; fitVisible() is idempotent and sends resizeAll only when
// cols x rows really change, so this corrects that once and every later open sends nothing
export function attachGL(id = activeId) { gl = true; load(views.get(id)); fitVisible(); }
export function detachGL() { gl = false; unload(views.get(activeId)); }
export const glCount = () => [...views.values()].filter((v) => v.webgl).length;
// what a fit would make the active view now, without fitting (the live grip's plate)
export const propose = () => views.get(activeId)?.fit.proposeDimensions() ?? null;
// the driver: the active view's size and what a fit would make it now (equal = no stale measurement)
export function fitState() {
  const v = views.get(activeId), d = v?.fit.proposeDimensions();
  return v ? { cols: v.term.cols, rows: v.term.rows, fit: d ? { cols: d.cols, rows: d.rows } : null, gl: !!v.webgl } : null;
}

// switch = hide + show + move the WebGL context, all in one frame. Never scrolls, never resizes (spec §4.1)
export function show(id) {
  const v = views.get(id);
  if (!v) return;
  if (activeId !== id) {
    const a = views.get(activeId);
    if (a) { a.el.style.display = 'none'; unload(a); }
    activeId = id;
    v.el.style.display = '';
    if (gl) load(v);
    api.send('focus', id);
  }
  // the first size was measured with a throwaway xterm; fit once for real (attachGL fits again with WebGL metrics)
  if (!fitted) fitVisible();
  v.term.focus();
}

// fit the visible view, give every other view the same size, and tell main (debounced, deduped)
export function fitVisible() {
  const v = views.get(activeId);
  if (!v) { fitted = false; return; } // no view left: the next show() fits again
  if (!termsEl.clientWidth || !termsEl.clientHeight) return; // minimized/collapsed: FitAddon would say 2x1 and shrink every PTY
  fitted = true;
  v.fit.fit();
  const { cols, rows } = v.term;
  if (shared?.cols !== cols || shared?.rows !== rows) v.webgl?.clearTextureAtlas();
  shared = { cols, rows };
  for (const o of views.values()) if (o !== v && (o.term.cols !== cols || o.term.rows !== rows)) o.term.resize(cols, rows);
  const key = `${cols}x${rows}`;
  clearTimeout(rt); // also cancels a pending size that went back to the one already sent
  if (key !== sent) rt = setTimeout(() => { sent = key; api.send('resizeAll', cols, rows); }, 80);
}

export function dispose(id) {
  const v = views.get(id);
  if (!v) return;
  unload(v);
  v.term.dispose();
  v.el.remove();
  views.delete(id);
  if (activeId === id) activeId = null;
}

export function dump(id) {
  const b = views.get(id)?.term.buffer.active;
  if (!b) return null;
  const out = [];
  for (let y = 0; y < b.length; y++) out.push(b.getLine(y).translateToString(true));
  return out.join('\n');
}

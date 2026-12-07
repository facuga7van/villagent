// xterm views (ported from the spike renderer): one visible at a time, one shared cols x rows, its WebGL context; or,
// split (spec 2026-12-07-worktree-split), two side by side (a row) or one over the other (a column), each its own size
// and context, the active one the one with the keyboard.
import { aldeaKey, fires } from './keys.js';
import { clean, quotePaths, askPaste, preview } from '../shared/paste.js';
import { t as tr } from '../shared/i18n.js';
import * as links from './links.js';
import * as find from './find.js';
import { ask } from './ask.js';
import { xtermOptions } from '../shared/term-opts.js';

const termsEl = document.getElementById('terms');
const views = new Map(); // id -> { id, term, fit, search, el, webgl, lastSel, lastSelTs, pasteGuard }
let api, opts, onAction, intercept, ui = () => ({}), setUi = async () => {}, done = () => {};
let activeId = null, shared = null, fitted = false, dragging = false, sent = '', rt = 0;
// the split: { panes: [first, second] (left/top, right/bottom), dir: 'row' | 'col', ratio: the first one's share }, or
// null. sentFor = each pane's size as main last heard it (its PTY alone: 'resize')
let split = null, onPane = () => {};
const sentFor = new Map();
let bar = null;

export function init(o) {
  ({ api, onAction, intercept } = o); // intercept(id, data) -> true: app.js took a key typed into a terminal without a process (stream l)
  if (o.onPane) onPane = o.onPane; // a press in the other pane of a split: app.js makes it the active one
  if (o.ui) ({ ui, setUi, done } = o); // the paste confirm reads ui.pasteWarn and its check writes it; done(error?) = the keyboard back
  links.init({ api, done: (e) => done(e) });
  find.init({ back: () => views.get(activeId)?.term.focus() });
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); // theme.css
  // the font, cursor and scrollback are Opciones > Terminal's (applyOptions changes them live)
  opts = {
    ...xtermOptions(ui()), fontSize: o.fontSize || 14,
    allowProposedApi: true, theme: { background: bg }, linkHandler: links.oscHandler,
    ...(o.build ? { windowsPty: { backend: 'conpty', buildNumber: o.build } } : {}), // the reference terminal app f9c2cb6
  };
  // stream x: a world theme swaps --bg live (scene.js retheme): every terminal takes it at once, the new ones too
  addEventListener('aldea-theme', () => {
    const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    opts.theme = { ...opts.theme, background };
    for (const v of views.values()) v.term.options.theme = { ...v.term.options.theme, background };
  });
  // always ack, even with no view: unacked bytes pause the PTY (flow control)
  // ponytail: data for an id without a view is dropped; can't happen today (create's reply lands before the first 8 ms flush)
  api.on('data', ({ id, data }) => {
    const ack = () => api.send('ack', id, data.length);
    const v = views.get(id);
    if (v) v.term.write(data, ack); else ack();
  });
  new ResizeObserver(() => { if (!dragging) fitVisible(); }).observe(termsEl);
  // files dropped on the terminal: their paths, pasted like Ctrl+V (main still blocks the navigation a drop would do)
  termsEl.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  termsEl.addEventListener('drop', (e) => {
    e.preventDefault();
    const v = views.get(activeId);
    // an array of Files, never the FileList itself: the contextBridge carries File objects (Electron's own
    // getPathForFile example), a FileList may arrive as an empty plain object -> no paths, a silent drop
    if (v) dropPaths(v, api.pathsOf?.([...(e.dataTransfer?.files ?? [])]) ?? []);
  });
  // a press in the terminal ends a search (the keyboard goes there); in the other pane of a split, it becomes the active one
  termsEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.term');
    if (find.isOpen() && el) find.close(false);
    if (split && el) { const id = split.panes.find((p) => views.get(p)?.el === el); if (id && id !== activeId) onPane(id); }
  }, true);
  splitBar();
}

// ---- the split ----
export const panes = () => (split ? [...split.panes] : []);
export const splitDir = () => split?.dir ?? null;
// a row beside a wide window, a column in a tall one
const autoDir = () => (termsEl.clientWidth >= termsEl.clientHeight * 1.2 ? 'row' : 'col');
// `id` beside the active one: a new split, or in the other pane of the one there is (its old view hidden). The new one
// takes the keyboard (app.js's goId shows it). Never the active one itself
export function openSide(id) {
  const v = views.get(id);
  if (!v || !activeId || id === activeId) return false;
  if (split) {
    const i = split.panes.indexOf(activeId), old = split.panes[1 - i];
    if (old === id) return true;
    hideView(views.get(old));
    split.panes[1 - i] = id;
  } else split = { panes: [activeId, id], dir: autoDir(), ratio: 0.5 };
  v.el.style.display = '';
  if (gl) load(v);
  place();
  fitVisible();
  return true;
}
// back to one: the active one stays, the other hides; every PTY gets the shared size again
export function unsplit() {
  if (!split) return;
  const other = split.panes.find((p) => p !== activeId);
  split = null;
  hideView(views.get(other));
  place();
  sentFor.clear(); sent = ''; // main gets the shared size for everyone again, the two panes' own sizes included
  fitVisible();
}
function hideView(v) { if (v && v.id !== activeId) { v.el.style.display = 'none'; unload(v); } }
// the panes' boxes and the bar between them: inline lengths over app.css's .term (inset 4px), the active one marked
function place() {
  termsEl.classList.toggle('split', !!split);
  for (const v of views.values()) { for (const k of ['left', 'right', 'top', 'bottom']) v.el.style[k] = ''; v.el.classList.remove('pane-on'); }
  if (!split) { bar.hidden = true; return; }
  termsEl.dataset.dir = split.dir;
  const [a, b] = split.panes.map((p) => views.get(p)), cut = `${split.ratio * 100}%`, rest = `${(1 - split.ratio) * 100}%`;
  const [near, far] = split.dir === 'row' ? ['right', 'left'] : ['bottom', 'top'];
  if (a) a.el.style[near] = `calc(${rest} + 3px)`;
  if (b) b.el.style[far] = `calc(${cut} + 3px)`;
  views.get(activeId)?.el.classList.add('pane-on');
  bar.hidden = false;
  Object.assign(bar.style, split.dir === 'row' ? { left: `calc(${cut} - 3px)`, top: '0', width: '6px', height: '100%' } : { top: `calc(${cut} - 3px)`, left: '0', height: '6px', width: '100%' });
}
// the bar: a drag moves the boundary (the fits held until the release: one resize per pane), a double click centers it
function splitBar() {
  bar = document.createElement('div');
  bar.className = 'split-bar'; bar.hidden = true;
  termsEl.appendChild(bar);
  let drag = null;
  bar.addEventListener('pointerdown', (e) => { if (!split || e.button !== 0) return; e.preventDefault(); bar.setPointerCapture(e.pointerId); drag = e.pointerId; setDragging(true, 'split'); });
  bar.addEventListener('pointermove', (e) => {
    if (drag !== e.pointerId || !split) return;
    const r = termsEl.getBoundingClientRect(), at = split.dir === 'row' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    split.ratio = Math.min(0.8, Math.max(0.2, at));
    place();
  });
  const end = (e) => { if (drag !== e.pointerId) return; drag = null; setDragging(false, 'split'); views.get(activeId)?.term.focus(); };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.addEventListener('dblclick', () => { if (!split) return; split.ratio = 0.5; place(); fitVisible(); views.get(activeId)?.term.focus(); });
}
export const splitRatio = () => split?.ratio ?? null; // the driver
export function setRatio(r) { if (!split) return; split.ratio = Math.min(0.8, Math.max(0.2, r)); place(); fitVisible(); } // the driver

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
// Opciones > Terminal, live on every view (stream s). A new font family changes the cell size: one refit (= at most one PTY
// resize), as the font size does. -> true when something changed
export function applyOptions(u) {
  const o = xtermOptions(u), changed = Object.keys(o).filter((k) => opts[k] !== o[k]);
  if (!changed.length) return false;
  Object.assign(opts, o);
  for (const v of views.values()) for (const k of changed) v.term.options[k] = o[k];
  if (changed.includes('fontFamily')) {
    shared = null; // with no view, the next size() measures the new cells; with one, the refit does
    for (const v of views.values()) v.webgl?.clearTextureAtlas();
    setDragging(true, 'font'); setDragging(false, 'font');
  }
  return true;
}
// the driver: a view's options as xterm holds them
export const optionsOf = (id) => { const t = views.get(id)?.term; return t && { fontFamily: t.options.fontFamily, fontSize: t.options.fontSize, cursorStyle: t.options.cursorStyle, cursorBlink: t.options.cursorBlink, scrollback: t.options.scrollback }; };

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
  const term = new Terminal(opts), fit = new FitAddon.FitAddon(), search = new SearchAddon.SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon.Unicode11Addon());
  term.unicode.activeVersion = '11'; // emoji are 2 cells, as Claude's Ink counts them
  term.loadAddon(search);
  term.loadAddon(links.webLinks());
  term.open(el);
  term.resize(cols, rows);
  el.style.display = 'none';
  const v = { id, kind, term, fit, search, el, webgl: null, lastSel: null, lastSelTs: 0, pasteGuard: 0 };
  term.registerLinkProvider(links.pathProvider(v));
  views.set(id, v);
  term.onData((d) => { if (!intercept?.(id, d)) api.send('write', id, d); });
  term.onBinary((d) => api.send('write', id, d));
  // copy on select (Opciones > Terminal): once the selection rests 150 ms (a drag changes it on every move)
  term.onSelectionChange(() => {
    const s = term.getSelection();
    if (s) { v.lastSel = s; v.lastSelTs = Date.now(); }
    clearTimeout(v.copyTimer);
    if (s && ui().copyOnSelect) v.copyTimer = setTimeout(() => { const now = term.getSelection(); if (now) api.send('clipWrite', now); }, 150);
  });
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
  // right click (Windows Terminal's): copies a selection, else pastes (menu.js already keeps Chromium's menu away)
  el.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    const s = selection(v);
    if (s) copy(v, s); else pasteClip(v);
    term.focus();
  });
  return v;
}

// what Ctrl+C copies: the selection, or the one Claude's repaint just cleared (5 s)
const selection = (v) => (v.term.hasSelection() ? v.term.getSelection() : (Date.now() - v.lastSelTs < 5000 ? v.lastSel : ''));
function copy(v, s) { api.send('clipWrite', s); v.term.clearSelection(); v.lastSel = null; }
function pasteClip(v) { v.pasteGuard = Date.now(); api.invoke('clipRead').then(async (txt) => {
  if (!clean(txt)) {
    // no text but a file copied in Explorer: its path, like a drop
    const f = await api.invoke('clipFile');
    if (f) return dropPaths(v, [f]);
    // an image: claude reads the clipboard itself on Alt+V (chat:imagePaste on Windows); a shell has nothing to do
    if (v.kind === 'claude' && await api.invoke('clipHasImage')) return api.send('write', v.id, '\x1bv');
  }
  paste(v, txt);
}).catch((e) => console.error(e)); }

// every paste (Ctrl+V, right click, a drop): no trailing newline, so it never submits (the reference terminal app
// 4e88a58). Always bracketed for claude: xterm's ?2004h tracking can desync (minimize/restore) and a raw CRLF would
// submit. Other kinds (PowerShell never turns 2004 on) only when xterm saw the mode, or they'd print a stray [200~; and
// there more than one line asks first (each line would run), unless ui.pasteWarn is off
async function paste(v, txt) {
  const c = clean(txt);
  if (!c) return;
  const bracket = v.kind === 'claude' || v.term.modes.bracketedPasteMode; // xterm's 2004 tracking desyncs (the reference terminal app 797abe2)
  if (askPaste({ kind: v.kind, text: c, bracketed: bracket, warn: ui().pasteWarn })) {
    const p = preview(c);
    const r = await ask({
      lines: [{ text: tr('paste.title', p.count), cls: 'strong' }, { text: tr('paste.note'), cls: 'muted' }, ...p.first.map((l) => ({ text: l, cls: 'code' }))],
      buttons: [{ id: 'paste', label: tr('paste.ok') }, { id: 'cancel', label: tr('close.cancel') }], check: { label: tr('paste.never') },
    });
    if (r.id === 'paste' && r.checked) setUi({ pasteWarn: false }).catch((e) => console.error(e));
    done();
    if (r.id !== 'paste') return;
  }
  api.send('write', v.id, bracket ? '\x1b[200~' + c + '\x1b[201~' : c);
}
export function dropPaths(v, paths) { const s = quotePaths(paths); if (s) paste(v, s); }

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
    const s = selection(v);
    if (s) { copy(v, s); return false; }
    return true;
  }
  // Ctrl+Shift+C: always copy, never a \x03 (Windows Terminal's)
  if (ev.ctrlKey && ev.shiftKey && !ev.altKey && !ev.metaKey && ev.code === 'KeyC') {
    ev.preventDefault();
    if (ev.type === 'keydown') { const s = selection(v); if (s) copy(v, s); }
    return false;
  }
  // Ctrl+V and Ctrl+Shift+V: an explicit paste (paste() says how)
  if (ev.ctrlKey && !ev.altKey && ev.code === 'KeyV') {
    ev.preventDefault();
    if (ev.type === 'keydown') pasteClip(v);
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
export function attachGL(id = activeId) { gl = true; load(views.get(id)); if (split) for (const p of split.panes) load(views.get(p)); fitVisible(); }
export function detachGL() { gl = false; unload(views.get(activeId)); if (split) for (const p of split.panes) unload(views.get(p)); }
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
    find.close(false); // a search belongs to its view
    const a = views.get(activeId);
    if (split && split.panes.includes(id)) activeId = id; // the other pane: the keyboard moves, nothing hides
    else {
      if (split) split.panes[split.panes.indexOf(activeId)] = id; // the active pane shows another one
      if (a) { a.el.style.display = 'none'; unload(a); }
      activeId = id;
      v.el.style.display = '';
      if (gl) load(v);
    }
    if (split) { place(); fitVisible(); }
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
  // split: each pane fits its own box and its PTY alone gets that size; the hidden views keep the shared one
  if (split) {
    const sizes = [];
    for (const id of split.panes) {
      const p = views.get(id);
      if (!p) continue;
      const c0 = p.term.cols, r0 = p.term.rows;
      p.fit.fit();
      if (c0 !== p.term.cols || r0 !== p.term.rows) p.webgl?.clearTextureAtlas();
      sizes.push([id, p.term.cols, p.term.rows]);
    }
    clearTimeout(rt);
    rt = setTimeout(() => { for (const [id, c, r] of sizes) if (sentFor.get(id) !== `${c}x${r}`) { sentFor.set(id, `${c}x${r}`); api.send('resize', id, c, r); } }, 80);
    return;
  }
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
  if (find.viewOf() === v) find.close(false);
  unload(v);
  v.term.dispose();
  v.el.remove();
  views.delete(id);
  if (split?.panes.includes(id)) { // its pane goes: the other one is the whole view again
    const other = split.panes.find((p) => p !== id);
    split = null; sentFor.clear(); sent = '';
    if (activeId === id) activeId = other;
    place();
    fitVisible();
  }
  if (activeId === id) activeId = null;
}

// Ctrl+Shift+F: the search box on the active view
export function openFind() { const v = views.get(activeId); if (v) find.open(v); }
// the driver: a viewport cell's center as a client point
export function cellPoint(id, col, row) {
  const v = views.get(id), s = v?.el.querySelector('.xterm-screen')?.getBoundingClientRect();
  return s ? { x: Math.round(s.left + ((col + 0.5) * s.width) / v.term.cols), y: Math.round(s.top + ((row + 0.5) * s.height) / v.term.rows) } : null;
}

export function dump(id) {
  const b = views.get(id)?.term.buffer.active;
  if (!b) return null;
  const out = [];
  for (let y = 0; y < b.length; y++) out.push(b.getLine(y).translateToString(true));
  return out.join('\n');
}

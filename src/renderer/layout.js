// Title bar and the island's rects (spec §4.1, overlay spec §2). The panel has its own window (spec
// 2026-12-07-terminal-window): this page IS the terminal window, laid out by CSS alone; the town's rects go to the island's
// page (island.js). Never imports app.js: it gets everything in init().
import { bare } from './crisp.js';
import { svg, stateOf, stateWord } from './glyphs.js';
import { label, queue } from '../shared/order.js';
import * as strip from './strip.js';
import * as scene from './scene/scene.js';
import { t as tr } from '../shared/i18n.js';
import { place, IN, out, report } from './tips.js';
import * as motion from './motion.js';
import { scaleMetrics } from '../shared/chrome-scale.js';
import { idoc, isle } from './island.js';

const ibody = idoc.body;
const bar = document.getElementById('titlebar');
let M, A, T, closePanel;
const tb = {};

export function init({ model, onChange, actions, T: t, closePanel: close }) {
  M = model; A = actions; T = t; closePanel = close;
  snapPx(document, window);
  if (idoc !== document) snapPx(idoc, isle); // each window on its own monitor's pixels
  buildBar();
  strip.init({ model, onChange, actions });
  scene.init({ model, onChange, actions }).catch((e) => console.error(e)); // the art loads in the background: the terminal never waits on it
  // one line: cheap enough on every change; a state change only matters here for the active terminal
  onChange((id) => { if (!id || id === T.active()) applyLayout(); renderBar(); }); // the bar too for another one: its "N más esperan" (a5)
  window.api.on('termWin', (s) => { maximized = !!s?.maximized; renderMax(); });
  applyLayout(); renderBar();
}

// the scale's pixels as literal lengths (shared/chrome-scale.js: integer device px maths): one sprite pixel = 2 CSS px on whole
// device px (125 %: 3, never 2.5), the letter's pixel, a glyph's, the caps' band, the line pitch. Per document, from its
// own window's DPR (the terminal and the island may sit on monitors with different scales). Re-arms on every DPI change
// (moving to another monitor may not fire resize), and then lays the boxes out again on the new device grid
const GLYPH_LETTERS = 2; // a 7x7 glyph pixel = two letter pixels (125 %: 14 device px; 100 %: the art pixel itself)
function snapPx(doc, win) {
  const d = win.devicePixelRatio || 1, m = scaleMetrics(d, GLYPH_LETTERS), st = doc.documentElement.style, len = (n) => `${n / d}px`;
  for (const [k, v] of [['--px', m.art], ['--dpx', 1], ['--lpx', m.letter], ['--ipx', m.glyph], ['--ui-size', 16 * m.letter], ['--ui-line', m.line],
    ['--cap-in', m.capIn], ['--cap-out', m.capOut], ['--capt-in', m.capTightIn], ['--capt-out', m.capTightOut], ['--glyph-top', m.glyphTop], ['--glyph-bottom', m.glyphBottom]]) st.setProperty(k, len(v));
  win.matchMedia(`(resolution: ${d}dppx)`).addEventListener('change', () => { snapPx(doc, win); applyLayout(); }, { once: true });
}

// instant: classes and variables, no transitions (spec §4.1). The island's rects are main's geometry, relative to the
// island's window
function applyLayout() {
  const g = M().geometry;
  motion.sync(); // body.still: ui.motion false or the system's Animation effects off (one read: motion.js)
  ibody.classList.toggle('windowed', !!g?.opaque); // ui.windowMode (Task 33a): the island opaque all over
  if (g?.island) { rect('island', g.island); rect('scene', g.island); }
  scene.reflow(); // a move without a resize (no ResizeObserver call): realign the canvas on the device pixels
}

// on whole device pixels, all four edges: main's DIP can be half a device pixel at 150 % (an odd one) and a quarter at
// 125 %, and every --px inside then lands between pixels (the letter's 1 px stems doubled by the crisp cut)
const rect = (k, r) => {
  const dv = (v) => motion.dev(v, isle), x = dv(r.x), y = dv(r.y);
  for (const [v, n] of [['x', x], ['y', y], ['w', dv(r.x + r.width) - x], ['h', dv(r.y + r.height) - y]]) ibody.style.setProperty(`--${k}-${v}`, `${n}px`);
};

// the window's maximize button shows restore while it is maximized (main's 'termWin')
let maximized = false;
function renderMax() {
  if (!tb.maxBtn) return;
  const n = svg(maximized ? 'restore' : 'max');
  tb.maxBtn.replaceChildren(n);
  tb.maxBtn.title = tr(maximized ? 'tb.restore' : 'tb.max');
}

const span = (cls, text = '') => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };

// the language changed (Opciones, Task 33a): the words built once are built again
export function relabel() { buildBar(); renderBar(); }

function buildBar() {
  tb.group = span('tb-group');
  tb.label = span('tb-label');
  tb.cwd = span('tb-cwd');
  tb.path = document.createElement('bdi'); // the cwd truncates from the LEFT: the folder name stays visible
  tb.cwd.append(tb.path);
  tb.state = span('tb-state');
  tb.glyph = svg('dormido'); tb.st = 'dormido';
  tb.word = span('tb-word');
  tb.state.append(tb.glyph, tb.word);
  tb.note = span('tb-note');
  // a5: "3 más esperan · Ctrl+Shift+A", a click goes to the next one (never takes the keyboard: a button, as ≡ and ×)
  tb.wait = document.createElement('button');
  tb.wait.className = 'tb-wait'; tb.wait.tabIndex = -1;
  tb.wait.addEventListener('mousedown', (e) => e.preventDefault());
  tb.wait.addEventListener('click', () => A.next());
  // b5: a double click on the label renames, as everywhere else (the label is out of the window's drag region: app.css)
  tb.label.addEventListener('dblclick', () => { const id = M().active; if (id) A.choose({ action: 'rename', id }); });
  tb.mute = span('tb-mute');
  tb.mute.title = tr('tb.muted');
  tb.mute.append(svg('mute'));
  // ≡ = the island menu at the button (Opciones and "Nuevo grupo" never depend on a right click); _ □ = the window's own;
  // × = hide the terminal window (the terminals go on), straight, never through the villager rule. They never take the
  // keyboard (it stays in xterm)
  const btn = (name, title, fn) => {
    const b = document.createElement('button');
    b.className = `tb-btn tb-${name}`; b.tabIndex = -1; b.title = title;
    b.append(svg(name));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', fn);
    return b;
  };
  tb.cardBtn = btn('popout', tr('menu.card'), () => A.card()); // the reply card (main/card.js), a claude's only
  tb.menuBtn = btn('menu', tr('tb.menu'), () => { const r = tb.menuBtn.getBoundingClientRect(); A.menu('island', null, r.left, r.bottom); });
  tb.minBtn = btn('min', tr('tb.min'), () => window.api.send('termWin', 'min'));
  tb.maxBtn = btn('max', tr('tb.max'), () => window.api.send('termWin', 'max'));
  tb.closeBtn = btn('close', tr('tb.close'), () => closePanel());
  bar.replaceChildren(span('tb-none', tr('tb.none')), tb.group, span('sep', '·'), tb.label, span('sep', '·'), tb.cwd,
    span('sep', '·'), tb.state, span('tb-fill'), document.getElementById('find'), tb.wait, tb.note, tb.mute, tb.cardBtn, tb.menuBtn, tb.minBtn, tb.maxBtn, tb.closeBtn); // find.js's box
  renderMax();
}

// a plate on the island (Task 28a: the hotkey another program holds), just over the town, as a tip. Gone after `ms` (never
// takes the mouse). act = { k, label, run } (stream l: "Abrir carpeta", "ver ayuda"): one button after the text; then the
// plate takes the mouse (hit.js: the tip zone) and a click on the button runs it and ends the plate
const plateEl = idoc.getElementById('plate'); // in the island's window (island.js)
let plateTimer = 0;
export function plate(text, ms = 6000, act = null) {
  const i = M().geometry?.island;
  if (!i) return;
  const gone = () => out(plateEl, 'plate', () => { plateEl.hidden = true; report(); });
  plateEl.replaceChildren(bare(text));
  if (act) {
    const b = idoc.createElement('button');
    b.className = 'line-btn'; b.dataset.k = act.k; b.append(bare(act.label)); b.tabIndex = -1;
    b.addEventListener('click', () => { clearTimeout(plateTimer); act.run(); gone(); });
    plateEl.append(b);
  }
  plateEl.classList.toggle('act', !!act);
  plateEl.hidden = false;
  place(plateEl, i); // where a tip goes, in the tips' plate look (app.css)
  motion.pop('plate', plateEl, IN);
  clearTimeout(plateTimer);
  plateTimer = setTimeout(gone, ms);
}

// a short notice for terminal `id`, at the right of the title bar: gone for good after `ms` or once another terminal is active
let noteId = null, noteTimer = 0;
export function note(text, id, ms = 6000) {
  noteId = id; tb.note.textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { noteId = null; renderBar(); }, ms);
  renderBar();
}

function renderBar() {
  const { groups, terminals, list, states, active, ui } = M();
  tb.mute.hidden = !ui.muted;
  if (noteId && noteId !== active) noteId = null;
  tb.note.hidden = !noteId;
  const t = terminals.find((x) => x.id === active), n = t ? queue(list, states).filter((x) => x.id !== active).length : 0;
  tb.wait.hidden = !n;
  tb.wait.replaceChildren(n ? bare(tr('tb.wait', n)) : '');
  bar.classList.toggle('empty', !t);
  tb.cardBtn.hidden = t?.kind !== 'claude';
  if (!t) { bar.title = ''; return; }
  const g = groups.find((x) => x.id === t.group);
  tb.group.textContent = g?.name ?? tr('group.none'); // a loose one: "sin grupo · horno · (cwd) · libre" (groups design 3.1)
  tb.group.style.color = g?.color ?? 'var(--muted)'; // group color is data (Okabe-Ito), not a theme value; sin grupo is muted
  tb.label.textContent = label(t, list);
  tb.path.textContent = t.cwd;
  bar.title = t.cwd;
  const s = states[t.id], st = stateOf(s);
  if (st !== tb.st) { const n = svg(st); tb.glyph.replaceWith(n); tb.glyph = n; tb.st = st; }
  tb.state.className = `tb-state s-${st}`;
  tb.word.textContent = stateWord(s);
}

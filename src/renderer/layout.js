// Title bar, the island and panel rects, the panel's side, and collapse (spec §4.1, overlay spec §2, §7). Never imports app.js: it
// gets everything in init().
import { svg, stateOf, stateWord } from './glyphs.js';
import { label } from '../shared/order.js';
import * as strip from './strip.js';
import * as scene from './scene/scene.js';
import { t as tr } from '../shared/i18n.js';
import { gripSize, toggleFrac } from '../shared/grip.js';
import { place } from './tips.js';
import { sceneBox } from '../shared/panel-rule.js';

const body = document.body;
const bar = document.getElementById('titlebar');
let M, A, T, closePanel, gripKey = '';
const tb = {};

export function init({ model, onChange, actions, T: t, closePanel: close }) {
  M = model; A = actions; T = t; closePanel = close;
  snapPx();
  buildBar();
  grips();
  strip.init({ model, onChange, actions });
  scene.init({ model, onChange, actions }).catch((e) => console.error(e)); // the art loads in the background: the terminal never waits on it
  // one line: cheap enough on every change; a state change only matters here for the active terminal
  onChange((id) => { if (id && id !== T.active()) return; applyLayout(); renderBar(); });
  applyLayout(); renderBar();
}

// one sprite pixel = 2 CSS px, rounded to whole device pixels (125% scaling: 3 device px, never 2.5).
// Re-arms on every DPI change (moving to another monitor may not fire resize)
function snapPx() {
  const d = devicePixelRatio || 1;
  document.documentElement.style.setProperty('--px', `${Math.max(1, Math.round(2 * d)) / d}px`);
  matchMedia(`(resolution: ${d}dppx)`).addEventListener('change', snapPx, { once: true });
}

// instant: classes and variables, no transitions (spec §4.1). The rects are main's geometry, relative to the window
function applyLayout() {
  const { layout, ui, geometry: g } = M();
  body.classList.toggle('collapsed', !!layout.collapsed);
  body.classList.toggle('still', ui.motion === false);
  body.classList.toggle('full', !!g?.full);
  body.classList.toggle('windowed', !!g?.opaque); // ui.windowMode at any size (Task 33a): opaque all over (a full island alone is not)
  // where the panel sits: 'down' (below the island) moves the strip and the grip, never the title bar (app.css); over the
  // island the grip is its inner edge
  body.classList.toggle('over', !!g?.over);
  body.classList.toggle('landscape', !!g && !g.vertical); // beside a landscape island the side edges are grips too
  // a column next to the island (Task 27a's corner boxes: left or right of it) or over it (the right column): its far
  // edge sets the width
  body.classList.toggle('hside', g?.side === 'left' || g?.side === 'right');
  // a grip drag measures against panelMax and side: when they change under it, it ends unapplied
  const gk = g ? JSON.stringify([g.panelMax, g.side, g.over]) : '';
  if (gk !== gripKey) { gripKey = gk; cancelGrip(); }
  if (g?.side) body.dataset.side = g.side;
  // the scene's box: the island, or over a full one with the panel open the rect it leaves free (the town reframes
  // there: the scene's ResizeObserver and reflow() refit it, and back to the whole window on close)
  for (const [k, r] of [['island', g?.island], ['panel', g?.panel], ['scene', g?.island && sceneBox(g, body.classList.contains('open'))]]) {
    if (!r) continue;
    for (const [v, n] of [['x', r.x], ['y', r.y], ['w', r.width], ['h', r.height]]) body.style.setProperty(`--${k}-${v}`, `${n}px`);
  }
  scene.reflow(); // a move without a resize (no ResizeObserver call): realign the canvas on the device pixels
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
  tb.mute = span('tb-mute');
  tb.mute.title = tr('tb.muted');
  tb.mute.append(svg('mute'));
  // ≡ = the island menu at the button (Opciones and "Nuevo grupo" never depend on a right click); × = close the panel,
  // straight, never through the villager rule. They never take the keyboard (it stays in xterm)
  const btn = (name, title, fn) => {
    const b = document.createElement('button');
    b.className = `tb-btn tb-${name}`; b.tabIndex = -1; b.title = title;
    b.append(svg(name));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', fn);
    return b;
  };
  tb.menuBtn = btn('menu', tr('tb.menu'), () => { const r = tb.menuBtn.getBoundingClientRect(); A.menu('island', null, r.left, r.bottom); });
  tb.closeBtn = btn('close', tr('tb.close'), () => closePanel());
  bar.replaceChildren(span('tb-none', tr('tb.none')), tb.group, span('sep', '·'), tb.label, span('sep', '·'), tb.cwd,
    span('sep', '·'), tb.state, span('tb-fill'), tb.note, tb.mute, tb.menuBtn, tb.closeBtn);
}

// a plate on the island (Task 28a: the hotkey another program holds), just over the town, as a tip. Gone after `ms` (never takes the mouse)
const plateEl = document.getElementById('plate');
let plateTimer = 0;
export function plate(text, ms = 6000) {
  const g = M().geometry, i = g?.island && sceneBox(g, body.classList.contains('open'));
  if (!i) return;
  plateEl.textContent = text;
  plateEl.hidden = false;
  place(plateEl, i); // where a tip goes, in the tips' plate look (app.css)
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => { plateEl.hidden = true; }, ms);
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
  const t = terminals.find((x) => x.id === active);
  bar.classList.toggle('empty', !t);
  if (!t) { bar.title = ''; return; }
  const g = groups.find((x) => x.id === t.group);
  tb.group.textContent = g?.name ?? '?';
  tb.group.style.color = g?.color ?? ''; // group color is data (Okabe-Ito), not a theme value
  tb.label.textContent = label(t, list);
  tb.path.textContent = t.cwd;
  bar.title = t.cwd;
  const s = states[t.id], st = stateOf(s);
  if (st !== tb.st) { const n = svg(st); tb.glyph.replaceWith(n); tb.glyph = n; tb.st = st; }
  tb.state.className = `tb-state s-${st}`;
  tb.word.textContent = stateWord(s);
}
// ---- the panel's grips (overlay spec §7, Task 26b): a guide line while dragging, the size applies on release (one
// setPlace, then one fit = one PTY resize). Double click: the maximum <-> the last size chosen. Esc cancels ----
const last = { h: null, w: null }; // the size a double click goes back to, per axis (this session)
// ends a grip drag without applying it: the panel closed, or its maximum or side changed under it (layout.js, app.js)
export let cancelGrip = () => {};
function grips() {
  let drag = null; // { el, grip, guide, size }
  let committing = false; // a release's setPlace in flight: no new drag until it lands
  const end = async (commit) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.guide.remove();
    window.api.send('gripDrag', false); // the clip back to the panel's own size
    // the fit runs again on its own: a no-op now (same size), then the ResizeObserver's one fit when the new size lands
    // (= one PTY resize)
    T.setDragging(false);
    if (!commit || !d.size) return;
    committing = true;
    // a height is the person's (fit false: it holds even where the town is cut, stream v), or the snap back to the town's
    try { await A.setPanel(d.size.axis === 'h' ? { h: d.size.frac, fit: !!d.size.fit } : { w: d.size.frac }); } // main re-applies the geometry
    catch (e) { console.error(e); }
    finally { committing = false; }
  };
  cancelGrip = () => end(false);
  for (const el of document.querySelectorAll('.grip')) {
    el.addEventListener('pointerdown', (e) => {
      const g = M().geometry;
      if (e.button !== 0 || drag || committing || !g?.panelMax) return;
      el.setPointerCapture(e.pointerId);
      T.setDragging(true);
      window.api.send('gripDrag', true); // main widens the clip to the biggest panel: a growing guide stays visible
      const guide = document.createElement('div');
      guide.id = 'guide';
      body.append(guide);
      drag = { el, grip: el.dataset.grip, guide, size: null, x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.el !== el || (e.clientX === drag.x && e.clientY === drag.y && !drag.size)) return;
      const g = M().geometry, s = gripSize(g, drag.grip, e.clientX, e.clientY), p = g.panel;
      drag.size = s;
      // the guide: a --px line on the moving edge, as long as the panel's side
      drag.guide.className = s.axis;
      Object.assign(drag.guide.style, s.axis === 'h'
        ? { left: `${p.x}px`, width: `${p.width}px`, top: `${s.line}px`, height: '' }
        : { top: `${p.y}px`, height: `${p.height}px`, left: `${s.line}px`, width: '' });
    });
    el.addEventListener('pointerup', () => end(true));
    el.addEventListener('lostpointercapture', () => end(false));
    el.addEventListener('dblclick', () => {
      const g = M().geometry;
      if (!g?.panelMax) return;
      const axis = el.dataset.grip === 'far' && g.side !== 'left' && g.side !== 'right' ? 'h' : 'w';
      const cur = axis === 'h' ? g.panel.height / g.panelMax.height : g.panel.width / g.panelMax.width;
      const t = toggleFrac(cur, last[axis], axis === 'h' && !!g.panelAuto);
      last[axis] = t.last;
      if (t.to === 'fit') A.setPanel({ h: 1, fit: true });
      else if (t.to !== null) A.setPanel(axis === 'h' ? { h: Math.round(t.to * 1000) / 1000, fit: false } : { w: Math.round(t.to * 1000) / 1000 });
    });
  }
  addEventListener('blur', () => end(false));
  // capture phase: the Esc that cancels a grip drag never reaches the terminal
  addEventListener('keydown', (e) => { if (drag && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } }, true);
}

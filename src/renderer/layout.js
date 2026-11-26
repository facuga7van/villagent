// Title bar, divider, the island and panel rects, and collapse (spec §4.1, overlay spec §2). Never imports app.js: it
// gets everything in init().
import { svg, stateOf, stateWord } from './glyphs.js';
import { label } from '../shared/order.js';
import * as strip from './strip.js';
import * as scene from './scene/scene.js';
import { t as tr } from '../shared/i18n.js';

const body = document.body;
const bar = document.getElementById('titlebar');
const div = document.getElementById('divider');
let M, A, T;
const tb = {};

export function init({ model, onChange, actions, T: t }) {
  M = model; A = actions; T = t;
  snapPx();
  buildBar();
  divider();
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
  for (const [k, r] of [['island', g?.island], ['panel', g?.panel]]) {
    if (!r) continue;
    for (const [v, n] of [['x', r.x], ['y', r.y], ['w', r.width], ['h', r.height]]) body.style.setProperty(`--${k}-${v}`, `${n}px`);
  }
  scene.reflow(); // a move without a resize (no ResizeObserver call): realign the canvas on the device pixels
}

const span = (cls, text = '') => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };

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
  bar.replaceChildren(span('tb-none', tr('tb.none')), tb.group, span('sep', '·'), tb.label, span('sep', '·'), tb.cwd,
    span('sep', '·'), tb.state, span('tb-fill'), tb.note, tb.mute);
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

// ponytail: the divider is inert until it becomes the panel's grip (Task 26b; its old guide-line drag is in git history,
// before Task 24). A double click still collapses
function divider() {
  div.addEventListener('dblclick', () => A.toggleCollapse());
}

// Title bar, divider, village top/bottom and collapse (spec §4.1). Never imports app.js: it gets everything in init().
import { svg, stateOf, stateWord, clampVillage } from './glyphs.js';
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

// instant: classes and one variable, no transitions (spec §4.1)
function applyLayout() {
  const { layout, ui } = M();
  body.classList.toggle('top', layout.village === 'top');
  body.classList.toggle('collapsed', !!layout.collapsed);
  body.classList.toggle('still', ui.motion === false);
  // ponytail: the store dropped villageHeight (Task 22): the divider's height lives for the session until Task 24 sizes the scene
  if (layout.villageHeight != null) body.style.setProperty('--village', layout.villageHeight);
  scene.reflow(); // a top/bottom flip moves the canvas without resizing it: realign it on the device pixels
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

// drag: only a guide line moves; the size applies on release (one PTY resize, spec §4.1).
// Every way out (release, lost capture, window blur, Esc) goes through end(): never a stuck guide or dragging flag
function divider() {
  let guide = null, y0 = 0, h = 0, moved = false;
  const target = (y) => {
    const top = M().layout.village === 'top', half = div.offsetHeight / 2;
    h = clampVillage(top ? y - half : innerHeight - y - half, innerHeight);
    guide.style.top = `${(top ? h + half : innerHeight - h - half) - guide.offsetHeight / 2}px`;
  };
  const end = (commit) => {
    if (!guide) return;
    guide.remove(); guide = null;
    if (commit && moved) {
      const f = h / innerHeight;
      body.style.setProperty('--village', f); // applied BEFORE the refit, so fit measures the new size
      body.classList.remove('collapsed');
      T.setDragging(false);
      return A.setVillage(f); // patch (main validates 0..1) + focusActive + repaint
    }
    T.setDragging(false); // a plain click, half a dblclick, or a cancel: nothing applies
    T.focusActive();
  };
  // app.js's document mousedown guard keeps focus off the divider
  div.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || guide) return;
    div.setPointerCapture(e.pointerId);
    T.setDragging(true);
    y0 = e.clientY; moved = false;
    guide = document.createElement('div');
    guide.id = 'guide';
    body.append(guide);
    target(e.clientY);
  });
  div.addEventListener('pointermove', (e) => { if (guide) { moved ||= e.clientY !== y0; target(e.clientY); } });
  div.addEventListener('pointerup', () => end(true));
  div.addEventListener('lostpointercapture', () => end(false));
  addEventListener('blur', () => end(false));
  // capture phase: the Esc that cancels a drag never reaches the terminal
  addEventListener('keydown', (e) => { if (guide && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } }, true);
  div.addEventListener('dblclick', () => A.toggleCollapse());
}

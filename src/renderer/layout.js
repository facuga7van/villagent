// Title bar, divider, village top/bottom and collapse (spec §4.1). Never imports app.js: it gets everything in init().
import { svg, stateOf, stateWord, clampVillage } from './glyphs.js';
import { label } from '../shared/order.js';
import * as strip from './strip.js';

const body = document.body;
const bar = document.getElementById('titlebar');
const div = document.getElementById('divider');
const DIV = 6; // divider height, px (app.css)
let M, A, T;
const tb = {};

export function init({ model, onChange, actions, T: t }) {
  M = model; A = actions; T = t;
  snapPx();
  addEventListener('resize', snapPx); // a DPI change fires resize too
  buildBar();
  divider();
  strip.init({ model, onChange, actions });
  onChange(() => { applyLayout(); renderBar(); }); // one line: cheap enough on every change
  applyLayout(); renderBar();
}

// one sprite pixel = 2 CSS px, rounded to whole device pixels (125% scaling: 3 device px, never 2.5)
function snapPx() {
  const d = devicePixelRatio || 1;
  document.documentElement.style.setProperty('--px', `${Math.max(1, Math.round(2 * d)) / d}px`);
}

// instant: classes and one variable, no transitions (spec §4.1)
function applyLayout() {
  const { layout, ui } = M();
  body.classList.toggle('top', layout.village === 'top');
  body.classList.toggle('collapsed', !!layout.collapsed);
  body.classList.toggle('still', ui.motion === false);
  body.style.setProperty('--village', layout.villageHeight);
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
  tb.mute = span('tb-mute');
  tb.mute.title = 'silenciado · Ctrl+Shift+M';
  tb.mute.append(svg('mute'));
  bar.replaceChildren(span('tb-none', 'sin terminal activa'), tb.group, span('sep', '·'), tb.label, span('sep', '·'), tb.cwd,
    span('sep', '·'), tb.state, span('tb-fill'), tb.mute);
}

function renderBar() {
  const { groups, terminals, list, states, active, ui } = M();
  tb.mute.hidden = !ui.muted;
  const t = terminals.find((x) => x.id === active);
  bar.classList.toggle('empty', !t);
  if (!t) return;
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

// drag: only a guide line moves; the size applies on release (one PTY resize, spec §4.1)
function divider() {
  let guide = null, y0 = 0, h = 0, moved = false;
  const target = (y) => {
    const top = M().layout.village === 'top';
    h = clampVillage(top ? y - DIV / 2 : innerHeight - y - DIV / 2, innerHeight);
    guide.style.top = `${top ? h + DIV / 2 - 1 : innerHeight - h - DIV / 2 - 1}px`;
  };
  const move = (e) => { moved ||= e.clientY !== y0; target(e.clientY); };
  const up = () => {
    removeEventListener('mousemove', move);
    guide.remove(); guide = null;
    if (!moved) { T.setDragging(false); T.focusActive(); return; } // a plain click (or half a dblclick)
    const f = h / innerHeight;
    body.style.setProperty('--village', f); // applied BEFORE the refit, so fit measures the new size
    body.classList.remove('collapsed');
    T.setDragging(false);
    A.setVillage(f); // patch (main validates 0..1) + focusActive + repaint
  };
  div.addEventListener('mousedown', (e) => {
    e.preventDefault(); // the divider never takes focus
    if (e.button !== 0 || guide) return;
    T.setDragging(true);
    y0 = e.clientY; moved = false;
    guide = document.createElement('div');
    guide.id = 'guide';
    body.append(guide);
    target(e.clientY);
    addEventListener('mousemove', move);
    addEventListener('mouseup', up, { once: true });
  });
  div.addEventListener('dblclick', () => A.toggleCollapse());
}

// Title bar, the island and panel rects, the panel's side, and collapse (spec §4.1, overlay spec §2, §7). Never imports app.js: it
// gets everything in init().
import { bare } from './crisp.js';
import { svg, stateOf, stateWord } from './glyphs.js';
import { label, waiting } from '../shared/order.js';
import * as strip from './strip.js';
import * as scene from './scene/scene.js';
import { t as tr } from '../shared/i18n.js';
import { gripSize, toggleFrac, gripRect } from '../shared/grip.js';
import { spring, bezier, SPRING, DUR, EASE, gridKeyframes } from '../shared/motion.js';
import { place, IN, out, report } from './tips.js';
import { sceneBox } from '../shared/panel-rule.js';
import * as motion from './motion.js';
import { scaleMetrics } from '../shared/chrome-scale.js';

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
  onChange((id) => { if (!id || id === T.active()) applyLayout(); renderBar(); }); // the bar too for another one: its "N más esperan" (a5)
  applyLayout(); renderBar();
}

// the scale's pixels as literal lengths (shared/chrome-scale.js: integer device px maths): one sprite pixel = 2 CSS px on whole
// device px (125 %: 3, never 2.5), the letter's pixel, a glyph's, the caps' band, the line pitch. Re-arms on every DPI
// change (moving to another monitor may not fire resize), and then lays the boxes out again on the new device grid
const GLYPH_LETTERS = 2; // a 7x7 glyph pixel = two letter pixels (125 %: 14 device px; 100 %: the art pixel itself)
function snapPx() {
  const d = devicePixelRatio || 1, m = scaleMetrics(d, GLYPH_LETTERS), st = document.documentElement.style, len = (n) => `${n / d}px`;
  for (const [k, v] of [['--px', m.art], ['--dpx', 1], ['--lpx', m.letter], ['--ipx', m.glyph], ['--ui-size', 16 * m.letter], ['--ui-line', m.line],
    ['--cap-in', m.capIn], ['--cap-out', m.capOut], ['--capt-in', m.capTightIn], ['--capt-out', m.capTightOut], ['--glyph-top', m.glyphTop], ['--glyph-bottom', m.glyphBottom]]) st.setProperty(k, len(v));
  matchMedia(`(resolution: ${d}dppx)`).addEventListener('change', () => { snapPx(); applyLayout(); }, { once: true });
}

// instant: classes and variables, no transitions (spec §4.1). The rects are main's geometry, relative to the window
function applyLayout() {
  const { layout, ui, geometry: now } = M();
  // the isla mini folds (spec §5.8): collapsing sinks the town into its dock edge while the strip slides out of it;
  // expanding tucks the strip back in first (its old place held 100 ms), then the town rises out of the edge
  const c = !!layout.collapsed, turn = foldWas !== null && c !== foldWas && !!foldPrev && !foldHold && !motion.reduced() && !!now;
  if (turn && !c) foldOut(foldPrev, now);
  const g = foldHold ?? now;
  body.classList.toggle('collapsed', foldHold ? true : c);
  motion.sync(); // body.still: ui.motion false or the system's Animation effects off (one read: motion.js)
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
  // the stage (spec §5.5): an open panel that keeps its size slides to its new place with the island (260 ms, eased,
  // whole device px); a new size jumps (one fit, one PTY resize)
  const pr = live ?? g?.panel, was = shownPanel;
  shownPanel = pr && { ...pr };
  if (g?.stage && was && pr && !live && body.classList.contains('open') && !motion.running('panel') && pr.width === was.width && pr.height === was.height && (pr.x !== was.x || pr.y !== was.y)) {
    const u = motion.devUnit(), q = (v) => Math.round(v / u) * u;
    motion.play('panel-move', [[panelEl, gridKeyframes('translate', [q(was.x - pr.x), q(was.y - pr.y)], [0, 0], { dur: motion.ms(DUR.long), ease: EASE.inOut, unit: u, fmt: ([x, y]) => `${x}px ${y}px` })]], { dur: DUR.long });
  }
  // the panel: a grip's live rect while one drags or eases (spec §5.4), else main's; the scene's box never follows it
  for (const [k, r] of [['island', g?.island], ['panel', live ?? g?.panel], ['scene', g?.island && sceneBox(g, body.classList.contains('open'))]]) {
    if (r) rect(k, r);
  }
  if (turn && c) foldIn(foldPrev, now);
  scene.reflow(); // a move without a resize (no ResizeObserver call): realign the canvas on the device pixels
  if (!foldHold) { foldWas = c; foldPrev = now; }
}

// ---- the isla mini's fold (spec §5.8) ----
let foldWas = null, foldPrev = null, foldHold = null; // the last state laid out, its geometry, an expand held meanwhile
const sceneEl = document.getElementById('scene'), stripEl = document.getElementById('strip');
const canvasEl = () => sceneEl.querySelector('canvas');
// along the dock's axis: +1 = into a bottom or right taskbar
const fold = (g) => { const x = g.dock === 'left' || g.dock === 'right'; return { axis: x ? 'x' : 'y', sign: g.dock === 'bottom' || g.dock === 'right' ? 1 : -1, size: (r) => (x ? r.width : r.height) }; };
const shift = (f, from, to, dur) => motion.slide(f.axis, from, to, { dur, ease: EASE.inOut, unit: motion.devUnit() });
function foldIn(prev, g) {
  const f = fold(g), box = sceneBox(prev, body.classList.contains('open')), h = f.size(box);
  // the town's box held where it was (its static last frame: the scene loop stops in the isla mini), sinking out of it
  Object.assign(sceneEl.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
  body.classList.add('folding');
  motion.stop('town');
  motion.play('fold', [[canvasEl(), shift(f, 0, f.sign * h, 220)]], { dur: 220 }).then(() => {
    body.classList.remove('folding');
    for (const k of ['left', 'top', 'width', 'height']) sceneEl.style[k] = '';
  });
  const s = f.size(g.island);
  motion.play('strip-fold', [[stripEl, motion.slide(f.axis, f.sign * s, 0, { dur: 140, ease: EASE.out, unit: motion.devUnit() })]], { dur: 140, delay: 80 });
}
function foldOut(prev, g) {
  const f = fold(prev);
  foldHold = prev;
  motion.play('strip-fold', [[stripEl, motion.slide(f.axis, 0, f.sign * f.size(prev.island), { dur: 100, ease: EASE.out, unit: motion.devUnit() })]], { dur: 100 }).then(() => {
    motion.stop('strip-fold');
    foldHold = null;
    foldWas = false; // laid out expanded now: no second fold out
    applyLayout();
    const box = sceneBox(M().geometry ?? g, body.classList.contains('open')), cv = canvasEl();
    motion.play('fold', [[cv, motion.slide(f.axis, f.sign * f.size(box), 0, { dur: 260, ease: EASE.out, unit: motion.devUnit() })]], { dur: 260 });
  });
}

const panelEl = document.getElementById('panel');
let shownPanel = null; // the panel's rect as last laid out (the stage's slide starts there)
// on whole device pixels, all four edges: main's DIP can be half a device pixel at 150 % (an odd one) and a quarter at
// 125 %, and every --px inside then lands between pixels (the letter's 1 px stems doubled by the crisp cut)
const rect = (k, r) => {
  const x = motion.dev(r.x), y = motion.dev(r.y);
  for (const [v, n] of [['x', x], ['y', y], ['w', motion.dev(r.x + r.width) - x], ['h', motion.dev(r.y + r.height) - y]]) body.style.setProperty(`--${k}-${v}`, `${n}px`);
};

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
  // b5: a double click on the label renames, as everywhere else (the island drag needs 4 px of movement: a click stays one)
  tb.label.addEventListener('dblclick', () => { const id = M().active; if (id) A.choose({ action: 'rename', id }); });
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
  tb.cardBtn = btn('popout', tr('menu.card'), () => A.card()); // the reply card (main/card.js), a claude's only
  tb.menuBtn = btn('menu', tr('tb.menu'), () => { const r = tb.menuBtn.getBoundingClientRect(); A.menu('island', null, r.left, r.bottom); });
  tb.closeBtn = btn('close', tr('tb.close'), () => closePanel());
  bar.replaceChildren(span('tb-none', tr('tb.none')), tb.group, span('sep', '·'), tb.label, span('sep', '·'), tb.cwd,
    span('sep', '·'), tb.state, span('tb-fill'), document.getElementById('find'), tb.wait, tb.note, tb.mute, tb.cardBtn, tb.menuBtn, tb.closeBtn); // find.js's box
}

// a plate on the island (Task 28a: the hotkey another program holds), just over the town, as a tip. Gone after `ms` (never
// takes the mouse). act = { k, label, run } (stream l: "Abrir carpeta", "ver ayuda"): one button after the text; then the
// plate takes the mouse (hit.js: the tip zone) and a click on the button runs it and ends the plate
const plateEl = document.getElementById('plate');
let plateTimer = 0;
export function plate(text, ms = 6000, act = null) {
  const g = M().geometry, i = g?.island && sceneBox(g, body.classList.contains('open'));
  if (!i) return;
  const gone = () => out(plateEl, 'plate', () => { plateEl.hidden = true; report(); });
  plateEl.replaceChildren(bare(text));
  if (act) {
    const b = document.createElement('button');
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
  const t = terminals.find((x) => x.id === active), n = t ? waiting(list, states, active) : 0;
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
// ---- the panel's grips (overlay spec §7, Task 26b; live since the smoothness spec §5.4): the edge follows the pointer
// (WYSIWYG), xterm keeps its cols x rows meanwhile (the fit held) and a plate on the edge says what the release gives;
// the release applies it (one setPlace, then one fit = one PTY resize). A release in the auto height's magnet eases onto
// it; Esc, a blur or a change under it ease back. Double click: the maximum <-> the last size chosen, eased ----
const last = { h: null, w: null }; // the size a double click goes back to, per axis (this session)
let live = null; // the panel's rect a grip shows now (window px), over main's; null = main's
// ends a grip drag without applying it: the panel closed, or its maximum or side changed under it (layout.js, app.js)
export let cancelGrip = () => {};
// a grip drag, or its release easing: a blur then never closes the panel (app.js blurCloses)
export let gripBusy = () => false;
function grips() {
  let drag = null; // { el, grip, g, size, raw, x, y }
  let busy = false; // a release, a cancel or a double click easing or in flight: no new drag until it lands
  gripBusy = () => !!drag || busy;
  let frame = 0, ease = 0;
  const plateEl = document.getElementById('grip-plate');
  const show = (r) => { live = { ...r }; rect('panel', r); };
  // the live edge to `to` (window px, whole CSS px every frame): on the edge spring, or over dur ms on a curve. -> a
  // Promise once it's there. Reduced: at once
  const easeTo = (to, dur) => new Promise((done) => {
    cancelAnimationFrame(ease);
    const from = live, keys = ['x', 'y', 'width', 'height'];
    if (!from || motion.reduced()) { show(to); done(); return; }
    const curve = dur && bezier(EASE.out), t0 = performance.now();
    let st = Object.fromEntries(keys.map((k) => [k, { x: from[k], v: 0 }])), t = t0;
    const step = (now) => {
      const dt = (now - t) / 1000 / motion.slowK(), k = dur ? Math.min(1, (now - t0) / motion.ms(dur)) : 0;
      t = now;
      st = Object.fromEntries(keys.map((n) => [n, dur ? { x: from[n] + (to[n] - from[n]) * curve(k), done: k >= 1 } : spring(st[n], to[n], dt, SPRING.edge)]));
      if (keys.every((n) => st[n].done)) { show(to); done(); return; }
      show(Object.fromEntries(keys.map((n) => [n, Math.round(st[n].x)])));
      ease = requestAnimationFrame(step);
    };
    ease = requestAnimationFrame(step);
  });
  // main's rect again: the fit released (one fit at the new size = one resizeAll) and the clip back to the panel's own
  const settle = () => { live = null; applyLayout(); T.setDragging(false); T.setDragging(false, 'motion'); window.api.send('gripDrag', false); busy = false; };
  const end = async (commit) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(frame); frame = 0;
    plateEl.hidden = true;
    if (!d.size) { settle(); return; } // a click on the grip (no move): nothing to ease, never in a double click's way
    busy = true;
    if (!commit) { await easeTo(d.g.panel); settle(); return; }
    // a height is the person's (fit false: it holds even where the town is cut, stream v), or the snap back to the town's
    const s = d.size, sent = A.setPanel(s.axis === 'h' ? { h: s.frac, fit: !!s.fit } : { w: s.frac }).catch((e) => console.error(e)); // main re-applies the geometry
    await Promise.all([sent, easeTo(gripRect(d.g, d.grip, s))]); // the magnet: onto the auto height
    settle();
  };
  cancelGrip = () => end(false);
  // the size the release gives, inside the moving edge: cols x rows from the cell metrics now (never a fit)
  const plate = (r, axis, g) => {
    const p = T.propose?.();
    if (!p) { plateEl.hidden = true; return; }
    plateEl.replaceChildren(bare(`${p.cols}x${p.rows}`));
    plateEl.hidden = false;
    const w = plateEl.offsetWidth, h = plateEl.offsetHeight;
    const y = r.y === g.panel.y ? r.y + r.height - h - 8 : r.y + 8, x = r.x === g.panel.x ? r.x + r.width - w - 8 : r.x + 8;
    plateEl.style.left = `${motion.dev(axis === 'h' ? r.x + (r.width - w) / 2 : x)}px`;
    plateEl.style.top = `${motion.dev(axis === 'h' ? y : r.y + (r.height - h) / 2)}px`;
  };
  for (const el of document.querySelectorAll('.grip')) {
    el.addEventListener('pointerdown', (e) => {
      const g = M().geometry;
      if (e.button !== 0 || drag || busy || !g?.panelMax) return;
      el.setPointerCapture(e.pointerId);
      T.setDragging(true);
      window.api.send('gripDrag', true); // main widens the clip to the biggest panel: a growing edge stays visible
      drag = { el, grip: el.dataset.grip, g, size: null, raw: null, x: e.clientX, y: e.clientY };
      live = { ...g.panel };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.el !== el || (e.clientX === drag.x && e.clientY === drag.y && !drag.size)) return;
      // the release's size (the auto height's magnet included), and the raw one the edge shows (no jump into the magnet)
      drag.size = gripSize(drag.g, drag.grip, e.clientX, e.clientY);
      drag.raw = gripSize({ ...drag.g, panelFit: null }, drag.grip, e.clientX, e.clientY);
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        if (!drag?.raw) return;
        const r = gripRect(drag.g, drag.grip, drag.raw);
        show(r); // the panel's subtree lays out; the scene's box and xterm's cols x rows stay
        plate(r, drag.raw.axis, drag.g);
      });
    });
    el.addEventListener('pointerup', () => end(true));
    el.addEventListener('lostpointercapture', () => end(false));
    el.addEventListener('dblclick', async () => {
      const g = M().geometry;
      if (!g?.panelMax || busy || drag) return;
      const axis = el.dataset.grip === 'far' && g.side !== 'left' && g.side !== 'right' ? 'h' : 'w';
      const cur = axis === 'h' ? g.panel.height / g.panelMax.height : g.panel.width / g.panelMax.width;
      const t = toggleFrac(cur, last[axis], axis === 'h' && !!g.panelAuto);
      last[axis] = t.last;
      if (t.to === null) return;
      // held where it is while main answers, then eased to main's new rect (the clip at the biggest panel meanwhile)
      busy = true;
      live = { ...g.panel };
      T.setDragging(true, 'motion');
      window.api.send('gripDrag', true);
      try { await A.setPanel(t.to === 'fit' ? { h: 1, fit: true } : axis === 'h' ? { h: Math.round(t.to * 1000) / 1000, fit: false } : { w: Math.round(t.to * 1000) / 1000 }); }
      catch (e) { console.error(e); }
      const to = M().geometry?.panel;
      if (to) await easeTo(to, DUR.base);
      settle();
    });
  }
  addEventListener('blur', () => end(false));
  // capture phase: the Esc that cancels a grip drag never reaches the terminal
  addEventListener('keydown', (e) => { if (drag && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } }, true);
}

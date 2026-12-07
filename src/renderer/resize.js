// The island's custom size (overlay spec §5 "A medida", Task 27b): a pixel frame with grips on the free edges (never the
// docked one). Two ways in, the same drag:
// - by menu ("Ajustar tamaño"): the whole frame shows until Enter, Esc or a click outside (it takes the keyboard for
//   Enter/Esc; losing it is a click outside too);
// - direct: the pointer resting 150 ms inside the 6 px band of a free edge shows that edge's grip (hit.js calls track()),
//   and only then the band takes the mouse (zone 'frame'): a click passing through sooner still reaches the desktop.
// A drag moves only a guide (snapped to the presets and the work area's edges, shared/frame.js) and a plate naming what
// will apply; the release stores it (one setPlace = one bake). While a frame shows, main spans the window over the work
// area ('frame' on), so the guide can go anywhere there. Never imports app.js.
import { bare } from './crisp.js';
import { freeEdges, edgeAt, frameRect, placeOfRect } from '../shared/frame.js';
import { t as tr } from '../shared/i18n.js';
import { gridKeyframes, EASE } from '../shared/motion.js';
import * as motion from './motion.js';
import { idoc, isle } from './island.js';

// the frame lives in the island's window (island.js)
const body = idoc.body;
const box = idoc.getElementById('frame');
const guide = idoc.getElementById('frame-guide');
const plate = idoc.getElementById('frame-plate');
const grips = [...box.querySelectorAll('.fgrip')];
let M, api, redecide = () => {};
let menuMode = false, hadFocus = false, gotFocus = false;
let armed = null, waiting = null, armTimer = 0; // direct mode: the edge shown, the edge being waited on
let drag = null; // { edge, el, id, off: the edge minus the pointer at the press, last }
let expanded = false; // this file asked main for the work-area window

const geo = () => M().geometry;
const free = () => { const g = geo(); return g ? freeEdges(g.dock, g.docked) : []; };
const expand = (on) => { if (on !== expanded) { expanded = on; api.send('frame', on); } };

function render() {
  const f = free();
  body.classList.toggle('framing', menuMode);
  for (const el of grips) {
    el.classList.toggle('free', f.includes(el.dataset.edge));
    el.classList.toggle('on', el.dataset.edge === armed || el.dataset.edge === drag?.edge);
  }
  redecide(); // the band under a still pointer is ours (or not) from now
}

// ---- menu mode ----
export function enter() {
  if (menuMode || !geo()) return;
  menuMode = true;
  hadFocus = gotFocus = idoc.hasFocus();
  expand(true);
  api.send('islandFocus', 'press'); // Enter and Esc must reach us (and never the terminal: the capture handler below); a person's menu pick
  render();
}
export function leave() {
  if (!menuMode) return;
  menuMode = false;
  end(false);
  expand(false);
  if (!hadFocus) api.send('islandFocus', false); // the app that had the keyboard gets it back
  render();
}

// ---- direct mode: hit.js reports the pointer (null = it left) and the zone under it ----
export function track(x, y, zone) {
  if (menuMode || drag) return;
  const g = geo();
  const edge = x != null && g && ['canvas', 'none', 'frame'].includes(zone) ? edgeAt(g.island, x, y, free()) : null;
  if (edge === armed) return;
  if (armed) { armed = null; render(); }
  if (edge === waiting) return;
  clearTimeout(armTimer);
  waiting = edge;
  if (edge) armTimer = setTimeout(() => { waiting = null; armed = edge; render(); }, 150);
}
export const zoneArmed = () => armed;

// ---- the drag ----
function down(e) {
  if (e.button !== 0 || drag) return;
  e.preventDefault(); e.stopPropagation(); // never an island drag, never the terminal's focus
  const el = e.currentTarget, edge = el.dataset.edge, i = geo().island;
  try { el.setPointerCapture(e.pointerId); } catch {}
  // the grip is 6 px wide: the edge keeps its distance to the pointer (never a jump on the first move). Client coords may
  // shift when the window grows (expand), but the pointer and the edge shift together
  const off = { top: i.y - e.clientY, bottom: i.y + i.height - e.clientY, left: i.x - e.clientX, right: i.x + i.width - e.clientX }[edge];
  drag = { edge, el, id: e.pointerId, off, last: null, sx: e.screenX, sy: e.screenY, moved: false };
  expand(true);
  render();
}
function move(e) {
  if (!drag) return;
  // a still click stores nothing: expand() regrows the window and Chromium sends a pointermove with shifted client
  // coords before the new geometry lands, which read as a resize to a bogus rect. So: no move counts before the framed
  // geometry is here (its client coords and its island agree again), nor while the pointer hasn't left the press (screen
  // coords don't shift with the window)
  const g = geo();
  if (!g?.framing) return;
  if (!drag.moved && Math.abs(e.screenX - drag.sx) < 3 && Math.abs(e.screenY - drag.sy) < 3) return;
  drag.moved = true;
  // the island never moves on screen while the window grows: its rect and the pointer are read in the same window
  const r = frameRect(g.island, drag.edge, { x: e.clientX + drag.off, y: e.clientY + drag.off }, g.area, g.presets);
  // the guide eases into a snap (a preset, a work-area edge) and out of it (60 ms, whole device px): a jump of up to 12 px
  // otherwise. Moves after that (the snap's own 60 ms) keep easing from where it shows; then it follows 1:1
  const snapped = `${r.preset ?? ''}|${r.rect.x},${r.rect.y},${r.rect.width},${r.rect.height}`, was = drag.last;
  const snap = was && (was.preset ?? null) !== (r.preset ?? null);
  if (snap) drag.snapAt = performance.now();
  if (was && !motion.reduced() && performance.now() - (drag.snapAt ?? -1e9) < 60 && drag.shown !== snapped) {
    const c = isle.getComputedStyle(guide), from = ['left', 'top', 'width', 'height'].map((k) => parseFloat(c[k]));
    motion.play('frame-snap', [[guide, gridKeyframes('r', from, [r.rect.x, r.rect.y, r.rect.width, r.rect.height], { dur: motion.ms(60), ease: EASE.out, unit: motion.devUnit(isle),
      fmt: ([x, y, w, h]) => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }) })]], { dur: 60 });
  } else if (drag.shown !== snapped) motion.stop('frame-snap');
  drag.shown = snapped;
  drag.last = r;
  body.classList.add('framedrag');
  Object.assign(guide.style, { left: `${r.rect.x}px`, top: `${r.rect.y}px`, width: `${r.rect.width}px`, height: `${r.rect.height}px` });
  plate.replaceChildren(bare(r.preset ? tr(`size.${r.preset}`) : `${r.pct} %`));
  Object.assign(plate.style, { left: `${Math.round(r.rect.x + r.rect.width / 2 - plate.offsetWidth / 2)}px`, top: `${Math.round(r.rect.y + r.rect.height / 2 - plate.offsetHeight / 2)}px` });
}
// commit = store what the guide shows; else it just ends. Main hears the frame end after the place is stored: one bake
async function end(commit) {
  if (!drag) return;
  const d = drag, g = geo();
  drag = null;
  body.classList.remove('framedrag');
  try { d.el.releasePointerCapture(d.id); } catch {}
  armed = null;
  if (commit && d.last) {
    const r = d.last, place = r.preset === 'full' ? { preset: 'full' } : { ...placeOfRect(r.rect, g.area, g.vertical, g.docked), preset: r.preset };
    try { await api.invoke('setPlace', place); } catch (e) { console.error(e); }
  }
  if (!menuMode) expand(false);
  render();
}

export function init({ model, api: a, redecide: r }) {
  M = model; api = a; redecide = r;
  for (const el of grips) el.addEventListener('pointerdown', down);
  isle.addEventListener('pointermove', move);
  isle.addEventListener('pointerup', () => end(true));
  isle.addEventListener('pointercancel', () => end(false));
  // capture phase: Enter and Esc end the menu mode (Esc first cancels a drag) and never reach the terminal
  isle.addEventListener('keydown', (e) => {
    if (!(drag && e.key === 'Escape') && !(menuMode && (e.key === 'Enter' || e.key === 'Escape'))) return;
    e.preventDefault(); e.stopPropagation();
    if (drag && e.key === 'Escape') end(false); else leave();
  }, true);
  // a press anywhere but a grip leaves the menu mode (the press itself goes on); so does losing the keyboard
  idoc.addEventListener('pointerdown', (e) => { if (menuMode && !e.target.closest('.fgrip')) leave(); }, true);
  // only a blur after we really had the keyboard: the island menu's own hand-back may land just after enter()
  isle.addEventListener('focus', () => { if (menuMode) gotFocus = true; });
  isle.addEventListener('blur', () => { if (drag) end(false); if (gotFocus) leave(); });
}

export const state = () => ({ menu: menuMode, armed, dragging: !!drag, expanded });

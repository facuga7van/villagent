// Click-through and the island drag, the DOM side (overlay spec §3, §4; Task 25). The rule itself is pure
// (src/shared/hit-rule.js); this file finds the zone under the pointer, asks the scene once per move, and tells main
// only when the answer changes. Main moves the window during a drag; this file only says when it starts and ends.
import { decide } from '../shared/hit-rule.js';
import { dragKind, dragged } from '../shared/pan.js';
import * as scene from './scene/scene.js';
import * as frame from './resize.js';
import { reduced, play, running, devUnit, dev } from './motion.js';
import { gridKeyframes, DUR, EASE } from '../shared/motion.js';

const body = document.body;
let api, through = () => true, noDrag = () => false;
let hitOn = false; // what main was last told (false = it ignores the mouse)
let last = null; // the last pointer position: re-decided when the scene moves under a still pointer, or after a rearm
let pressed = false; // a press that began in THIS document (another app's drag passing over never counts)
let pending = null, moving = false, swallow = false; // the island drag: pressed, past 4 px, its closing click
let panning = false; // stream v: a drag on a cut town's ground pans it instead (scene.panStart), past the same 4 px

// the zone under a client point. A closed panel is visibility: hidden, so elementFromPoint never returns it
function zoneOf(el) {
  if (!el || el === body || el === document.documentElement) return 'none';
  if (el.closest('.rename')) return 'rename';
  if (el.closest('#tip, #plate.act')) return 'tip'; // a first-time tip's plate (Task 34): a click dismisses it; a plate with a button (stream l)
  if (el.closest('#frame')) return 'frame'; // a size grip (only hit once it shows: resize.js)
  if (el.closest('#strip')) return 'strip';
  if (el.closest('#scene')) return 'canvas';
  if (el.closest('#panel')) return 'panel'; // grip, title bar, terminal (the strip is its own zone, above)
  return 'none';
}

// what a point is (the driver reads it too): its zone, the scene's hit there (asked once), and the rule's answer
export function at(x, y) {
  const zone = zoneOf(document.elementFromPoint(x, y)), sceneHit = zone === 'canvas' ? scene.hit(x, y) : null;
  return { zone, sceneHit, on: decide({ dragging: pressed || moving || panning, zone, sceneHit }) };
}

// decide the last pointer position again: on every move, every scene frame where something moved, a change of the
// model (geometry, collapse, the panel opening or closing), after a rearm and when a drag ends
export function redecide() {
  if (!last) return;
  const r = at(last.x, last.y);
  // the size grip of an edge band, after 150 ms of rest; never over the town itself (stream w: the box is the town, its
  // edge is ground a press drags)
  if (!pressed && !moving && !panning) frame.track(last.x, last.y, r.sceneHit ? 'town' : r.zone);
  scene.hover(r.sceneHit); // the hover outline follows the same answer: one scene hit per move
  if (!through()) return; // ui.windowMode (opaque): always interactive, main isn't ignoring (a rearm on the way back resets hitOn)
  if (r.on !== hitOn) { hitOn = r.on; api.send('hit', r.on); }
}

// ---- the island drag: a press on island ground or the title bar, then 4 px of movement; below that it's a click ----
// stream v: on a CUT town (the view shows part of it) a drag on its ground pans the view instead; the title bar always
// moves the window (shared/pan.js dragKind). A pan never asks for the focus (app.js only does for the panel or a villager)
function grab(e) {
  swallow = false; // a stale one (a drag whose up landed nowhere) must never eat this click
  pending = null;
  if (e.button !== 0 || moving || panning) return;
  // the title bar, or the isla mini's strip (Task 26c: it drags and docks like the island); below 4 px it's a click
  // (never from a mark, a group name or the overflow cue: those drag inside the strip, a4)
  const t = e.target, bar = t.closest('#titlebar') ?? (body.classList.contains('collapsed') && !t.closest('.mark, .gname, .edge, .sbar') ? t.closest('#strip') : null);
  const ground = !bar && !!t.closest('#scene') && scene.solidAt(e.clientX, e.clientY);
  const kind = dragKind({ bar: !!bar && !t.closest('input, button'), ground, cut: ground && scene.cut(), noDrag: noDrag() });
  if (!kind) return;
  pending = { kind, x: e.clientX, y: e.clientY, el: bar ?? t.closest('#scene'), id: e.pointerId };
}
// the island drag's pace (spec §5.1): one tick per frame the pointer moved in, at the frame's rAF (vsync), and main moves
// the window to the cursor then. Never a timer: a 16 ms one beats against 144 Hz (two moves in a frame, then none)
// The stage (spec §5.1 P2): inside the monitor no window moves; the page itself follows the pointer (the body's
// translate, whole device px, in the frame the pointer moved: no IPC in between), main only answers the magnet. stage =
// { x, y }, the press, while one runs; landing = where the page showed at the drop, until main's new geometry lands it
let tickRaf = 0, stage = null, landing = null, landEdge = null;
const tick = (t) => {
  tickRaf = 0;
  if (!moving) return;
  if (stage) body.style.translate = `${dev(last.x - stage.x)}px ${dev(last.y - stage.y)}px`;
  api.send('dragTick', t);
};
function follow(e) {
  if (panning) { scene.panDrag(e.clientX - pending.x, e.clientY - pending.y); return; }
  if (moving) { if (!tickRaf) tickRaf = requestAnimationFrame(tick); return; }
  if (!pending || !dragged(e.clientX - pending.x, e.clientY - pending.y)) return;
  try { pending.el.setPointerCapture(pending.id); } catch {} // a fast drag out of the window keeps its pointer
  if (pending.kind === 'pan') {
    if (!scene.panStart()) { pending = null; return; } // the town became whole under the press: a click after all
    panning = true;
    scene.panDrag(e.clientX - pending.x, e.clientY - pending.y); // from the press point: the first 4 px count too
  } else {
    moving = true;
    stage = inStage() ? { x: pending.x, y: pending.y } : null;
    api.send('dragStart', { x: pending.x, y: pending.y }); // the press point: main keeps it under the cursor
  }
  redecide(); // rule 1: ours until the drop
}
function drop() {
  if (panning) { panning = false; pending = null; swallow = true; scene.panEnd(); redecide(); return; } // the view stays there
  pending = null;
  if (!moving) return;
  moving = false; swallow = true;
  if (stage) { const [x = '0', y = '0'] = (body.style.translate || '0 0').split(' '); landing = { x: parseFloat(x) || 0, y: parseFloat(y) || 0 }; stage = null; }
  api.send('dragEnd');
  redecide();
}

// main's magnet: a guide line on the dock edge the island would snap to; a docked drop settles in 2 frames
function magnet({ edge, drop: dropped } = {}) {
  if (edge && !dropped) body.dataset.magnet = edge; else delete body.dataset.magnet;
  if (!dropped || !edge || reduced()) return;
  if (running('land')) { landEdge = edge; return; } // the bump when the landing slide arrives
  body.classList.remove('settle-top', 'settle-bottom');
  void body.offsetWidth; // restart the animation on a second drop in a row
  body.classList.add(`settle-${edge}`);
}

let inStage = () => false;
export function init(o) {
  api = o.api; through = o.through; noDrag = o.noDrag; inStage = o.stage ?? inStage;
  addEventListener('mousemove', (e) => { last = { x: e.clientX, y: e.clientY }; redecide(); });
  // the pointer left the window: nothing of ours under it (a drag of ours keeps the mouse, rule 1)
  document.addEventListener('mouseleave', () => {
    last = null;
    scene.hover(null);
    frame.track(null);
    if (through() && hitOn && !pressed && !moving) { hitOn = false; api.send('hit', false); }
  });
  document.addEventListener('mousedown', () => { pressed = true; }, true);
  addEventListener('mouseup', () => { pressed = false; redecide(); }, true);
  document.addEventListener('pointerdown', grab, true);
  addEventListener('pointermove', follow);
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  document.addEventListener('lostpointercapture', drop);
  // only while the panel has focus: a non-focusable window never blurs (main's button check is the failsafe)
  addEventListener('blur', () => { pressed = false; drop(); });
  // Esc ends a drag, and never reaches xterm (it would interrupt claude)
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && (moving || panning)) { e.preventDefault(); e.stopPropagation(); drop(); } }, true);
  // the click that ends a drag is no click: a drop over a villager must not switch to it
  addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); } }, true);
  body.addEventListener('animationend', () => body.classList.remove('settle-top', 'settle-bottom'));
  // main went back to ignoring (a rearm, back to overlay mode): forget the cached answer and decide again where the
  // pointer is, or the first click after a dialog lands in the app underneath. A drag claims the mouse back (rule 1)
  api.on('rearm', () => { hitOn = false; redecide(); });
  api.on('magnet', magnet);
  scene.onMoved(redecide);
}

// main's geometry after an in-stage drop (app.js, before the layout applies it): the page shows the island where it was
// dropped; it slides from there to its new place (a docked drop: the last px into the dock; a drop past the work area:
// back inside), then the bump. A carry (main went back to moving the window): the page's translate goes
export function geometry(prev, g) {
  if (stage && !g?.stage) { stage = null; body.style.translate = ''; return; }
  if (!landing || !prev?.island || !g?.island) return;
  const l = landing, d = { x: prev.island.x + l.x - g.island.x, y: prev.island.y + l.y - g.island.y };
  landing = null;
  body.style.translate = '';
  const u = devUnit(), q = (v) => Math.round(v / u) * u;
  if ((!q(d.x) && !q(d.y)) || reduced()) return;
  const kf = gridKeyframes('translate', [q(d.x), q(d.y)], [0, 0], { dur: DUR.base, ease: EASE.out, unit: u, fmt: ([x, y]) => `${x}px ${y}px` });
  play('land', [[body, kf]], { dur: DUR.base, frame: redecide }).then((ok) => { if (ok && landEdge) { const e = landEdge; landEdge = null; magnet({ edge: e, drop: true }); } });
}
export const dragging = () => moving;
export const panningNow = () => panning;

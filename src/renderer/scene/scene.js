// The village scene (spec §4, §4.1, §4.3, §4.5; plan Tasks 15-17). One canvas: everything is drawn in LOGICAL
// pixels into a small buffer, then blitted at an integer scale into a backing store in DEVICE pixels, so every
// sprite, glyph and letter sits on the same grid (no fractional scale, no smoothing). Art comes only from sprites.js;
// where things go from village.js (the layout interface); how villagers behave from villagers.js.
// Loop: rAF while someone walks; otherwise a timer to the next frame change (8 fps animations, the z's, a wait that
// ends); nothing at all when everything is still, hidden, collapsed or too short to draw.
// The desktop overlay (overlay spec §3, §5): the scene is an island. Its box is #scene, placed by layout.js at main's
// geometry.island; nothing outside what the layout paints is drawn (transparent), and a 1-bit mask of the baked
// ground tells click-through where the island is.
import { bare } from '../crisp.js';
import { townView, villagerList } from './town-view.js';
import * as G from './growth.js';
import * as Amb from '../../shared/village/ambient.js';
import { ambienceOf, nextChange } from '../../shared/village/ambience.js';
import { themeOf, uiVars } from '../../shared/themes.js';
import MANIFEST from '../../../assets/manifest.json' with { type: 'json' };
import { offView } from '../strip.js';
import { zees } from './zees.js';
import STAMPS from '../../../assets/stamps.json' with { type: 'json' };
import * as mask from '../../shared/mask.js';
import * as B from '../../shared/villagers.js';
import { markTitle, BANG_BUBBLE } from '../glyphs.js';
import { BUBBLE, FEET, FIGURE, boxAt } from '../../shared/village/geom.js';
import { label, numberOf, groupTarget, queue } from '../../shared/order.js';
import * as menu from '../menu.js';
import * as sprites from './sprites.js';
import { createHold } from '../plates.js';
import * as crewOf from '../../shared/apprentices.js';
import { t as tr } from '../../shared/i18n.js';
import { idoc, isle } from '../island.js';
import { clampScroll, dragScroll, wheelPan, followStep, cameraStep, flingVelocity, glideStep } from '../../shared/pan.js';
import { reduced, onReduced, slowK, play } from '../motion.js';
import { ART_FPS, markerExit, bayer, gridKeyframes, DUR, EASE } from '../../shared/motion.js';

// both from ENDESGA 32, the pack's palette (visual-direction §4.1): the outline ink and its lightest grey (--text-strong)
const INK = '#181425', HOVER = '#ffffff';

// the town lives in the island's window (island.js): its document, its DPR, frames and listeners
const wrap = idoc.getElementById('scene');
const cv = wrap.querySelector('canvas');
const ctx = cv.getContext('2d');
const buf = idoc.createElement('canvas');
const bx = buf.getContext('2d');
const tip = idoc.getElementById('scene-tip');

let M, A, art = null, measure = null, view = null, F = null;   // the town (town-view.js: once per groups and terminals), its fit
let W = 0, H = 0, S = 2, dpr = 1, cssW = 0, cssH = 0, watchedDpr = 0, scrollX = 0, scrollW = 0, scrollY = 0, scrollH = 0, tiny = false;
// three layers (generator spec §10): back = the ground and the objects whose foot is above every walk region, baked;
// middle = villagers and every other object (animated ones included), y-sorted per frame; front = the labels, baked
let L = null, back = null, front = null, solidMask = null, statics = [], colorOf = new Map(), layoutSig = '';
const world = B.world(), warmed = new Set();
let raf = 0, timer = 0, last = 0, lastWait = 0, minimized = false, frames = 0, bakes = 0, hoverId = null, pressId = null;
let nextAt = Infinity; // filled while drawing: the soonest frame change of anything animated
let moved = null; // hit.js: decide again under a still pointer when something moved (overlay spec §3)
// Task 71: the 1..9 plates only while Ctrl is held (plates.js); platesDrawn = how many the last frame drew (the driver)
const hold = createHold();
let holdTimer = 0, platesDrawn = 0;
// Task 70: apprentices (apprentices.js). crew: id -> { id, parent, desc, x, y, path, leg, face, bench, leaving, t0 };
// more: parent id -> its "+N"; nav = the layout's grid and free(); hoverApp = the apprentice under the pointer
const crew = new Map(), more = new Map();
let nav = null, hoverApp = null, crewDrawn = 0;
// Task 68: growth on screen (growth.js). grow = { t0, P: the change's plan, stage } while a change animates (F, the fit,
// is held until it ends); deferred = a change waits for a closed terminal's villager to walk in; laidT = the town of L,
// needT = the one main sizes the box for (the new town only once it stands); pan = { from, to, t0 } while a panned
// view scrolls to the active neighborhood (panFocus), offSig = the villagers it doesn't show (the strip marks them)
let unsized = false; // stream w: the first layout waits for a box sized to the town (layout)
let grow = null, deferred = false, laidT = null, needT = null, pan = null, panFocus = null, offSig = '';
// stream v: the cut town moved by hand (hit.js's drag on its ground, the wheel). manual = { active }: the pan holds until
// the active terminal changes (followStep); grab0 = the scroll at the drag's press; panSeen = the active terminal the
// view last answered to (a new one out of the view: the view goes to it)
let manual = null, grab0 = null, panSeen;
// the motion (spec §5.6): pan = { kind: 'camera', x, y, vx, vy, to, t } (a spring: follow, a wheel notch, growth's slide)
// or { kind: 'glide', x, y, vx, vy, t } (a flick's inertia); float state, draw() shows Math.round. grabbed = the drag's
// last 100 ms of (scroll, time) for the flick; wheelRest = a touchpad's fraction of a pixel not shown yet
let grabbed = [], wheelRest = { x: 0, y: 0 };
// the active villager's pointer drops onto it (spec §5.3): ptrId = whose, ptrAt = when it changed
let ptrId, ptrAt = -Infinity;
// a marker going away lifts 1 art px, then it's gone (spec §5.13): id -> { name, loud, t0 } of the one that went
const markerWas = new Map(), exits = new Map();
// waitBox = { geo, timer }: a change waits for main to grow the box first (the town keeps its pixels in the bigger one)
let waitBox = null, lastBox = null; // lastBox: how main grew the box for the last change, and the slide it took (AUTO)
// Task 53: the village debug overlay (debug.js, imported only with ALDEA_VILLAGE_DEBUG); refAt = the reference box F10 picked
// (0: the real one); seed = the village seed on screen
let dbg = null, refAt = 0, seed = 7;
// Task 51: ambient life (ambient.js): its state on the scene's clock, and each animated object's actor (animals, trees)
let amb = null, ambOf = new Map();
// Task 52: the moment and season on screen (ambience.js), the timer to the next change, the clock the driver fixed
// (ALDEA_NOW, __t.clock) and which groups have someone awake (their windows lit at night)
let light = { moment: 'day', season: 'summer' }, lightTimer = 0, clockAt = null, awake = '';

const now = () => performance.now() / 1000;
const frozenMotion = reduced; // the system's Animation effects off, or ui.motion false (motion.js: one read)

let snapping = false; // sceneAt: villagers land on their new places at once (a shot never catches them walking over)
const env = () => ({ frozen: snapping || frozenMotion(), hairs: art.hairs, skins: art.skins, tool: (n) => art.tool(n), aging: M().ui?.aging !== false });
// the aging feature: what sprites.js draws for v (its look, aged and marked) and the buildings someone compacts inside
const lookOf = (v) => (v.age || v.marks ? { ...v.look, age: v.age, marks: v.marks } : v.look);
let memories = new Set();
const memoriesNow = () => new Set([...world.V.values()].filter((v) => v.compact && v.home === 'inside').map((v) => B.homeBuilding(world, v)?.id).filter(Boolean));

export async function init({ model, onChange, actions }) {
  M = () => { const m = model(); return { ...m, list: villagerList(m) }; }; // loose terminals: the plaza's lot (groups design 1.A)
  A = actions;
  art = await sprites.load({ missing: M().art === 'missing', docs: [...new Set([document, idoc])] });
  // text = a label plate's width (the name + its color chip and ends, plate() below); catalog = the generator's stamps
  measure = { size: (n) => art.size(n), text: (s) => art.textWidth(s) + 16, roof: (c) => art.roof(c), catalog: STAMPS };
  view = townView(measure);
  clockAt = M().clock ?? null;
  retheme(true);
  ambience(true);
  if (M().villageDebug) {
    dbg = (await import('./debug.js')).create({ art, measure });
    for (const w of new Set([window, isle])) w.addEventListener('keydown', debugKey, true);
  }
  reportNeed();
  // layout.js's reflow() already resized for a geometry change: the observer only catches what it didn't (one bake
  // per size change, Task 27a)
  new isle.ResizeObserver(() => { if (wrap.clientWidth !== cssW || wrap.clientHeight !== cssH) resize(); }).observe(wrap);
  window.api.on('hidden', () => { minimized = true; stop(); endDissolve(); });
  window.api.on('shown', () => { minimized = false; resize(); });
  onReduced(() => wake());
  onChange(() => { sync(); wake(); });
  menu.setSceneTarget(hitMenu);
  // the scene never takes focus itself (spec §8): a villager click is an action (app.js: it opens, switches, closes or
  // focuses the panel)
  // the well (groups design 2.F): a click opens the project picker, sin grupo by default
  wrap.addEventListener('click', (e) => { const v = hit(e.clientX, e.clientY); if (v?.kind === 'terminal') A.pick(v.id); else if (v?.kind === 'well') A.newPick('well'); else if (v?.kind === 'group') { const id = groupTarget(M().list, M().states, v.id); if (id) A.pick(id); } });
  // hover comes from hit.js (one scene hit per mouse move, shared with click-through)
  wrap.addEventListener('mouseleave', () => { press(null); if (wellHover) { wellHover = false; redraw(); refreshTip(); } });
  wrap.addEventListener('pointerdown', (e) => { const v = e.button === 0 && hit(e.clientX, e.clientY); press(v?.kind === 'terminal' ? v.id : null); });
  isle.addEventListener('pointerup', () => press(null));
  // Ctrl anywhere in Villagent: the keyboard is the terminal window's, or the island's under a menu
  for (const w of new Set([window, isle])) {
    w.addEventListener('blur', () => { press(null); if (hold.blur()) redraw(); });
    for (const type of ['keydown', 'keyup']) w.addEventListener(type, onCtrl, true); // capture: before xterm or a text box
  }
  // the wheel over a cut town pans it (stream v): up and down, Shift sideways; a pan by hand (held: follow()). Never
  // the focus: a wheel event takes none
  wrap.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return sizeStep(e);
    if (!cut()) return;
    e.preventDefault();
    wheel(e);
  }, { passive: false });
  wrap.addEventListener('animationend', () => wrap.classList.remove('pop'));
  resize();
}

// Ctrl+wheel over the island (spec §5): the next preset up (wheel up) or down, one step per 200 ms; main picks it
let stepAt = 0;
function sizeStep(e) {
  e.preventDefault(); // Chromium never zooms
  if (!e.deltaY || e.timeStamp - stepAt < 200) return;
  stepAt = e.timeStamp;
  window.api.send('sizeStep', e.deltaY < 0 ? 1 : -1);
}

// ---- geometry ----
// the box is #scene's content box (= geometry.island); the scale is pickScale's (overlay spec §5): the biggest S in the
// villager-size range that fits the layout's need. Too short even at 1x: only the strip shows
function resize() {
  if (!art) return;
  dpr = isle.devicePixelRatio || 1;
  if (dpr !== watchedDpr) { // a move to a monitor with another scale (may not fire a resize)
    watchedDpr = dpr;
    isle.matchMedia(`(resolution: ${dpr}dppx)`).addEventListener('change', resize, { once: true });
  }
  if (waitBox) { boxed(); return; } // the box a waiting change asked for
  const ref = refAt && dbg.REFS[refAt - 1];
  cssW = ref ? ref[1] : wrap.clientWidth; cssH = ref ? ref[2] : wrap.clientHeight;
  if (!cssW || !cssH) return;
  const was = W && `${W}x${H}x${S}`, prev = shown();
  if (!fit(cssW, cssH, dpr)) return;
  align();
  if (was && was !== `${W}x${H}x${S}`) reframe(prev);
  if (!minimized) { B.place(world, env()); draw(now()); }
  wake();
  moved?.(); // a new size, scale or mask under a still pointer
}
// the scale, the canvas and the layout for a scene of cssW x cssH at dpr. false = too short: strip only
const boxOf = (cw, ch, d) => ({ boxW: cw, boxH: ch, scaleFactor: d, figureH: art.figureH, size: M().ui.villagerSize });
function fit(cw, ch, d) {
  const before = F, p = F = view.fit(M(), boxOf(cw, ch, d)) ?? { S: 2, w: Math.floor(cw * d / 2), h: Math.floor(ch * d / 2) };
  tiny = p.S === 0;
  wrap.classList.toggle('tiny', tiny);
  if (tiny) { stop(); tip.hidden = true; grow = null; return false; }
  sizeCanvas(p, d);
  layout(before);
  sync();
  return true;
}
// land the canvas on a whole device pixel (125%: the village may start at y = 400.4 device px)
function align() {
  const r = wrap.getBoundingClientRect();
  cv.style.transform = `translate(${-((r.left * dpr) % 1) / dpr}px, ${-((r.top * dpr) % 1) / dpr}px)`;
  onScreen = placeNow();
}
// layout.js after a geometry change or a collapse: maybe the same size in another place (no ResizeObserver call)
export function reflow() {
  if (!art) return;
  if (wrap.clientWidth !== cssW || wrap.clientHeight !== cssH || (isle.devicePixelRatio || 1) !== dpr) resize();
  else { align(); wake(); laid(); }
}
// a new layout installed or the same one moved (a growth, a new box, a drag): a plate over the island follows (tips.js)
let laid = () => {};
export const onLaid = (fn) => { laid = fn; };

// ---- a new fit on screen (the smoothness spec §5.5, superseding Task 27a's 3-frame pop). shown() = what the screen
// shows now, taken before a fit: the canvas copied into the ghost, its place on the work area (window-independent: the
// window may have moved), its scale and the town's origin. reframe(prev) after the fit:
//   another scale (the villagers grow or shrink): the old town dissolves into the new one in a 4x4 ordered dither at the
//     coarser art grid, 4 levels over the middle of 260 ms; every pixel is old or new, never a mix (no scaling, no blur)
//   the same scale, the town elsewhere in its box: it slides rigidly from where it was (260 ms, eased, whole device px)
// Reduced motion: a hard swap (pop() skips there, as before; it stays the fallback when there's nothing to dissolve from)
const ghost = idoc.createElement('canvas');
ghost.id = 'ghost';
wrap.parentElement.after(ghost);
const gx = ghost.getContext('2d');
let dissolve = null; // { t0, level, cell, off: the ghost's origin from the live canvas's (device px) }
// the dissolve: 340 ms, eased; its 4 dither levels over the middle (both copies travel together the whole time)
const DISSOLVE = 340, LEVELS = [0.085, 0.143, 0.197, 0.255], MASKS = bayer(4);
// onScreen: where the canvas was at its last align() (a layout or a move); by the time a resize runs the CSS already
// moved the box, but the canvas still holds the old pixels: those are copied, that place is used
let onScreen = null;
function placeNow() {
  if (!W || tiny || !L) return null;
  const r = cv.getBoundingClientRect(), a = M().geometry?.area ?? { x: 0, y: 0 };
  // (a slide in flight: the rect is where it shows now, its translate included: a retarget, never a jump)
  return { S, dpr, x: r.left - a.x, y: r.top - a.y, w: r.width, h: r.height, town: L.offset && !F?.pan ? townAt(r.left - a.x, r.top - a.y) : null, mid: midAt(r.left - a.x, r.top - a.y) };
}
// the middle of what the town draws (its bounds) on the work area, for a canvas at (x, y): the anchor a dissolve aligns
const midAt = (x, y) => (L?.bounds ? { x: x + ((L.bounds.x + L.bounds.w / 2 - Math.round(scrollX)) * S) / dpr, y: y + ((L.bounds.y + L.bounds.h / 2 - Math.round(scrollY)) * S) / dpr } : null);
function shown() {
  if (!W || tiny || minimized || !L || !art || !onScreen) return null;
  if (dissolve) { endDissolve(); draw(now()); } // a second change mid-dissolve: from the new town, whole
  ghost.width = cv.width; ghost.height = cv.height; gx.clearRect(0, 0, ghost.width, ghost.height); gx.drawImage(cv, 0, 0);
  return onScreen;
}
// the town's origin on the work area for a canvas at (x, y)
const townAt = (x, y) => ({ x: x + ((L.offset.x - Math.round(scrollX)) * S) / dpr, y: y + ((L.offset.y - Math.round(scrollY)) * S) / dpr });
function reframe(prev) {
  endDissolve();
  if (!prev || frozenMotion() || prev.dpr !== dpr) { pop(); return; }
  const r = cv.getBoundingClientRect(), a = M().geometry?.area ?? { x: 0, y: 0 }, dev = (v) => Math.round(v * dpr);
  if (prev.S !== S) {
    // the ghost where the old canvas was on screen; the dither's cells on the live canvas's device grid. Both copies travel
    // together, the old town's middle onto the new one's (the new canvas starts where the old town was): every frame they
    // overlap, and only the pixel scale dithers from one to the other. In whole art px of the coarser scale, on one offset
    // (the cells stay aligned)
    const cell = startDissolve(prev, r, a);
    const to = midAt(r.left - a.x, r.top - a.y), u = cell / dpr, q = (v) => Math.round(v / u) * u;
    const d = prev.mid && to && { x: q(prev.mid.x - to.x), y: q(prev.mid.y - to.y) };
    if (d && (d.x || d.y)) {
      const kf = (from, end) => gridKeyframes('translate', from, end, { dur: DISSOLVE * slowK(), ease: EASE.inOut, unit: u, fmt: ([x, y]) => `${x}px ${y}px` });
      wrap.classList.add('gliding');
      play('town', [[cv, kf([d.x, d.y], [0, 0])], [ghost, kf([0, 0], [-d.x, -d.y])]], { dur: DISSOLVE, frame: () => moved?.() }).then(() => wrap.classList.remove('gliding'));
    }
    wake();
    return;
  }
  const to = prev.town && L.offset && !F?.pan ? townAt(r.left - a.x, r.top - a.y) : null;
  const d = to && { x: dev(prev.town.x - to.x) / dpr, y: dev(prev.town.y - to.y) / dpr };
  if (!d || (!d.x && !d.y)) return;
  wrap.classList.add('gliding'); // the canvas may start outside its new box: shown whole while it slides in
  play('town', [[cv, gridKeyframes('translate', [d.x, d.y], [0, 0], { dur: DUR.long * slowK(), ease: EASE.inOut, unit: 1 / dpr, fmt: ([x, y]) => `${x}px ${y}px` })]], { dur: DUR.long, frame: () => moved?.() })
    .then(() => wrap.classList.remove('gliding'));
}
// the dissolve's start: the ghost (shown()'s copy) where the old canvas was, dithered away at the coarser art grid -> its cell
function startDissolve(prev, r, a) {
  const dev = (v) => Math.round(v * dpr), cell = Math.max(prev.S, S);
  Object.assign(ghost.style, { display: 'block', left: `${prev.x + a.x}px`, top: `${prev.y + a.y}px`, width: `${prev.w}px`, height: `${prev.h}px` });
  dissolve = { t0: now(), level: 0, cell, off: { x: dev(prev.x + a.x - r.left), y: dev(prev.y + a.y - r.top) } };
  return cell;
}
// stream x: the same pixel dissolve from the town as it was (prev = shown()) to the town redrawn in place (a new theme).
// Reduced motion, or nothing on screen to dissolve from: a hard swap
function crossfade(prev) {
  endDissolve();
  if (!prev || frozenMotion() || prev.dpr !== dpr || !W) return;
  startDissolve(prev, cv.getBoundingClientRect(), M().geometry?.area ?? { x: 0, y: 0 });
  wake();
}
// the cells of dither levels [from, to) as a pattern on the live canvas's grid, shifted by off (the ghost's origin)
function cells(from, to, off = { x: 0, y: 0 }) {
  const c = dissolve.cell, t = document.createElement('canvas');
  t.width = t.height = 4 * c;
  const g = t.getContext('2d');
  for (let k = from; k < to; k++) for (const [x, y] of MASKS[k]) g.fillRect(x * c, y * c, c, c);
  const p = ctx.createPattern(t, 'repeat');
  p.setTransform(new DOMMatrix().translate(-off.x, -off.y));
  return p;
}
// a dissolve's frame at t, after the live canvas was drawn: the levels due erase more of the ghost, and the live canvas
// shows only the erased cells (the complement: one image per pixel). Its next level joins the scheduler
function dissolveAt(t) {
  const k = LEVELS.filter((x) => x * slowK() <= t - dissolve.t0).length;
  if (k >= LEVELS.length) { endDissolve(); return; }
  if (k > dissolve.level) {
    gx.globalCompositeOperation = 'destination-out';
    gx.fillStyle = cells(dissolve.level, k, dissolve.off);
    gx.fillRect(0, 0, ghost.width, ghost.height);
    gx.globalCompositeOperation = 'source-over';
    dissolve.level = k;
  }
  ctx.globalCompositeOperation = 'destination-in';
  if (k) { ctx.fillStyle = cells(0, k); ctx.fillRect(0, 0, cv.width, cv.height); } else ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'source-over';
  nextAt = Math.min(nextAt, dissolve.t0 + LEVELS[k] * slowK());
}
function endDissolve() {
  if (!dissolve) return;
  dissolve = null;
  ghost.style.display = 'none'; // (its slide, the live canvas's twin, runs on hidden until the pair ends)
}
// the old 3-frame pop (Task 27a), kept as the fallback when nothing can dissolve or slide: none under reduced motion
function pop() {
  wrap.classList.remove('pop');
  if (frozenMotion()) return;
  wrap.style.setProperty('--spx', `${S / dpr}px`); // one art pixel, in CSS px
  void wrap.offsetWidth; // restart it on a second change in a row
  wrap.classList.add('pop');
}

// what a layout depends on besides the size: a new one only when it changes (or the size does: fit)
const sigOf = () => { const { groups, list } = M(); return JSON.stringify([groups.map((g) => [g.id, g.name, g.color, g.order, g.site]), list.map((x) => [x.group, x.plot]), full()]); };

// before = the fit the town was on: a town that changed in the same box (same scale, nothing panned) stays where it is
// when it still fits whole there (Task 68: growth never moves a house); else the ladder's place
function layout(before) {
  if (!art || !W) return;
  // stream w: main sizes the box to the town once it knows the uncut island (placement's townBox, geometry.sized): the
  // first layout waits for that geometry (sync lays out once it lands: unsized), or every start would show the town in the
  // preset's room and then slide it into its own box
  if (!laidT && !M().geometry?.sized && view.town(M())) { unsized = true; layoutSig = sigOf(); reportNeed(); return; }
  unsized = false;
  bakes++;
  view.setAlign(0); // the panel has its own window: the town is never pushed aside by it
  layoutSig = sigOf(); // a resize's fit() then sync() must not lay it out again
  grow = null;
  if (waitBox) { clearTimeout(waitBox.timer); waitBox = null; } // laid out at once (a shot, a resize of its own)
  // the town (generated again only when its groups or terminals change: the box only re-runs the ladder), placed in the
  // box; full screen too: only the island is drawn, around it the window stays transparent (overlay spec §6)
  const prev = L, T = view.town(M());
  let v = prev?.offset && before ? view.layout(M(), F, W, H, full(), prev.offset) : null;
  if (!G.keepPlace(before, F, v?.L)) v = view.layout(M(), F, W, H, full());
  // the same town moved in its box (a refit): everyone moves with the ground; a changed town: each walks to the same
  // point of its new lot (generator spec §5.9), and there nobody's ground moved
  const d = T && T === laidT && prev?.offset && v?.L.offset ? { x: v.L.offset.x - prev.offset.x, y: v.L.offset.y - prev.offset.y } : null;
  if (d && (d.x || d.y)) B.shift(world, d.x, d.y);
  install(v, d ? v.L : prev, null);
  laidT = needT = T;
  // pan: the view keeps its ground still, then scrolls to the active neighborhood
  // (follow() centers it, clamped: no clamp here, or a resize would scroll a narrow island off center first)
  scrollX = F.pan ? scrollX + (d?.x ?? 0) : 0;
  scrollY = F.pan ? scrollY + (d?.y ?? 0) : 0;
  if (grab0 && d) { grab0.x += d.x; grab0.y += d.y; } // a drag in progress keeps its ground under the pointer
  panFocus = undefined; pan = null;
  if (!F.pan) { manual = null; grab0 = null; wrap.classList.remove('panning'); } // the town whole: nothing to hold
  // a pan by hand holds (clamped to the new box) until the active terminal changes; else the view goes there
  if (F.pan) { follow(!prev?.pan || !d); if (manual) viewAt(clampScroll({ x: scrollX, y: scrollY }, { W, H }, { w: scrollW, h: scrollH }), false); }
  // the same box and scale, the town moved in it (it grew past it): it slides there on the camera's spring
  else if (d && (d.x || d.y) && before && before.S === F.S && before.w === F.w && before.h === F.h && !frozenMotion()) {
    scrollX = -d.x; scrollY = -d.y; pan = camera({ x: 0, y: 0 });
  }
  reportNeed();
}
// L = v's layout on screen: villagers to it, the layers baked, the mask, the apprentices' field. P: a change animating
function install(v, prev, P) {
  L = v?.L ?? EMPTY(W);
  scrollW = L.width; scrollH = Math.max(H, L.height ?? H);
  colorOf = v?.colorOf ?? new Map();
  if (prev?.lots.length && L.lots.length) B.relocate(world, prev, L, env()); else B.useLayout(world, L);
  // the layers: an object goes to the back when its foot is above the top of every walk region (no villager can stand
  // behind it) and nothing animates it; the rest is sorted once by draw order (z, else the foot), merged per frame.
  // A change: what rises or sinks is never baked, and what sinks is drawn from the old town until it's gone
  amb = Amb.setup(L, measure, seed); ambOf = new Map(amb.actors.filter((a) => a.o).map((a) => [a.o, a]));
  const top = Math.min(...Object.values(L.walkAreas).flatMap((a) => a.rects.map((r) => r.y)));
  const behind = (o) => !animated(o) && o.y < top && !P?.anim.has(o), byZ = (a, b) => (a.z ?? a.y) - (b.z ?? b.y);
  backObjects = L.objects.filter(behind).sort(byZ);
  statics = [...L.objects.filter((o) => !behind(o)), ...(P?.gone ?? [])].sort(byZ).map((o) => ({ y: o.z ?? o.y, o }));
  layers(P ? P.ground(0) : L.ground, P ? P.labels(0) : L.labels);
  // click-through's silhouette: the back layer (the island, and the forest that reaches past it); buildings, villagers
  // and signs are hit by their rects and boxes
  solidMask = mask.build(back.getContext('2d').getImageData(0, 0, scrollW, scrollH).data, scrollW, scrollH);
  nav = world.g && crewOf.field(L, measure.size, world.g); // the town's own grid (B.useLayout built it)
  dbg?.bake(L, { W, H, S, seed, fit: F?.pan ? 'pan' : F?.crop ? 'cut' : 'whole', ref: refAt ? dbg.REFS[refAt - 1][0] : null });
  crew.clear(); // a new layout: they stand at their new places at once (no walk across a changed town)
  planCrew(true);
  if (!snapping) laid();
}
let backObjects = [];
function layers(ground, labels) {
  back = bake((g) => {
    for (const t of ground) art.tile(g, t.name, t.x, t.y, t.w, t.h, t.sx, t.sy);
    for (const o of backObjects) drawObject(g, o, 0, 0, 0);
  });
  front = bake((g) => { for (const l of labels) plate(g, l, 0, 0); });
}
// a strip in objects[].anim, the mill's blades or an ambient actor (an animal, a tree that sways): never baked
const animated = (o) => !!o.anim || o.kind === 'blades' || ambOf.has(o);
// a layer the size of the scene, painted once per layout (outside what it paints stays transparent)
function bake(paint) {
  const c = document.createElement('canvas'); c.width = scrollW; c.height = scrollH;
  paint(c.getContext('2d'));
  return c;
}

// ---- growth (Task 68) ----
// the town changed in the same box: from the town on screen to the new one placed at the same offset (every house that
// stays on its pixel), animated by growth.js; the fit is held, the ladder re-fits when it ends (endGrow). false: nothing
// to animate (reduced motion, nothing drawn yet, a change with no build), the caller lays it out at once
function startGrow() {
  if (frozenMotion() || !L?.offset || !F || F.S === 0) return false;
  const v = view.layout(M(), F, W, H, full(), L.offset);
  if (!v) return false;
  const P = G.plan(L, v.L, measure.size);
  if (!P.end) return false;
  layoutSig = sigOf(); bakes++;
  // the grown town doesn't fit whole where it is and needs more room: main grows the box first, toward the side the town
  // grows (lean), then it animates there (boxed); a shrink waits for the end (endGrow)
  const T1 = view.town(M()), n0 = needT?.cut().need, n1 = T1.cut().need;
  if (!F.pan && !full() && n0 && (n1.w > n0.w || n1.h > n0.h) && !G.keepPlace(F, F, v.L)) {
    clearTimeout(waitBox?.timer);
    waitBox = { geo: waitBox?.geo ?? M().geometry, timer: setTimeout(boxed, 400) };
    needT = T1; reportNeed(G.leanOf(v.L.bounds, W, H));
    return true;
  }
  settle(L.offset, null);
  return true;
}
// where the build goes in the box F, the old town on L.offset now and `keep` holding its pixels (moved = the box's move
// in DIP, for the driver): kept, when the new town fits whole there; else slid once, before the build, to where it fits
// (the camera's spring); else, too big for the box at this scale, the ladder's new fit first (the pop) and the
// build in it. Never cut at the box's edge during the build, but when even that can't hold it (then as before: the
// ladder after)
function settle(keep, moved) {
  const v = view.layout(M(), F, W, H, full(), keep);
  if (F.pan || G.keepPlace(F, F, v.L)) return start(keep, v, null, moved);
  const d = G.fitShift(v.L.bounds, W, H), off = { x: keep.x + d.x, y: keep.y + d.y };
  const v2 = (d.x || d.y) && view.layout(M(), F, W, H, full(), off);
  if (v2 && G.keepPlace(F, F, v2.L)) return start(off, v2, d, moved);
  const p = view.fit(M(), boxOf(cssW, cssH, dpr));
  if (p && p.S && !p.pan && (p.S !== F.S || p.crop !== F.crop)) return refitFirst(p, moved);
  start(keep, v, null, moved);
}
// the build on offset `off` (v: the new town there), after a slide d (null: none)
function start(off, v, d, moved) {
  B.shift(world, off.x - L.offset.x, off.y - L.offset.y);
  const L0 = view.layout(M(), F, W, H, full(), off, laidT).L, slide = !!(d && (d.x || d.y));
  lastBox = { n: (lastBox?.n ?? 0) + 1, moved, slide: d ?? { x: 0, y: 0 }, refit: false };
  run(L0, v, G.plan(L0, v.L, measure.size), slide ? G.PAN + G.STEP : 0);
  if (slide) { scrollX = d.x; scrollY = d.y; pan = null; pan = camera({ x: 0, y: 0 }); } // from the slide's start, never a running camera's
}
// the old town laid out at the new town's fit first (another scale: the pop), then the build there
function refitFirst(p, moved) {
  const was = `${W}x${H}x${S}`, prev = shown();
  F = p; sizeCanvas(p, dpr);
  const nat = view.layout(M(), F, W, H, full()).L.offset;
  B.shift(world, nat.x - L.offset.x, nat.y - L.offset.y);
  const L0 = view.layout(M(), F, W, H, full(), nat, laidT).L, v = view.layout(M(), F, W, H, full(), nat);
  lastBox = { n: (lastBox?.n ?? 0) + 1, moved, slide: { x: 0, y: 0 }, refit: true };
  run(L0, v, G.plan(L0, v.L, measure.size));
  align();
  if (was !== `${W}x${H}x${S}`) reframe(prev);
}
// delay: the build waits for a slide (its clock starts that late: before it, the old town as it was)
function run(prev, v, P, delay = 0) {
  const t0 = now() + delay;
  grow = { t0, P, stage: P.stage(now() - t0) };
  install(v, prev, P); // the cores didn't move: nobody walks but a changed neighborhood's
  laidT = view.town(M()); // needT stays (unless the box grew first): main sizes the box for the new town once it stands
  houseNew();
}
// main answered (a new geometry, or nothing in 400 ms: the box is at its preset or the screen's limit): the town keeps its
// pixels on screen in the new box (the box's move, in logical px, comes off the offset) at the same scale, and settle()
// places the build there (a box that grew away from the town, its dock pinning that side: one slide first)
function boxed() {
  const w = waitBox;
  if (!w) return;
  waitBox = null; clearTimeout(w.timer);
  const g = M().geometry, at = (q) => (q?.island && q.area ? { x: q.island.x - q.area.x, y: q.island.y - q.area.y } : null);
  const a = at(w.geo), b = at(g), cw = g?.island?.width || cssW, ch = g?.island?.height || cssH;
  cssW = cw; cssH = ch;
  if (!a || !b || !laidT || !L?.offset || !F) { layoutSig = ''; if (fit(cw, ch, dpr)) { align(); B.place(world, env()); redraw(); } return; }
  const dx = Math.round(((b.x - a.x) * dpr) / S), dy = Math.round(((b.y - a.y) * dpr) / S);
  F = { ...F, w: Math.floor((cw * dpr) / S), h: Math.floor((ch * dpr) / S) };
  sizeCanvas(F, dpr);
  settle({ x: L.offset.x - dx, y: L.offset.y - dy }, { x: b.x - a.x, y: b.y - a.y });
  align(); B.place(world, env()); redraw(); wake(); moved?.();
}
function sizeCanvas(p, d) {
  S = p.S; W = p.w; H = p.h;
  cv.width = W * S; cv.height = H * S; // this clears the canvas: the caller redraws it, paused or not
  cv.style.width = `${(W * S) / d}px`; cv.style.height = `${(H * S) / d}px`;
  buf.width = W; buf.height = H;
}
// a new house's villager waits inside it until it stands, then walks out of its door (whoever's home just rose)
function houseNew() {
  const until = grow && grow.t0 + grow.P.built;
  if (!grow || now() >= until) return;
  const door = (d) => `${d.x},${d.y}`, doors = new Set(grow.P.born.filter((o) => o.kind === 'building').map((o) => door(B.homeDoor({ buildings: [o] }))));
  for (const v of world.V.values()) { const h = world.lots.get(v.gid)?.homes?.[v.k]; if (h && !v.gone && doors.has(door(h))) B.house(world, v.id, until); }
}
// a change's frame at t: its stage's layers baked again when they change (never per frame), what moves drawn in draw()
function growAt(t) {
  const gt = t - grow.t0, k = grow.P.stage(gt);
  if (k !== grow.stage) { grow.stage = k; layers(grow.P.ground(gt), grow.P.labels(gt)); }
  nextAt = Math.min(nextAt, grow.t0 + grow.P.next(gt));
}
// the change stands: the new town laid out again for real (its own bake and mask, the ladder's fit, main's need)
function endGrow() {
  const was = `${W}x${H}x${S}`, prev = shown();
  grow = null; layoutSig = '';
  if (!fit(cssW, cssH, dpr)) return;
  align();
  if (was !== `${W}x${H}x${S}`) reframe(prev);
  B.place(world, env());
  moved?.();
}
// pan: the view to the active terminal's neighborhood on the camera's spring (instant: at once). A pan by
// hand holds until the active terminal changes (stream v: followStep); a new active villager standing out of the view
// (its strip mark clicked) brings the view to it, and to the villager itself when its neighborhood's center leaves it out
function follow(instant) {
  const { list, active } = M(), gid = list.find((x) => x.id === active)?.group ?? L.lots[0]?.group, v = world.V.get(active);
  const step = followStep({ manual, active, gid, focus: panFocus, seen: panSeen, offView: !!v && v.sx !== undefined && !shows(v, scrollX, scrollY) });
  if (step === 'hold') return;
  manual = null; panSeen = active;
  if (step === 'stay') return;
  panFocus = gid;
  const core = L.lots.find((l) => l.group === gid)?.core ?? L.lots[0]?.core;
  if (!core) return;
  let to = G.scrollTo(core, W, H, scrollW, scrollH);
  if (v && v.sx !== undefined && !shows(v, to.x, to.y)) to = G.scrollTo({ x: v.sx, y: v.sy - 12 }, W, H, scrollW, scrollH);
  if (instant || frozenMotion()) { scrollX = to.x; scrollY = to.y; pan = null; return; }
  pan = camera(to);
}
// the camera toward `to` from where the view is now, keeping its velocity when a camera already moves it (a retarget
// bends the path, never restarts it)
function camera(to) {
  const c = pan?.kind === 'camera' ? pan : null;
  return { kind: 'camera', x: c ? c.x : scrollX, y: c ? c.y : scrollY, vx: c?.vx ?? 0, vy: c?.vy ?? 0, to, t: now() };
}
// the wheel over a cut town (spec §5.6): a mouse notch (|delta| >= 50, the font wheel's threshold) moves STEP art px on
// the camera's spring, notches adding up into one target; a precision touchpad's small deltas move 1:1, at once. Reduced:
// the notch jumps. A pan by hand: held (follow())
function wheel(e) {
  const room = { x: scrollW > W, y: scrollH > H }, notch = Math.abs(e.deltaY) >= 50 || Math.abs(e.deltaX) >= 50 || e.deltaMode !== 0;
  const m = wheelPan({ dx: e.deltaX, dy: e.deltaY, shift: e.shiftKey }, room, notch ? undefined : dpr / S);
  if (!m.x && !m.y) return;
  manual = { active: M().active };
  const box = { W, H }, town = { w: scrollW, h: scrollH };
  if (notch && !frozenMotion()) {
    const at = pan?.kind === 'camera' ? pan.to : { x: scrollX, y: scrollY };
    pan = camera(clampScroll({ x: at.x + m.x, y: at.y + m.y }, box, town));
    wake();
    return;
  }
  pan = null;
  if (notch) { viewAt(clampScroll({ x: scrollX + m.x, y: scrollY + m.y }, box, town)); return; }
  const fx = m.x + wheelRest.x, fy = m.y + wheelRest.y, nx = Math.trunc(fx), ny = Math.trunc(fy);
  wheelRest = { x: fx - nx, y: fy - ny };
  viewAt(clampScroll({ x: scrollX + nx, y: scrollY + ny }, box, town));
}
// one step of the view's motion at t (draw()): the camera's spring or a flick's glide, stopped by the town's edges
function panAt(t) {
  const dt = Math.max(0, t - pan.t) / slowK(); // AUTO's slow motion (__t.slow) for the review recordings
  pan.t = t;
  Object.assign(pan, pan.kind === 'camera' ? cameraStep(pan, dt) : glideStep(pan, dt, (q) => clampScroll(q, { W, H }, { w: scrollW, h: scrollH })));
  scrollX = pan.x; scrollY = pan.y;
  if (pan.done) pan = null;
}
// a villager's feet inside the view at scroll (sx, sy) (offMarks' rule)
const shows = (v, sx, sy) => { const X = Math.round(v.sx) - Math.round(sx), Y = Math.round(v.sy) - Math.round(sy); return X >= 0 && X < W && Y >= 0 && Y < H; };
// the view at a new scroll (whole logical px), drawn now; hit.js decides again under a still pointer
function viewAt(s, draw = true) {
  if (s.x === scrollX && s.y === scrollY) return;
  scrollX = s.x; scrollY = s.y;
  if (draw) { redraw(); moved?.(); }
}

// ---- the cut town by hand (stream v; hit.js runs the drag: below 4 px it's a click, then this) ----
// the town is cut: the view shows only part of it (the ladder's pan fit, with room on an axis)
export const cut = () => !!F?.pan && !tiny && W > 0 && (scrollW > W || scrollH > H);
// a drag on its ground starts: the view stops where it is (a follow in progress too) and holds for this terminal
export function panStart() {
  if (!cut()) return false;
  pan = null; // a press stops a glide or a follow where it is
  grab0 = { x: Math.round(scrollX), y: Math.round(scrollY) };
  grabbed = [{ x: grab0.x, y: grab0.y, t: now() }];
  manual = { active: M().active };
  wrap.classList.add('panning');
  return true;
}
// the pointer moved (dx, dy) CSS px from the press: the ground under the press stays under it, clamped to the town
export function panDrag(dx, dy) {
  if (!grab0) return;
  viewAt(dragScroll(grab0, dx, dy, dpr / S, { W, H }, { w: scrollW, h: scrollH }));
  const t = now();
  grabbed.push({ x: scrollX, y: scrollY, t });
  while (grabbed.length > 2 && t - grabbed[0].t > 0.1) grabbed.shift();
}
// let go: a flick glides on (inertia, spec §5.6), a slow drag or a rest before the release stops where it is
export function panEnd() {
  grab0 = null; wrap.classList.remove('panning');
  const v = frozenMotion() ? { vx: 0, vy: 0 } : flingVelocity(grabbed, now());
  grabbed = [];
  if (v.vx || v.vy) { pan = { kind: 'glide', x: scrollX, y: scrollY, ...v, t: now() }; wake(); }
}

// ---- time of day and seasons (Task 52) ----
const clock = () => (clockAt ? new Date(clockAt) : new Date());
// the groups with someone awake (not dormido): their windows are lit at night
let awakeSet = new Set();
const awakeOf = () => awakeSet;
// the moment and season now: a new moment re-bakes the layers in its light (the old one's copies dropped), a new season
// lays the town out again (its crops and flowers); then a timer to the next change. first: at init (no layout yet)
// the moment and season the clock says, the theme's own season over it (stream b-themes: winter keeps it all year)
function lightNow() {
  const ui = M().ui ?? {}, l = ambienceOf(clock(), ui), own = themeOf(ui.theme).season;
  return own && l.season !== own ? { ...l, season: own } : l;
}
function ambience(first = false) {
  light = lightNow();
  const { list, states } = M(), on = new Set(list.filter((x) => states[x.id]?.state && states[x.id].state !== 'dormido').map((x) => x.group));
  const lamps = [...on].sort().join(), lampsChanged = lamps !== awake;
  awake = lamps; awakeSet = on;
  const reseason = view.setSeason(light.season, MANIFEST.ambience?.seasons?.[light.season]);
  const relit = art.ambience(light.moment, light.season);
  clearTimeout(lightTimer);
  if (!clockAt) lightTimer = setTimeout(() => { ambience(); }, Math.min(2 ** 31 - 1, nextChange(clock()) + 1000));
  if (first || !W) return;
  if (reseason) { layoutSig = ''; if (fit(cssW, cssH, dpr)) { align(); B.place(world, env()); } }
  else if (relit || (lampsChanged && light.moment === 'night')) rebake();
  if (reseason || relit || lampsChanged) redraw();
}
// the layers again in the current light (no new layout, no relocate): the town on screen, or a change's stage
function rebake() {
  if (!L) return;
  if (grow) { const gt = now() - grow.t0; layers(grow.P.ground(gt), grow.P.labels(gt)); } else layers(L.ground, L.labels);
}
// ---- world themes (stream x) ----
// ui.theme on screen: the art in its palette (sprites.js), the town decorated (town-view), theme.css's roles swapped
// (never --attn). A change dissolves the old town into the new one in place (houses and villagers never move). first: at init
let themeId = null;
function retheme(first = false) {
  const t = themeOf(M().ui?.theme);
  if (t.id === themeId) return false;
  const prev = first ? null : shown();
  themeId = t.id;
  art.theme(t.id);
  view.setTheme(t.id);
  // the theme's season comes with it (stream b-themes), before the fit: one layout and decoration, ambience() finds none to do
  light = lightNow();
  view.setSeason(light.season, MANIFEST.ambience?.seasons?.[light.season]);
  art.ambience(light.moment, light.season);
  for (const d of [document, idoc]) for (const [k, v] of Object.entries(uiVars(t))) d.documentElement.style.setProperty(k, v); // the terminal's and the island's
  window.dispatchEvent(new CustomEvent('aldea-theme', { detail: t.id })); // the terminals' background (terminals.js)
  if (first || !W) return true;
  layoutSig = '';
  if (fit(cssW, cssH, dpr)) { align(); B.place(world, env()); }
  redraw();
  crossfade(prev);
  return true;
}
// AUTO: the clock fixed at an ISO time (null: the system's again), applied at once
export function setClock(iso) { clockAt = iso; if (art && view) ambience(); return light; }

function sync() {
  if (!art || !M) return;
  if (view) { retheme(); ambience(); }
  if (waitBox && M().geometry !== waitBox.geo) boxed(); // main's answer for a waiting change
  reportNeed(); // before the W check: a scene too short to draw must still ask for room
  if (unsized && M().geometry?.sized) layoutSig = ''; // the box knows the town now: the first layout
  const { list, states } = M();
  const sig = sigOf(), t = now();
  if (sig !== layoutSig && W) {
    // Task 68: a closed terminal's villager walks into its house first; the old town stays until it's in (tick)
    B.retire(world, list, t, env());
    deferred = B.leaving(world);
    if (!deferred && !startGrow()) { layoutSig = sig; if (!fit(cssW, cssH, dpr)) return; }
  }
  if (!W) return;
  B.sync(world, list, states, t, env());
  houseNew();
  if (F?.pan && !grow) follow(false);
  planCrew();
  const fresh = [...world.V.values()].filter((v) => !warmed.has(v.id));
  if (fresh.length) {
    for (const v of fresh) warmed.add(v.id);
    // the palette swaps get built when the renderer is idle (boot never waits on them; a frame that needs one first builds it)
    requestIdleCallback(() => art.prewarm(fresh.map((v) => v.look)), { timeout: 2000 });
  }
}

// Task 70: who stands where. Each parent's first 3 apprentices on free cells beside its bench (its spot's; with no spot,
// where it stands now), the rest counted in its "+N"; a new one walks in from its lot's door, a gone one walks back out.
// instant (a new layout) or reduced motion: placed and removed at once
function planCrew(instant = false) {
  if (!M || !W) return;
  const { list, states } = M(), still = instant || frozenMotion(), t = now(), want = new Map(), taken = [];
  // whoever stands now: an apprentice never takes a villager's feet (nor the other way: world.crew below), and its figure
  // never covers the figure of one standing still (its parent at the bench too); one walking by is the walk rules' job
  const out = [...world.V.values()].filter((v) => v.home !== 'inside' && v.sx !== undefined);
  const feet = out.map((v) => boxAt(FEET, v.sx, v.sy)), figs = out.filter((v) => !v.path).map((v) => boxAt(FIGURE, v.sx, v.sy));
  const prev = new Map([...crew.values()].filter((m) => !m.leaving && m.to).map((m) => [m.id, m.to]));
  more.clear();
  for (const x of list) {
    const a = states[x.id]?.apprentices, v = a?.length && world.V.get(x.id);
    if (!v || v.x === undefined) continue;
    const spot = world.zones.get(v.gid)?.spots[v.k] ?? { x: Math.round(v.x), y: Math.round(v.y), side: v.facing === 'left' ? 'left' : 'right' };
    // and where the parent works: its figure at its bench (a parent with no spot works where it stands)
    const mine = [...figs, boxAt(FIGURE, spot.x, spot.y)], free = nav && ((p, others) => nav.free(p, [...others, ...feet], mine));
    const { seats, more: n } = free ? crewOf.seat(a, spot, free, taken, prev) : { seats: [], more: a.length };
    for (const { a: s, p } of seats) { taken.push(p); want.set(s.id, { parent: x.id, desc: s.desc, to: p, bench: spot.x + (spot.side === 'left' ? -17 : 17), door: world.lots.get(v.gid)?.home ?? p }); }
    if (n) more.set(x.id, n); // no room beside its bench: fewer show, the "+N" grows
  }
  world.crew = [...want.values()].map((w) => w.to); // villagers.js: their feet block, and nobody stops over their figures
  for (const m of crew.values()) if (!want.has(m.id) && !m.leaving) {
    if (still) crew.delete(m.id);
    else { m.leaving = true; walk(m, m.door); if (!m.path.length) m.goneAt = t; } // no way to its door: it lifts out where it is
  }
  for (const [id, w] of want) {
    let m = crew.get(id);
    const moves = !m || m.leaving || m.to.x !== w.to.x || m.to.y !== w.to.y;
    const fresh = !m;
    if (!m) crew.set(id, m = { id, x: w.door.x, y: w.door.y, path: null, leg: 0, face: 1, t0: t });
    if (moves && still) Object.assign(m, { x: w.to.x, y: w.to.y, path: null });
    else if (moves) walk(m, w.to);
    // no way in from the door: it stands at its seat at once and pops there (never a jump across the town)
    if (fresh && !still && !m.path?.length) Object.assign(m, { x: w.to.x, y: w.to.y, path: null, popAt: t });
    Object.assign(m, w, { leaving: false });
  }
}
function walk(m, to) { m.path = crewOf.path(nav?.g, { x: Math.round(m.x), y: Math.round(m.y) }, to).slice(1); m.leg = 0; }
// one movement step of every walking apprentice -> true while one walks; one that walked out is gone
function stepCrew(dt) {
  let walking = false;
  for (const m of crew.values()) {
    if (!m.path) continue;
    if (crewOf.step(m, dt, B.SPEED)) walking = true;
    else if (m.leaving && m.goneAt === undefined) crew.delete(m.id);
  }
  return walking;
}

// main sizes the window from this (Task 23a), deduped: the generator's real minimums for these groups and counts
let needSent = '';
// the island cut to what is built (the ladder's 2nd step): main grows the box to it at the floor scale (3rd step)
// fullW/H (stream w): the uncut island too, so main sizes the box to the town it draws whole (placement's townBox)
function need() {
  const T = needT ?? view?.town(M()), n = T?.cut().need ?? { w: 64, h: 64 }; // Task 68: the town on screen, the new one once it stands
  return T ? { minW: n.w, minH: n.h, fullW: T.need.w, fullH: T.need.h } : { minW: n.w, minH: n.h };
}
const full = () => !!M().geometry?.full;
// lean (Task 68): the side the town grows past its box ({ x, y }: -1, 0, 1): main grows the box toward it if it can
function reportNeed(lean = null) {
  const n = need(), s = `${n.minW}x${n.minH} ${n.fullW}x${n.fullH}`;
  if (s !== needSent) { needSent = s; window.api.send('need', lean ? { ...n, lean } : n); }
}

// ---- loop ----
const paused = () => minimized || tiny || !W || !art;
function wake() {
  if (raf || paused()) return;
  clearTimeout(timer); timer = 0;
  last = 0; // the first frame after a sleep moves nobody (waits use lastWait: they count the whole sleep)
  raf = isle.requestAnimationFrame(tick);
}
function stop() { isle.cancelAnimationFrame(raf); raf = 0; clearTimeout(timer); timer = 0; last = 0; lastWait = 0; }

function tick(ms) {
  raf = 0;
  if (paused()) { stop(); return; }
  const t = ms / 1000, dtMove = last ? t - last : 0, dtWait = lastWait ? t - lastWait : 0;
  last = lastWait = t;
  const walking = B.update(world, dtMove, dtWait, t, env()) | stepCrew(dtMove);
  if (deferred && !B.leaving(world)) { deferred = false; sync(); } // the closed terminal's villager is in: its house goes
  if (grow && t - grow.t0 >= grow.P.end) endGrow();
  if (paused()) { stop(); return; }
  draw(t);
  // a villager walking, or the camera moving (vsync-paced: never the timer below), may move things under a still pointer
  if (walking || pan) { raf = isle.requestAnimationFrame(tick); moved?.(); return; }
  // asleep until the next thing that changes on screen
  const at = Math.min(nextAt, B.nextWake(world, t, frozenMotion()));
  if (at === Infinity) return;
  timer = setTimeout(() => { timer = 0; wake(); }, Math.max(16, (at - t) * 1000));
}

// an animation at `fps` started at t0: its frame now, and the next change registered for the scheduler
function fr(t, t0, fps) {
  const k = Math.floor((t - t0) * fps + 1e-6);
  nextAt = Math.min(nextAt, t0 + (k + 1) / fps);
  return Math.max(0, k);
}

// ---- drawing ----
function draw(t) {
  // nothing laid out yet: the first layout waits for a box sized to the town (layout(): unsized), and resize() at the
  // end of init() gets here before it lands (the layers would be null: drawImage throws, init() rejects)
  if (!L) return;
  frames++;
  nextAt = Infinity;
  const { list, active, states } = M();
  headId = queue(list, states)[0]?.id ?? null; // the attention queue's head: its "!" is the one that moves
  drawnBubbles = [];
  if (pan) panAt(t);
  if (pan && grow && t - grow.t0 > -G.STEP) grow.t0 = t + G.STEP; // a slide before a build: the build waits for its last step
  if (grow) growAt(t);
  const sx = Math.round(scrollX), sy = Math.round(scrollY), still = frozenMotion() || snapping;
  memories = memoriesNow();
  ambientAt(t);
  bx.clearRect(0, 0, W, H); // the ground may go transparent (the desktop overlay): never leave last frame's pixels
  bx.drawImage(back, sx, sy, W, H, 0, 0, W, H);
  const items = [], overlays = [];
  // Task 68: a closed terminal's villager on its way in is drawn too (no plate, no pointer, no bubble)
  const gone = [...world.V.values()].filter((v) => v.gone).map((v) => ({ id: v.id, group: v.gid, gone: true }));
  for (const x of [...list, ...gone]) {
    const v = world.V.get(x.id);
    if (!v || v.home === 'inside' || v.sx === undefined) continue;
    const X = Math.round(v.sx) - sx, Y = Math.round(v.sy) - sy + (x.id === pressId ? 1 : 0); // pressed: 1 px down
    let flip = v.sface === 'left', anim = 'idle', f = 0, dimmed = false;
    if (v.walking || v.home === 'going' || v.settle) { anim = 'walk'; f = fr(t, 0, 8); }
    else if (v.st === 'working') {
      const tl = art.tool(v.tool), pf = fr(t, v.propAt ?? v.stAt, 8), PX = Math.round(v.propX) - sx;
      flip = v.dir < 0; anim = tl.anim; f = fr(t, v.stAt, 8);
      if (v.propX !== undefined) items.push({ y: Y + sy - 0.5, draw: () => prop(tl.prop, PX, Y, v.dir < 0, pf, t, v) });   // no bench (taken ground): none
    } else if (v.st === 'dormido') dimmed = true;
    else if (v.st === 'idle' && v.vari && t >= v.vari.at) {
      const k = fr(t, v.vari.at, 8);
      if (k < art.frames(v.vari.anim)) { anim = v.vari.anim; f = k; } else v.vari = null;
    }
    const ring = x.id === hoverId ? HOVER : null; // hovered: a 1 px light outline (a palette color, never a glow)
    items.push({ y: Y + sy, draw: () => { art.char(bx, lookOf(v), anim, f, X, Y, flip, dimmed, ring); if (v.writing && anim === 'idle') scroll(X, Y, flip, still ? 0 : fr(t, 0, 2) % 2); } }); // sorted by their layout foot, as the statics
    if (!x.gone) overlays.push({ v, x, X, Y, flip });
  }
  if (F?.pan || offSig) offMarks(overlays);
  // Task 51: what ambient life draws on its own (smoke, fire, a glint, the bird), each just over what it sits on
  for (const a of amb?.actors ?? []) if (a.on && !a.o) items.push({ y: a.z, draw: () => art.prop(bx, a.name, Math.round(a.x) - sx, Math.round(a.y) - sy - a.lift, !!a.flip, a.f, a.raw) });
  crewDrawn = 0;
  for (const m of crew.values()) {
    // no plate, no bubble, no ring: a helper at the bench, facing it; walking in or out with the pack's walk. One with no
    // walk pops in (CREW_POP) or lifts out (markerExit), whole art px at ART_FPS; frames asked for only while they last
    let lift = 0;
    if (m.goneAt !== undefined) { lift = markerExit(fr(t, m.goneAt, ART_FPS)); if (lift === null) { crew.delete(m.id); continue; } }
    else if (m.popAt !== undefined && !still) { if ((t - m.popAt) * ART_FPS < CREW_POP.length) lift = CREW_POP[fr(t, m.popAt, ART_FPS)] ?? 0; else delete m.popAt; }
    const X = Math.round(m.x) - sx, Y = Math.round(m.y) - sy + lift, moving = !!m.path, flip = moving ? m.face < 0 : m.x > m.bench, f = still ? 0 : fr(t, m.t0, 8);
    if (!m.leaving) crewDrawn++;
    items.push({ y: Y + sy, draw: () => art.apprentice(bx, f, X, Y, flip, moving ? 'walk' : 'doing') });
  }
  items.sort((a, b) => a.y - b.y);
  // merge the villagers into the statics (both sorted by foot): ties go to the static (a villager on a house's line
  // stands in front of it)
  for (let i = 0, j = 0; i < statics.length || j < items.length;) {
    if (j >= items.length || (i < statics.length && statics[i].y <= items[j].y)) drawObject(bx, statics[i++].o, sx, t, sy);
    else items[j++].draw();
  }
  snowAt(t, sx, sy);
  bx.drawImage(front, sx, sy, W, H, 0, 0, W, H);
  plusBubble(sx, sy);
  // overlays ALWAYS last (spec §4): numbers, the pointer, the z's, smoke, then the bubbles ("!" on top of everything)
  platesDrawn = 0;
  if (hold.shown(performance.now())) for (const o of overlays) platesDrawn += number(o, numberOf(list, o.x.id), o.x.id === active);
  if (active !== ptrId) { ptrId = active; ptrAt = t; }
  // dropped onto the new active villager: its frames, and a next frame asked for only while they last (no idle cost)
  const drop = still || (t - ptrAt) * ART_FPS >= POINTER.length ? 0 : POINTER[fr(t, ptrAt, ART_FPS)] ?? 0;
  for (const o of overlays) if (o.x.id === active) art.pointer(bx, o.X, o.Y - 21 + drop);
  for (const o of overlays) if (more.get(o.x.id)) extra(o, more.get(o.x.id));
  for (const o of overlays) if (o.v.st === 'dormido' && !o.v.home) zzz(o, t, still);
  for (const o of overlays) if (o.v.st === 'error' && clearOfNames(o.X - 16, o.Y - 49, 15, 37)) art.smoke(bx, fr(t, o.v.stAt, 8), o.X - 8, o.Y - 12);
  // a bubble = it waits on you (the attention queue, spec 2026-12-11-attention): a seen error keeps its smoke, not its ✗
  for (const o of overlays) if (o.v.st === 'error' && waits(o.v)) bubble(o, 'error', t, still, false, o.x.id === active);
  for (const o of overlays) if (o.v.st === 'listo') bubble(o, 'listo', t, still, false, o.x.id === active);
  for (const o of overlays) if (o.v.st === 'attn') bubble(o, 'attn', t, still, true, o.x.id === active);
  markersGone(overlays, t, still, active);
  dbg?.draw(bx, sx, sy); // Task 53: over everything
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.drawImage(buf, 0, 0, W, H, 0, 0, W * S, H * S);
  if (dissolve) dissolveAt(t);
  const stage = pan ? `p${sx},${sy}` : grow ? `g${grow.stage}` : null; // AUTO: each stage of a change, each step of a slide before or after it
  if (rec && stage && rec.stage !== stage) { rec.stage = stage; rec.push({ t: Math.round((t - (grow?.t0 ?? rec.t0 ?? t)) * 1000), url: cv.toDataURL('image/png') }); }
  if (rec && grow) rec.t0 = grow.t0;
  refreshTip();
}

// stream b-themes v2: a theme's falling snow (theme.snowfall: how many flakes): one px each at 35% alpha, slow (5-9 px/s),
// drifting 2 px, only over the island (its click mask), under the labels and every bubble; none under reduced motion. It
// asks for the next frame in 1/6 s at most (the scene's 8 fps animations cost the same)
let snowDrawn = 0;   // AUTO: the flakes the last frame drew
function snowAt(t, sx, sy) {
  const n = themeOf(themeId).snowfall ?? 0;
  snowDrawn = 0;
  if (!n || frozenMotion() || !solidMask) return;
  bx.globalAlpha = 0.35; bx.fillStyle = '#eaf1f6';
  for (let k = 0; k < n; k++) {
    const a = ((k * 2654435761) >>> 0) / 2 ** 32, b = (((k + 7) * 2246822519) >>> 0) / 2 ** 32;
    const y = Math.floor((b * H + t * (5 + 4 * b)) % H), x = Math.floor(a * W + Math.sin(t * 0.6 + k) * 2);
    if (mask.solid(solidMask, x + sx, y + sy)) { bx.fillRect(x, y, 1, 1); snowDrawn++; }
  }
  bx.globalAlpha = 1;
  nextAt = Math.min(nextAt, t + 1 / 6);
}

// ---- the well's "+" (groups design 2.F): a 13x15 bubble over the well, always there and faint (the pack's ink box in
// --border with a --muted "+" and rim, so the orange "!" keeps winning); hovered it lights up (cream box, ink "+", white
// rim) and the tooltip says what a click does. A click opens the picker; a right-click, the plaza's menu
let wellHover = false;
const PLUS = ['.......', '...#...', '...#...', '.#####.', '...#...', '...#...', '.......'];
const wellOf = () => L?.objects.find((o) => o.id === 'plaza.well');
function wellRect() {
  const o = wellOf();
  if (!o || !art) return null;
  const z = art.size(o.name);
  return { x: o.x - (z.w >> 1), y: o.y - z.foot, w: z.w, h: z.h };
}
// its top-left: centered on the well, its tail's tip 1 px over the well's top
function plusRect() { const r = wellRect(); return r && { x: r.x + (r.w >> 1) - 6, y: r.y - 16, w: 13, h: 15 }; }
function plusBubble(sx, sy) {
  const p = plusRect();
  if (!p) return;
  const x = p.x - sx, y = p.y - sy, on = wellHover, R = (a, b, w, h, c) => { bx.fillStyle = c; bx.fillRect(x + a, y + b, w, h); };
  const rim = on ? '#ffffff' : '#8b9bb4';
  R(1, 0, 11, 13, rim); R(0, 1, 13, 11, rim); R(5, 13, 3, 1, rim); R(6, 14, 1, 1, rim);
  R(2, 1, 9, 11, INK); R(1, 2, 11, 9, INK); R(6, 12, 1, 1, INK);
  R(2, 2, 9, 9, on ? '#ead4aa' : '#3a4466');
  PLUS.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') R(3 + i, 3 + j, 1, 1, on ? INK : '#8b9bb4'); });
}
function wellTip() {
  const p = plusRect();
  tip.replaceChildren(bare(tr('well.tip')));
  tip.hidden = false;
  const r = cv.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight, below = M().geometry?.dock === 'top';
  const x = r.left + ((p.x + 13 - scrollX) * S) / dpr + 4, y = below ? r.top + ((p.y + 15 - scrollY) * S) / dpr + 4 : r.top + ((p.y - scrollY) * S) / dpr - hh - 2;
  const clamp = (n, hi) => Math.round(Math.max(4, Math.min(n, hi - 4)));
  tip.style.left = `${clamp(x, isle.innerWidth - w)}px`;
  tip.style.top = `${clamp(y, isle.innerHeight - hh)}px`;
}
// AUTO: the well's "+" as a client point (its middle), and whether it shows lit
export function wellPoint() { const p = plusRect(); return p && clientOf(p.x + 6, p.y + 6); }
export const wellState = () => ({ hover: wellHover, rect: plusRect(), tip: tip.hidden ? null : tip.textContent });

// overlays never cover a group's name: a screen-logical rect clear of every label?
function clearOfNames(x, y, w, h) {
  const sx = Math.round(scrollX), sy = Math.round(scrollY);
  return !world.labels.some((p) => x + sx < p.x + p.w && x + w + sx > p.x && y + sy < p.y + p.h && y + h + sy > p.y);
}

// lift draws it higher than its foot, never changes its sort key; a strip in anim plays at its fps (the blades: frame 0
// until Task 51 turns them)
// Task 68: one that rises or sinks (growth.js) is drawn that many px down, cut at its resting bottom, or not at all
function drawObject(g, o, sx, t, sy = 0) {
  const a = grow?.P.anim.get(o), k = a ? grow.P.sinkAt(a, t - grow.t0) : 0;
  if (k === null) return;
  if (k) { g.save(); g.beginPath(); g.rect(0, 0, g.canvas.width, a.bottom - sy); g.clip(); }
  if (o.kind === 'building' || o.wing) art.building(g, o, colorOf.get(o.group), o.x - sx, o.y - sy + k, awakeOf().has(o.group), memories.has(o.wing ? o.grp : o.id));   // a wing lights with its building   // a hall's wing is a building's art
  else if (ambOf.has(o)) { const a = ambOf.get(o); art.prop(g, o.name, Math.round(a.x) - sx, Math.round(a.y) - sy - a.lift + k, o.flip, a.f); }
  else art.prop(g, o.name, o.x - sx, o.y - sy - (o.lift ?? 0) + k, o.flip, o.anim ? fr(t, 0, o.anim.fps) : 0);
  if (k) g.restore();
}
// Task 51: ambient life at t (a timer event, never a loop of its own): its next change joins the scheduler's
function ambientAt(t) {
  if (!amb) return;
  const { list, states } = M(), busy = new Set(list.filter((x) => states[x.id]?.state === 'working').map((x) => x.group));
  const bubbles = [...world.V.values()].filter((v) => waits(v) && v.sx !== undefined && v.home !== 'inside').map((v) => boxAt(BUBBLE, v.sx, v.sy));
  const r = Amb.ambient(amb, t, { working: (g) => busy.has(g), hearth: (b) => memories.has(b), motion: !frozenMotion(), bubbles, night: light.moment === 'night' });
  amb = r.state; ambOf = new Map(amb.actors.filter((a) => a.o).map((a) => [a.o, a]));
  nextAt = Math.min(nextAt, r.next);
}
// pan: which villagers the view doesn't show (their feet outside it) -> the strip marks them, only when that changes
function offMarks(overlays) {
  const out = F?.pan ? overlays.filter((o) => o.X < 0 || o.X >= W || o.Y < 0 || o.Y >= H).map((o) => o.x.id) : [], sig = out.join();
  if (sig !== offSig) { offSig = sig; offView(out); }
}
// no groups yet: nothing to draw
const EMPTY = (w) => ({ width: w, ground: [], objects: [], walkAreas: {}, lots: [], labels: [], paths: [], pens: [], island: null });

function plate(g, l, sx, sy = 0) {
  const x = l.x - sx, y = l.y - sy;
  art.plate(g, x, y, l.w);
  // the group color chip (Okabe-Ito, data): 5x5 with the pack's 1 px outline, then the name in the pack's ink
  g.fillStyle = INK; g.fillRect(x + 4, y + 3, 7, 7);
  g.fillStyle = colorOf.get(l.group) ?? '#BBBBBB'; g.fillRect(x + 5, y + 4, 5, 5);
  art.text(g, l.name, x + 13, y + 10, INK);
}

// the prop "pulls out" of the ground: 2 px showing, then 2 px sunk, then in place (3 frames at 8 fps)
function prop(name, x, y, flip, pf, t, v) {
  const sink = [art.size(name).h - 3, 2][pf] ?? 0;
  bx.save();
  if (sink) { bx.beginPath(); bx.rect(x - 40, 0, 80, y + 1); bx.clip(); }
  if (name === 'bird') art.prop(bx, 'bird', x, y + sink, !flip, fr(t, v.stAt, 4), true);
  else art.prop(bx, name, x, y + sink, flip, 0, true); // a villager's bench keeps its colors at night (Task 52)
  bx.restore();
}

// the number 1..9 under the feet on a dark plate (the chrome's --surface, light digit); the active one white with a
// dark digit (and the pack's pointer over its head)
function number(o, n, on) {
  if (!n) return 0;
  const s = String(n), w = art.textWidth(s) + 6, x = o.X - (w >> 1), y = o.Y + 2;
  bx.fillStyle = INK; bx.fillRect(x, y, w, 11);
  bx.fillStyle = on ? '#ffffff' : '#262b44'; bx.fillRect(x + 1, y + 1, w - 2, 9); // dark plate; the active one white
  art.text(bx, s, x + 3, y + 9, on ? INK : '#c0cbdc');
  return 1;
}

// Task 70: "+N", the apprentices that don't show: tiny digits in the palette's dark slate, no plate (quieter than the
// 1..9 plates and the bubbles), at the parent's waist away from its bench, else on the bench's side, else under its feet:
// the first place with nothing solid or a name under it
function extra(o, n) {
  const s = `+${n}`, w = art.textWidth(s), d = world.zones.get(o.v.gid)?.spots[o.v.k]?.side === 'left' ? -1 : 1, sx = Math.round(scrollX), sy = Math.round(scrollY);
  const figs = [...crew.values()].map((m) => ({ x: m.x + crewOf.SPRITE.dx, y: m.y + crewOf.SPRITE.dy, w: crewOf.SPRITE.w, h: crewOf.SPRITE.h }));
  const at = [[d > 0 ? o.X - 8 - w : o.X + 8, o.Y - 6], [d > 0 ? o.X + 8 : o.X - 8 - w, o.Y - 6], [o.X - (w >> 1), o.Y + 22]]
    .find(([x, y]) => !nav || nav.bare({ x: x + sx, y: y + sy - 7, w, h: 8 }, figs)) ?? [o.X - (w >> 1), o.Y + 22]; // under the feet: below where the Ctrl plate goes
  art.text(bx, s, at[0], at[1], '#3a4466');
}

// "z z z", looping while it sleeps: a 5 px Z, a 4 px z and a 3 px z rise over the head one after another, each stepping
// down the grey ramp (zees.js: where each one goes, over the sleeper's own head)
function zzz(o, t, still) {
  const f = fr(t, (B.hash(o.v.id) % 12) / 8, 8) % 12;
  for (const z of zees(o.X, o.Y, o.flip, f, still)) if (clearOfNames(z.x - 1, z.y - 1, 7 - z.k, 7 - z.k)) art.zee(bx, z.k, z.x, z.y, z.shade);
}

// a bubble over the head, in the spot's BUBBLE box (geom.js: what the town reserves for it), its tail's tip touching the hair:
// pops in from 3 px low, 2 px of overshoot, then in place (2 frames at 8 fps); the "!" then bounces 1 px and flashes its
// fill yellow 2 times a second (a palette flash, never a glow). Once popped, a ✓ or ✗ asks for no more frames, and the "!"
// for 4 a second. The "!" (Task 50): orange 16x20 with the own 6x14 glyph and a white rim (sprites.js bang); ✓ and ✗:
// the pack's white box with its icon, 18x17
const POP = [3, -2];
// the active villager's pointer when it changes: 3 art px above, then 1 below, then in place (the "!"'s pop grammar)
const POINTER = [-3, 1];
// an apprentice that appears without walking in: 2 art px low, then 1 over, then in place
const CREW_POP = [2, -1];
// lift: art px off its place (a marker going away, markersGone)
// the queue's head only: a "!" that moves is the one to answer first (the one waiting longest); the others hold still
let headId = null, drawnBubbles = []; // AUTO: the last frame's bubbles, { id, name, live }
function bubble(o, name, t, still, loud, active, lift = 0) {
  const live = loud && o.x.id === headId;
  if (!lift) drawnBubbles.push({ id: o.x.id, name, live });
  const ic = art.iconSize(name), w = loud ? BANG_BUBBLE.w : Math.max(ic.w + 6, 18), h = loud ? BANG_BUBBLE.h : Math.max(ic.h + 6, 17), t0 = o.v.popAt ?? o.v.stAt;
  const k8 = Math.floor((t - t0) * 8 + 1e-6), k = still ? 9 : k8 < 2 ? fr(t, t0, 8) : k8;
  const k4 = live && !still && k >= 2 ? fr(t, t0, 4) : 0;
  const bounce = k4 % 2, hi = live && !still && k >= 2 && Math.floor(k4 / 2) % 2 === 1;
  const x = o.X + BUBBLE.dx, bottom = o.Y + BUBBLE.dy + BUBBLE.h; // the "!" draws its own tail (and rim) inside its h
  // the tail's ink tip 1 px over the hair: the box bottom, plus the "!"'s tail rows and rim
  let y = bottom - h + (loud ? 3 : 0) - (active ? 7 : 0) + (POP[k] ?? 0) - bounce + lift;
  // never over a group's name: then it goes under the number plate instead (no tail: it would point away)
  const over = !clearOfNames(x, y, w, h);
  if (over) y = o.Y + 15 + (POP[k] ?? 0) + bounce + lift;
  if (loud) { art.bangShadow(bx, x, y); art.bang(bx, x, y, hi ? 'attnHi' : 'attn'); return; }
  art.box(bx, x, y, w, h);
  if (!over) art.tail(bx, x + (w >> 1) - 1, y + h - 1);
  art.icon(bx, name, x + ((w - ic.w) >> 1), y + ((h - ic.h) >> 1));
}

// a marker whose state went (the strip and the title bar already say so, nothing waits on it): drawn 1 art px up for one
// frame at ART_FPS, then gone. A marker that turns into another one just pops the new one. Reduced: gone at once
// it waits on you: a "!", a ✓, an error not seen yet (order.js needs, from what sync keeps on the villager)
const waits = (v) => (v.st === 'attn' || v.st === 'listo' || v.st === 'error') && !v.seen;
const markerOf = (v) => (waits(v) ? v.st : null);
function markersGone(overlays, t, still, active) {
  for (const o of overlays) {
    const id = o.x.id, cur = markerOf(o.v), was = markerWas.get(id);
    markerWas.set(id, cur);
    if (cur) { exits.delete(id); continue; }
    if (was && !still) exits.set(id, { name: was, t0: t });
    const e = exits.get(id);
    if (!e) continue;
    const lift = markerExit(fr(t, e.t0, ART_FPS));
    if (lift === null) exits.delete(id);
    else bubble(o, e.name, t, true, e.name === 'attn', id === active, lift);
  }
}

// ---- input ----
// client point -> what's under it, in reverse draw order (the same y-sort as draw(): front-most first, so a click on
// a house never picks a villager standing behind it): a villager's body, a house or its sign; then a villager's
// hitbox grown 2x (spec §4); then the island's ground (the mask); null = not ours, the click goes through (spec §3)
export function hit(cx, cy) {
  if (!W || tiny) return null;
  const r = cv.getBoundingClientRect();
  if (cx < r.left || cy < r.top || cx >= r.right || cy >= r.bottom) return null;
  const lx = ((cx - r.left) * dpr) / S + scrollX, ly = ((cy - r.top) * dpr) / S + scrollY;
  const hb = art.hitbox, a = art.anchor;
  const box = (v, grow) => { const cxl = v.sx + hb.x + hb.w / 2 - a.x, cyl = v.sy + hb.y + hb.h / 2 - a.y; return { x: cxl - hb.w * grow, y: cyl - hb.h * grow, w: hb.w * 2 * grow, h: hb.h * 2 * grow }; };
  const inside = (b) => lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h;
  const vs = [...world.V.values()].filter((v) => v.home !== 'inside' && v.sx !== undefined && !v.gone);
  // draw order: statics before villagers on the same foot line, so on a tie the villager is in front; every building
  // of a lot is its group's; the labels are the front layer, over everything
  const order = [
    ...(L?.lots ?? []).flatMap((l) => l.buildings.map((b) => ({ y: b.y, k: 0, rect: b.rect, out: { kind: 'group', id: l.group } }))),
    ...(L?.labels ?? []).map((l) => ({ y: Infinity, k: 0, rect: l, out: { kind: 'group', id: l.group } })),
    // the well and its "+" bubble (groups design 2.F): the bubble is an overlay, in front of everything but the labels
    ...(wellRect() ? [{ y: wellOf().y, k: 0, rect: wellRect(), out: { kind: 'well', id: null } }, { y: Infinity, k: 0, rect: plusRect(), out: { kind: 'well', id: null } }] : []),
    ...vs.map((v) => ({ y: Math.round(v.sy), k: 1, rect: box(v, 0.5), out: { kind: 'terminal', id: v.id } })),
    // the aging feature: the house of one compacting inside answers for it (its tooltip says "compactando"; a click opens it)
    ...[...world.V.values()].filter((v) => v.compact && v.home === 'inside').flatMap((v) => { const b = B.homeBuilding(world, v); return b?.rect ? [{ y: b.y, k: 0.5, rect: b.rect, out: { kind: 'terminal', id: v.id } }] : []; }),
    // Task 70: an apprentice is never its own target: it answers with its parent (app = which one, for the tooltip)
    ...[...crew.values()].filter((m) => !m.leaving).map((m) => ({ y: Math.round(m.y), k: 1, rect: { x: m.x + crewOf.SPRITE.dx, y: m.y + crewOf.SPRITE.dy, w: crewOf.SPRITE.w, h: crewOf.SPRITE.h }, out: { kind: 'terminal', id: m.parent, app: m.id } })),
  ].sort((p, q) => q.y - p.y || q.k - p.k);
  for (const o of order) if (inside(o.rect)) return o.out;
  for (const v of [...vs].sort((p, q) => q.sy - p.sy)) if (inside(box(v, 1))) return { kind: 'terminal', id: v.id };
  return mask.solid(solidMask, lx, ly) ? { kind: 'island', id: null } : null;
}
// the top of what the town draws now, as a client y (a plate over the island sits just above it): its bounds (the island,
// a crown or a chimney past it) and each villager standing out there with its head, pointer or bubble; null before a layout.
// ponytail: the villagers as they stand now; one that walks up under a 6 s plate is drawn under it
export function townTop() {
  if (!L?.bounds || !W || tiny) return null;
  const vs = [...world.V.values()].filter((v) => v.home !== 'inside' && v.sy !== undefined && !v.gone);
  const y = Math.min(L.bounds.y, ...vs.map((v) => v.sy + (waits(v) ? BUBBLE.dy - 10 : -30)));
  return cv.getBoundingClientRect().top + ((y - scrollY) * S) / dpr;
}
// the bottom of what the town draws (its bounds) as a client y: a plate goes under a town docked at the top (tips.place)
export function townBottom() {
  if (!L?.bounds || !W || tiny) return null;
  return cv.getBoundingClientRect().top + ((L.bounds.y + L.bounds.h - scrollY) * S) / dpr;
}
// for Task 25's drag: is this client point island ground?
export function solidAt(cx, cy) { return hit(cx, cy)?.kind === 'island'; }
function hitMenu(cx, cy) { const h = hit(cx, cy); return h && { target: h.kind === 'well' ? 'plaza' : h.kind, id: h.id }; } // the well's right-click: the plaza's menu

// hit.js's answer for the pointer (a hit() result, or null off the scene)
export function hover(h) {
  if (!M) return;
  const id = h?.kind === 'terminal' ? h.id : null;
  hoverApp = (id && h.app) || null;
  if (id !== hoverId) { hoverId = id; redraw(); }
  if ((h?.kind === 'well') !== wellHover) { wellHover = h?.kind === 'well'; redraw(); }
  wrap.style.cursor = hoverId || wellHover ? 'pointer' : h?.kind === 'island' && cut() ? 'grab' : ''; // a cut town's ground pans (stream v)
  refreshTip();
}
export const onMoved = (fn) => { moved = fn; };
// Task 53, only with the debug overlay: F9 hides or shows it, F10 lays the town out in the next reference box (then the real one)
function debugKey(e) {
  if (e.key !== 'F9' && e.key !== 'F10') return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'F9') { dbg.toggle(); redraw(); return; }
  refAt = (refAt + 1) % (dbg.REFS.length + 1);
  layoutSig = ''; resize();
}
// AUTO: the debug overlay's tally (every bake's check() and lint() faults), null without ALDEA_VILLAGE_DEBUG
export const debugTally = () => dbg?.tally() ?? null;
// AUTO (Task 51): the ambient actors now, and when the next gust and the bird come (seconds from now)
export const ambientInfo = () => amb && { t: now(), gust: amb.sched.gust.at - now(), bird: amb.sched.bird.at - now(), until: amb.sched.bird.until - now(), memories: [...memories], actors: amb.actors.map(({ id, kind, group, building, x, y, f, on }) => ({ id, kind, group, building, x: Math.round(x), y: Math.round(y), f, on })) };
// Ctrl down/up anywhere in Aldea: plates on or off now, and one more frame at the 3 s timeout
function onCtrl(e) {
  const t = performance.now();
  if (hold.key(e, t)) redraw();
  clearTimeout(holdTimer);
  const d = hold.deadline();
  if (d !== Infinity) holdTimer = setTimeout(redraw, Math.max(0, d - t) + 5);
}
function press(id) { if (id !== pressId) { pressId = id; redraw(); } }
// one frame now when the loop is asleep (a running loop draws it on its next frame anyway)
function redraw() { if (!raf && !paused()) draw(now()); }
// the tooltip follows its villager and its state, every frame while it's shown. It goes on the panel's side (above the
// head when the island docks at the bottom, under the feet when at the top), where the window has room, clamped to it
// the aging feature: one compacting with no house to go into writes its memories where it stands: a scroll drawn from
// scratch in its back hand (the front one holds an old one's cane) (5x4: the pack's ink round a cream sheet), its line of
// writing stepping 1 px twice a second (still with reduced motion). In the pack's palette, nowhere near the attention orange
function scroll(X, Y, flip, k) {
  const x = flip ? X + 5 : X - 9, y = Y - 7;
  bx.fillStyle = INK; bx.fillRect(x, y, 5, 4);
  bx.fillStyle = '#ead4aa'; bx.fillRect(x + 1, y + 1, 3, 2);
  bx.fillStyle = '#8b9bb4'; bx.fillRect(x + 1 + k, y + 1, 2, 1);
  bx.fillStyle = '#c28569'; bx.fillRect(x, y + 3, 1, 1); bx.fillRect(x + 4, y + 3, 1, 1);   // its rolled ends
}
// the aging feature: "· contexto 83 % · compactada 2 veces" (nothing with Opciones off or nothing known)
function ageTip(r) {
  if (!r || M().ui?.aging === false) return '';
  const n = r.compactions ?? 0;
  return (typeof r.ctx === 'number' ? ` · ${tr('age.ctx', r.ctx)}` : '') + (r.compacting ? ` · ${tr('age.compacting')}` : '') + (n ? ` · ${n === 1 ? tr('age.compacted1') : tr('age.compactedN', n)}` : '');
}
function refreshTip() {
  const v = hoverId && world.V.get(hoverId), { groups, list, states } = M(), t = v && list.find((x) => x.id === hoverId);
  if (!v && wellHover && !tiny && wellOf()) return wellTip();
  if (!v || !t || (v.home === 'inside' && !v.compact) || tiny) { tip.hidden = true; return; }   // compacting: its house's tooltip
  const n = numberOf(list, hoverId), m = hoverApp && crew.get(hoverApp); // Task 71: the shortcut (the plate needs Ctrl)
  // Task 70: over an apprentice, its own words, at it (a click still goes to its parent)
  tip.replaceChildren(bare(m ? tr('apprentice.tip', m.desc || '?') : markTitle(groups.find((g) => g.id === t.group)?.name ?? tr('group.none'), label(t, list), states[hoverId]) + ageTip(states[hoverId]) + (n ? ` · Ctrl+${n}` : '')));
  tip.hidden = false;
  const r = cv.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight, ax = m ? m.x : v.sx, ay = m ? m.y : v.sy;
  const x = r.left + ((ax - scrollX) * S) / dpr, below = M().geometry?.dock === 'top';
  const y = below ? r.top + ((ay - scrollY + 14) * S) / dpr + 4 : r.top + ((ay - scrollY - (m ? 18 : 24)) * S) / dpr - hh - 4;
  const clamp = (n, hi) => Math.round(Math.max(4, Math.min(n, hi - 4)));
  tip.style.left = `${clamp(x - w / 2, isle.innerWidth - w)}px`;
  tip.style.top = `${clamp(y, isle.innerHeight - hh)}px`;
}

// ---- test hooks (the AUTO driver) ----
// the i-th villager in Aldea order (0-based) as a client point on its body, or null
export function point(i) {
  if (!M || !art) return null;
  const { list } = M(), v = list[i] && world.V.get(list[i].id);
  if (!v || v.sx === undefined) return null;
  const r = cv.getBoundingClientRect(), hb = art.hitbox, a = art.anchor;
  return { x: Math.round(r.left + ((v.sx + hb.x + hb.w / 2 - a.x - scrollX) * S) / dpr), y: Math.round(r.top + ((v.sy + hb.y + hb.h / 2 - a.y - scrollY) * S) / dpr) };
}
// the first visible logical pixel (scanned from the right, every 4 px) whose hit passes `ok`, as a client point
function scan(ok) {
  if (!W || tiny) return null;
  const r = cv.getBoundingClientRect();
  for (let ly = 0; ly < H; ly += 4) for (let lx = W - 1; lx >= 0; lx -= 4) {
    const p = { x: Math.round(r.left + ((lx + 0.5) * S) / dpr), y: Math.round(r.top + ((ly + 0.5) * S) / dpr) };
    if (ok(hit(p.x, p.y), p)) return p;
  }
  return null;
}
// a client point on bare island ground (the island menu), and one where nothing is drawn (click-through)
export const islandPoint = () => scan((h) => h?.kind === 'island');
// (clear of the box's 6 px edge bands too: resting there shows a size grip, Task 27b)
export const clearPoint = () => {
  const b = wrap.getBoundingClientRect(), inner = (p) => p.x >= b.left + 8 && p.x < b.right - 8 && p.y >= b.top + 8 && p.y < b.bottom - 8;
  return scan((h, p) => h === null && inner(p) && alphaAt(p.x, p.y) === 0);
};
// the canvas's own alpha at a client point (0..255; null off the canvas): the overlay's see-through proof
export function alphaAt(cx, cy) {
  const r = cv.getBoundingClientRect(), x = Math.floor((cx - r.left) * dpr), y = Math.floor((cy - r.top) * dpr);
  return x >= 0 && y >= 0 && x < cv.width && y < cv.height ? ctx.getImageData(x, y, 1, 1).data[3] : null;
}
// a logical scene point (scroll space, as villagers() reports) as a client point
export function clientOf(lx, ly) {
  const r = cv.getBoundingClientRect();
  return { x: Math.round(r.left + ((lx - scrollX + 0.5) * S) / dpr), y: Math.round(r.top + ((ly - scrollY + 0.5) * S) / dpr) };
}
export function housePoint(gid) {
  const l = L?.lots.find((x) => x.group === gid), h = l && (l.buildings.find((b) => b.main) ?? l.buildings[0])?.rect, r = cv.getBoundingClientRect();
  return h && { x: Math.round(r.left + ((h.x + h.w / 2 - scrollX) * S) / dpr), y: Math.round(r.top + ((Math.max(scrollY, h.y) + h.h / 2 - scrollY) * S) / dpr) };
}
// a logical scene point: the canvas's pixel there, the baked back layer's pixel, and whether a middle-layer sprite or a
// sign covers it (the no-trails proof on island ground: once a villager left, the canvas shows the back layer again)
export function groundAt(lx, ly) {
  const p = clientOf(lx, ly), r = cv.getBoundingClientRect(), x = Math.floor((p.x - r.left) * dpr), y = Math.floor((p.y - r.top) * dpr);
  const rectOf = (o) => { const z = art.size(o.name); return { x: o.x - (z.w >> 1), y: o.y - z.foot - (o.lift ?? 0), w: z.w, h: z.h }; };
  const on = (q) => lx >= q.x && lx < q.x + q.w && ly >= q.y && ly < q.y + q.h;
  // the debug overlay paints over everything: where it does, the canvas isn't the ground (Task 69)
  const covered = statics.some((s) => on(rectOf(s.o))) || (L?.labels ?? []).some(on) || !!dbg?.covers(lx, ly, Math.round(scrollX), Math.round(scrollY));
  return { canvas: [...ctx.getImageData(x, y, 1, 1).data], ground: back ? [...back.getContext('2d').getImageData(Math.floor(lx), Math.floor(ly), 1, 1).data] : null, covered };
}
export const frameCount = () => frames;
// Task 70: the apprentices: how many stand (not leaving), each parent's "+N", and each one with a client point on its body
export const apprentices = () => ({ drawn: crewDrawn, more: Object.fromEntries(more), crew: [...crew.values()].map((m) => ({ id: m.id, parent: m.parent, walking: !!m.path, leaving: !!m.leaving, x: Math.round(m.x), y: Math.round(m.y), at: clientOf(m.x, m.y - 8) })) });
// the review gate: the scene as a scene of cssW x cssH at dpr would draw it (a PNG data URL), then back to the real
// size. A window can't be taller than the screen; this canvas can
let lastShot = null;
export const shotInfo = () => lastShot;
export function sceneAt(cw, ch, d) {
  snapping = true;
  try {
    if (!art || !fit(cw, ch, d)) { resize(); return null; }
    B.place(world, env()); draw(now());
    const url = cv.toDataURL('image/png');
    // what the shot shows, for the driver: its scale and scroll, every villager and house in layout coordinates
    lastShot = { S, scroll: { x: Math.round(scrollX), y: Math.round(scrollY) }, villagers: villagers(), houses: (L?.lots ?? []).flatMap((l) => l.buildings.map((b) => ({ id: b.id, name: b.name, group: l.group, rect: b.rect }))) };
    resize();
    return url;
  } finally { snapping = false; }
}
export const bubbles = () => drawnBubbles;
export const villagers = () => [...world.V.values()].map((v) => ({ id: v.id, st: v.st, home: v.home, x: Math.round(v.sx ?? v.x), y: Math.round(v.sy ?? v.y), walking: !!v.walking, still: !v.path,
  age: v.age ?? 0, marks: v.marks ?? 0, compact: !!v.compact, writing: !!v.writing, slow: v.slow ?? 1, house: B.homeBuilding(world, v)?.id ?? null }));   // aging: its age, marks, compaction, house
const town = () => (view && M ? view.town(M()) : null);
export const info = () => ({ W, H, S, dpr, tiny, need: town()?.need ?? null, minH: town()?.cut().need.h ?? 0, crop: !!F?.crop, pan: !!F?.pan, scrollW, scrollH, cut: cut(), held: !!manual, manual: manual?.active ?? null, panning: !!grab0, villagers: world.V.size, running: !!(raf || timer), bakes, pop: wrap.classList.contains('pop'), moving: pan?.kind ?? null, dissolve: !!dissolve, plates: platesDrawn, snow: snowDrawn,
  lanes: (L?.paths ?? []).filter((p) => p.id.startsWith('lane.')).length,   // the cross streets drawn (Facu's gate)
  // Task 68: every house in layout coordinates (offset = where the town's origin is: minus it, town coordinates), the
  // view's scroll, a change animating (its phases) or waiting for a villager to walk in, the strip's off-view marks
  offset: L?.offset ?? null, scroll: { x: Math.round(scrollX), y: Math.round(scrollY) }, houses: (L?.lots ?? []).flatMap((l) => l.buildings.map((b) => ({ id: b.id, group: l.group, x: b.x, y: b.y, screen: screenOf(b.x, b.y) }))),
  boxWait: !!waitBox, lastBox, inView: inView(), box: boxAbs(M().geometry), growing: grow ? { at: Math.round((now() - grow.t0) * 1000), ms: Math.round(grow.P.end * 1000), built: Math.round(grow.P.built * 1000), frames: grow.P.frames, phases: grow.P.phases, born: grow.P.born.filter((o) => o.kind === 'building').map((o) => o.id), gone: grow.P.gone.filter((o) => o.kind === 'building').map((o) => o.id) } : null,
  deferred, off: offSig ? offSig.split(',') : [], client: { town: townRect(), box: rectOf(wrap) } });
// client rects (window px): the scene's box (#scene) and what the town draws (its bounds) at the view's scroll now
const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
function townRect() {
  if (!L?.bounds || !W || tiny) return null;
  const r = cv.getBoundingClientRect(), b = L.bounds, k = S / dpr;
  return { x: r.left + (b.x - scrollX) * k, y: r.top + (b.y - scrollY) * k, width: b.w * k, height: b.h * k };
}
// the box on the work area (DIP): the island, or what the open panel leaves of a full one (layout.js)
const boxAbs = (g, b = g?.island) => (b && g.area ? { x: b.x - g.area.x, y: b.y - g.area.y, w: b.width, h: b.height } : null);
// the town on screen whole (the island and every sprite past it: nothing cut at the box's edge) at the view's scroll now
function inView() {
  const b = L?.bounds;
  if (!b) return true;
  const x = b.x - Math.round(scrollX), y = b.y - Math.round(scrollY);
  return x >= 0 && y >= 0 && x + b.w <= W && y + b.h <= H;
}
// a layout point on the work area (DIP, from main's geometry): where it is on screen, whatever the box did
function screenOf(x, y) {
  const b = boxAbs(M().geometry), ax = b?.x ?? 0, ay = b?.y ?? 0, r = (v) => Math.round(v * 100) / 100;
  return { x: r(ax + ((x - scrollX) * S) / dpr), y: r(ay + ((y - scrollY) * S) / dpr) };
}
// AUTO: the canvas at each stage of the next change (on), then the frames recorded (off)
let rec = null;
export const record = (on) => { const out = rec; rec = on ? [] : null; return out; };
// AUTO: the same groups and terminals on another village seed, laid out at once (the review renders)
export function reseed(n) {
  view = townView(measure, n); seed = n; laidT = needT = null; grow = null; layoutSig = '';
  if (art && fit(cssW, cssH, dpr)) { align(); B.place(world, env()); redraw(); }
  wake();
}
// AUTO: the canvas as it is now (a growth stage without sceneAt's refit)
export const shot = () => { if (!paused()) draw(now()); return cv.toDataURL('image/png'); };
// AUTO (stream x): the world theme on screen, its pieces in the layout (layout coordinates, by name), the layout's
// invariant and lint faults (the rules imported only when asked), theme.css's roles now
export async function themeInfo() {
  const [{ check }, { lint }] = await Promise.all([import('../../shared/village/invariants.js'), import('../../shared/village/lint.js')]);
  const G = L?.island ? { ...L, ground: { island: L.island } } : null, pieces = {};
  for (const o of L?.objects ?? []) if (o.theme) (pieces[o.name] ??= []).push({ x: o.x, y: o.y });
  const css = isle.getComputedStyle(idoc.documentElement), vars = Object.fromEntries(['--bg', '--surface', '--text', '--attn', '--attn-hi', '--attn-lo'].map((k) => [k, css.getPropertyValue(k).trim()]));
  const spots = [...Object.values(L?.walkAreas ?? {}).map((a) => a.spots), ...(L?.lots ?? []).map((l) => [l.sleep, l.homes])];
  return { theme: themeId, art: art.themeId(), pieces, vars, spots, dissolve: !!dissolve, faults: G ? [...check(G, measure).map((f) => f.msg), ...lint(G, measure).map((f) => `${f.id} ${f.msg}`)] : null };
}
// AUTO (stream x): what the art draws alone on a clear canvas (PNG data URLs): the "!" bubble, the check bubble, the "z"
// (exempt: a theme leaves them exactly as they are) and one villager's idle frame (a graded theme grades it on purpose)
export function themePixels() {
  const v = [...world.V.values()][0], c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 64; c.height = 64;
  const one = (draw) => { g.clearRect(0, 0, 64, 64); draw(); return c.toDataURL('image/png'); };
  return {
    bang: one(() => art.bang(g, 2, 2, 'attn')),
    check: one(() => { art.box(g, 2, 2, 16, 16); art.tail(g, 9, 17); art.icon(g, 'listo', 5, 5); }),
    zee: one(() => { art.zee(g, 0, 2, 2, 0); art.zee(g, 1, 10, 2, 1); art.zee(g, 2, 18, 2, 2); }),
    char: v ? one(() => art.char(g, v.look, 'idle', 0, 32, 48, false, false, null)) : null,
  };
}

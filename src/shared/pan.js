// The cut town's pan by hand (stream v, the owner: the terminal wins, so the town may be cut; then the person moves
// around it to find a villager). Pure: renderer/hit.js asks what a press is, scene.js where the view goes.
// Scroll space = the layout's logical pixels (scene.js scrollX/Y): one art pixel, S device pixels. Every scroll is a
// whole one (one grid, never a subpixel).

import { spring, inertia, SPRING, INERTIA } from './motion.js';

export const SLOP = 4; // below 4 px a press is a click (hit.js's island drag, the same rule)
export const STEP = 24; // one wheel notch, logical px

// what a press starts (decided at the press, done past SLOP):
//   bar    a press on the title bar (or the isla mini's strip), not on its buttons: it always moves the window
//   ground a press on the town's ground (the scene's mask: never a villager, a house or a sign, those are clicks)
//   cut    the town is cut (the view shows part of it)
//   noDrag the window can't move (a full island)
// -> 'pan' | 'move' | null (a click, or nothing of ours). The ground moves the island like any window, cut or not (Facu,
// 2026-12-18: a small island is often cut, and it has to move); a cut town pans with the wheel (Shift: sideways), or by
// hand only where the window can't move (full)
export function dragKind({ bar, ground, cut, noDrag }) {
  if (bar) return noDrag ? null : 'move';
  if (!ground) return null;
  if (noDrag) return cut ? 'pan' : null;
  return 'move';
}

// past the slop: a drag, else a click
export const dragged = (dx, dy) => Math.hypot(dx, dy) >= SLOP;

// one axis: the view (n logical px) over the town (total): from 0 to the town's far edge; a town narrower than the view
// stays centered (negative scroll, as growth.scrollTo)
export function clampAxis(v, view, total) {
  const n = total - view;
  return n <= 0 ? Math.round(n / 2) : Math.max(0, Math.min(n, Math.round(v)));
}
// view = { W, H } (logical), town = { w, h } (scrollW, scrollH)
export const clampScroll = (s, view, town) => ({ x: clampAxis(s.x, view.W, town.w), y: clampAxis(s.y, view.H, town.h) });

// where a drag puts the view: the ground under the press stays under the pointer. from = the scroll at the press,
// (dx, dy) = the pointer's move in CSS px, k = logical px per CSS px (dpr / S). Whole logical px, clamped
export const dragScroll = (from, dx, dy, k, view, town) => clampScroll({ x: from.x - Math.round(dx * k), y: from.y - Math.round(dy * k) }, view, town);

// a wheel notch over a cut town: the vertical wheel pans up and down, Shift+wheel sideways (Chromium may give Shift's
// notch as deltaX or keep it in deltaY: either), a touchpad's own deltaX sideways. An axis the town has no room on hands
// its notch to the other one (a town cut only sideways still pans with the plain wheel). room = { x, y } booleans.
// -> { x, y }: the move in logical px (STEP per notch, by sign). k (a precision touchpad, its deltas small): the deltas
// themselves times k (logical px per CSS px), unrounded (the caller keeps the fraction for the next one)
export function wheelPan({ dx = 0, dy = 0, shift = false }, room, k) {
  let h = shift ? dx || dy : dx, v = shift ? 0 : dy;
  if (v && !room.y && room.x) { h = h || v; v = 0; }
  if (h && !room.x && room.y) { v = v || h; h = 0; }
  const by = (d) => (k ? d * k : Math.sign(d) * STEP);
  return { x: room.x ? by(h) : 0, y: room.y ? by(v) : 0 };
}

// what the view does on a model change (scene.js follow()): manual = { active } after a pan by hand (the terminal active
// then), focus = the group the view last went to, seen = the terminal active then. A pan by hand holds until the active
// terminal changes; then (or with none) the view goes to the active one's neighborhood when the group changed, or when
// the new active villager stands out of the view (a click on its strip mark: the view goes to it)
// -> 'hold' | 'follow' | 'stay'
export function followStep({ manual, active, gid, focus, seen, offView }) {
  if (manual && manual.active === active) return 'hold';
  if (manual || gid !== focus) return 'follow';
  return active !== seen && offView ? 'follow' : 'stay';
}

// ---- motion (the owner, 2026-11-28: "todo suave"; spec §5.6): the camera springs to its target, a flick glides on.
// Float state here, scene.js draws Math.round of it (one art px grid) ----

// one step of the camera c = { x, y, vx, vy, to: { x, y } } -> the same shape, done once both axes landed
export function cameraStep(c, dt) {
  const a = spring({ x: c.x, v: c.vx }, c.to.x, dt, SPRING.camera), b = spring({ x: c.y, v: c.vy }, c.to.y, dt, SPRING.camera);
  return { x: a.x, y: b.x, vx: a.v, vy: b.v, to: c.to, done: a.done && b.done };
}

// a drag's release: the scroll's velocity (logical px/s) over its last 80 ms of samples [{ x, y, t }] (t in s, now = the
// release); none when slower than INERTIA.minStart or when the pointer rested before letting go; capped
export function flingVelocity(samples, now) {
  const recent = samples.filter((s) => now - s.t <= 0.08), a = recent[0], b = recent.at(-1);
  if (!a || b === a || b.t - a.t < 0.01) return { vx: 0, vy: 0 };
  const vx = (b.x - a.x) / (b.t - a.t), vy = (b.y - a.y) / (b.t - a.t), m = Math.hypot(vx, vy);
  if (m < INERTIA.minStart) return { vx: 0, vy: 0 };
  const k = Math.min(1, INERTIA.cap / m);
  return { vx: vx * k, vy: vy * k };
}

// one step of a glide g = { x, y, vx, vy } inside clamp (clampScroll bound to the view): an axis that hits the town's
// edge stops there and loses its velocity (hard edges: past them is transparent nothing, never a rubber band)
export function glideStep(g, dt, clamp) {
  const a = inertia({ x: g.x, v: g.vx }, dt, INERTIA), b = inertia({ x: g.y, v: g.vy }, dt, INERTIA);
  const c = clamp({ x: a.x, y: b.x }), hitX = c.x !== Math.round(a.x), hitY = c.y !== Math.round(b.x);
  const vx = hitX ? 0 : a.v, vy = hitY ? 0 : b.v;
  return { x: hitX ? c.x : a.x, y: hitY ? c.y : b.x, vx, vy, done: !vx && !vy };
}

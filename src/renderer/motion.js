// The renderer's motion driver (spec §4.2): the one reduced-motion read, the slots, the per-frame hook. Thin: the math is
// shared/motion.js. WAAPI only (transforms and opacity run on the compositor: xterm parsing a burst never drops their frames).
import { gridKeyframes, EASE, ART_FPS } from '../shared/motion.js';
import { idoc } from './island.js';

const mq = matchMedia('(prefers-reduced-motion: reduce)');
let motionSetting = () => true, slow = 1;
const subs = new Set();
// reduced = the system's "Animation effects" off (Chromium maps it to the media query) or ui.motion false. Every
// transition then ends in the frame it starts
export const reduced = () => mq.matches || motionSetting() === false;
// body.still for both causes: the CSS reads only it
// body.still on both windows' pages: the terminal's and the island's (island.js)
export const sync = () => { for (const b of [document.body, idoc.body]) b.classList.toggle('still', reduced()); };
export function init({ motion }) {
  motionSetting = motion;
  sync();
  mq.addEventListener('change', () => { sync(); for (const f of subs) f(); });
}
export const onReduced = (fn) => subs.add(fn);
// AUTO: every duration times k (a slowed transition the driver can sample and shoot)
export const setSlow = (k) => { slow = k > 0 ? k : 1; };
export const ms = (d) => d * slow;
export const slowK = () => slow; // the scene's springs step dt / slowK()

// the HUD's sprite pixel (--px, CSS px) and one device pixel
// d / w: the document or window whose pixels count (the island's lives on another monitor maybe: island.js)
export const hudUnit = (d = document) => parseFloat(getComputedStyle(d.documentElement).getPropertyValue('--px')) || 1;
export const devUnit = (w = window) => 1 / (w.devicePixelRatio || 1);
export const dev = (v, w = window) => Math.round(v * (w.devicePixelRatio || 1)) / (w.devicePixelRatio || 1);

// one live animation set per slot: a new play() cancels the last one (the caller reads where it was first: current())
const slots = new Map();
let frameFns = new Set(), raf = 0;
// parts = [[el, keyframes], ...] on one timing; opts = { dur (ms, before slow), frame (called every frame while it runs
// and once at its end: hit.redecide) }. -> a Promise: true when it finished, false when cancelled. Reduced: nothing
// animates, it resolves true at once (the caller's end state is the element's own style)
// delay (ms, before slow): it waits that long first, showing its first keyframe meanwhile (fill both)
export function play(slot, parts, { dur, frame, delay = 0 } = {}) {
  stop(slot);
  if (reduced() || !(dur > 0)) { frame?.(); return Promise.resolve(true); }
  // the end state holds (fill forwards) until the caller applied it in its then() (a closed panel hidden, a faded plate
  // gone): never one frame back at rest. Then the animations go (no idle cost: getAnimations() empty)
  const anims = parts.map(([el, kf]) => el.animate(kf, { duration: ms(dur), delay: ms(delay), fill: 'both' }));
  const entry = { anims, frame };
  slots.set(slot, entry);
  if (frame) { frameFns.add(frame); if (!raf) raf = requestAnimationFrame(loop); }
  const done = Promise.all(anims.map((a) => a.finished)).then(() => true, () => false).then((ok) => {
    if (slots.get(slot) === entry) { slots.delete(slot); end(entry); }
    return ok;
  });
  done.then(() => setTimeout(() => { for (const a of anims) a.cancel(); }, 0));
  return done;
}
function end(entry) { if (entry.frame && frameFns.delete(entry.frame)) entry.frame(); }
export function stop(slot) {
  const e = slots.get(slot);
  if (!e) return;
  slots.delete(slot);
  for (const a of e.anims) a.cancel();
  end(e);
}
export const running = (slot) => slots.has(slot);
function loop() {
  raf = 0;
  if (!frameFns.size) return;
  for (const f of frameFns) f();
  raf = requestAnimationFrame(loop);
}
// an element's animated value now (computed: the running animation included)
export const current = (el, prop) => getComputedStyle(el)[prop];

// a translate between two values on the device-pixel grid. axis 'x' | 'y'; base = the element's own position on screen
// (client px) on that axis, so every frame lands on a whole device px
export const slide = (axis, from, to, { dur, ease, base = 0, unit = devUnit() }) =>
  gridKeyframes('translate', from, to, { dur: ms(dur), ease, unit, base, fmt: (v) => (axis === 'x' ? `${v}px 0` : `0 ${v}px`) });

// HUD chrome in or out (spec §5.11): opacity (allowed on chrome, never on the town) plus an optional rise of `rise` --px
// on the --px grid. -> play()'s Promise
const curve = (e) => `cubic-bezier(${e.join(', ')})`;
// from = the opacity it starts at (a reverse mid-fade continues from where it shows), the duration scaled by the way left
export function fade(slot, el, show, { dur, rise = 0, from = show ? 0 : 1 }) {
  dur *= show ? 1 - from : from;
  const parts = [[el, [{ opacity: from, easing: curve(EASE.out) }, { opacity: show ? 1 : 0 }]]];
  if (rise) { const u = hudUnit(); parts.push([el, slide('y', show ? rise * u : 0, show ? 0 : rise * u, { dur, ease: EASE.out, unit: u })]); }
  return play(slot, parts, { dur });
}
// the pixel pop (the "!"'s grammar): one frame at ART_FPS per value of ys (translate y in --px, + = down), held, then
// at `end` (--px; out holds its last frame until the caller hides it). Plates and tips: in = [3, -1, 0], out = [-1]
export function pop(slot, el, ys, end = 0) {
  const u = hudUnit(), n = ys.length;
  const kf = [...ys.map((y, i) => ({ offset: i / n, translate: `0 ${y * u}px`, easing: 'steps(1, end)' })), { offset: 1, translate: `0 ${end * u}px` }];
  return play(slot, [[el, kf]], { dur: (n * 1000) / ART_FPS });
}

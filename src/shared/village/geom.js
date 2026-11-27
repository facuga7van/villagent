// Rects are { x, y, w, h } in logical px. Pure.
import { mulberry32 } from '../wander.js';
import { hash } from '../villagers.js';

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;   // overlap
export const touch = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h; // overlap or shared edge
export const grow = (r, n) => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });
export const move = (r, dx, dy) => ({ ...r, x: r.x + dx, y: r.y + dy });


// the one size of a marker bubble and of a standing villager, relative to the feet (x, y). Tasks 38, 45, 48 and 50 all use these
export const BUBBLE = { dx: -9, dy: -47, w: 18, h: 26 };   // the '!' (the largest): 16x20 + its white rim + the tail
export const BODY = { dx: -8, dy: -21, w: 17, h: 34 };     // figure + the number plate under the feet
export const FEET = { dx: -7, dy: -3, w: 14, h: 5 };       // the feet alone: what wander positions and sleep spots keep out of an apron
// the figures as drawn, without plates or bubbles: what two of them standing still never overlap. A villager: the
// manifest's human hitbox (17x22 around the anchor); an apprentice: the small goblin (tools/mini-goblin.json: 16x11)
export const FIGURE = { dx: -8, dy: -21, w: 17, h: 22 };
export const MINI = { dx: -8, dy: -11, w: 16, h: 11 };
export const boxAt = (b, x, y) => ({ x: x + b.dx, y: y + b.dy, w: b.w, h: b.h });
// mill blades turn over a disc (96 px: r 48) around their hub: does it reach any pixel of rect? Lint M1, the forest and the
// labels keep off it with the same test
export const discHits = (hub, r, rad = 48) => Math.hypot(Math.max(r.x - hub.x, 0, hub.x - (r.x + r.w - 1)), Math.max(r.y - hub.y, 0, hub.y - (r.y + r.h - 1))) < rad;
// the workbench a working villager pulls out, on its spot's side, at its feet (Tasks 45, 50)
export const BENCH = { left: { dx: -25, dy: -12, w: 16, h: 14 }, right: { dx: 9, dy: -12, w: 16, h: 14 } };

// one independent stream per slot: adding a slot never shifts another slot's draws
export const rngFor = (seed, ...keys) => mulberry32((seed ^ hash(keys.join(':'))) >>> 0);
// an order of preference drawn once; callers take the first candidate that fits
export function shuffled(list, rng) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// a sprite with its foot at (x, y) and its footprint there; its kind is its name's prefix (bld.hut.red -> building)
const KIND = { bld: 'building', part: 'part', prop: 'prop', tree: 'tree', crop: 'crop', animal: 'animal', fence: 'fence', flat: 'flat', mill: 'blades' };
export function place(name, x, y, measure, extra) {
  const s = measure.size(name);
  if (!s) throw new Error(`unknown sprite ${name}`);
  const f = s.footprint;
  return { name, kind: KIND[name.split('.')[0]] ?? 'prop', x, y, footprint: f ? { x: x + f.dx, y: y + f.dy, w: f.w, h: f.h } : null, ...extra };
}

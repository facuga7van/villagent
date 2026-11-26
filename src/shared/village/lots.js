// Lots (spec §5.3): each group's column of the village, its stamp, the depth of each building and where the stamp sits
// in the lot. Pure. Identity (stamp, depths) depends on the group, the seed and "does it fit", never on the size.
import { zones } from '../layout-scene.js';
import { rngFor, touch } from './geom.js';
import { hash } from '../villagers.js';
import { validate } from './stamps.js';

export const MIN = 72, COMPACT = 44;
// feet from the street (y 0..16): three depths behind it, two in front (60 / 76 px past its front edge)
export const BACK = [-14, -18, -26], FRONT = [76, 92];
const SHALLOW = { main: -14, other: -18 };   // = stamps.js SHALLOW: expand() puts them there itself
const weight = (c) => 3 + c;

// the island across a window w wide: whole 16 px columns, at least 4 px in from each side, centered
export const span = (w) => { const cols = Math.floor((w - 8) / 16); return { x0: (w - 16 * cols) >> 1, cols }; };

// [{ group, x, w, tier }] across the island (not the window): weight 3 + count, 72 px minimum; when even that
// overflows, the 44 px compact minimum
export function widths(groups, counts, w) {
  const { x0, cols } = span(w), fill = (minZone) => zones(groups, counts, 16 * cols, 0, { minZone, weight }).zones;
  let Z = fill(MIN);
  if (Z.reduce((s, z) => s + z.w, 0) > 16 * cols) Z = fill(COMPACT);
  // ponytail: one shared 44 px floor; a lot of 7+ terminals relies on its weight to reach its own compact minimum
  return Z.map((z) => ({ group: z.id, x: x0 + z.x, w: z.w, tier: z.w < MIN ? 'compact' : 'full' }));
}

// the lots' compact minimums, rounded up to whole island columns, + the 8 px around the island
export const minWidth = (groups, counts) => 16 * Math.ceil(groups.reduce((s, g) => s + Math.max(COMPACT, 16 * Math.ceil((counts[g.id] ?? 0) / 3) + 12), 0) / 16) + 8;

// the first stamp of the group's own order of preference that fits the lot; null when none does. A `lead` stamp (the
// approved mockup's neighborhood of its type) comes first; the rest by a draw per stamp id, so adding a stamp to the
// catalog never reorders the others. The 44 px huts are for compact lots: a full lot takes one only when nothing bigger fits
export function pickStamp(group, lot, seed, catalog) {
  const rank = (s) => (s.lead ? -1 : hash(`${seed}:${group.id}:${s.id}`));
  const order = catalog.filter((s) => s.type === group.building).sort((a, b) => rank(a) - rank(b));
  const fits = (s) => s.w <= lot.w && (s.needs?.clear ?? 0) <= lot.w;
  return (lot.w >= MIN && order.find((s) => s.w > COMPACT && fits(s))) || order.find(fits) || null;
}

// the stamp with building i's foot at ys[i] (deep coordinates): what hangs on it moves along, its door path stretches
export function restamp(stamp, ys) {
  const dy = stamp.buildings.map((b, i) => (ys[i] ?? b.y) - b.y);
  if (dy.every((d) => !d)) return stamp;
  const B = stamp.buildings, front = (i) => B[i].y > 0;
  const doorOf = (p) => (p.end.kind === 'door' ? p.end.ref : undefined);
  const paths = stamp.paths.map((p) => {
    const i = doorOf(p);
    if (i !== undefined && dy[i]) {
      if (!front(i)) return { ...p, y: p.y + dy[i], h: p.h - dy[i] };       // straight up from the street to the foot
      if (B[i].door.side === 'back') return { ...p, h: p.h + dy[i] };        // from the street down to behind the roof
      return { ...p, y: p.y + dy[i] };                                       // the L's foot, beside the door
    }
    if (p.end.kind !== 'path') return p;
    const k = stamp.paths.findIndex((q) => { const j = doorOf(q); return j !== undefined && dy[j] && front(j) && B[j].door.side === 'front' && touch(p, q); });
    return k < 0 ? p : { ...p, h: p.h + dy[stamp.paths[k].end.ref] };       // the L's run, as long as the door is far
  });
  const on = (q) => (q.on !== undefined && dy[q.on] ? { ...q, y: q.y + dy[q.on] } : q);
  const deeper = Math.max(0, ...B.map((b, i) => (front(i) ? 0 : -dy[i]))), farther = Math.max(0, ...B.map((b, i) => (front(i) ? dy[i] : 0)));
  return { ...stamp, back: stamp.back + deeper, front: stamp.front + farther, paths,
    buildings: B.map((b, i) => (dy[i] ? { ...b, y: b.y + dy[i] } : b)), parts: stamp.parts.map(on), sleep: stamp.sleep.map(on) };
}

// the depths building i of a stamp can take and stay legal (deep), memoized per stamp
const legalCache = new WeakMap();
function options(stamp, i, measure) {
  let m = legalCache.get(stamp);
  if (!m) legalCache.set(stamp, (m = new Map()));
  if (!m.has(i)) {
    const b = stamp.buildings[i];
    m.set(i, (b.y < 0 ? BACK : FRONT).filter((y) => {
      if (y === b.y) return true;
      const t = restamp(stamp, { [i]: y });
      return t.paths.every((p) => p.h >= 12) && !validate(t, measure).some((v) => v.profile === 'deep');
    }));
  }
  return m.get(i);
}

// lots: [{ group, stamp }] in order -> per lot { [building index]: foot y }. Deep: drawn per building, re-drawn (next value
// of its stream) while it equals the left neighbor's main depth, or the right neighbor's when that one has no choice.
// Shallow: main 14, the rest 18 (spec §5.2). room = { back, front }: px the island has behind and in front of the street;
// a depth that would make the stamp need more is not offered (its own depth always is)
export function depths(lots, seed, profile, measure, room = { back: Infinity, front: Infinity }) {
  const out = [], mainOpts = lots.map(({ stamp }) => { const m = stamp.buildings.findIndex((b) => b.main); return m < 0 ? [] : options(stamp, m, measure); });
  let left;
  for (const [n, { group, stamp }] of lots.entries()) {
    const avoid = [left, mainOpts[n + 1]?.length === 1 ? mainOpts[n + 1][0] : undefined];
    const ys = {};
    stamp.buildings.forEach((b, i) => {
      if (profile !== 'deep') { ys[i] = b.main ? SHALLOW.main : SHALLOW.other; return; }
      const opt = options(stamp, i, measure).filter((y) => { if (y === b.y) return true; const t = restamp(stamp, { [i]: y }); return t.back <= room.back && t.front <= room.front; });
      if (!opt.length) { ys[i] = b.y; return; }
      const r = rngFor(seed, group, 'depth', i), draw = () => opt[Math.floor(r() * opt.length)];
      let y = draw();
      for (let k = 0; avoid.includes(y) && k < 32 && opt.some((o) => !avoid.includes(o)); k++) y = draw();
      ys[i] = y;
    });
    // ponytail: each building checked alone; two moved buildings that clash keep the stamp's own depths
    if (profile === 'deep' && validate(restamp(stamp, ys), measure).some((v) => v.profile === 'deep')) stamp.buildings.forEach((b, i) => { if (!b.main) ys[i] = b.y; });
    const m = stamp.buildings.findIndex((b) => b.main);
    left = m < 0 ? undefined : ys[m];
    out.push(ys);
  }
  return out;
}

// where the stamp's origin sits in its lot: a fixed fraction (0.3-0.7, once per group) of the free room
export const core = (lot, stamp, seed) => lot.x + Math.round((lot.w - stamp.w) * (0.3 + 0.4 * rngFor(seed, lot.group, 'core')()));

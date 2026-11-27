// Task 70: apprentices, a terminal's live subagents (reducer.js `apprentices`). Pure: which ones show, where they stand
// beside their parent's workbench (free cells of the nav grid), and their walk in from the parent's door and back out.
// No plate, no bubble, never their own click target: the scene draws them and hit() answers with their parent.
import { CELL, route, smooth } from './village/nav.js';
import { boxAt, hit, BODY, BENCH, FEET, MINI } from './village/geom.js';
import { walkGrid } from './villagers.js';

export const SHOW = 3; // at most 3 per villager; the rest is a "+N" beside the parent
export const SPRITE = MINI; // the small goblin around its feet (tools/mini-goblin.json: 16x11)
// two apprentices' figures never touch: their 16x11 boxes 1 px apart at least, side by side or one row behind
export const SPREAD = { x: SPRITE.w + 1, y: SPRITE.h + 1 };
// feet offsets on a bench's side (x for d = +1; d = -1 mirrors it), every 2 px up to 64 px out and 26 px up or down,
// nearest first to the point just past the bench (33, 2), a step up or down costing double: they line up along its row
const RING = [];
for (let dy = -26; dy <= 24; dy += 2) for (let dx = 12; dx <= 64; dx += 2) RING.push([dx, dy]);
RING.sort((a, b) => Math.hypot(a[0] - 33, 2 * (a[1] - 2)) - Math.hypot(b[0] - 33, 2 * (b[1] - 2)));

// -> { shown, more }: the first `max` (oldest first, so nobody already drawn is swapped out) and how many don't fit
export const crowd = (list = [], max = SHOW) => ({ shown: list.slice(0, max), more: Math.max(0, list.length - max) });

// may every cell under rect r be walked on? (off the grid = no)
function cellsFree(g, r) {
  const x0 = Math.floor((r.x - g.x0) / CELL), x1 = Math.floor((r.x + r.w - 1 - g.x0) / CELL);
  const y0 = Math.floor((r.y - g.y0) / CELL), y1 = Math.floor((r.y + r.h - 1 - g.y0) / CELL);
  if (x0 < 0 || y0 < 0 || x1 >= g.cols || y1 >= g.rows) return false;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!g.cost[y * g.cols + x]) return false;
  return true;
}

// the scene layout (village.js place) and measure.size -> { g, free }. g = the town's own walk grid (the scene passes
// the villagers' world.g, villagers.js walkGrid: every footprint and the soil blocked, a whole body on the island). free(p, others) = may an apprentice stand at p?
//  - its whole feet box on walkable cells of g (every footprint and the soil blocked, grown by nav's FEET);
//  - its feet box off every workspot's body and bench (its own parent's too), every door, apron and gate (lint V1's
//    ways) and every label (exact rects: the grid's margin on top of a 34 px body leaves no yard any room);
//  - its figure drawn over nothing solid: no object with a footprint (fences, pens, props, buildings, trunks), no
//    villager at its spot, no name;
//  - its feet off `others` (the feet of whoever stands there now: villagers, the apprentices already placed);
//  - its figure off `figs` (the figures of the villagers standing there now, its parent too: geom FIGURE boxes).
export function field(L, size, g = walkGrid(L)) {
  if (!L?.island) return null;
  const spots = Object.values(L.walkAreas).flatMap((a) => a.spots ?? []), labels = L.labels ?? [];
  const ways = [...L.lots.flatMap((l) => l.buildings.filter((b) => b.door).flatMap((b) => [b.door.rect, b.door.apron])), ...L.pens.flatMap((p) => [p.gate, p.front])].filter(Boolean);
  const busy = [...spots.flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BENCH[s.side] ?? BENCH.right, s.x, s.y)]), ...ways, ...labels];
  const art = L.objects.filter((o) => o.footprint && o.kind !== 'animal').map((o) => {
    const z = size(o.name);
    return z ? { x: o.x - (z.w >> 1), y: o.y - (z.foot ?? z.h) - (o.lift ?? 0), w: z.w, h: z.h } : o.footprint;
  });
  const cover = [...art, ...spots.map((s) => boxAt(BODY, s.x, s.y)), ...labels];
  const free = (p, others = [], figs = []) => {
    const feet = boxAt(FEET, p.x, p.y), fig = boxAt(SPRITE, p.x, p.y);
    return cellsFree(g, feet) && !busy.some((r) => hit(r, feet)) && !cover.some((r) => hit(r, fig)) && !others.some((r) => hit(r, feet)) && !figs.some((r) => hit(r, fig));
  };
  // bare(r, others): nothing solid, no bench, no name and none of `others` under r (where the scene may put the "+N")
  const benches = spots.map((s) => boxAt(BENCH[s.side] ?? BENCH.right, s.x, s.y));
  const bare = (r, others = []) => ![...art, ...benches, ...labels, ...others].some((c) => hit(c, r));
  return { g, free, cellsFree: (r) => cellsFree(g, r), bare };
}

// a parent's apprentices (oldest first) seated beside the bench at `spot`: up to SHOW on free places, the rest (and any
// that find no room) counted in its "+N" -> { seats: [{ a, p }], more }. prev: id -> the place each one already has; it
// keeps it while it is still free, beside this bench and apart from the others (a villager wandering by moves nobody)
export function seat(list, spot, free, taken = [], prev = new Map()) {
  const { shown } = crowd(list), kept = new Map(), mine = [];
  for (const a of shown) {
    const p = prev.get(a.id), d = spot.side === 'left' ? -1 : 1;
    if (!p || !RING.some(([dx, dy]) => (p.x === spot.x + d * dx || p.x === spot.x - d * dx) && p.y === spot.y + dy)) continue;
    const others = [...taken, ...mine];
    if (others.every((q) => apartOf(q, p)) && free(p, others.map((q) => boxAt(FEET, q.x, q.y)))) { kept.set(a.id, p); mine.push(p); }
  }
  const fresh = slots(spot, free, shown.length - kept.size, [...taken, ...mine]);
  const seats = [];
  for (const a of shown) { const p = kept.get(a.id) ?? fresh.shift(); if (p) seats.push({ a, p }); }
  return { seats, more: list.length - seats.length };
}
const apartOf = (q, p) => Math.abs(q.x - p.x) >= SPREAD.x || Math.abs(q.y - p.y) >= SPREAD.y;

// up to n feet spots beside the bench at `spot` ({ x, y, side }), each free and SPREAD apart from the others and from `taken`;
// with no room on the bench's side (the island's edge), the parent's other side
export function slots(spot, free, n = SHOW, taken = []) {
  const d = spot.side === 'left' ? -1 : 1, out = [];
  const apart = (p) => [...taken, ...out].every((q) => apartOf(q, p));
  for (const side of [d, -d]) for (const [dx, dy] of RING) {
    if (out.length >= n || (side !== d && out.length)) break;
    const p = { x: spot.x + side * dx, y: spot.y + dy };
    if (apart(p) && free(p, [...taken, ...out].map((q) => boxAt(FEET, q.x, q.y)))) out.push(p);
  }
  return out;
}

// a walk from a to b on the grid (no grid or no route: straight)
export function path(g, a, b) {
  const r = g && route(g, a, b);
  return r ? smooth(g, r) : [a, b];
}

// one step of m = { x, y, path: [pts], leg } at `speed` px/s for dt s -> true while it still walks
export function step(m, dt, speed) {
  let left = speed * Math.max(0, dt);
  while (m.path && m.leg < m.path.length) {
    const p = m.path[m.leg], dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
    if (dx) m.face = dx < 0 ? -1 : 1;
    if (d > left) { m.x += (dx / d) * left; m.y += (dy / d) * left; return true; }
    m.x = p.x; m.y = p.y; left -= d; m.leg++;
  }
  m.path = null;
  return false;
}

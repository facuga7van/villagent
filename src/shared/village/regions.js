// Walk regions and workspots (spec §5.5). A group's region is its lot's column of the island, 6 px in from the edge,
// minus footprints (grown by 2), whole building sprites and pens, as a union of rectangles. A villager walks a straight
// segment only when it stays inside (sampled every 4 px): no pathfinder. Pure.
import { hit, grow, boxAt, rngFor, shuffled, BODY, BUBBLE, BENCH, FEET } from './geom.js';
import { inside } from './island.js';

// a standing villager stays whole on the island: BODY (geom.js) is [x - 8, x + 9) x [y - 21, y + 13), so its feet keep
// 21 px from the top edge, 12 from the bottom one (exclusive ends) and 8 from the sides (the spec's 6 px was for the feet)
const CELL = 16, TOP = 21, BOTTOM = 12, IN = 8;
const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };

// the walkable y range of island column c: below its top cell when that one is a diagonal corner, a body's reach in
function column(sil, c) {
  if (c < 0 || c >= sil.cols) return null;
  const diag = sil.cliffRows > 0 && (c === 0 || c === sil.cols - 1 || sil.top[c - 1] > sil.top[c] || sil.top[c + 1] > sil.top[c]);
  return [sil.yb - CELL * (sil.rows - sil.top[c]) + (diag ? CELL : 0) + TOP, sil.yb - CELL * sil.bottom[c] - BOTTOM];
}

// [x0, x1) intervals minus others
function subtract(runs, cuts) {
  for (const [a, b] of cuts) runs = runs.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [...(a > x ? [[x, a]] : []), ...(b < y ? [[b, y]] : [])]));
  return runs;
}

// region(lot, sil, objects, pens, measure, keepOff) -> [rect]. Bands are cut at every edge that matters, so it is exact for
// points. keepOff: more rects nobody walks on (the fields' soil)
export function region(lot, sil, objects, pens, measure, keepOff = []) {
  const x0 = lot.x, x1 = lot.x + lot.w;
  const block = [...objects.filter((o) => o.footprint).map((o) => grow(o.footprint, 2)), ...objects.filter((o) => o.kind === 'building').map((o) => sprite(o, measure)), ...pens.map((p) => p.rect), ...keepOff]
    .filter((r) => r.x < x1 && r.x + r.w > x0);
  const c0 = Math.max(0, Math.floor((x0 - sil.x0) / CELL)), c1 = Math.min(sil.cols - 1, Math.floor((x1 - 1 - sil.x0) / CELL));
  const span = new Map();
  for (let c = c0 - 1; c <= c1 + 1; c++) span.set(c, column(sil, c));
  const ys = [...new Set([...[...span.values()].filter(Boolean).flat(), ...block.flatMap((r) => [r.y, r.y + r.h])])].sort((a, b) => a - b);
  const out = [];
  for (let k = 0; k + 1 < ys.length; k++) {
    const a = ys[k], b = ys[k + 1], ok = (c) => { const s = span.get(c); return !!s && s[0] <= a && b <= s[1]; };
    let runs = [];
    for (let c = c0; c <= c1; c++) if (ok(c)) {
      const l = sil.x0 + CELL * c + (ok(c - 1) ? 0 : IN), r = sil.x0 + CELL * (c + 1) - (ok(c + 1) ? 0 : IN);
      if (runs.length && runs.at(-1)[1] === sil.x0 + CELL * c && ok(c - 1)) runs.at(-1)[1] = r; else runs.push([l, r]);
    }
    runs = subtract(runs.map(([l, r]) => [Math.max(l, x0), Math.min(r, x1)]).filter(([l, r]) => r > l), block.filter((r) => r.y < b && r.y + r.h > a).map((r) => [r.x, r.x + r.w]));
    for (const [l, r] of runs) {
      const up = out.find((q) => q.x === l && q.w === r - l && q.y + q.h === a);   // the same run one band up: grow it
      if (up) up.h += b - a; else out.push({ x: l, y: a, w: r - l, h: b - a });
    }
  }
  return out;
}

export const contains = (rects, p) => rects.some((r) => inRect(r, p));

// the x span a group's workspots are looked for in: its stamp, widened to 24 px per villager (centered); the margin
// fillers treat it as the core, so the spots never depend on what the margins hold at this width
export const spotSpan = (placed, count) => { const bw = Math.max(placed.e.w, 24 * (count + 1)), x = placed.x + ((placed.e.w - bw) >> 1); return [x, x + bw]; };

// the straight walk from a to b stays inside, sampled every 4 px (both ends included)
export function segmentInside(rects, a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
  for (let k = 0; k <= n; k++) if (!contains(rects, { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })) return false;
  return true;
}

// spots(lot, placed, region, labels, count, seed, world) -> count + 1 workspots [{ x, y, side, kind }].
// placed = { group, x, y, e, a }: the stamp (e lot-local, a absolute) at its core; world = { sil, objects, paths, pens?, sleep,
// spots: the other groups' spots so far }. The stamp's own spots come first, then seeded ones inside the stamp's box (so they
// don't move when the island grows) farthest-first on y. Each stands in the region (so its feet are 2 px off every
// footprint, the rule the stamps are validated with), keeps its body off aprons and doors,
// its bench off footprints, aprons and paths, its bubble off labels and doors, all three on the island, clear of every
// other spot and sleeper
export function spots(lot, placed, region, labels, count, seed, world) {
  const { e, a } = placed, [bx, bx1] = spotSpan(placed, count), bw = bx1 - bx, y0 = placed.y - e.back;
  // only what is near the span can matter: a candidate's boxes reach 25 px past it
  const near = (r) => r.x < bx1 + 30 && bx - 30 < r.x + r.w;
  const F = world.objects.filter((o) => o.footprint && near(o.footprint)).map((o) => o.footprint);
  const B = world.objects.filter((o) => o.kind === 'building' && o.door && near(o.door.apron));
  const aprons = B.map((b) => b.door.apron), roads = world.paths.filter(near), marks = labels.filter(near);
  const doors = B.map((b) => (b.door.side === 'front' ? [b.y, b.door.rect] : [-Infinity, b.door.apron]));   // what a villager standing lower would hide
  const boxes = (s) => s.box ?? (s.box = { body: boxAt(BODY, s.x, s.y), bubble: boxAt(BUBBLE, s.x, s.y), bench: boxAt(BENCH[s.side], s.x, s.y) });
  const sleepers = world.sleep.map((t) => boxAt(BODY, t.x, t.y)).filter(near);
  const gateways = (world.pens ?? []).map((q) => q.front).filter(near);   // the cell outside a gate stays clear (lint F5)
  const any = (rs, r) => rs.some((q) => hit(q, r));
  // the region over the span as a bitmap: contains() for every candidate would scan all its rects
  const gy0 = y0, gw = bw, gh = e.back + 16 + e.front, inReg = new Uint8Array(gw * gh);
  for (const r of region) for (let y = Math.max(r.y, gy0); y < Math.min(r.y + r.h, gy0 + gh); y++) for (let x = Math.max(r.x, bx); x < Math.min(r.x + r.w, bx + gw); x++) inReg[(y - gy0) * gw + (x - bx)] = 1;
  const inRegion = (p) => (p.x >= bx && p.x < bx + gw && p.y >= gy0 && p.y < gy0 + gh ? inReg[(p.y - gy0) * gw + (p.x - bx)] === 1 : contains(region, p));
  const alone = (s) => {
    if (!inRegion(s)) return false;
    const { body, bubble, bench } = boxes(s);
    for (const [y, r] of doors) if (s.y > y && (hit(r, body) || hit(r, bubble))) return false;
    return !any(F, bench) && !any(gateways, boxAt(FEET, s.x, s.y)) && !any(aprons, body) && !any(aprons, bench) && !any(roads, bench) && !any(marks, bubble) && !any(marks, body) && !any(sleepers, bubble)
      && inside(world.sil, body) && inside(world.sil, bubble) && inside(world.sil, bench);
  };
  const apart = (s, t) => { const p = boxes(s), q = boxes(t); return !hit(p.body, q.body) && !hit(p.bubble, q.body) && !hit(q.bubble, p.body) && !hit(p.bench, q.body) && !hit(q.bench, p.body) && !hit(p.bench, q.bench); };
  // a spot whose bench doesn't fit on its side tries the other one: where it stands is what was designed
  const sided = (s) => [{ ...s }, { ...s, side: s.side === 'left' ? 'right' : 'left' }].find(alone);
  const others = (world.spots ?? []).filter((t) => t.x > bx - 60 && t.x < bx1 + 60).map((t) => ({ ...t })), mine = (s, chosen) => chosen.every((t) => apart(s, t));
  const lead = [];
  for (const s of a.spots.map(sided)) if (s && lead.length < count + 1 && mine(s, [...others, ...lead])) lead.push(s);
  const greedy = (pool, start) => {
    const chosen = [...start];
    while (chosen.length < count + 1) {
      let best = null, bd = -1;
      for (const s of pool) {
        if (chosen.includes(s) || !mine(s, chosen)) continue;
        const d = chosen.length ? Math.min(...chosen.map((t) => Math.abs(t.y - s.y))) : Infinity;
        if (d > bd) { bd = d; best = s; }
      }
      if (!best) break;
      chosen.push(best);
    }
    return chosen;
  };
  // the candidates: a grid over the span (the stamp, widened to 24 px per villager), from its back to its front, in a seeded
  // order; 4 px apart, then 2 px when that comes up short. Never depends on the lot, so the spots don't move when the
  // island grows (the region clips them). Farthest-first can box itself in: when it comes up short it starts again from
  // each of the first 16 candidates in turn
  let chosen = lead;
  for (const step of [4, 2]) {
    const grid = [];
    for (let x = bx; x < bx + bw; x += step) for (let y = y0; y < placed.y + 16 + e.front; y += step) grid.push({ x, y, side: (x - placed.x + y - placed.y) % 8 ? 'right' : 'left', kind: 'yard' });
    // the first 400 good candidates in the seeded order are plenty, and keep the search quick
    const pool = [];
    for (const g of shuffled(grid, rngFor(seed, placed.group, 'spots', step))) { if (pool.length >= 400) break; const t = inRegion(g) && sided(g); if (t && mine(t, others)) pool.push(t); }
    chosen = greedy(pool, lead);
    for (const s of pool.slice(0, 16)) {
      if (chosen.length >= count + 1) break;
      if (!mine(s, lead)) continue;
      const t = greedy(pool, [...lead, s]);
      if (t.length > chosen.length) chosen = t;
    }
    if (chosen.length >= count + 1) break;
  }
  return chosen.map(({ x, y, side, kind }) => ({ x, y, side, kind }));
}

// where a sleeper of this building lies: beside its door (or, for a back door, beside the house), off the apron
export function sleepSpots(b, measure) {
  if (b.door.side === 'front') { const a = b.door.apron; return [{ x: a.x + a.w + 8, y: b.y + 4, facing: 'left' }, { x: a.x - 9, y: b.y + 4, facing: 'right' }]; }
  const half = measure.size(b.name).w >> 1;
  return [{ x: b.x + half + 9, y: b.y - 2, facing: 'left' }, { x: b.x - half - 9, y: b.y - 2, facing: 'right' }];
}

// ---- the organic town (spec §6): a neighborhood's region is the free ground of its territory, its own roads and the plaza

const FAR = 4096;
// territory(town, site) -> [rect]: the east-west band's half for W and E, a strip above or below it for N and S (between the
// two cross streets), a quadrant beyond them for the diagonals. Borders run between the reserves (town.js town(): band, borders)
export function territory(town, site) {
  const s = town.sites[site], { band, plaza } = town, e = town.borders.E, w = -town.borders.W;
  if (s.axis === 'h') return [{ x: s.sx > 0 ? plaza.x + plaza.w : -FAR, y: band.top, w: FAR + plaza.x, h: band.bottom - band.top }];
  const y = s.sy < 0 ? -FAR : band.bottom, h = s.sy < 0 ? FAR + band.top : FAR;
  if (!s.cross) return [{ x: w, y, w: e - w, h }];
  return [s.x > 0 ? { x: e, y, w: FAR, h } : { x: -FAR, y, w: FAR + w, h }];
}

// a group's roads: its street, stubs, spurs and link, the plaza ring, and (a diagonal) the east-west street up to its cross street
function roadsOf(g, paths) {
  const mine = paths.filter((p) => p.id.startsWith('plaza') || p.id === `street.${g.dir}` || p.id.startsWith(`stub.${g.site}.`) || p.id === `link.${g.site}`);
  const ew = g.cross && paths.find((p) => p.id === `street.${g.dir[1]}`);
  if (ew) mine.push(g.x > 0 ? { ...ew, w: Math.min(ew.w, g.cross + 16 - ew.x) } : { ...ew, x: Math.max(ew.x, -g.cross - 16), w: ew.x + ew.w - Math.max(ew.x, -g.cross - 16) });
  return mine;
}

// townRegion(town, group, sil, objects, pens, paths, measure, keepOff) -> [rect]: region() over the territory's columns of the
// island, cut to its rows, plus the group's roads
export function townRegion(town, g, sil, objects, pens, paths, measure, keepOff = []) {
  const free = territory(town, g.site).flatMap((t) => {
    const x0 = Math.max(t.x, sil.x0), x1 = Math.min(t.x + t.w, sil.x0 + CELL * sil.cols);
    if (x1 <= x0) return [];
    return region({ x: x0, w: x1 - x0 }, sil, objects, pens, measure, keepOff).flatMap((r) => {
      const y0 = Math.max(r.y, t.y), y1 = Math.min(r.y + r.h, t.y + t.h);
      return y1 > y0 ? [{ ...r, y: y0, h: y1 - y0 }] : [];
    });
  });
  return [...free, ...roadsOf(g, paths).map(({ x, y, w, h }) => ({ x, y, w, h }))];
}

// townSpots(group, rects, objects, labels) -> { spots, sleep }: each villager's own, the ones its plot reserved (town.js);
// a plot whose spot was lost (off the region, on an apron, hiding a door, under a label) gets the nearest good place by its door
const NEAR = [[22, 3], [-22, 3], [30, 9], [-30, 9], [22, 17], [-22, 17], [40, 3], [-40, 3], [0, 25], [36, 23], [-36, 23], [50, 7], [-50, 7]];
export function townSpots(g, rects, objects, labels) {
  const B = objects.filter((o) => o.door), aprons = B.map((b) => b.door.apron), doors = B.filter((b) => b.door.side === 'front').map((b) => [b.y, b.door.rect]);
  const ok = (s, bubble) => contains(rects, s) && !aprons.some((a) => hit(a, boxAt(FEET, s.x, s.y)))
    && !doors.some(([y, r]) => s.y > y && hit(r, boxAt(BODY, s.x, s.y))) && !labels.some((l) => hit(l, boxAt(BODY, s.x, s.y)) || (bubble && hit(l, boxAt(BUBBLE, s.x, s.y))));
  const find = (p, s, bubble) => (ok(s, bubble) ? s : NEAR.map(([dx, dy]) => ({ ...s, x: p.door.x + dx, y: p.y + dy })).find((t) => ok(t, bubble)) ?? s);
  return { spots: g.plots.map((p) => find(p, p.spot, true)), sleep: g.plots.map((p) => ({ ...find(p, p.sleep, false), of: p.id })) };
}

// townLabels(town, measure, names: { [group id]: name }) -> one label per neighborhood, on its hall's roof (7 px above its top:
// the hall's reserve keeps that headroom), centered on it
export function townLabels(town, measure, names) {
  return town.groups.flatMap((g) => {
    const h = g.plots.find((p) => p.building.hall);
    if (!h) return [];
    const name = names[g.id] ?? g.id, w = measure.text(name), s = measure.size(h.building.name.replace('{roof}', measure.roof(g.color)));
    return [{ group: g.id, name, x: h.x - (w >> 1), y: h.y - s.foot - 7, w, h: 13 }];
  });
}

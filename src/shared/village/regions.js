// Walk regions and workspots (spec §5.5). A group's region is its lot's column of the island, 6 px in from the edge,
// minus footprints (grown by 2), whole sprites (a building's, a prop's, a tree's: feet stopped behind one get their legs
// drawn under its art, F13) and pens, as a union of rectangles. A villager walks a straight
// segment only when it stays inside (sampled every 4 px): no pathfinder. Pure.
import { hit, grow, boxAt, BODY, BUBBLE, FEET } from './geom.js';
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
  const block = [...objects.filter((o) => o.footprint).map((o) => grow(o.footprint, 2)), ...objects.filter((o) => o.kind === 'building' || o.wing || (o.footprint && o.kind !== 'animal')).map((o) => sprite(o, measure)), ...pens.map((p) => p.rect), ...keepOff]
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

// the straight walk from a to b stays inside, sampled every 4 px (both ends included)
export function segmentInside(rects, a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
  for (let k = 0; k <= n; k++) if (!contains(rects, { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })) return false;
  return true;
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

// a group's roads: its street, stubs, spurs, lanes and link, the plaza ring, and (a diagonal) the east-west street up to its cross street
function roadsOf(g, paths) {
  const mine = paths.filter((p) => p.id.startsWith('plaza') || p.id === `street.${g.dir}` || p.id.startsWith(`stub.${g.site}.`) || p.id.startsWith(`lane.${g.site}.`) || p.id === `link.${g.site}`);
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

// townLabels(town, measure, names: { [group id]: name }) -> one label per neighborhood, on its hall's roof (7 px above its top,
// its wing's when that is taller: the hall's reserve keeps that headroom), centered on the hall and its wing
export function townLabels(town, measure, names) {
  return town.groups.flatMap((g) => {
    const h = g.plots.find((p) => p.building.hall);
    if (!h) return [];
    const box = (name, x, y) => { const s = measure.size(name.replace('{roof}', measure.roof(g.color))); return { x: x - (s.w >> 1), y: y - s.foot, w: s.w }; };
    const B = [box(h.building.name, h.x, h.y), ...(h.wing ? [box(h.wing.name, h.wing.x, h.wing.y)] : [])];
    const x0 = Math.min(...B.map((b) => b.x)), x1 = Math.max(...B.map((b) => b.x + b.w)), top = Math.min(...B.map((b) => b.y));
    const name = names[g.id] ?? g.id, w = measure.text(name);
    return [{ group: g.id, name, x: ((x0 + x1) >> 1) - (w >> 1), y: top - 7, w, h: 13 }];
  });
}

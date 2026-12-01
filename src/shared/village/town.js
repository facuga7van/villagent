// The organic town (organic town spec §1-3): a plaza at (0, 0), 8 sites around it, one plot per terminal. Port of plan() in
// docs/internal/research/village-mock/town.py, in town coordinates (the plaza's well on the origin). Pure. The hard rule is §2's:
// plot(seed, site, k) never reads how many plots or sites exist, so growth only appends and closing a terminal only frees
// its plot. Every seeded choice is a hash of the seed and what it decides (its direction, site, plot), nothing else.
//
// A site is a street and the plots along it:
//   W, E     the east-west street, from the plaza's side outward. Plots alternate above it (front view, a stub down to
//            the street) and below it (back view, a stub from the street down to the hidden door). The cross street's gap is never built on.
//   N, S     a vertical street from the plaza's top or bottom side. Plots alternate right and left of it (front view, a
//            spur from the street to the door); each side stacks its own, so the two sides don't line up.
//   Every 3-4 houses both rows (or sides) stop for a cross street, a lane across the street: a block, never a corridor.
//   NE … SW  the same on a cross street, which leaves the east-west street at x = ±(cross + 8).
// A plot's reserve is its whole box: sprite (a hall's wing too, + a label's headroom over it), stub or spur, its villager's spot (body,
// bubble, bench) and sleep spot. The reserves of all 8 x 12 plots never overlap each other, a street or the plaza
// (test/village/town.test.js): whatever grows later is legal where it lands.
import { boxAt, hit, place, BODY, BUBBLE, BENCH } from './geom.js';
import { chimneyCol, wallCol, colX } from './sizes.js';
import { pen, stock } from './pens.js';
import { PALETTE } from '../palette.js';
import { hash } from '../villagers.js';
import { FIRES } from './ambient.js';

export const PLAZA = { x: -24, y: -24, w: 48, h: 48 };
const STREET = 16, HALF = STREET / 2, GAP = 2, SIDE = 4, LABEL = 8;   // GAP: between two reserves; SIDE: a house off a vertical street
const HOUSE = 56;         // every house on the east-west street (a hall there keeps 2 roof rows); a vertical street's hall may have 3
// a house's distance from the east-west street: room for its yard and its villager off the road (16 for a hall and a back
// view, the ones that set the band's edges; 16-24 for the others: 24 + a house reaches where a hall's label does)
const FRONT = [16, 20, 24];
const STAND = 3;          // a villager's feet below its house's foot: just off the footprint, grown by the nav's 3 px
const UNDER = 12;         // a back view's villager, under it: its bench (12 px over the feet) clears the footprint
const U0 = 32;            // the first east-west reserve, from x = 0 (the plaza's side + a cell)
// how far out a vertical street's first reserve starts: past any east-west plot (above: a hall and its label; below, never
// a hall: a back view and its villager, 25 px under its foot), so nothing a vertical street grows can meet them
const DOWN = UNDER + BODY.dy + BODY.h;
const V0 = { N: HALF + Math.max(FRONT[0] + HOUSE + LABEL, FRONT.at(-1) + HOUSE) + GAP, S: HALF + FRONT[0] + HOUSE + DOWN + GAP };
// the east-west band's edges: its plots' reserves are inside (top, bottom), a vertical street's are outside
export const BAND = { top: -V0.N + GAP / 2, bottom: V0.S - GAP / 2 };
// a cross street keeps clear of the cardinal street beside it: that street's widest reserve (a 3-column hall: 12 + 64 + 17)
// plus the cross street's own houses on that side (77 - 8)
const CLEAR = 166;   // (162 + 4 to spare)
// the border between a cardinal street's strip and a diagonal's quadrant (regions.js territory), from the street's center
// outward. A hall is always on a street's right: east, the cross street's left houses reach 69 px in from it and the
// cardinal's (its hall) stop 73 short; west, the cross street's hall reaches 85 in and the cardinal's left houses stop 89 short
export const border = (seed, side) => cross(seed, side) - (side === 'E' ? 71 : 87);
// BODY is x - 8 .. x + 9: a reserve takes it 1 px wider, so a mirrored plot's villager is still inside
const BOTH = { ...BODY, dx: BODY.dx - 1, w: BODY.w + 1 };

const H = (...k) => hash(k.join(':'));
const c16 = (n) => 16 * Math.ceil(n / 16);
const bbox = (rs) => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

// ---- sites
// where the k-th group settles, before the seed turns it half a turn and/or flips it. Never a quarter turn: the first two
// groups stay on the east-west street, which grows wide; a vertical one grows tall, the scarce side (spec §7, §10 risk 1)
const ORDER = ['W', 'E', 'N', 'S', 'NE', 'SW', 'NW', 'SE'];
const TURN = { N: 'E', E: 'S', S: 'W', W: 'N' }, FLIP = { E: 'W', W: 'E', N: 'N', S: 'S' };
const norm = (d) => (d.length === 2 && 'EW'.includes(d[0]) ? d[1] + d[0] : d);
export const shift = (seed, d) => [-16, 0, 16][H(seed, 'shift', d) % 3];   // the N and S streets, off the plaza's center
export function cross(seed, side) {
  const s = [shift(seed, 'N'), shift(seed, 'S')], toward = side === 'E' ? Math.max(...s) : -Math.min(...s);
  return Math.max(176 + 16 * (H(seed, 'cross', side) % 2), c16(CLEAR + toward));
}

// sites(seed) -> 8 x { site, dir, axis: 'h' | 'v', sx | sy, x (a vertical street's center), cross }
export function sites(seed) {
  const turns = 2 * (H(seed, 'turn') % 2), flip = H(seed, 'flip') % 2;
  return ORDER.map((d, site) => {
    for (let i = 0; i < turns; i++) d = norm([...d].map((c) => TURN[c]).join(''));
    if (flip) d = [...d].map((c) => FLIP[c]).join('');
    if (d === 'E' || d === 'W') return { site, dir: d, axis: 'h', sx: d === 'E' ? 1 : -1, cross: cross(seed, d) };
    const sy = d[0] === 'N' ? -1 : 1;
    if (d.length === 1) return { site, dir: d, axis: 'v', sy, x: shift(seed, d) };
    const c = cross(seed, d[1]);
    return { site, dir: d, axis: 'v', sy, x: (d[1] === 'E' ? 1 : -1) * (c + 8), cross: c };
  });
}

// ---- the halls (Facu's visual gate, 2026-11-27): each type its own silhouette, always bigger than its group's houses (a
// hut 32x56, a 2x2 48x56). A main building with the door at its near end, and maybe a wing on its far side: another
// volume of the same kit, no door (a hut wing is the doorless hut, its pointed roof). Where it can stand: the east-west
// band is one house tall (HOUSE: 2 roof rows) and a vertical street's hall at most 64 px wide (CLEAR). The first four
// types (Facu's own town) keep to 64 x 56 on both axes: wider, the first row jumps the diagonal's gap and the town
// no longer fits the landscape Normal preset at 2x; taller, the same. chimney: its part. An unknown type gets a 3x2
const F = (main, wall, chimney) => ({ main, ...(wall && { wall }), ...(chimney && { chimney: `part.chimney${chimney}` }) });
const W = (main, wall, wing) => ({ ...F(main, wall), wing });
const ANY = (h) => ({ h, v: h });   // the same hall on either axis
const HALLS = {
  granja:   ANY(F('flat-3x2', 'dwp', 1)),                 // the barn: one wide block and its hearth
  deposito: ANY(W('hut', null, F('hut'))),                // twin gables
  forja:    ANY(W('flat-1x2', 'd', F('hut'))),            // the forge and its pointed store
  correo:   ANY(W('hut', null, F('flat-1x2', 'w'))),      // a pointed front, the office behind
  molino:   { h: W('flat-2x2', 'dw', F('hut')), v: W('flat-1x3', 'd', F('hut')) },                         // the mill house; its tower
  taller:   { h: { ...F('flat-3x2', 'dwp', 2), wing: F('hut') }, v: W('flat-1x2', 'd', F('flat-1x3', 'p')) },  // the long workshop; its loft
  posada:   { h: { ...F('flat-4x2', 'dwwp', 2), wing: F('hut') }, v: F('flat-3x3', 'dwp', 1) },               // the inn, the biggest
  torre:    { h: W('hut', null, F('flat-2x2', 'ww')), v: W('flat-1x3', 'd', F('flat-1x3', 'w')) },              // two towers where they fit
};
export const hallOf = (type, axis) => HALLS[type]?.[axis] ?? F('flat-3x2');
const lead = (catalog, type, f = () => true) => catalog.find((s) => s.type === type && s.lead && f(s)) ?? catalog.find((s) => s.type === type && f(s));

// ---- a house in its own frame: left edge x 0, foot y 0, the door at the left end (toward its street or the plaza).
// kind: a recipe ('hut' or 'flat-NxR') or a hall (HALLS: its main, wall, chimney and wing, the wing right of the main)
const recipe = (kind, back) => `bld.${kind === 'hut' ? (back ? 'hut' : 'hut-door') : kind}.{roof}`;
function house(kind, back, hall, measure) {
  const spec = typeof kind === 'string' ? { main: kind } : kind, size = (name) => measure.size(name.replace('{roof}', measure.roof(PALETTE[0])));
  const n = spec.main === 'hut' ? 0 : +spec.main[5], name = recipe(spec.main, back), main = size(name);
  const wing = spec.wing && { name: recipe(spec.wing.main, true), ...(spec.wing.wall && { wall: spec.wing.wall }) }, ws = wing && size(wing.name);
  const w = main.w + (ws?.w ?? 0), h = Math.max(main.h, ws?.h ?? 0);
  const wall = spec.wall ?? (n ? [...Array(n)].map((_, i) => (i === 0 && !back ? 'd' : i === n - 1 && n > 2 ? 'p' : 'w')).join('') : null);
  const door = { side: back ? 'back' : 'front', x: 16, y: back ? -main.h : 0, rect: { x: 8, y: -11, w: 16, h: 11 }, apron: { x: 8, y: back ? -main.h - 16 : 0, w: 16, h: 16 } };
  // the villager works in front of the far end (the door is the near one), its bench outside the house; it sleeps beside
  // its door: a front door's side, or for a hidden door, off the house's near corner (within 28 px: lint V2)
  // a back view has no door on our side: its villager works under it, 12 px down so the bench clears the footprint
  const spot = back ? { x: w - 24, y: UNDER, side: 'right', kind: 'door' } : { x: n >= 2 || wing ? w - 8 : w + 1, y: STAND, side: 'right', kind: 'door' };
  const sleep = back ? { x: -8, y: -h + 6, facing: 'right' } : { x: door.x + 18, y: STAND, facing: 'left' };
  const chimney = wall && chimneyCol(wall, 0) !== null && (spec.chimney ?? true);
  const building = { name, ...(wall && { wall }), ...(chimney && { chimney }), ...(hall && { hall: true }) };
  const boxes = [{ x: 0, y: -h - (hall ? LABEL : 0), w, h: h + (hall ? LABEL : 0) },
    boxAt(BOTH, spot.x, spot.y), boxAt(BUBBLE, spot.x, spot.y), boxAt(BENCH.right, spot.x, spot.y), boxAt(BOTH, sleep.x, sleep.y)];
  return { building, w, h, x: main.w >> 1, y: 0, door, spot, sleep, boxes, ...(wing && { wing: { ...wing, x: main.w + (ws.w >> 1), y: 0 } }) };
}

// move a plot by (dx, dy), mirrored around x = 0 first when sx < 0 (the wall reads backwards, sides swap)
const SWAP = { left: 'right', right: 'left', top: 'top', bottom: 'bottom' };
function moved(p, sx, dx, dy) {
  const X = (x) => (sx > 0 ? x : -x) + dx, R = (r) => ({ ...r, x: (sx > 0 ? r.x : -r.x - r.w) + dx, y: r.y + dy });
  const pt = (s) => ({ ...s, x: X(s.x), y: s.y + dy, ...(sx < 0 && s.side && { side: SWAP[s.side] }), ...(sx < 0 && s.facing && { facing: SWAP[s.facing] }) });
  return { ...p, x: X(p.x), y: p.y + dy,
    building: sx < 0 && p.building.wall ? { ...p.building, wall: [...p.building.wall].reverse().join('') } : p.building,
    door: { ...p.door, x: X(p.door.x), y: p.door.y + dy, rect: R(p.door.rect), apron: R(p.door.apron) },
    path: { ...R(p.path), far: sx > 0 ? p.path.far : SWAP[p.path.far] }, spot: pt(p.spot), sleep: pt(p.sleep), reserve: R(p.reserve),
    ...(p.wing && { wing: { ...p.wing, x: X(p.wing.x), y: p.wing.y + dy, ...(sx < 0 && p.wing.wall && { wall: [...p.wing.wall].reverse().join('') }) } }) };
}

// the plot of slot k in its street's frame (east: outward = +x; vertical: the right side, the street's center at x 0),
// before it slides out along the street. Its path, in the house's frame: a stub from the foot down to the street (front),
// from the street down to the hidden door (back), or a spur from the street's edge to the door
function shape(seed, s, k, kind, measure) {
  const back = s.axis === 'h' && k % 2 === 1, { boxes, ...p } = house(kind, back, k === 0, measure);
  let path, dx = 0, dy = 0;
  if (s.axis === 'h') {
    const off = k === 0 || back ? FRONT[0] : FRONT[H(seed, s.site, k, 'front') % FRONT.length];
    path = back ? { x: 8, y: -p.h - off, w: 16, h: off, far: 'bottom' } : { x: 8, y: 0, w: 16, h: off, far: 'top' };
    dy = back ? HALF + off + p.h : -HALF - off;
  } else {
    path = { x: -SIDE, y: 0, w: p.door.x + 8 + SIDE, h: 16, far: 'right' };
    dx = HALF + SIDE;
  }
  return moved({ ...p, path, reserve: bbox([...boxes, path]) }, 1, dx, dy);
}

// both rows of a street (east-west: above for even k, below for odd; vertical: right for even, left for odd), slot by slot
// up to row slot `upto`, slid out along the street. Every 3-4 slots (per site) both rows stop and a cross street crosses
// the street there (spec §3; Facu's gate: never more than 4 houses in a row without a street): it starts past the longer
// row and both rows go on past it. Planned from the slots alone, never from which are built, so a house never moves.
// -> { rows: [plots (lane frame)] x 2, at: [the outward distance where each slot starts, slot upto + 1 too] x 2,
//      free: [the outward distance free past each slot] x 2, lanes: [{ j: the slot it comes before, x: its outward start }] }
function rows(seed, s, upto, catalog, measure, type) {
  const every = 3 + (H(seed, s.site, 'break') % 2), out = [[], []], at = [[], []], free = [[], []], lanes = [];
  // a cross street's sides start 0, 16 or 32 px further out (per site and side): neighboring streets' rows don't line up
  const cur = [0, 1].map((parity) => (s.axis === 'h' ? U0 : V0[s.sy < 0 ? 'N' : 'S'] + (s.cross ? 16 * (H(seed, s.site, parity, 'start') % 3) : 0)));
  for (let j = 0; j <= upto + 1; j++) {
    if (j && j % every === 0) {
      let x = Math.max(...cur);
      if (s.axis === 'h' && x > s.cross - STREET - GAP && x <= s.cross + GAP) x = s.cross;   // at the diagonal's gap: that one
      lanes.push({ j, x });
      cur[0] = cur[1] = x + STREET + GAP;
    }
    at[0].push(cur[0]); at[1].push(cur[1]);
    if (j > upto) break;
    for (const parity of [0, 1]) {
      const k = 2 * j + parity;
      let p = shape(seed, s, k, k === 0 ? hallOf(type, s.axis) : H(seed, s.site, k, 'kind') % 2 ? 'flat-2x2' : 'hut', measure);
      if (s.axis === 'h') {
        const before = (q) => cur[parity] + q.reserve.w <= s.cross;
        if (cur[parity] < s.cross + STREET && !before(p)) {   // the diagonal's gap: a wide house that would cover it is a hut
          const hut = k ? shape(seed, s, k, 'hut', measure) : null;
          if (hut && before(hut)) p = hut; else cur[parity] = s.cross + STREET;
        }
        p = moved(p, 1, cur[parity] - p.reserve.x, 0);
        cur[parity] = p.reserve.x + p.reserve.w + GAP;
      } else {
        const north = s.sy < 0, near = north ? -(p.reserve.y + p.reserve.h) : p.reserve.y;
        p = moved(p, 1, 0, north ? near - cur[parity] : cur[parity] - near);
        cur[parity] = (north ? -p.reserve.y : p.reserve.y + p.reserve.h) + GAP;
      }
      out[parity].push({ ...p, k });
      free[parity].push(cur[parity]);
    }
  }
  return { rows: out, at, free, lanes };
}

// a cross street's two arms, in town coordinates: across the east-west band from the tallest roof's top (above) to the
// back views' foot (below), or across a vertical street over a 2x2 house's width each side
const ARM = { up: HALF + FRONT.at(-1) + HOUSE, down: HALF + FRONT[0] + HOUSE, side: SIDE + 48 };
function arms(s, n, x) {
  const id = `lane.${s.site}.${n}`, end = { kind: 'lane' };
  if (s.axis === 'h') {
    const X = s.sx > 0 ? x : -x - STREET;
    return [{ id: `${id}.a`, x: X, y: -ARM.up, w: STREET, h: ARM.up - HALF, far: 'top', end }, { id: `${id}.b`, x: X, y: HALF, w: STREET, h: ARM.down - HALF, far: 'bottom', end }];
  }
  const y = s.sy < 0 ? -x - STREET : x;
  return [{ id: `${id}.l`, x: s.x - HALF - ARM.side, y, w: ARM.side, h: STREET, far: 'left', end }, { id: `${id}.r`, x: s.x + HALF, y, w: ARM.side, h: STREET, far: 'right', end }];
}
// lanes(seed, site, plots, catalog, measure, type) -> the cross streets the built plots need: each one with a house past it
export function lanes(seed, site, plots, catalog, measure, type) {
  if (!plots.length) return [];
  const s = sites(seed)[site], last = Math.max(...plots.map((k) => k >> 1));
  return rows(seed, s, last, catalog, measure, type).lanes.filter((l) => l.j <= last).flatMap((l, n) => arms(s, n, l.x));
}

// a plot in town coordinates: its lane's frame mirrored to its side, moved to its street
function final(s, p) {
  const sx = s.axis === 'h' ? s.sx : p.k % 2 ? -1 : 1, q = moved(p, sx, s.axis === 'h' ? 0 : s.x, 0), id = `${s.site}.${p.k}`;
  const { w, h, ...rest } = q;
  return { id, site: s.site, k: p.k, ...rest, path: { id: `stub.${id}`, ...q.path, end: { kind: 'door', ref: id } } };
}

// plot(seed, site, k, catalog, measure, type) -> { id, site, k, building: { name, wall?, chimney?, hall? }, x, y (center, foot),
// wing?: { name, wall?, x, y } (a hall's second volume), door: { side, x, y, rect, apron }, path (its stub or spur, ending at
// the door), spot, sleep, reserve }. k = 0 is the group's hall (HALLS), the rest are huts or 2x2 houses by hash
export function plot(seed, site, k, catalog, measure, type) {
  const s = sites(seed)[site];
  return final(s, rows(seed, s, k >> 1, catalog, measure, type).rows[k % 2][k >> 1]);
}

// ahead(town, catalog, measure, n = 2) -> the reserves of each neighborhood's next n free plots: the fill leaves them
// alone, so a new house almost never has to take a tree away (spec §5)
export function ahead(town, catalog, measure, n = 2) {
  return town.groups.flatMap((g) => {
    const used = new Set(g.plots.map((p) => p.k)), out = [];
    for (let k = 0; out.length < n; k++) if (!used.has(k)) out.push(plot(town.seed, g.site, k, catalog, measure, g.type).reserve);
    return out;
  });
}

// closing(seed, site, plots, catalog, measure, type) -> the neighborhood's pen (its type's animals) or yard (its type's
// props) in the next slot of its shorter row or side, or null with no plots. Its gate reaches the street by a link (east-west)
// or a spur (vertical); a yard needs none. It moves out as the neighborhood grows.
export function closing(seed, site, plots, catalog, measure, type) {
  if (!plots.length) return null;
  const s = sites(seed)[site], last = Math.max(...plots), j = [last >> 1, (last - 1) >> 1], R = rows(seed, s, j[0], catalog, measure, type);
  // the next slot of each row: past a cross street that comes first only if that one is built (a house past it)
  const next = (p) => (R.lanes.some((l) => l.j === j[p] + 1 && l.j <= j[0]) || j[p] < 0 ? R.at[p][j[p] + 1] : R.free[p][j[p]]);
  const id = `close.${site}`, [a, b] = [next(0), next(1)];
  let rect, link = null, gate;
  if (s.axis === 'h') {
    const up = a <= b;
    let u = up ? a : b;
    if (u < s.cross + STREET + GAP && u + 48 > s.cross - GAP) u = s.cross + STREET + GAP;
    rect = { x: s.sx > 0 ? u : -u - 48, y: up ? -HALF - 10 - 48 : HALF + 10, w: 48, h: 48 };
    gate = up ? 'bottom' : 'top';
    link = { id: `link.${site}`, x: rect.x + 16, y: up ? -HALF - 10 : HALF, w: 16, h: 10, far: up ? 'top' : 'bottom', end: { kind: 'gate', ref: id } };
  } else {
    // the next slot of the shorter side, like a plot: the pen beside the street, a spur from its gate (bottom, middle) to it
    const left = b < a, v = Math.min(a, b), north = s.sy < 0, x = HALF + SIDE;
    const y = north ? -v - 16 - 48 : v;
    rect = { x: left ? s.x - x - 48 : s.x + x, y, w: 48, h: 48 };
    gate = 'bottom';
    link = left ? { id: `link.${site}`, x: rect.x + 16, y: y + 48, w: s.x - HALF - rect.x - 16, h: 16, far: 'left', end: { kind: 'gate', ref: id } }
      : { id: `link.${site}`, x: s.x + HALF, y: y + 48, w: rect.x + 32 - s.x - HALF, h: 16, far: 'right', end: { kind: 'gate', ref: id } };
  }
  const pens = lead(catalog, type, (q) => q.pens.length > 0);
  if (!pens && s.axis === 'v') link = null;   // a yard needs no way in: it sits beside the street
  if (pens) return { kind: 'pen', id, pen: { id, x: rect.x, y: rect.y, cols: 3, rows: 3, gate: { side: gate, col: 1 }, animals: [...pens.pens[0].animals] }, ...(link && { path: link }), reserve: link ? bbox([rect, link]) : rect };
  // a yard: the type's loose props in two rows, as many as fit, one of each kind (F14: a forge, a forgeB and a campfire
  // side by side read as two stone columns by a fire): the variants of a prop are one kind, and so is every hearth. A
  // front-row prop never covers a back-row one (their art never overlaps)
  const names = [...new Set(catalog.filter((q) => q.type === type).flatMap((q) => q.parts.filter((p) => p.on === undefined && /^prop\.(?!well|forge|ore|campfire|anvil|trough|shelf|table|ladder|pallet|stall|sign|bucket)/.test(p.name)).map((p) => p.name)))];   // only props that read alone on grass: no trade piece (forge, ore, fire, anvil, shelf...) without its house; no well (the plaza's)
  const kind = (name) => (FIRES[name] ? 'fire' : name.replace(/(\d+|[A-Z][a-z]*)+$/, '')), kinds = new Set(), props = [], arts = [];   // prop.oreIron, prop.oreGold -> prop.ore
  let x = rect.x + 2, row = 0;
  for (const name of names.sort((p, q) => H(seed, site, p) - H(seed, site, q))) {
    if (kinds.has(kind(name))) continue;
    const { w, h, foot } = measure.size(name);
    if (x + w > rect.x + rect.w - 2) { if (row) continue; row = 1; x = rect.x + 2; }   // two rows, as many as fit
    if (x + w > rect.x + rect.w - 2) continue;
    const q = { name, x: x + (w >> 1), y: rect.y + 22 + 20 * row }, art = { x, y: q.y - foot, w, h };
    if (arts.some((a) => hit(a, art))) continue;
    props.push(q); arts.push(art);
    kinds.add(kind(name));
    x += w + 2;
  }
  return { kind: 'yard', id, props, reserve: rect };
}

// town(seed, groups: [{ id?, site, type, color?, plots: [k] }], catalog, measure) ->
//   { seed, sites, plaza, band, borders: { E, W }, groups: [{ ...site, id, type, color, plots, closing, lanes }] }
//   (id: the group's, else 's<site>'; color: its roof). The geometry rides along for regions.js (it can't import this file)
export function town(seed, groups, catalog, measure) {
  const S = sites(seed);
  return { seed, sites: S, plaza: PLAZA, band: BAND, borders: { E: border(seed, 'E'), W: border(seed, 'W') }, groups: groups.filter((g) => S[g.site]).map((g) => {
    const ks = [...new Set(g.plots)].sort((a, b) => a - b);
    return { ...S[g.site], id: g.id ?? `s${g.site}`, type: g.type, color: g.color ?? PALETTE[g.site], plots: ks.map((k) => plot(seed, g.site, k, catalog, measure, g.type)),
      closing: closing(seed, g.site, ks, catalog, measure, g.type), lanes: lanes(seed, g.site, ks, catalog, measure, g.type) };
  }) };
}

// build(town, measure, seed) -> what stands on the plaza and the plots, as check() and lint() read it: { objects, pens, lots }.
// The plaza's well; a building (its roof and door in the group's color, the hall as `main`, a hall's wing beside it), its chimney over chimneyCol's column (spec §8
// rule 9), each pen with its fences and its animals (as many as its room holds), each yard's props; lots carry the sleepers
export function build(town, measure, seed) {
  const objects = [place('prop.well', 0, 8, measure, { id: 'plaza.well' })], pens = [], lots = [];   // in the ring's middle cell
  for (const g of town.groups) {
    const roof = measure.roof(g.color);
    for (const p of g.plots) {
      const name = p.building.name.replace('{roof}', roof), { wall, hall } = p.building;
      const b = place(name, p.x, p.y, measure, { id: p.id, group: g.id, ...(wall && { wall }), ...(hall && { main: true }), door: { ...p.door, color: g.color } });
      objects.push(b);
      // a hall's wing: drawn as a building of the group, a part of the hall (no door of its own; it rises with it)
      if (p.wing) objects.push(place(p.wing.name.replace('{roof}', roof), p.wing.x, p.wing.y, measure, { kind: 'part', wing: true, grp: p.id, z: p.y, group: g.id, ...(p.wing.wall && { wall: p.wing.wall }) }));
      if (p.building.chimney) {
        const { w } = measure.size(name), n = wall.length, x = colX(p.x, w, n, chimneyCol(wall, wallCol(p.x, w, n, p.door.x))), c = p.building.chimney;
        objects.push(place(c === true ? 'part.chimney1' : c, x, p.y, measure, { lift: 14, grp: p.id, z: p.y + 0.5, group: g.id }));
      }
    }
    const c = g.closing;
    if (c?.kind === 'pen') {
      const pn = pen(c.pen, measure), { objects: fences, ...q } = pn;
      objects.push(...fences.map((o) => ({ ...o, group: g.id })), ...stock(pn, c.pen.animals, seed, measure).map((o) => ({ ...o, group: g.id })));
      pens.push({ ...q, group: g.id });
    }
    if (c?.kind === 'yard') objects.push(...c.props.map((q, i) => place(q.name, q.x, q.y, measure, { id: `${c.id}.${i}`, group: g.id })));
    lots.push({ group: g.id, sleep: g.plots.map((p) => ({ ...p.sleep, of: p.id })) });
  }
  return { objects, pens, lots };
}

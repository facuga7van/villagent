// The floating island (spec §5.1): per 16 px column, the cells missing at the top / bottom. Pure; port of World.island
// in docs/internal/research/village-mock/scene3.py. Neighbors differ by at most 1 (the pack only has one-cell diagonals) and every
// local peak is at least 2 columns wide (there is no tile for a one-cell peak).
import { rngFor } from './geom.js';
import { hash } from '../villagers.js';

const CELL = 16;
// the 'tl' top tile: first opaque column of each of its 16 rows (measured on the tileset at 16,448). 'tr' is its mirror
const TL = [15, 14, 13, 12, 11, 8, 7, 6, 5, 5, 5, 4, 3, 2, 1, 0];

// steps <= 1, and a run that both neighbors (or the outside) are lower than is >= 2 wide. top: smaller = higher ground
export function legal(top) {
  const n = top.length, at = (i) => (i < 0 || i >= n ? Infinity : top[i]);
  for (let i = 1; i < n; i++) if (Math.abs(top[i] - top[i - 1]) > 1) return false;
  for (let a = 0, b; a < n; a = b + 1) {
    for (b = a; b + 1 < n && top[b + 1] === top[a];) b++;
    if (a === b && at(a - 1) > top[a] && at(b + 1) > top[a]) return false;
  }
  return true;
}

// make a profile legal by adding ground only (values go down, never up): steps first, then widen one-column peaks
export function legalize(p) {
  const n = p.length;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 1; i < n; i++) if (p[i] > p[i - 1] + 1) { p[i] = p[i - 1] + 1; changed = true; }
    for (let i = n - 2; i >= 0; i--) if (p[i] > p[i + 1] + 1) { p[i] = p[i + 1] + 1; changed = true; }
    for (let i = 0; i < n; i++) {
      const l = i > 0 ? p[i - 1] : Infinity, r = i < n - 1 ? p[i + 1] : Infinity;
      if (l > p[i] && r > p[i]) { if (i < n - 1) p[i + 1] = p[i]; else p[i - 1] = p[i]; changed = true; }
    }
  }
  return p;
}

// silhouette(cols, rows, seed, { profile: 'deep' | 'shallow', full, dips: [col], hills: [col], notches: [col], x0, yb })
// full: a flat box, no cliff (the ground a stamp is checked on, stamps.js; tests). Not the full-screen island: that one is
// the same floating island as in a box
export function silhouette(cols, rows, seed, opts = {}) {
  const x0 = opts.x0 ?? 0, yb = opts.yb ?? rows * CELL;
  if (opts.full) return { x0, yb, cols, rows, top: Array(cols).fill(0), bottom: Array(cols).fill(0), cliffRows: 0, hills: [] };
  const deep = (opts.profile ?? 'deep') === 'deep', base = deep ? 1 : 0;
  const top = Array(cols).fill(base), bottom = Array(cols).fill(0), hills = [];
  if (deep) {
    // plateaus of 2-6 columns, one cell deeper every other one: anchored at the left, so a wider island only adds runs
    for (let c = 0, k = 0; c < cols; k++) { const len = 2 + Math.floor(rngFor(seed, 'island', 'run', k)() * 5); if (k % 2) for (let i = c; i < Math.min(cols, c + len); i++) top[i] = base + 1; c += len; }
    // one hill per ~10 columns, at a fraction of the width drawn per hill index: the same island wider keeps its hills
    for (let i = 0; i < Math.floor(cols / 10); i++) {
      const r = rngFor(seed, 'island', 'hill', i), c = Math.round((0.15 + 0.7 * r()) * (cols - 1)), w = 2 + Math.floor(r() * 3);
      hills.push(c);
      for (let j = c - (w >> 1); j < c - (w >> 1) + w; j++) if (j >= 0 && j < cols) top[j] = 0;
    }
    for (const c of opts.hills ?? []) for (const j of [c, c + 1]) if (j < cols) top[j] = 0;
  }
  // the ends: a stair down at each corner, 3-6 steps (deep) or 1-2 (shallow), drawn per corner
  const steps = (k) => (deep ? 3 + Math.floor(rngFor(seed, 'island', 'end', k)() * 4) : 1 + Math.floor(rngFor(seed, 'island', 'end', k)() * 2));
  let [tl, tr, bl, br] = [0, 1, 2, 3].map(steps);
  const fit = (s, t, b) => { while (s > 1 && t + s + b > rows - 1) s--; return s; };   // never the whole column
  tl = fit(tl, base + 1, bl); bl = fit(bl, base + 1, tl); tr = fit(tr, base + 1, br); br = fit(br, base + 1, tr);
  for (let i = 0; i < tl && i < cols; i++) top[i] = Math.max(top[i], top[Math.min(tl, cols - 1)] + tl - i);
  for (let i = 0; i < tr && i < cols; i++) top[cols - 1 - i] = Math.max(top[cols - 1 - i], top[Math.max(0, cols - 1 - tr)] + tr - i);
  for (let i = 0; i < bl && i < cols; i++) bottom[i] = Math.max(bottom[i], bl - i);
  for (let i = 0; i < br && i < cols; i++) bottom[cols - 1 - i] = Math.max(bottom[cols - 1 - i], br - i);
  if (deep) for (const c of opts.dips ?? []) top[c] = Math.max(top[c - 1] ?? 0, top[c + 1] ?? 0, base) + 1;
  // the bottom is flat but for 1-2 one-cell notches (where a way out can leave the island)
  const notches = opts.notches ?? Array.from({ length: 1 + Math.floor(rngFor(seed, 'island', 'notches')() * 2) }, (_, i) => Math.round((0.2 + 0.6 * rngFor(seed, 'island', 'notch', i)()) * (cols - 1)));
  for (const c of notches) if (bottom[c] === 0) bottom[c] = 1;
  legalize(top); legalize(bottom);
  for (let c = 0; c < cols; c++) while (top[c] + bottom[c] > rows - 1) { if (bottom[c] > 0) bottom[c]--; else top[c]--; }
  legalize(top); legalize(bottom);
  return { x0, yb, cols, rows, top, bottom, cliffRows: deep ? 2 : 1, hills };
}

const col = (sil, x) => Math.floor((x - sil.x0) / CELL);
export const topAt = (sil, x) => sil.yb - CELL * (sil.rows - sil.top[Math.max(0, Math.min(sil.cols - 1, col(sil, x)))]);

// the top cell's tile: 'tl' when the left neighbor is lower or missing, 'tr' for the right, else 't' (World.island)
function topTile(sil, c) {
  if (sil.cliffRows === 0) return 't';
  if (c === 0 || sil.top[c - 1] > sil.top[c]) return 'tl';
  if (c === sil.cols - 1 || sil.top[c + 1] > sil.top[c]) return 'tr';
  return 't';
}

function grass(sil, x, y) {
  const c = col(sil, x);
  if (c < 0 || c >= sil.cols) return false;
  const y0 = sil.yb - CELL * (sil.rows - sil.top[c]);
  if (y < y0 || y >= sil.yb - CELL * sil.bottom[c]) return false;
  if (y >= y0 + CELL) return true;
  const t = topTile(sil, c), u = x - sil.x0 - CELL * c, v = y - y0;
  return t === 't' || (t === 'tl' ? u >= TL[v] : u <= CELL - 1 - TL[v]);
}

// a rect on the grass (moved in by inset), diagonal cut corners included (World.on). Every 16 px column it spans is checked
// at its top and bottom rows, at both of its x ends inside the rect (a column's grass is one run, cut only by its top
// tile's diagonal): a notch or a dip under any column fails it, not only under a corner or the center (spec §11 H7)
export function inside(sil, r, inset = 0) {
  const x0 = Math.floor(r.x), y0 = Math.floor(r.y), w = Math.floor(r.w), h = Math.floor(r.h), x1 = x0 + w - 1, y1 = y0 + h - 1;
  if (!grass(sil, x0 + (w >> 1), y0 + (h >> 1))) return false;
  const a = x0 + inset, b = x1 - inset, top = y0 + inset, bot = y1 - inset;
  for (let c = col(sil, a); c <= col(sil, b); c++) {
    const l = Math.max(a, sil.x0 + CELL * c), rr = Math.min(b, sil.x0 + CELL * c + CELL - 1);
    if (![[l, top], [rr, top], [l, bot], [rr, bot]].every(([x, y]) => grass(sil, x, y))) return false;
  }
  return true;
}

// raise the profile wherever a keep rect would stick out: its columns and their neighbors (so no diagonal cuts it)
export function flatten(sil, keep) {
  const s = { ...sil, top: [...sil.top], bottom: [...sil.bottom] };
  for (let pass = 0; pass <= sil.rows; pass++) {
    const out = keep.filter((r) => !inside(s, r));
    if (!out.length) break;
    for (const r of out) {
      const c0 = Math.max(0, col(s, r.x)), c1 = Math.min(s.cols - 1, col(s, r.x + r.w - 1));
      const t = Math.max(0, Math.floor(s.rows - (s.yb - r.y) / CELL) - pass), b = Math.max(0, Math.floor((s.yb - r.y - r.h) / CELL));
      for (let c = Math.max(0, c0 - 1); c <= Math.min(s.cols - 1, c1 + 1); c++) s.top[c] = Math.min(s.top[c], t);
      for (let c = c0; c <= c1; c++) s.bottom[c] = Math.min(s.bottom[c], b);
    }
    legalize(s.top); legalize(s.bottom);
  }
  return s;
}

// a floating island reads as one landmass (Task 68 follow-up): no edge bites into it deeper than NOTCH cells. A profile's
// notch at column c = how many cells it is missing past the shallower of its two banks (the least missing on each side,
// itself included); fill() takes every notch down to NOTCH by adding grass only (the ragged edge, its 1-2 cell steps and
// dips, stays). Monotone: a profile with less missing never ends with more
export const NOTCH = 2;
function banks(a) {
  const L = [], R = [];
  for (let c = 0, m = Infinity; c < a.length; c++) L[c] = m = Math.min(m, a[c]);
  for (let c = a.length - 1, m = Infinity; c >= 0; c--) R[c] = m = Math.min(m, a[c]);
  return a.map((_, c) => Math.max(L[c], R[c]));
}
export const notch = (a) => { const b = banks(a); return Math.max(0, ...a.map((v, c) => v - b[c])); };
export function fill(a) { const b = banks(a); return a.map((v, c) => Math.min(v, b[c] + NOTCH)); }
// both profiles of a silhouette filled with grass, legal again
function solid(s) {
  return { ...s, top: legalize(fill(s.top)), bottom: legalize(fill(s.bottom)) };
}

// hull(rects, margin = 10) -> the island around a town (organic town spec §4; hull() in town.py): per 16 px column, the span
// of what is built there plus the margin (8 px more on top, for the labels), on a grid fixed in town coordinates so a bigger
// town only adds cells; column-convex (a column has grass wherever columns on both sides of it do: a gap between two houses
// is meadow, the corner between two arms of a cross stays open); then legal (one-cell steps, no one-cell peak, by adding
// grass only), at least 3 cells of grass per column, raised wherever a diagonal corner tile still cuts a rect.
// seed: a ragged bottom edge, as in the mockups: about a third of the columns (by their place in town coordinates, so it
// holds as the town grows) reach one cell lower; long even staircases turn into steps and short plateaus.
export function hull(rects, margin = 10, seed = null) {
  const f = (v) => CELL * Math.floor(v / CELL), up = (v) => CELL * Math.ceil(v / CELL);
  const x0 = f(Math.min(...rects.map((r) => r.x)) - margin), x1 = up(Math.max(...rects.map((r) => r.x + r.w)) + margin);
  const Y0 = f(Math.min(...rects.map((r) => r.y)) - margin - 8), yb = up(Math.max(...rects.map((r) => r.y + r.h)) + margin);
  const cols = (x1 - x0) / CELL, rows = (yb - Y0) / CELL, top = Array(cols).fill(Infinity), bottom = Array(cols).fill(Infinity);
  for (const r of rects) for (let c = Math.floor((r.x - margin - x0) / CELL); c <= Math.floor((r.x + r.w + margin - 1 - x0) / CELL); c++) {
    top[c] = Math.min(top[c], Math.floor((r.y - margin - 8 - Y0) / CELL));
    bottom[c] = Math.min(bottom[c], Math.floor((yb - r.y - r.h - margin) / CELL));
  }
  // the ragged edge: a column picked by its place reaches one cell lower, never past the island's lowest row (more content:
  // the rest stays monotone)
  if (seed !== null) for (let c = 0; c < cols; c++) if (bottom[c] !== Infinity && bottom[c] > 0 && hash(`${seed}:edge:${x0 / CELL + c}`) % 3 === 0) bottom[c]--;
  for (const a of [top, bottom]) {   // mins and maxes over what is built: a bigger town only lowers them
    const L = [], R = [];
    for (let c = 0, m = Infinity; c < cols; c++) L[c] = m = Math.min(m, a[c]);
    for (let c = cols - 1, m = Infinity; c >= 0; c--) R[c] = m = Math.min(m, a[c]);
    for (let c = 0; c < cols; c++) a[c] = Math.min(a[c], Math.max(L[c], R[c]));
  }
  legalize(top); legalize(bottom);
  for (let c = 0; c < cols; c++) while (rows - top[c] - bottom[c] < 3) { if (top[c] >= bottom[c]) top[c]--; else bottom[c]--; }
  legalize(top); legalize(bottom);
  return solid(flatten({ x0, yb, cols, rows, top, bottom, cliffRows: 2 }, rects));
}

// crop(sil, core, cells) -> the same island with its meadow cut down to `cells` around the built core (the fit ladder, spec §7);
// 0: no meadow at all, the island right around what is built
export function crop(sil, core, cells) {
  const h = hull(core, Math.max(0, CELL * cells - 8)), s0 = { ...sil, top: [...sil.top], bottom: [...sil.bottom] }, ytop = sil.yb - CELL * sil.rows;
  for (let c = 0; c < sil.cols; c++) {
    const k = (sil.x0 + CELL * c - h.x0) / CELL;
    if (k < 0 || k >= h.cols) { s0.top[c] = sil.rows; s0.bottom[c] = 0; continue; }
    s0.top[c] = Math.max(s0.top[c], Math.ceil((h.yb - CELL * (h.rows - h.top[k]) - ytop) / CELL));
    s0.bottom[c] = Math.max(s0.bottom[c], Math.ceil((sil.yb - (h.yb - CELL * h.bottom[k])) / CELL));
    if (s0.top[c] + s0.bottom[c] >= sil.rows) { s0.top[c] = sil.rows; s0.bottom[c] = 0; }
  }
  // only the columns that keep grass: an empty column next to them (top all missing, bottom 0) would make legalize grow a
  // false staircase of ground out of it, the deep bite under a cut town's corner (Task 68 follow-up)
  const has0 = (c) => sil.rows - s0.top[c] - s0.bottom[c] > 0;
  let a = 0, b = sil.cols - 1;
  while (a < b && !has0(a)) a++;
  while (b > a && !has0(b)) b--;
  const s = { ...sil, x0: sil.x0 + CELL * a, cols: b - a + 1, top: s0.top.slice(a, b + 1), bottom: s0.bottom.slice(a, b + 1) };
  legalize(s.top); legalize(s.bottom);
  const f = flatten(s, core), has = (c) => f.rows - f.top[c] - f.bottom[c] > 0;
  // trimmed to its grass: the empty columns at the ends and the empty rows above and below go
  let c0 = 0, c1 = f.cols - 1;
  while (c0 < c1 && !has(c0)) c0++;
  while (c1 > c0 && !has(c1)) c1--;
  const keep = [...Array(c1 - c0 + 1).keys()].map((i) => i + c0), up = Math.min(...keep.map((c) => f.top[c])), down = Math.min(...keep.map((c) => f.bottom[c]));
  return { ...f, x0: f.x0 + CELL * c0, cols: keep.length, rows: f.rows - up - down, yb: f.yb - CELL * down, top: keep.map((c) => f.top[c] - up), bottom: keep.map((c) => f.bottom[c] - down) };
}

// the tiles, back to front: the cliff rows (drawn behind the grass), then the grass column by column, top down
export function cells(sil) {
  const { x0, yb, cols, rows, top, bottom, cliffRows } = sil, cliff = [], grassCells = [];
  for (let c = 0; c < cols; c++) {
    const x = x0 + CELL * c, b = bottom[c];
    const side = c === 0 || bottom[c - 1] > b ? 'l' : c === cols - 1 || bottom[c + 1] > b ? 'r' : 'm';
    for (let k = 0; k < cliffRows; k++) cliff.push({ name: `island.cliff${cliffRows === 2 ? k + 1 : 2}.${side}`, x, y: yb - CELL * b + CELL * k });
    for (let j = rows - top[c] - 1; j >= b; j--) {
      const y = yb - CELL * (j + 1);
      let name;
      if (cliffRows === 0) name = 'island.grass';
      else if (j === rows - top[c] - 1) name = `island.${topTile(sil, c)}`;
      else if (j === b) name = `island.${side === 'm' ? 'b' : side === 'l' ? 'bl' : 'br'}`;
      else name = c === 0 ? 'island.l' : c === cols - 1 ? 'island.r' : 'island.grass';
      const cell = { name, x, y }, h = hash(`${x}:${y}`);
      if (name === 'island.grass' && h % 5 === 0) cell.over = `island.grass${1 + (h % 3)}`;   // a few textured patches, by place (town coordinates: a bigger island keeps them)
      grassCells.push(cell);
    }
  }
  return [...cliff, ...grassCells];
}

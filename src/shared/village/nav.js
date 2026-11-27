// Navigation (organic town spec §12): a grid of 4 px cells over the island, once per layout, and A* on it. Pure, no DOM.
// It reads only the generic layout (invariants.js): ground.island, objects' footprints, paths, decals (the soil), so the
// current generator and the town generator both feed it. A villager is a point: every blocker grows by FEET.
//   cost: 0 = blocked, 1 = path, 2 = grass (a path is half the price: routes prefer the streets without being forced)
//   blockers: every footprint (buildings, fence cells, benches and props, trunks, the well, carts, crops, forest) but the
//   animals' (they move, inside their pen), the soil, and everything off the island (its edge, notches, dips)
import { grow } from './geom.js';
import { inside } from './island.js';

export const CELL = 4, FEET = 3;   // grid step; half a villager's feet box (blockers grow by it)
// the exact clearance a standing point keeps off a blocker: the generator stands villagers 2 px off every footprint
// (regions.js); the cells add FEET and their own 4 px on top, so a spot may sit in a blocked cell and still be fine
export const STAND = 2;
const SQRT2 = Math.SQRT2;

// the cells a rect overlaps (any part of a cell), clipped to the grid -> [cx0, cx1, cy0, cy1] inclusive
function span(g, r) {
  return [Math.max(0, Math.floor((r.x - g.x0) / CELL)), Math.min(g.cols - 1, Math.ceil((r.x + r.w - g.x0) / CELL) - 1),
    Math.max(0, Math.floor((r.y - g.y0) / CELL)), Math.min(g.rows - 1, Math.ceil((r.y + r.h - g.y0) / CELL) - 1)];
}
function block(g, r) {
  const [a, b, c, d] = span(g, grow(r, FEET));
  for (let y = c; y <= d; y++) g.cost.fill(0, y * g.cols + a, y * g.cols + b + 1);
}

// the cell under a point (px), or -1 off the grid
export function cellAt(g, x, y) {
  const cx = Math.floor((x - g.x0) / CELL), cy = Math.floor((y - g.y0) / CELL);
  return cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows ? -1 : cy * g.cols + cx;
}

// grid(L, opts) -> { x0, y0, cols, rows, cost: Uint8Array }. opts.pen: the pen whose gate is open (a villager with a
// spot inside it); every other gate is shut. opts.body: the box around the point ({ dx, dy, w, h }) that must stay on the
// island (default: the feet, FEET each way); villagers pass their whole body, so a head never hangs over the top edge
export function grid(L, opts = {}) {
  const sil = L.ground.island, x0 = sil.x0, y0 = sil.yb - 16 * sil.rows, cols = (16 * sil.cols) / CELL, rows = (16 * sil.rows) / CELL;
  const g = { x0, y0, cols, rows, cost: new Uint8Array(cols * rows) }, k = opts.body ?? { dx: -FEET, dy: -FEET, w: 2 * FEET, h: 2 * FEET };
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    if (inside(sil, { x: x0 + CELL * cx + k.dx, y: y0 + CELL * cy + k.dy, w: CELL + k.w, h: CELL + k.h })) g.cost[cy * cols + cx] = 2;
  }
  const H = CELL / 2, lo = (v, o) => Math.max(0, Math.ceil((v - o - H) / CELL)), hi = (v, o, n) => Math.min(n - 1, Math.ceil((v - o - H) / CELL) - 1);
  for (const p of L.paths) {   // a cell whose center is on the path
    for (let y = lo(p.y, y0), y1 = hi(p.y + p.h, y0, rows); y <= y1; y++) for (let x = lo(p.x, x0), x1 = hi(p.x + p.w, x0, cols); x <= x1; x++) if (g.cost[y * cols + x]) g.cost[y * cols + x] = 1;
  }
  for (const o of L.objects) if (o.footprint && o.kind !== 'animal' && !(opts.pen !== undefined && o.name === 'fence.gate' && o.grp === opts.pen)) block(g, o.footprint);
  for (const d of L.decals ?? L.ground.decals ?? []) if (d.name.startsWith('decal.soil')) block(g, { x: d.x, y: d.y, w: 16, h: 12 });
  // ponytail: no water in the village yet; a pond or river is an object with a footprint and blocks like the rest
  return g;
}

// a copy with the dynamic layer: rects (stopped villagers' feet, their benches) blocked, grown by FEET like the rest
export function withBlockers(g, rects) {
  const h = { ...g, cost: g.cost.slice() };
  for (const r of rects) block(h, r);
  return h;
}

// the 8 moves; a diagonal only when both cells beside it are free (no corner cutting)
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
function* moves(g, i) {
  const { cols, rows, cost } = g, cx = i % cols, cy = (i - cx) / cols;
  for (let k = 0; k < 8; k++) {
    const x = cx + DX[k], y = cy + DY[k];
    if (x < 0 || y < 0 || x >= cols || y >= rows || !cost[y * cols + x]) continue;
    if (k >= 4 && !(cost[cy * cols + x] && cost[y * cols + cx])) continue;
    yield y * cols + x;
  }
}

// every cell reachable from a point with the same moves route() takes -> Uint8Array (1 = reachable). Once per layout and
// neighborhood: a wander target is drawn among these
export function reachable(g, from) {
  const out = new Uint8Array(g.cost.length), s = cellAt(g, from.x, from.y);
  if (s < 0 || !g.cost[s]) return out;
  const q = new Int32Array(g.cost.length);
  let n = 0;
  q[n++] = s; out[s] = 1;
  for (let h = 0; h < n; h++) for (const j of moves(g, q[h])) if (!out[j]) { out[j] = 1; q[n++] = j; }
  return out;
}

// is the straight segment a -> b free? Every cell it crosses (supercover): where it passes exactly through a corner,
// both cells beside it must be free, as with route()'s diagonals
export function clear(g, a, b) {
  const ax = (a.x - g.x0) / CELL, ay = (a.y - g.y0) / CELL, bx = (b.x - g.x0) / CELL, by = (b.y - g.y0) / CELL;
  const free = (x, y) => x >= 0 && y >= 0 && x < g.cols && y < g.rows && g.cost[y * g.cols + x] > 0;
  let cx = Math.floor(ax), cy = Math.floor(ay);
  const ex = Math.floor(bx), ey = Math.floor(by), dx = bx - ax, dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
  const tdx = sx ? 1 / Math.abs(dx) : Infinity, tdy = sy ? 1 / Math.abs(dy) : Infinity;
  let tx = sx > 0 ? (cx + 1 - ax) * tdx : sx < 0 ? (ax - cx) * tdx : Infinity, ty = sy > 0 ? (cy + 1 - ay) * tdy : sy < 0 ? (ay - cy) * tdy : Infinity;
  for (let n = Math.abs(ex - cx) + Math.abs(ey - cy); ; n--) {
    if (!free(cx, cy)) return false;
    if ((cx === ex && cy === ey) || n <= 0) return true;
    if (Math.abs(tx - ty) < 1e-9) {
      if (!free(cx + sx, cy) || !free(cx, cy + sy)) return false;
      cx += sx; cy += sy; tx += tdx; ty += tdy; n--;
    } else if (tx < ty) { cx += sx; tx += tdx; } else { cy += sy; ty += tdy; }
  }
}

// A*'s scratch arrays, shared by every grid of the same size (withBlockers copies are made per plan): the stamps keep
// one search from reading another's marks
let scratch = null;
function buffers(g) {
  const n = g.cost.length;
  if (scratch?.n !== n) scratch = { n, gs: new Float64Array(n), from: new Int32Array(n), seen: new Uint32Array(n), shut: new Uint32Array(n), stamp: 0, heap: new Int32Array(n), key: new Float64Array(n) };
  return scratch;
}

// route(g, from, to) -> [{ x, y }] (from, the cell centers between, to) or null. A*: 8 directions, no corner cutting, a
// step costs its cell's cost (x √2 on a diagonal). The two end cells are always passable: a villager may stand where a
// bench just appeared, and a door's point sits on its building's grown footprint
export function route(g, from, to) {
  const s = cellAt(g, from.x, from.y), t = cellAt(g, to.x, to.y);
  if (s < 0 || t < 0) return null;
  if (s === t) return [{ x: from.x, y: from.y }, { x: to.x, y: to.y }];
  const { cols, rows, cost } = g, B = buffers(g), { gs, seen, shut } = B, tx = t % cols, ty = (t - tx) / cols;
  const stamp = ++B.stamp;
  const hOf = (i) => { const dx = Math.abs(i % cols - tx), dy = Math.abs(((i / cols) | 0) - ty); return dx + dy + (SQRT2 - 2) * Math.min(dx, dy); };
  // a binary min-heap on f, lazy deletion (a node may sit in it more than once; the stale copies are skipped)
  let heap = B.heap, key = B.key, n = 0;
  const push = (i, f) => {
    if (n === heap.length) { const h2 = new Int32Array(2 * n), k2 = new Float64Array(2 * n); h2.set(heap); k2.set(key); heap = B.heap = h2; key = B.key = k2; }
    let c = n++;
    while (c > 0) { const p = (c - 1) >> 1; if (key[p] <= f) break; heap[c] = heap[p]; key[c] = key[p]; c = p; }
    heap[c] = i; key[c] = f;
  };
  const pop = () => {
    const top = heap[0], li = heap[--n], lf = key[n];
    let c = 0;
    for (;;) {
      let m = 2 * c + 1;
      if (m >= n) break;
      if (m + 1 < n && key[m + 1] < key[m]) m++;
      if (key[m] >= lf) break;
      heap[c] = heap[m]; key[c] = key[m]; c = m;
    }
    heap[c] = li; key[c] = lf;
    return top;
  };
  gs[s] = 0; seen[s] = stamp; B.from[s] = -1; push(s, hOf(s));
  while (n) {
    const i = pop();
    if (shut[i] === stamp) continue;
    shut[i] = stamp;
    if (i === t) break;
    const cx = i % cols, cy = (i - cx) / cols;
    for (let k = 0; k < 8; k++) {
      const x = cx + DX[k], y = cy + DY[k];
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const j = y * cols + x, c = j === t ? cost[j] || 2 : cost[j];
      if (!c || shut[j] === stamp) continue;
      if (k >= 4 && !(cost[cy * cols + x] && cost[y * cols + cx])) continue;
      const d = gs[i] + (k >= 4 ? c * SQRT2 : c);
      if (seen[j] === stamp && d >= gs[j]) continue;
      seen[j] = stamp; gs[j] = d; B.from[j] = i; push(j, d + hOf(j));
    }
  }
  if (shut[t] !== stamp) return null;
  const out = [{ x: to.x, y: to.y }];
  for (let i = B.from[t]; i !== s; i = B.from[i]) out.push({ x: g.x0 + CELL * (i % cols) + CELL / 2, y: g.y0 + CELL * ((i / cols) | 0) + CELL / 2 });
  out.push({ x: from.x, y: from.y });
  return out.reverse();
}

// drop every waypoint the previous kept point sees past: a few straight legs, each one clear(); the ends stay
export function smooth(g, pts) {
  if (!pts || pts.length < 3) return pts;
  const out = [pts[0]];
  let a = 0;
  for (let j = 2; j < pts.length; j++) if (!clear(g, pts[a], pts[j])) { a = j - 1; out.push(pts[a]); }
  out.push(pts.at(-1));
  return out;
}

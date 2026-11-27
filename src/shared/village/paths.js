// The path network (spec §5.4): the street, the stamps' own branches moved to their lots, crossroads, ways out of the
// village, and the dirt tiles with their grass fringe (World.dirt in scene3.py). Pure.
//
// placed: [{ group, x, y, e }]: e = expand() of the group's stamp (lot-local), x = its origin (core), y = the street's top.
import { hit, touch, rngFor } from './geom.js';
import { inside } from './island.js';
import { at } from './stamps.js';
import { hash } from '../villagers.js';

const CELL = 16;
const grassTop = (sil, c) => sil.yb - CELL * (sil.rows - sil.top[c]);
const grassBottom = (sil, c) => sil.yb - CELL * sil.bottom[c];
const colOf = (sil, x) => Math.max(0, Math.min(sil.cols - 1, Math.floor((x - sil.x0) / CELL)));
const onGrass = (sil, x, y) => inside(sil, { x, y, w: 1, h: 1 });

// the main street: across the columns with a full cell of grass above it and two below
export function street(sil, ys) {
  const ok = [];
  for (let c = 0; c < sil.cols; c++) if (grassTop(sil, c) <= ys - 16 && grassBottom(sil, c) >= ys + 32) ok.push(c);
  return ok.length ? { id: 'street', x: sil.x0 + CELL * ok[0], y: ys, w: CELL * (ok.at(-1) - ok[0] + 1), h: 16, end: null } : null;
}

// ways out of the village: one per ~250 px of width (the stamps' own count), each on a whole column in a margin between
// two stamps, to the back edge or the bottom one (drawn per exit). -> [{ x, far }]
// avoid: rects no way out may cross (the villagers' spots, chosen before)
export function exits(placed, sil, seed, avoid = []) {
  const roads = placed.flatMap((p) => p.e.paths.filter((q) => q.end.kind === 'edge').map((q) => p.x + q.x));
  const n = Math.floor((CELL * sil.cols) / 250) - roads.length, P = [...placed].sort((a, b) => a.x - b.x), colX = (c) => sil.x0 + CELL * c;
  // the columns in the gaps between stamps (a running right edge: boxes can nest), 48 px clear of the stamps' own ways out
  let free = [], right = -Infinity;
  for (const [i, p] of P.entries()) {
    if (i) for (let c = Math.ceil((right + 2 - sil.x0) / CELL); colX(c + 1) <= p.x - 2; c++) if (c >= 0 && c < sil.cols) free.push(c);
    right = Math.max(right, p.x + p.e.w);
  }
  free = free.filter((c) => !roads.some((x) => Math.abs(colX(c) - x) < 48) && !avoid.some((r) => r.x < colX(c) + CELL && colX(c) < r.x + r.w));
  const out = [];
  for (let k = 0; k < n && free.length; k++) {
    const mid = (c) => Math.abs(colX(c) + 8 - (sil.x0 + (CELL * sil.cols * (k + 0.5)) / n));
    const c = free.reduce((a, b) => (mid(b) < mid(a) ? b : a));
    free = free.filter((f) => Math.abs(f - c) > 3);   // two ways out stay 48 px apart
    // ponytail: a bottom exit leaves where it stands, not at a notch; Task 47a can pass its column as a notch
    out.push({ x: colX(c), far: rngFor(seed, 'exit', k)() < 0.5 ? 'top' : 'bottom' });
  }
  return out;
}

// an 'edge' path runs to the real edge of the island: up to the higher grass top of its columns, or down to the bottom
function toEdge(p, sil, ys) {
  const cs = [colOf(sil, p.x), colOf(sil, p.x + p.w - 1)];
  if (p.far === 'top') { const y = Math.max(...cs.map((c) => grassTop(sil, c))); return { ...p, y, h: ys - y }; }
  const y = Math.min(...cs.map((c) => grassBottom(sil, c)));
  return { ...p, y: ys + 16, h: y - ys - 16 };
}

// the network -> { paths: [street, …branches], dropped: [ref] }. A branch off the island or on a footprint is dropped with
// what it serves (its door's building, its gate's pen), and so is every branch that no longer reaches the street or ends nowhere
// ways: the ways out, when the caller fixed them before placing more (default: from these placed pieces)
export function branches(placed, sil, seed, ways = exits(placed, sil, seed)) {
  const ys = placed[0]?.y, st = ys === undefined ? null : street(sil, ys);
  if (!st) return { paths: [], dropped: placed.flatMap((p) => p.e.objects.filter((o) => o.kind === 'building').map((o) => `${p.group}.${o.id}`)) };
  const A = placed.map((p) => at(p.e, p.x, p.y, p.group));
  const F = A.flatMap((a) => a.objects).filter((o) => o.footprint && o.kind !== 'fence'), pens = A.flatMap((a) => a.pens);
  let paths = A.flatMap((a) => a.paths.map((q) => (q.end.kind === 'edge' ? toEdge(q, sil, ys) : q)));
  // crossroads: a gate's branch within 8 px of a back door's branch takes its x, when it still meets the gate and cuts no
  // fence post beside it (lint F6)
  const up = paths.filter((p) => p.end.kind === 'door' && p.far === 'top');
  const posts = A.flatMap((a) => a.objects).filter((o) => o.kind === 'fence' && o.name !== 'fence.gate');
  paths = paths.map((p) => {
    const d = p.end.kind === 'gate' && p.far === 'bottom' && up.find((q) => q.x !== p.x && Math.abs(q.x - p.x) < 8);
    if (!d) return p;
    const pen = pens.find((e) => e.id === p.end.ref), q = { ...p, x: d.x };
    return pen && touch(q, pen.gate) && hit(q, pen.front) && !F.some((o) => hit(o.footprint, q)) && !posts.some((o) => hit(o.footprint, q)) ? q : p;
  });
  ways.forEach((x, k) => paths.push(toEdge({ id: `exit${k}`, x: x.x, y: ys, w: 16, h: 16, far: x.far, end: { kind: 'edge' } }, sil, ys)));

  const beyond = (p) => (p.far === 'top' ? onGrass(sil, p.x + (p.w >> 1), p.y - 3) : onGrass(sil, p.x + (p.w >> 1), p.y + p.h + 2));
  const bad = (p) => p.h <= 0 || !inside(sil, p, 1) || F.some((o) => hit(o.footprint, p)) || (p.end.kind === 'edge' && beyond(p));
  const dropped = new Set();
  const drop = (p) => { if (p.end.ref !== undefined) dropped.add(p.end.ref); };
  paths.filter(bad).forEach(drop);
  let keep = paths.filter((p) => !bad(p));
  for (;;) {
    keep = keep.filter((p) => !dropped.has(p.end.ref));
    const seen = new Set(), todo = [st];
    while (todo.length) { const a = todo.pop(); for (const p of keep) if (!seen.has(p) && touch(a, p)) { seen.add(p); todo.push(p); } }
    const ok = keep.filter((p) => seen.has(p) && (p.end.kind !== 'path' || [st, ...keep].filter((q) => q !== p && touch(p, q)).length >= 2));
    if (ok.length === keep.length) break;
    keep.filter((p) => !ok.includes(p)).forEach(drop);
    keep = ok;
  }
  return { paths: [st, ...keep], dropped: [...dropped] };
}

// maximal runs of i in [0, n) where f(i)
function runs(n, f) {
  const out = [];
  for (let i = 0; i < n; i++) if (f(i)) { const a = i; while (i + 1 < n && f(i + 1)) i++; out.push([a, i - a + 1]); }
  return out;
}

// ground tiles: a dirt tile per 16 px cell (by place), then a grass fringe wherever the pixel past a cell's side is not dirt.
// A fringe strip is cut from its tile at sx / sy, so a partial one lines up with the art
export function tiles(paths) {
  const dirt = (x, y) => paths.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h), cells = [];
  for (const p of paths) for (let i = 0; i < p.w; i += CELL) for (let j = 0; j < p.h; j += CELL) {
    const x = p.x + i, y = p.y + j;
    cells.push({ name: `path.dirt${1 + (hash(`${x}:${y}`) % 6)}`, x, y, w: Math.min(CELL, p.w - i), h: Math.min(CELL, p.h - j) });
  }
  const fringe = [];
  for (const { x, y, w, h } of cells) {
    for (const [i, n] of runs(w, (i) => !dirt(x + i, y - 1))) fringe.push({ name: 'path.top', x: x + i, y, w: n, h: 3, sx: i });
    for (const [i, n] of runs(w, (i) => !dirt(x + i, y + h))) fringe.push({ name: 'path.bottom', x: x + i, y: y + h - 3, w: n, h: 3, sx: i });
    for (const [j, n] of runs(h, (j) => !dirt(x - 1, y + j))) fringe.push({ name: 'path.left', x, y: y + j, w: 3, h: n, sy: j });
    for (const [j, n] of runs(h, (j) => !dirt(x + w, y + j))) fringe.push({ name: 'path.right', x: x + w - 3, y: y + j, w: 3, h: n, sy: j });
  }
  return [...cells, ...fringe];
}

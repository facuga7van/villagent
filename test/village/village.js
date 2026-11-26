// Shared fixtures for the village tests: the stamp catalog and Facu's 4 groups (sceneSeed() in src/main/auto.js,
// which imports electron and can't load here).
import fs from 'node:fs';
import { load } from '../../src/shared/village/stamps.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));

export const FACU = {
  groups: [['g1', 'Personal', '#E69F00', 'granja'], ['g2', 'Westock', '#56B4E9', 'deposito'], ['g3', 'dardo', '#009E73', 'forja'], ['g4', 'whatsnap', '#F0E442', 'correo']]
    .map(([id, name, color, building], order) => ({ id, name, color, building, order })),
  counts: { g1: 5, g2: 1, g3: 2, g4: 1 },
};

// A rough assembly of Tasks 40-43 (lots, stamps, island, paths) for the tests and the throwaway renders, until Task 47a's
// generate(). Not the generator: no labels, fill or density, and what gets dropped is only filtered out.
import { widths, pickStamp, depths, core, restamp, span } from '../../src/shared/village/lots.js';
import { expand, at, SHALLOW } from '../../src/shared/village/stamps.js';
import { silhouette, flatten, inside } from '../../src/shared/village/island.js';
import { branches, exits } from '../../src/shared/village/paths.js';
import { region, spots, contains } from '../../src/shared/village/regions.js';
import { boxAt, BUBBLE, BODY, BENCH } from '../../src/shared/village/geom.js';
import { check } from '../../src/shared/village/invariants.js';
import { measure } from './measure.js';

const sprite = (o) => {
  const s = measure.size(o.name), r = { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
  return o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r;
};

export function village(groups, counts, W, H, seed = 7) {
  const deep = H >= 240, profile = deep ? 'deep' : 'shallow';
  const picked = widths(groups, counts, W).map((lot, i) => ({ group: lot.group, lot, color: groups[i].color, stamp: pickStamp(groups[i], lot, seed, catalog) })).filter((p) => p.stamp);
  const { cols, x0 } = span(W), yb = H - (deep ? 34 : 18), rows = Math.floor((yb - 14) / 16), top = yb - 16 * rows;
  const ys = deep ? Math.min(top + ((16 * rows - 16) >> 1), yb - 16 - Math.max(...picked.map((p) => p.stamp.front))) : yb - 16 - SHALLOW.front;
  // the top row stays clear: at the island's ends its cell is a diagonal corner
  const D = depths(picked, seed, profile, measure, { back: ys - top - 12, front: yb - 16 - ys });
  const E = picked.map((p, i) => expand(deep ? restamp(p.stamp, D[i]) : p.stamp, measure, p.color, profile));
  const placed = picked.map((p, i) => ({ group: p.group, x: core(p.lot, p.stamp, seed), y: ys, e: E[i] }));
  let sil = silhouette(cols, rows, seed, { profile, x0, yb });
  const A = placed.map((p) => at(p.e, p.x, p.y, p.group));
  const toTop = (r) => ({ ...r, y: top, h: r.y + r.h - top });   // a way out to the back edge: the ground under it is kept
  sil = flatten(sil, [
    ...A.flatMap((a) => a.objects.map(sprite)), ...A.flatMap((a) => a.spots.flatMap((s) => [boxAt(BUBBLE, s.x, s.y), boxAt(BODY, s.x, s.y)])),
    ...A.flatMap((a) => a.sleep.map((s) => boxAt(BODY, s.x, s.y))),
    ...A.flatMap((a) => a.paths.filter((p) => p.far !== 'bottom' || p.end.kind !== 'edge').map((p) => (p.end.kind === 'edge' ? toTop(p) : p))),
    ...exits(placed, sil, seed).filter((x) => x.far === 'top').map((x) => toTop({ x: x.x, y: ys, w: 16, h: 0 })),
  ]);
  const { paths: first, dropped } = branches(placed, sil, seed), gone = new Set(dropped);
  const live = (o) => ![o.id, o.grp, o.pen].some((k) => gone.has(k));
  const objects = A.flatMap((a) => a.objects).filter(live), pens = A.flatMap((a) => a.pens).filter((p) => !gone.has(p.id));
  const sleep = A.flatMap((a) => a.sleep), lotOf = (i) => picked[i].lot;
  // content first: the spots are chosen on a full island (only its rows count), then the island is kept under them,
  // so a group's spots don't depend on how ragged the edge came out at this width. That island keeps its two end corners
  // (no flatten removes them) and, deep, leaves the top row out but where a sprite already needs it (flatten takes the
  // neighbor columns too): bubbles never flatten the ragged edge, they only use what the buildings took anyway
  const need = Array(cols).fill(1);
  for (const r of objects.map(sprite)) if (r.y < top + 16) for (let c = Math.floor((r.x - x0) / 16) - 1; c <= Math.floor((r.x + r.w - 1 - x0) / 16) + 1; c++) if (c >= 0 && c < cols) need[c] = 0;
  const full = { ...silhouette(cols, rows, seed, { full: true, x0, yb }), cliffRows: sil.cliffRows, top: deep ? need : Array(cols).fill(0) }, world = { sil: full, objects, paths: first, sleep, spots: [] };
  const chosen = placed.map((p, i) => {
    const S = spots(lotOf(i), { ...p, a: A[i] }, region(lotOf(i), full, objects, pens, measure), [], counts[p.group] ?? 0, seed, world);
    world.spots.push(...S);
    return S;
  });
  sil = flatten(sil, chosen.flat().flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y), boxAt(BENCH[s.side], s.x, s.y)]));
  const { paths } = branches(placed, sil, seed), walkAreas = {};
  placed.forEach((p, i) => {
    const rects = region(lotOf(i), sil, objects, pens, measure);
    walkAreas[p.group] = { rects, spots: chosen[i].filter((s) => contains(rects, s) && [BODY, BUBBLE, BENCH[s.side]].every((b) => inside(sil, boxAt(b, s.x, s.y)))) };
  });
  return { profile, ys, placed, dropped, ground: { island: sil }, paths, objects, pens, walkAreas, decals: A.flatMap((a) => a.decals),
    lots: picked.map((p, i) => ({ group: p.group, x: p.lot.x, w: p.lot.w, sleep: A[i].sleep })),
    spots: Object.values(walkAreas).flatMap((w) => w.spots), sleep };
}

// check() of an assembled village (no labels yet)
export const checkAll = (L) => check({ ...L, labels: [] }, measure);

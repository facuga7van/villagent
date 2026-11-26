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
// generate(). Not the generator: no labels, regions, fill or density, and what gets dropped is only filtered out.
import { widths, pickStamp, depths, core, restamp } from '../../src/shared/village/lots.js';
import { expand, at, SHALLOW } from '../../src/shared/village/stamps.js';
import { silhouette, flatten } from '../../src/shared/village/island.js';
import { branches, exits } from '../../src/shared/village/paths.js';
import { boxAt, BUBBLE } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';

const sprite = (o) => {
  const s = measure.size(o.name), r = { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
  return o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r;
};

export function village(groups, counts, W, H, seed = 7) {
  const deep = H >= 240, profile = deep ? 'deep' : 'shallow';
  const picked = widths(groups, counts, W).map((lot, i) => ({ group: lot.group, lot, color: groups[i].color, stamp: pickStamp(groups[i], lot, seed, catalog) })).filter((p) => p.stamp);
  const D = depths(picked, seed, profile, measure);
  const cols = Math.floor((W - 8) / 16), x0 = (W - 16 * cols) >> 1, yb = H - (deep ? 34 : 18), rows = Math.floor((yb - 14) / 16), top = yb - 16 * rows;
  const E = picked.map((p, i) => expand(deep ? restamp(p.stamp, D[i]) : p.stamp, measure, p.color, profile));
  const ys = deep ? Math.min(top + ((16 * rows - 16) >> 1), yb - 16 - Math.max(...E.map((e) => e.front))) : yb - 16 - SHALLOW.front;
  const placed = picked.map((p, i) => ({ group: p.group, x: core(p.lot, p.stamp, seed), y: ys, e: E[i] }));
  let sil = silhouette(cols, rows, seed, { profile, x0, yb });
  const A = placed.map((p) => at(p.e, p.x, p.y, p.group));
  const toTop = (r) => ({ ...r, y: top, h: r.y + r.h - top });   // a way out to the back edge: the ground under it is kept
  sil = flatten(sil, [
    ...A.flatMap((a) => a.objects.map(sprite)), ...A.flatMap((a) => a.spots.map((s) => boxAt(BUBBLE, s.x, s.y))),
    ...A.flatMap((a) => a.paths.filter((p) => p.far !== 'bottom' || p.end.kind !== 'edge').map((p) => (p.end.kind === 'edge' ? toTop(p) : p))),
    ...exits(placed, sil, seed).filter((x) => x.far === 'top').map((x) => toTop({ x: x.x, y: ys, w: 16, h: 0 })),
  ]);
  const { paths, dropped } = branches(placed, sil, seed), gone = new Set(dropped);
  const live = (o) => ![o.id, o.grp, o.pen].some((k) => gone.has(k));
  return { profile, ys, placed, dropped, ground: { island: sil }, paths,
    objects: A.flatMap((a) => a.objects).filter(live), pens: A.flatMap((a) => a.pens).filter((p) => !gone.has(p.id)),
    decals: A.flatMap((a) => a.decals), spots: A.flatMap((a) => a.spots), sleep: A.flatMap((a) => a.sleep) };
}

// A whole town layout from the organic town modules, as check() and lint() read it (Task 67's generate will be this plus
// the fill and the fit ladder): town.js plan + build, roads.js, regions.js labels and walk regions, island.js hull.
import fs from 'node:fs';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { town, build, PLAZA } from '../../src/shared/village/town.js';
import { roads } from '../../src/shared/village/roads.js';
import { hull } from '../../src/shared/village/island.js';
import { townLabels, townRegion, townSpots } from '../../src/shared/village/regions.js';
import { BUILDINGS } from '../../src/shared/palette.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
export const NAMES = ['Personal', 'Westock', 'dardo', 'whatsnap', 'blog', 'tesis', 'infra', 'juegos'];
export const all = (n) => [...Array(n).keys()];

// groups: counts per site (0 = no group there) or [site, [plots]] pairs
export function townWorld(seed, groups) {
  const gs = (typeof groups[0] === 'number' ? groups.map((n, site) => [site, all(n)]) : groups).filter(([, p]) => p.length)
    .map(([site, plots]) => ({ site, type: BUILDINGS[site], plots }));
  const t = town(seed, gs, catalog, measure), paths = roads(t), { objects, pens, lots } = build(t, measure, seed);
  const labels = townLabels(t, measure, Object.fromEntries(t.groups.map((g) => [g.id, NAMES[g.site]])));
  const core = [PLAZA, ...paths, ...t.groups.flatMap((g) => [...g.plots.map((p) => p.reserve), ...(g.closing ? [g.closing.reserve] : [])]), ...labels];
  const sil = hull(core), walkAreas = {};
  for (const g of t.groups) {
    const rects = townRegion(t, g, sil, objects, pens, paths, measure);
    walkAreas[g.id] = { rects, spots: townSpots(g, rects, objects, labels).spots };
  }
  for (const l of lots) l.sleep = townSpots(t.groups.find((g) => g.id === l.group), walkAreas[l.group].rects, objects, labels).sleep;
  return { town: t, core, ground: { island: sil }, paths, objects, pens, lots, labels, walkAreas, decals: [] };
}

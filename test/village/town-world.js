// A whole town layout from the organic town modules, as check() and lint() read it (Task 67's generate will be this plus
// the fill and the fit ladder): town.js plan + build, roads.js, regions.js labels and walk regions, island.js hull.
import fs from 'node:fs';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { town, build, ahead, corridors, PLAZA } from '../../src/shared/village/town.js';
import { townFill } from '../../src/shared/village/fill.js';
import { roads } from '../../src/shared/village/roads.js';
import { hull, inside } from '../../src/shared/village/island.js';
import { townLabels, townRegion, townSpots } from '../../src/shared/village/regions.js';
import { BUILDINGS } from '../../src/shared/palette.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
export const NAMES = ['Personal', 'Westock', 'dardo', 'whatsnap', 'blog', 'tesis', 'infra', 'juegos'];
export const all = (n) => [...Array(n).keys()];
export const MEADOW = 16;   // the island's margin around what is built: where the forest frames the town
const sprite = (o) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot, w: s.w, h: s.h }; };

// groups: counts per site (0 = no group there) or [site, [plots]] pairs
export function townWorld(seed, groups) {
  const gs = (typeof groups[0] === 'number' ? groups.map((n, site) => [site, all(n)]) : groups).filter(([, p]) => p.length)
    .map(([site, plots]) => ({ site, type: BUILDINGS[site], plots }));
  const t = town(seed, gs, catalog, measure), paths = roads(t), { objects, pens, lots } = build(t, measure, seed);
  const labels = townLabels(t, measure, Object.fromEntries(t.groups.map((g) => [g.id, NAMES[g.site]])));
  // a yard is no way in, only a decoration: the island doesn't grow for it, its props stay where the island already is
  const core = [PLAZA, ...paths, ...t.groups.flatMap((g) => [...g.plots.map((p) => p.reserve), ...(g.closing?.kind === 'pen' ? [g.closing.reserve] : [])]), ...labels];
  const sil = hull(core, MEADOW, seed), walkAreas = {};
  const kept = objects.filter((o) => !o.id?.startsWith('close.') || inside(sil, sprite(o)));
  objects.length = 0; objects.push(...kept);
  for (const g of t.groups) {
    const rects = townRegion(t, g, sil, objects, pens, paths, measure);
    walkAreas[g.id] = { rects, spots: townSpots(g, rects, objects, labels).spots };
  }
  for (const l of lots) l.sleep = townSpots(t.groups.find((g) => g.id === l.group), walkAreas[l.group].rects, objects, labels).sleep;
  const built = [...core, ...objects.filter((o) => o.id?.startsWith('close.')).map(sprite)];   // + the yards' props
  return { town: t, core, built, ground: { island: sil }, paths, objects, pens, lots, labels, walkAreas, decals: [] };
}

// what the fill must leave alone: the plaza, the roads, every plot in use and the next 2 free ones, the closings, the labels
export const aheadOf = (L) => ahead(L.town, catalog, measure);
export const blockedOf = (L) => [...L.built, ...aheadOf(L)];

// the layout with the fill (fill.js townFill), its walk regions recut around it (spots and sleepers stay: the fill never
// reaches a reserve)
export function withFill(L, seed) {
  const next = aheadOf(L), f = townFill(L, [...L.built, ...next], seed, measure, next, corridors(L.town)), objects = [...L.objects, ...f.objects], decals = [...L.decals, ...f.decals];
  const soil = decals.map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 })), walkAreas = {};
  for (const g of L.town.groups) walkAreas[g.id] = { ...L.walkAreas[g.id], rects: townRegion(L.town, g, L.ground.island, objects, L.pens, L.paths, measure, soil) };
  return { ...L, objects, decals, walkAreas };
}

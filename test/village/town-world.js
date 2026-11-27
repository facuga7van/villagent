// The town in its steps for the tests of Tasks 62-66: generate.js compose (before the fill) and the fill on top, with
// the author's names and a group per site (id 's<site>', building and color by site).
import fs from 'node:fs';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { townFill } from '../../src/shared/village/fill.js';
import { ahead } from '../../src/shared/village/town.js';
import { BUILDINGS, PALETTE } from '../../src/shared/palette.js';
import { compose, walkRegions } from '../../src/shared/village/generate.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
export const NAMES = ['Personal', 'Colmena', 'horno', 'campanas', 'blog', 'tesis', 'infra', 'juegos'];
export const all = (n) => [...Array(n).keys()];

// groups: counts per site (0 = no group there) or [site, [plots]] pairs. The town before the fill (generate.js compose),
// with its walk regions and spots
export function townWorld(seed, groups) {
  const gs = (typeof groups[0] === 'number' ? groups.map((n, site) => [site, all(n)]) : groups).filter(([, p]) => p.length);
  const G = gs.map(([site]) => ({ id: `s${site}`, name: NAMES[site], site, building: BUILDINGS[site], color: PALETTE[site] }));
  const T = gs.flatMap(([site, plots]) => plots.map((plot) => ({ group: `s${site}`, plot })));
  return walkRegions(compose(G, T, seed, measure, catalog), measure);
}

// what the fill must leave alone: the plaza, the roads, every plot in use and the next 2 free ones, the closings, the labels
export const aheadOf = (L) => ahead(L.town, catalog, measure);
export const blockedOf = (L) => [...L.built, ...aheadOf(L)];

// the layout with the fill (fill.js townFill), its walk regions recut around it (generate.js does the same)
export function withFill(L, seed) {
  const next = aheadOf(L), f = townFill(L, [...L.built, ...next], seed, measure, next);
  return walkRegions({ ...L, objects: [...L.objects, ...f.objects], decals: [...L.decals, ...f.decals] }, measure);
}

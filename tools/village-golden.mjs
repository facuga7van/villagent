// Writes the village goldens (Task 67): the organic town for the fixed cases below (the 5 growth stages of the mock and
// the author's 4 groups), trimmed to what defines it, one JSON each in test/village/golden/. Run by hand after a deliberate
// change (node tools/village-golden.mjs); review the diff like code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../src/shared/village/generate.js';
import { measure } from '../test/village/measure.js';
import { catalog, input } from '../test/village/village.js';

const all = (n) => [...Array(n).keys()];
const stage = (counts) => counts.map((n, site) => [site, all(n)]);
export const CASES = {
  facu: stage([5, 1, 2, 1]),
  'grow-1': stage([2]), 'grow-2': stage([3, 1]), 'grow-3': stage([5, 1, 2, 1]), 'grow-4': stage([6, 2, 3, 2, 1, 1]), 'grow-5': stage([6, 3, 3, 2, 2, 2, 1, 1]),
  sparse: [[0, [0, 2, 5]], [3, [1]], [6, [0, 3]]],
};
export const town = (spec, seed = 7) => { const { groups, terminals } = input(spec); return generate(groups, terminals, seed, measure, catalog); };

// what defines a town: its island, houses, roads, pens, labels, spots and every object's name and foot
export function trim(G) {
  return {
    need: G.need,
    island: (({ x0, yb, cols, rows, top, bottom, cliffRows }) => ({ x0, yb, cols, rows, top, bottom, cliffRows }))(G.ground.island),
    lots: G.lots.map((l) => ({ group: l.group, site: l.site, buildings: l.buildings.map((b) => `${b.id} ${b.name} ${b.x},${b.y} ${b.door.side}`), pens: l.pens.map((p) => `${p.id} ${p.x},${p.y} ${p.w}x${p.h}`) })),
    paths: G.paths.map((p) => `${p.id} ${p.x},${p.y} ${p.w}x${p.h} ${p.end?.kind ?? ''} ${p.end?.ref ?? ''}`),
    labels: G.labels.map((l) => `${l.group} ${l.x},${l.y} ${l.w}x${l.h}`),
    spots: Object.fromEntries(Object.entries(G.walkAreas).map(([g, a]) => [g, a.spots.map((s) => `${s.x},${s.y} ${s.side}`)])),
    objects: G.objects.map((o) => `${o.name} ${o.x},${o.y}${o.group ? ' ' + o.group : ''}`),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const f of fs.readdirSync(new URL('../test/village/golden/', import.meta.url))) fs.rmSync(new URL(`../test/village/golden/${f}`, import.meta.url));
  for (const [name, spec] of Object.entries(CASES)) {
    fs.writeFileSync(new URL(`../test/village/golden/${name}.json`, import.meta.url), JSON.stringify(trim(town(spec)), null, 1) + '\n');
    console.log(name);
  }
}

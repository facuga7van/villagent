// Writes the village goldens (Task 47b): the fixed cases below, trimmed to what defines the village, one JSON each in
// test/village/golden/. Run by hand after a deliberate change (node tools/village-golden.mjs); review the diff like code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { village, FACU } from '../test/village/village.js';
import { BUILDINGS, PALETTE } from '../src/shared/palette.js';

const one = [{ id: 'g1', name: 'Personal', color: '#E69F00', building: 'granja' }];
const eight = BUILDINGS.map((b, i) => ({ id: `n${i}`, name: `grupo${i}`, color: PALETTE[i], building: b }));
export const CASES = {
  'facu-360x176': [FACU.groups, FACU.counts, 360, 176], 'facu-360x251': [FACU.groups, FACU.counts, 360, 251],
  'facu-360x326': [FACU.groups, FACU.counts, 360, 326], 'facu-640x326': [FACU.groups, FACU.counts, 640, 326],
  'facu-1024x640': [FACU.groups, FACU.counts, 1024, 640], 'facu-640x326-full': [FACU.groups, FACU.counts, 640, 326, { full: true }],
  'one-360x251': [one, { g1: 3 }, 360, 251], 'eight-360x251': [eight, Object.fromEntries(eight.map((g) => [g.id, 1])), 360, 251],
};

// what defines a village: its island, lots, buildings, paths, pens, labels, spots and every object's name and foot
export function trim(L) {
  const r = (o) => ({ x: o.x, y: o.y, w: o.w, h: o.h });
  return {
    profile: L.profile, size: L.size, ys: L.ys,
    island: (({ x0, yb, cols, rows, top, bottom, cliffRows }) => ({ x0, yb, cols, rows, top, bottom, cliffRows }))(L.ground.island),
    lots: L.lots.map((l) => ({ group: l.group, x: l.x, w: l.w, tier: l.tier, stamp: l.stamp, buildings: l.buildings.map((b) => `${b.id} ${b.name} ${b.x},${b.y} ${b.door.side}`), pens: l.pens.map((p) => `${p.id} ${p.x},${p.y} ${p.w}x${p.h}`) })),
    paths: L.paths.map((p) => `${p.id} ${p.x},${p.y} ${p.w}x${p.h} ${p.end?.kind ?? ''} ${p.end?.ref ?? ''}`),
    labels: L.labels.map((l) => ({ group: l.group, ...r(l) })),
    spots: Object.fromEntries(Object.entries(L.walkAreas).map(([g, a]) => [g, a.spots.map((s) => `${s.x},${s.y} ${s.side}`)])),
    objects: L.objects.map((o) => `${o.name} ${o.x},${o.y}${o.group ? ' ' + o.group : ''}`),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, [gs, cs, w, h, opts]] of Object.entries(CASES)) {
    fs.writeFileSync(new URL(`../test/village/golden/${name}.json`, import.meta.url), JSON.stringify(trim(village(gs, cs, w, h, 7, opts)), null, 1) + '\n');
    console.log(name);
  }
}

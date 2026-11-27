// Stability (organic town spec §2, the hard rule): growth only appends, closing only frees. Over 200 random operations
// (a terminal opens on its group's lowest free plot or closes; a group takes the lowest free site, an empty one goes),
// every house, street start, cross street, label and spot present before and after an operation is identical.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../../src/shared/village/generate.js';
import { rngFor } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';
import { catalog, input } from './village.js';

const lowest = (used) => { let n = 0; while (used.has(n)) n++; return n; };
const start = (r) => ({ right: r.x, left: r.x + r.w, top: r.y + r.h, bottom: r.y }[r.far]);
function marks(G, terminals) {
  const out = new Map();
  for (const o of G.objects.filter((q) => q.kind === 'building')) out.set(`house ${o.id}`, JSON.stringify([o.name, o.x, o.y, o.door]));
  for (const p of G.paths.filter((q) => q.id.startsWith('street.'))) out.set(`street ${p.id}`, JSON.stringify([p.far, start(p), p.far === 'left' || p.far === 'right' ? p.y : p.x]));
  for (const p of G.paths.filter((q) => q.id.startsWith('lane.'))) out.set(`lane ${p.id}`, JSON.stringify([p.x, p.y, p.w, p.h]));   // a cross street never moves
  for (const l of G.labels) out.set(`label ${l.group}`, JSON.stringify([l.x, l.y, l.w]));
  for (const [g, a] of Object.entries(G.walkAreas)) terminals.filter((t) => t.group === g).forEach((t, k) => out.set(`spot ${t.id}`, JSON.stringify(a.spots[k])));
  return out;
}

test('200 random opens and closes of terminals and groups: nothing present before and after moves', () => {
  for (const seed of [7, 42]) {
    const r = rngFor(seed, 'ops'), sites = new Map([[0, new Set([0])]]);   // site -> its plots
    let n = 0, prev = null;
    for (let op = 0; op < 200; op++) {
      const s = [...sites.keys()][Math.floor(r() * sites.size)], plots = sites.get(s), roll = r();
      if (roll < 0.5) plots.add(lowest(plots));
      else if (roll < 0.8 && plots.size) plots.delete([...plots][Math.floor(r() * plots.size)]);
      else if (roll < 0.9 && sites.size < 8) sites.set(lowest(new Set(sites.keys())), new Set([0]));
      else if (sites.size > 1 && !plots.size) sites.delete(s);
      const spec = [...sites].map(([site, p]) => [site, [...p].sort((a, b) => a - b)]), { groups, terminals } = input(spec);
      const now = marks(generate(groups, terminals, seed, measure, catalog), terminals);
      if (prev) for (const [k, v] of prev) if (now.has(k)) assert.equal(now.get(k), v, `${seed} op ${op} ${JSON.stringify(spec)}: ${k} moved`);
      prev = now; n++;
    }
    assert.equal(n, 200);
  }
});

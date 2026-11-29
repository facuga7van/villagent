// V3 (Task 66c, organic town spec §11-12): a simulation of the scene's villagers, their states changing at random, where
// no feet ever stand on a blocker, step across a fence, leave the island or touch another's. `npm test`: 1 seed x 2
// stages x 1000 steps; `npm run test:village`: seeds 1-10 x the 5 growth stages x 5000 steps, at dt = 0.1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { walkSweep } from '../../src/shared/village/lint.js';
import { measure as m } from './measure.js';
import { FACU, windowLayout } from './village.js';

const FULL = process.env.npm_lifecycle_event === 'test:village' || process.env.VILLAGE_SWEEP === 'full';
const measure = { ...m, catalog: JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')) };
// the town growing with the author's work, on today's generator (Task 67 moves these to the town's own 5 stages)
const STAGES = [{ g1: 1 }, { g1: 2, g2: 1 }, { g1: 3, g2: 1, g3: 2 }, FACU.counts, { g1: 6, g2: 3, g3: 4, g4: 3 }];

test(`walk sweep (V3): clean ${FULL ? 'for seeds 1-10 x 5 stages x 5000 steps' : 'for 1 seed x 2 stages x 1000 steps'}`, () => {
  const bad = [];
  for (const [i, counts] of STAGES.entries()) {
    if (!FULL && i !== 0 && i !== 3) continue;
    const groups = FACU.groups.filter((g) => counts[g.id]);
    const L = windowLayout(groups, counts), list = groups.flatMap((g) => Array.from({ length: counts[g.id] }, (_, k) => ({ id: `${g.id}.${k}`, group: g.id })));
    for (let seed = 1; seed <= (FULL ? 10 : 1); seed++) {
      const f = walkSweep(L, { seed, steps: FULL ? 5000 : 1000, dt: 0.1, list });
      if (f.length) bad.push(`stage ${i} (${JSON.stringify(counts)}, ${w}x326) seed ${seed}: ${f.length} faults, first: ${f[0].msg}`);
    }
  }
  assert.deepEqual(bad, []);
});

// groups design 1.A: the plaza's loose villagers walk the same rules (alone on a first-run island, and beside a town)
test(`walk sweep (V3) with loose villagers on the plaza: clean ${FULL ? 'for seeds 1-10 x 2 towns x 5000 steps' : 'for 1 seed x 2 towns x 1000 steps'}`, async () => {
  const { layout } = await import('../../src/shared/village.js');
  const { BOX, terminalsOf } = await import('./village.js');
  const bad = [];
  for (const counts of [{}, FACU.counts]) {
    const groups = FACU.groups.filter((g) => counts[g.id]).map((g, i) => ({ site: i, ...g }));
    const loose = Array.from({ length: 6 }, (_, k) => ({ id: `l${k}`, group: null, plot: k }));
    const L = layout(groups, [...terminalsOf(groups, counts), ...loose], BOX, 7, measure);
    const list = [...terminalsOf(groups, counts).map((t) => ({ id: t.id, group: t.group })), ...loose.map((t) => ({ id: t.id, group: '~plaza' }))];
    for (let seed = 1; seed <= (FULL ? 10 : 1); seed++) {
      const f = walkSweep(L, { seed, steps: FULL ? 5000 : 1000, dt: 0.1, list });
      if (f.length) bad.push(`${JSON.stringify(counts)} seed ${seed}: ${f.length} faults, first: ${f[0].msg}`);
    }
  }
  assert.deepEqual(bad, []);
});

// stream x: the dark fantasy decoration (lanterns, graveyards cut out of the walk regions): the same walk rules
// (stream b-themes: winter's lamps and snowmen, halloween's pumpkins, graves and cauldrons too)
for (const theme of ['dark-fantasy', 'winter', 'halloween']) test(`walk sweep (V3) on ${theme}: clean ${FULL ? 'for seeds 1-10 x 5 stages x 5000 steps' : 'for 1 seed x 2 stages x 1000 steps'}`, () => {
  const bad = [];
  for (const [i, counts] of STAGES.entries()) {
    if (!FULL && i !== 0 && i !== 3) continue;
    const groups = FACU.groups.filter((g) => counts[g.id]);
    const L = windowLayout(groups, counts, undefined, 7, { env: { theme } }), list = groups.flatMap((g) => Array.from({ length: counts[g.id] }, (_, k) => ({ id: `${g.id}.${k}`, group: g.id })));
    if (i === 3) assert.ok(L.objects.some((o) => o.theme && o.footprint && o.id?.startsWith('theme.')), 'Facu town: no lantern or yard');
    for (let seed = 1; seed <= (FULL ? 10 : 1); seed++) {
      const f = walkSweep(L, { seed, steps: FULL ? 5000 : 1000, dt: 0.1, list });
      if (f.length) bad.push(`stage ${i} seed ${seed}: ${f.length} faults, first: ${f[0].msg}`);
    }
  }
  assert.deepEqual(bad, []);
});

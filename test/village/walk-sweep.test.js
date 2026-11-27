// V3 (Task 66c, organic town spec §11-12): a simulation of the scene's villagers, their states changing at random, where
// no feet ever stand on a blocker, step across a fence, leave the island or touch another's. `npm test`: 1 seed x 2
// stages x 1000 steps; `npm run test:village`: seeds 1-10 x the 5 growth stages x 5000 steps, at dt = 0.1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { walkSweep } from '../../src/shared/village/lint.js';
import { layout, minWidth } from '../../src/shared/village.js';
import { measure as m } from './measure.js';
import { FACU } from './village.js';

const FULL = process.env.npm_lifecycle_event === 'test:village' || process.env.VILLAGE_SWEEP === 'full';
const measure = { ...m, catalog: JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')) };
// the town growing with Facu's work, on today's generator (Task 67 moves these to the town's own 5 stages)
const STAGES = [{ g1: 1 }, { g1: 2, g2: 1 }, { g1: 3, g2: 1, g3: 2 }, FACU.counts, { g1: 6, g2: 3, g3: 4, g4: 3 }];

test(`walk sweep (V3): clean ${FULL ? 'for seeds 1-10 x 5 stages x 5000 steps' : 'for 1 seed x 2 stages x 1000 steps'}`, () => {
  const bad = [];
  for (const [i, counts] of STAGES.entries()) {
    if (!FULL && i !== 0 && i !== 3) continue;
    const groups = FACU.groups.filter((g) => counts[g.id]), w = Math.max(360, minWidth(groups, counts));
    const L = layout(groups, counts, w, 326, 7, measure), list = groups.flatMap((g) => Array.from({ length: counts[g.id] }, (_, k) => ({ id: `${g.id}.${k}`, group: g.id })));
    for (let seed = 1; seed <= (FULL ? 10 : 1); seed++) {
      const f = walkSweep(L, { seed, steps: FULL ? 5000 : 1000, dt: 0.1, list });
      if (f.length) bad.push(`stage ${i} (${JSON.stringify(counts)}, ${w}x326) seed ${seed}: ${f.length} faults, first: ${f[0].msg}`);
    }
  }
  assert.deepEqual(bad, []);
});

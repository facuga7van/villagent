// The town sweep (Task 67): random towns of 1-8 groups x 0-12 terminals with sparse sites and plots (closed terminals
// leave holes), seeded; each one clean of the 9 invariants, the realism lint and the reach rule. `npm test` runs a few;
// `SWEEP=full npm run test:village` runs 300.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../../src/shared/village/generate.js';
import { rngFor } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';
import { catalog, input, faults } from './village.js';

const N = process.env.SWEEP === 'full' ? 300 : 12;

test(`sweep: ${N} random towns, every one clean (repro: seed and spec in the message)`, () => {
  for (let i = 0; i < N; i++) {
    const r = rngFor(i, 'sweep'), groups = 1 + Math.floor(r() * 8), sites = [...Array(8).keys()].sort(() => r() - 0.5).slice(0, groups);
    const spec = sites.map((s) => [s, [...Array(1 + Math.floor(r() * 13)).keys()].filter(() => r() < 0.75)]), seed = 1 + Math.floor(r() * 9999);
    const { groups: G, terminals } = input(spec);
    assert.deepEqual(faults(generate(G, terminals, seed, measure, catalog)), [], `seed ${seed} ${JSON.stringify(spec)}`);
  }
});

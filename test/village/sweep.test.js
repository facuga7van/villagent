// The invariant sweep (Task 47a): check() is clean for 1-8 groups (counts 0-9 from the seed) at every width from minWidth
// to 1024 and every height from 176 to 640, 16 px apart. `npm test` takes a sample of ~45 cases, one seed each from a hash
// (about 3 s); `npm run test:village` sweeps every size with seeds 1-20 (VILLAGE_SWEEP_SEEDS=n for fewer). A failure
// prints the inputs as a one-line repro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minWidth } from '../../src/shared/village/generate.js';
import { rngFor } from '../../src/shared/village/geom.js';
import { BUILDINGS, PALETTE } from '../../src/shared/palette.js';
import { hash } from '../../src/shared/villagers.js';
import { village, checkAll } from './village.js';

const FULL = process.env.npm_lifecycle_event === 'test:village' || process.env.VILLAGE_SWEEP === 'full';
const SEEDS = FULL ? +(process.env.VILLAGE_SWEEP_SEEDS ?? 20) : 0;

const groupsOf = (n, seed) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `grupo${i}`, building: BUILDINGS[(i + seed) % 8], color: PALETTE[i % 8] }));
const countsOf = (gs, seed) => Object.fromEntries(gs.map((g, i) => [g.id, Math.floor(rngFor(seed, 'counts', i)() * 10)]));

function cases() {
  const out = [];
  for (let n = 1; n <= 8; n++) for (let h = 176; h <= 640; h += 16) for (let w = 360; w <= 1024; w += 16) out.push({ n, w, h });
  return out;
}

test(`sweep: check() is clean ${FULL ? `at every size, seeds 1-${SEEDS}` : 'on a sample of sizes'}`, () => {
  const all = cases(), stride = FULL ? 1 : Math.ceil(all.length / 45);
  let done = 0, skipped = 0;
  const bad = [];
  for (let i = 0; i < all.length; i += stride) {
    const { n, w, h } = all[i], seeds = FULL ? Array.from({ length: SEEDS }, (_, k) => k + 1) : [hash(`${n}:${w}:${h}`) % 1000];
    for (const seed of seeds) {
      const gs = groupsOf(n, seed), cs = countsOf(gs, seed);
      if (w < minWidth(gs, cs)) { skipped++; continue; }
      const L = village(gs, cs, w, h, seed), v = checkAll(L);
      done++;
      if (v.length || L.dropped.length) bad.push(`village(groupsOf(${n}, ${seed}), countsOf(.., ${seed}), ${w}, ${h}, ${seed}): ${[...v.map((x) => x.msg), ...L.dropped.map((d) => `dropped ${d}`)].join(' | ')}`);
    }
  }
  if (FULL) console.log(`sweep: ${done} villages, ${skipped} under minWidth skipped, ${bad.length} with violations`);
  assert.deepEqual(bad, []);
  assert.ok(done > (FULL ? 1000 : 30), `${done} villages checked`);
});

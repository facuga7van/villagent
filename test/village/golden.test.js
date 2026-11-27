// The goldens (Task 47b): the fixed cases of tools/village-golden.mjs, compared with their reviewed JSON. A deliberate
// change regenerates them (node tools/village-golden.mjs) and the diff is reviewed like code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CASES, trim } from '../../tools/village-golden.mjs';
import { village } from './village.js';

for (const [name, [gs, cs, w, h, opts]] of Object.entries(CASES)) {
  test(`golden: ${name}`, () => {
    const want = JSON.parse(fs.readFileSync(new URL(`./golden/${name}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(trim(village(gs, cs, w, h, 7, opts)), want);
  });
}

// a regenerated golden can hide a big loss of fill: the crops of facu-1024x640 have a floor. 347 before the realism lint
// (Tasks 60b-c), 319 after it (lanes keep 4 px apart, no crop under a crown); under 280 is a loss to look at, not noise
test('golden: facu-1024x640 keeps its fields (a coarse crop count)', () => {
  const [gs, cs, w, h, opts] = CASES['facu-1024x640'], L = village(gs, cs, w, h, 7, opts);
  const n = L.objects.filter((o) => o.kind === 'crop').length;
  assert.ok(n >= 280, `${n} crops`);
});

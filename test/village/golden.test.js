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

// The goldens (Task 67): the fixed towns of tools/village-golden.mjs, compared with their reviewed JSON. A deliberate
// change regenerates them (node tools/village-golden.mjs) and the diff is reviewed like code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CASES, trim, town } from '../../tools/village-golden.mjs';

for (const [name, spec] of Object.entries(CASES)) {
  test(`golden: ${name}`, () => {
    const want = JSON.parse(fs.readFileSync(new URL(`./golden/${name}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(trim(town(spec)), want);
  });
}

// a regenerated golden can hide a big loss of fill: the author's town keeps a forest that frames it (Task 66: 18+ trees on average)
test('golden: the author\'s town keeps its forest and its gardens (coarse counts)', () => {
  const G = town(CASES.facu), trees = G.objects.filter((o) => o.kind === 'forest').length, crops = G.objects.filter((o) => o.kind === 'crop').length;
  assert.ok(trees >= 15 && crops >= 4, `${trees} trees, ${crops} crops`);
});

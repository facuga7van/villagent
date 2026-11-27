// The realism lint (Tasks 60b-c, organic town spec §11): per rule, its hand-built case (lint-cases.js) breaks it and only
// it, and the fixed case breaks nothing; every stamp of the catalog lints clean in both profiles. The seed sweep is in
// sweep.test.js, next to check()'s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, lint } from '../../src/shared/village/lint.js';
import { stampLayout } from '../../src/shared/village/stamps.js';
import { PALETTE } from '../../src/shared/palette.js';
import { CASES } from './lint-cases.js';
import { M, measure } from './measure.js';
import { catalog } from './village.js';

const ids = (r) => [...new Set(r.map((v) => v.id))].sort();
const variants = (c) => [c, ...Object.values(c).filter((x) => x && typeof x.bad === 'function')];

test('every rule has a case and every case a rule; ids, structures and whys as in the spec', () => {
  assert.deepEqual(Object.keys(CASES).sort(), RULES.map((r) => r.id).sort());
  for (const r of RULES) assert.ok(r.structure && r.why && typeof r.check === 'function', r.id);
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
});

for (const r of RULES) {
  test(`${r.id} (${r.structure}): its bad case reports ${r.id} alone, its good case nothing`, () => {
    for (const c of variants(CASES[r.id])) {
      const bad = c.bad(), good = c.good();
      const b = lint(bad.L, bad.measure ?? measure, bad.catalog ?? {}), g = lint(good.L, good.measure ?? measure, good.catalog ?? {});
      assert.deepEqual(ids(b), [r.id], JSON.stringify(b));
      assert.deepEqual(g, [], JSON.stringify(g));
      for (const v of b) assert.ok(typeof v.msg === 'string' && v.msg.length, r.id);
    }
  });
}

test('every stamp lints clean on its own box island, in both profiles, with the real manifest and catalog', () => {
  const bad = [];
  for (const s of catalog) for (const profile of ['deep', 'shallow']) {
    const v = lint(stampLayout(s, measure, PALETTE[0], profile), measure, { stamps: catalog, manifest: M });
    if (v.length) bad.push(`${s.id} ${profile}: ${v.map((x) => `${x.id} ${x.msg}`).join(' | ')}`);
  }
  assert.deepEqual(bad, []);
});

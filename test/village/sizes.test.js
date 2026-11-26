// sizes.js (Task 48 Step 1): the one place sizes come from, shared by the generator's tests and sprites.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sizer } from '../../src/shared/village/sizes.js';

const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));
const size = sizer(M);

test('a manifest sprite: its rect, its foot, its footprint', () => {
  const s = size('prop.barrel');
  assert.deepEqual([s.w, s.h], [M.sprites['prop.barrel'].w, M.sprites['prop.barrel'].h]);
  assert.ok(s.footprint && s.footprint.w > 0);
});

test('a building recipe: hut-door 32x56, flat-NxR (16 + 16N) x (24 + 16R), a mill is the hut body', () => {
  assert.deepEqual(['w', 'h'].map((k) => size('bld.hut-door.orange')[k]), [32, 56]);
  assert.deepEqual(['w', 'h'].map((k) => size('bld.flat-3x2.blue')[k]), [64, 56]);
  assert.deepEqual(['w', 'h'].map((k) => size('bld.mill.green')[k]), [32, 56]);
  assert.equal(size('bld.flat-3x2.blue').foot, 56);
});

test('a strip: one frame', () => {
  const s = size('mill.blades');
  assert.deepEqual([s.w, s.h], [M.strips['mill.blades'].w, M.strips['mill.blades'].h]);
});

test('an unknown name: undefined (the caller decides the fallback)', () => {
  assert.equal(size('bld.gable.red'), undefined);
  assert.equal(size('nope'), undefined);
  assert.equal(size('bld.flat-9x2.blue'), undefined);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sheetsOf, filesOf, packPath } from '../src/shared/sheets.js';

const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));

test('sheetsOf: every file the manifest loads, templated paths expanded, under M.root (the apprentice under its own root)', () => {
  const all = sheetsOf(M);
  // 52 named sheets + 5 human anims x (base, tools, 6 hairs), counted by hand on 2026-11-26, + the apprentice's 3 strips
  // (idle, walk, doing: Task 70's mini goblin, derived next to the pack), + Task 51's two fires and the ore glint, + Task 52's
  // night eyes and 11 crops at stages 2-4
  assert.equal(all.length, 52 + 5 * 8 + 3 + 3 + 1 + 33);
  assert.equal(new Set(all).size, all.length, 'no duplicates');
  for (const p of all) {
    assert.ok(!p.includes('{'), p);
    assert.ok(p.startsWith(M.root) || p.startsWith(M.goblin.root), p);
  }
  assert.ok(all.includes(`${M.root}Characters/Human/WALKING/spikeyhair_walk_strip8.png`));
  assert.ok(all.includes(`${M.root}Characters/Human/WAITING/tools_waiting_strip9.png`)); // noTools only skips drawing it
  assert.ok(all.includes(`${M.goblin.root}${M.goblin.anims.doing.path}`));
});

test('sheetsOf: a small manifest, by hand', () => {
  const m = { root: 'sunnyside/x/', sheets: { a: 'a.png', b: 'b.png' }, human: { hairs: ['h1'], anims: { idle: { path: 'I/{layer}_i.png' } } }, goblin: { anims: { d: { path: 'g.png' } } } };
  assert.deepEqual(sheetsOf(m), ['sunnyside/x/a.png', 'sunnyside/x/b.png', 'sunnyside/x/I/base_i.png', 'sunnyside/x/I/tools_i.png', 'sunnyside/x/I/h1_i.png', 'sunnyside/x/g.png']);
});

test('packPath: an assets/-relative file as a path inside the pack folder (assets/sunnyside)', () => {
  assert.equal(packPath('sunnyside/pack/A/b.png'), 'pack/A/b.png');
  assert.throws(() => packPath('fonts/m5x7.ttf'));
});

test('an entry with its own root loads from there, keyed by its manifest path (stream D: the derived mini goblin)', () => {
  const m = { root: 'sunnyside/x/', sheets: { a: 'a.png' }, human: { hairs: [], anims: { idle: { path: 'I/{layer}.png' } } },
    goblin: { root: 'sunnyside/derived/mini-goblin/', anims: { d: { path: 'g.png' } } } };
  assert.deepEqual(filesOf(m), [
    { key: 'a.png', file: 'sunnyside/x/a.png' }, { key: 'I/base.png', file: 'sunnyside/x/I/base.png' },
    { key: 'I/tools.png', file: 'sunnyside/x/I/tools.png' }, { key: 'g.png', file: 'sunnyside/derived/mini-goblin/g.png' },
  ]);
  assert.deepEqual(sheetsOf(m).at(-1), 'sunnyside/derived/mini-goblin/g.png');
  assert.equal(packPath(sheetsOf(m).at(-1)), 'derived/mini-goblin/g.png'); // staged next to the pack, shipped as assets/sunnyside/derived
});

// sizes.js (Task 48 Step 1): the one place sizes come from, shared by the generator's tests and sprites.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sizer, chimneyCol, chimneyFault } from '../../src/shared/village/sizes.js';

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

// Task 60 (spec §8 rule 9): the hearth is away from the entrance
test('chimneyCol: the plain wall column farthest from the door; none -> null', () => {
  assert.equal(chimneyCol('dwp', 0), 2);
  assert.equal(chimneyCol('pwd', 2), 0);
  assert.equal(chimneyCol('dw', 0), null);
  assert.equal(chimneyCol('wwp', 1), 2);   // a back view: doorCol is the hidden door's column
  assert.equal(chimneyCol('pdwp', 1), 3);
});

// Task 60c (lint P2-P4): which way a sign or a bench faces, and what a prop is, come from its manifest entry
test('a sprite carries its faces and kind', () => {
  assert.deepEqual(['faces', 'kind'].map((k) => size('prop.signRed')[k]), ['down', 'sign']);
  assert.deepEqual(['faces', 'kind'].map((k) => size('prop.bench')[k]), ['down', 'bench']);
  assert.equal(size('prop.barrel').kind, undefined);
});

test('chimneyFault: what rule 9 and lint H1/H2 read (a 64 px flat-3x2 at x 100: columns at 84, 100, 116; door in column 0)', () => {
  const m = { size: size }, b = (wall) => ({ name: 'bld.flat-3x2.orange', x: 100, wall, door: { x: 84 } });
  assert.equal(chimneyFault(b('dwp'), 116, m), null);
  assert.deepEqual(chimneyFault(b('dwp'), 84, m).faults, ['door', 'nearer']);
  assert.deepEqual(chimneyFault(b('dwp'), 100, m).faults, ['window', 'nearer']);
  assert.deepEqual(chimneyFault(b('dpw'), 116, m).faults, ['window']);
  assert.deepEqual(chimneyFault(b('dwp'), 140, m).faults, ['off']);
  assert.deepEqual(chimneyFault({ ...b(undefined), name: 'bld.hut-door.orange' }, 100, m).faults, ['nowall']);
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

// ---- Task 49: what sprites.js draws for a recipe (the tiles of the kit, where they go, which rects are doors)
import { blueprint, paints } from '../../src/shared/village/sizes.js';

const covers = (bp) => { // every pixel of the w x h box painted by exactly one tile, nothing outside it
  const n = new Uint8Array(bp.w * bp.h);
  for (const t of bp.tiles) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    const X = t.dx + x, Y = t.dy + y;
    assert.ok(X >= 0 && Y >= 0 && X < bp.w && Y < bp.h, `tile off the box at ${X},${Y}`);
    n[Y * bp.w + X]++;
  }
  return n;
};

test('blueprint: a hut is its one rect, a hut-door adds the kit door over the window', () => {
  const y0 = M.buildings.y0.blue;
  assert.deepEqual(blueprint(M, 'bld.hut.blue'), { w: 32, h: 56, tiles: [{ sx: 520, sy: y0 + 24, w: 32, h: 56, dx: 0, dy: 0 }], doors: [], windows: [] });
  const d = blueprint(M, 'bld.hut-door.green'), g = M.buildings.y0.green;
  assert.deepEqual(d.tiles[1], { sx: 256, sy: g + 101, w: 16, h: 11, dx: 8, dy: 45 });
  assert.deepEqual(d.doors, [{ x: 8, y: 45, w: 16, h: 11 }]);
  assert.deepEqual(blueprint(M, 'bld.mill.green'), d);
});

test('blueprint: flat-NxR = ridge, a flat row, tiles rows, the wall; every pixel painted once', () => {
  const y0 = M.buildings.y0.orange, bp = blueprint(M, 'bld.flat-3x2.orange', { wall: 'dww', cross: [2] });
  assert.deepEqual([bp.w, bp.h], [64, 56]);
  assert.ok(covers(bp).every((c) => c === 1));
  const at = (dx, dy) => bp.tiles.find((t) => t.dx === dx && t.dy === dy);
  assert.deepEqual(at(0, 0), { sx: 248, sy: y0 + 8, w: 8, h: 8, dx: 0, dy: 0 });            // ridge, left beam
  assert.deepEqual(at(8, 8), { sx: 420, sy: y0 + 64, w: 16, h: 16, dx: 8, dy: 8 });         // the flat row: plain
  assert.deepEqual(at(40, 8), { sx: 288, sy: y0 + 16, w: 16, h: 16, dx: 40, dy: 8 });       // ... with a cross in column 2
  assert.deepEqual(at(8, 24), { sx: 256, sy: y0 + 48, w: 16, h: 16, dx: 8, dy: 24 });       // tiles
  assert.deepEqual(at(8, 40), { sx: 256, sy: y0 + 96, w: 16, h: 16, dx: 8, dy: 40 });       // wall: the door
  assert.deepEqual(at(24, 40).sy, y0 + 80);                                                 // a window
  assert.deepEqual(at(56, 40), { sx: 272, sy: y0 + 64, w: 8, h: 16, dx: 56, dy: 40 });      // right beam of the wall row
  assert.deepEqual(bp.doors, [{ x: 8, y: 45, w: 16, h: 11 }]);
  assert.ok(covers(blueprint(M, 'bld.flat-1x3.red', { wall: 'd' })).every((c) => c === 1));
});

test('blueprint: no wall given = windows, with the door in the column of door.x', () => {
  const bp = blueprint(M, 'bld.flat-2x2.blue', { doorX: 4 });   // door.x relative to the building center: column 1
  assert.deepEqual(bp.doors, [{ x: 24, y: 45, w: 16, h: 11 }]);
});

test('blueprint: anything that is not a recipe is null', () => {
  assert.equal(blueprint(M, 'bld.gable.red'), null);
  assert.equal(blueprint(M, 'prop.barrel'), null);
});

test('paints: the roof swap of the group color, the door ramp of the door color (kit = none)', () => {
  const p = paints(M, '#56B4E9', '#56B4E9');
  assert.equal(p.roof['#32dce8'], '#12a2d5');   // the blue roof's flat plane one step down (spec §3)
  assert.deepEqual(p.door, { '#f6757a': '#2ce8f5', '#e43b44': '#0099db', '#a22633': '#124e89' });
  assert.deepEqual(paints(M, '#56B4E9', 'kit').door, {});
  assert.deepEqual(paints(M, '#E69F00', '#E69F00').roof, {});
});

test('paints: the swapped blue roofs (#0072B2, #BBBBBB) remap every color of the blue kit, hut AND flat roof', () => {
  // the blue kit's own colors (measured from the tileset, Task 49): the hut's and the flat roof's (ridge, beams, plane, cross, tiles, eaves)
  const KIT = ['#a6f9ff', '#8bcbd3', '#21d4ee', '#2cb8c6', '#008bc7', '#1e68cc', '#125b95',
    '#a0ebf1', '#96dfe6', '#6de0e9', '#32dce8', '#2ad0dd', '#1bb8d6', '#26a5d3', '#209ab8', '#12a2d5', '#0099db', '#028ac6', '#1e63c1', '#125d98', '#12578e'];
  for (const c of ['#0072B2', '#BBBBBB']) for (const k of KIT) assert.ok(paints(M, c, c).roof[k], `${c} keeps ${k}`);
});

test("Task 52: a flat house's windows are the glass of its 'w' columns (what a lamp lights at night)", () => {
  const b = blueprint(M, 'bld.flat-3x2.blue', { wall: 'dwp' });
  assert.deepEqual(b.windows, [{ x: 8 + 16 + 4, y: b.h - 10, w: 8, h: 4 }]);
  assert.deepEqual(blueprint(M, 'bld.flat-2x2.blue', { wall: 'pd' }).windows, []);
});

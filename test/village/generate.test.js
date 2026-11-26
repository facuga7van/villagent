import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileOf, minWidth } from '../../src/shared/village/generate.js';
import { cells } from '../../src/shared/village/island.js';
import { measure } from './measure.js';
import { FACU, village, checkAll } from './village.js';

const { groups, counts } = FACU;
const ids = (L) => L.lots.map((l) => `${l.group}:${l.stamp}:${l.buildings.map((b) => `${b.id}@${b.x},${b.y}`).join()}`);

test('profile: under 176 it throws (the caller lowers the scale first), shallow from 176, deep from 240', () => {
  assert.throws(() => profileOf(175), /minimum height/);
  assert.equal(profileOf(176), 'shallow');
  assert.equal(profileOf(239), 'shallow');
  assert.equal(profileOf(240), 'deep');
  assert.throws(() => village(groups, counts, 360, 175), /minimum height/);
  assert.equal(village(groups, counts, 360, 239).profile, 'shallow');
  assert.equal(village(groups, counts, 360, 240).profile, 'deep');
});

test('size: capped at 1024x640 and stepped (16 px columns for the island, 16 px rows); the leftover is the offset', () => {
  const L = village(groups, counts, 1500, 700);
  assert.deepEqual(L.size, { w: 1016, h: 640 });
  assert.deepEqual(L.offset, { x: 242, y: 30 });
  assert.deepEqual(village(groups, counts, 360, 251).size, { w: 360, h: 240 });
  assert.equal(L.minHeight, 176);
  assert.equal(L.minWidth, minWidth(groups, counts));
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, name: `g${i}`, building: 'granja', color: '#E69F00' }));
  assert.throws(() => village(eight, {}, 359, 251), /minimum width/);
});

test("Facu's 4 groups at 360x176, 360x251, 360x326, 640x326 and 1024x640: check() is clean", () => {
  for (const [w, h] of [[360, 176], [360, 251], [360, 326], [640, 326], [1024, 640]]) assert.deepEqual(checkAll(village(groups, counts, w, h)).map((v) => v.msg), [], `${w}x${h}`);
});

test('opts.full (window mode): the mainland covers every pixel, no cliff; the same village; check() is clean', () => {
  for (const [w, h] of [[640, 326], [360, 251]]) {
    const F = village(groups, counts, w, h, 7, { full: true }), I = village(groups, counts, w, h), s = F.ground.island;
    assert.equal(s.cliffRows, 0);
    assert.equal(F.ground.backdrop, true);
    const covered = new Set(cells(s).map((c) => `${c.x}:${c.y}`));
    for (let y = 0; y < F.size.h; y += 16) for (let x = 0; x < F.size.w; x += 16) assert.ok(covered.has(`${x}:${y}`) || F.paths.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h), `${w}x${h}: (${x},${y}) not grass`);
    assert.deepEqual(ids(F), ids(I), `${w}x${h}: not the same village`);
    assert.deepEqual(F.spots, I.spots);
    assert.deepEqual(checkAll(F).map((v) => v.msg), [], `${w}x${h} full`);
  }
});

test('generate returns the contract: ground tiles and decals, lots with buildings and pens, labels on the main roofs', () => {
  const L = village(groups, counts, 360, 251);
  assert.ok(L.ground.tiles.length > 0 && L.ground.tiles.some((t) => t.name.startsWith('path.')) && L.ground.tiles.some((t) => t.name.startsWith('island.')));
  assert.ok(Array.isArray(L.ground.decals));
  for (const l of L.lots) {
    assert.ok(l.buildings.length >= 1 && l.buildings.some((b) => b.main), l.group);
    assert.equal(l.level, 1);
    for (const b of l.buildings) assert.deepEqual(b.apron, b.door.apron);
    const label = L.labels.find((x) => x.group === l.group), main = l.buildings.find((b) => b.main), s = measure.size(main.name);
    assert.ok(label.y + label.h > main.y - s.foot && label.y < main.y - s.foot + 9, `${l.group}: the label is not on the roof`);
  }
});

// Task 49 review: a side hut the end corner cuts, with no room to slide, is dropped with its sleeper (never a sleeper
// beside nothing). The stamp fills the whole island and a barrel holds its right end, so the core can't move
import { generate } from '../../src/shared/village/generate.js';
import { load } from '../../src/shared/village/stamps.js';
test('a dropped corner hut takes its sleeper with it', () => {
  const stamp = { id: 'test.esquina', type: 'forja', w: 352, back: 78, front: 82,
    buildings: [
      { name: 'bld.flat-2x2.{roof}', x: 176, y: -14, main: true, wall: 'wd', door: { side: 'front', x: 184 } },
      { name: 'bld.hut.{roof}', x: 16, y: 92, door: { side: 'back', x: 16 } }],
    paths: [{ x: 176, y: -14, w: 16, h: 14, end: { kind: 'door', ref: 0 } }, { x: 8, y: 16, w: 16, h: 20, end: { kind: 'door', ref: 1 } }],
    parts: [{ name: 'prop.barrel', x: 345, y: -6 }],
    sleep: [{ x: 32, y: 96, facing: 'left', on: 1 }] };
  const groups = [{ id: 'g', name: 'g', color: '#E69F00', building: 'forja', order: 0 }];
  const L = generate(groups, { g: 0 }, 360, 176, 1, measure, load({ stamps: [stamp] }));
  const lot = L.lots[0];
  assert.deepEqual(lot.buildings.map((b) => b.name), ['bld.flat-2x2.orange'], 'the hut is dropped');
  assert.ok(lot.sleep.every((s) => Math.abs(s.x - lot.buildings[0].door.x) <= 40), JSON.stringify(lot.sleep));
  assert.deepEqual(checkAll(L).filter((v) => v.rule === 'edges'), []);
});

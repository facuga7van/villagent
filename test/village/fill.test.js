import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forestRows } from '../../src/shared/village/fill.js';
import { hit } from '../../src/shared/village/geom.js';
import { inside } from '../../src/shared/village/island.js';
import { measure } from './measure.js';
import { FACU, village, checkAll } from './village.js';

const { groups, counts } = FACU;
const sprite = (o) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const filled = (L, kind) => L.objects.filter((o) => o.slot && (!kind || o.slot.startsWith(kind)));
// a piece's place in its lot: x from the stamp's origin (the core), which is what stays put when the island grows
const local = (L, o) => `${o.group}|${o.slot}|${o.name}|${o.x - L.placed.find((p) => p.group === o.group).x}`;

test('forestRows: 1 row up to 100 px of back depth, 2 up to 130, 3 beyond', () => {
  assert.deepEqual([90, 100, 101, 120, 130, 131, 150].map(forestRows), [1, 1, 2, 2, 2, 3, 3]);
});

test("nothing the fillers add breaks check(), for Facu's 4 groups and 8 groups, every reference size", () => {
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, name: `grupo${i}`, building: ['granja', 'deposito', 'forja', 'correo', 'molino', 'taller', 'posada', 'torre'][i], color: ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#BBBBBB'][i] }));
  const c8 = Object.fromEntries(eight.map((g) => [g.id, 1]));
  for (const [w, h] of [[360, 176], [360, 251], [360, 326], [640, 326], [640, 360], [1024, 640]]) for (let seed = 1; seed <= 4; seed++) {
    for (const [gs, cs] of [[groups, counts], [eight, c8]]) {
      const L = village(gs, cs, w, h, seed);
      assert.deepEqual(checkAll(L).map((v) => v.msg), [], `${gs.length} groups ${w}x${h} seed ${seed}`);
      assert.ok(filled(L).length > 0, `${w}x${h}: nothing filled`);
    }
  }
});

// groves: the crown keeps off labels, doors, aprons, pens and villagers. The forest stands behind roofs and labels (they
// draw over it) but never roots under one, never covers what is drawn before it, and keeps off pens and doors
test('a grove crown never covers a label, door, apron, pen or villager; a forest tree never roots under a house or label', () => {
  for (const [w, h] of [[360, 251], [360, 326], [640, 360], [1024, 640]]) {
    const L = village(groups, counts, w, h);
    const doors = L.objects.filter((o) => o.door).flatMap((o) => [o.door.rect, o.door.apron]), pens = L.pens.map((p) => p.rect);
    const bodies = [...L.spots, ...L.sleep].map((s) => ({ y: s.y, r: { x: s.x - 8, y: s.y - 21, w: 17, h: 34 } }));
    for (const t of L.objects.filter((o) => o.kind === 'tree' && o.slot)) {
      const r = sprite(t);
      for (const k of [...L.labels, ...doors, ...pens, ...bodies.map((b) => b.r)]) assert.ok(!hit(r, k), `${w}x${h}: ${t.slot} over ${JSON.stringify(k)}`);
    }
    for (const t of L.objects.filter((o) => o.kind === 'forest')) {
      const r = sprite(t);
      for (const k of [...L.labels, ...L.objects.filter((o) => o.kind === 'building').map(sprite)]) assert.ok(!hit(t.footprint, k), `${w}x${h}: ${t.slot} rooted under ${JSON.stringify(k)}`);
      for (const k of [...doors, ...pens]) assert.ok(!hit(r, k), `${w}x${h}: ${t.slot} over a door or pen`);
      for (const o of L.objects.filter((q) => q.kind !== 'flat' && q.kind !== 'forest' && q.y < t.y)) assert.ok(!hit(r, sprite(o)), `${w}x${h}: ${t.slot} covers ${o.name}`);
      for (const b of bodies) assert.ok(!(b.y < t.y && hit(r, b.r)), `${w}x${h}: ${t.slot} covers a villager`);
    }
    assert.ok(L.labels.length === groups.length);
  }
  assert.ok(village(groups, counts, 360, 251).objects.filter((o) => o.kind === 'forest').length >= 4, 'the 360 mockup has its forest');
});

test('the forest: 1 / 2 / 3 rows as the back yard deepens; shallow has no tree behind a building', () => {
  for (const [h, rows] of [[251, 1], [326, 2], [360, 3]]) {
    const L = village(groups, counts, 640, h), F = filled(L, 'forest');
    assert.ok(F.length > 0, `640x${h}`);
    assert.equal(new Set(F.map((o) => o.slot.split(':')[1])).size, Math.min(rows, forestRows(L.ys - (L.ground.island.yb - 16 * L.ground.island.rows))), `640x${h}`);
  }
  for (let seed = 1; seed <= 10; seed++) {
    const L = village(groups, counts, 360, 176, seed), B = L.objects.filter((o) => o.kind === 'building').map((b) => [b, sprite(b)]);
    for (const t of filled(L, 'forest')) {
      const r = sprite(t);
      for (const [b, s] of B) assert.ok(!(r.x < s.x + s.w && s.x < r.x + r.w && t.y < b.y), `seed ${seed}: ${t.slot} behind ${b.id}`);
    }
  }
});

test('growing the island only adds pieces: the 360 trees and flats are a subset of the 640 ones, per slot', () => {
  for (const h of [251, 326]) {
    const A = village(groups, counts, 360, h), B = village(groups, counts, 640, h);
    const exits = B.paths.filter((p) => p.id.startsWith('exit'));
    const big = new Set(filled(B).map((o) => local(B, o)));
    const edge = (L, x) => { const s = L.ground.island, c = Math.floor((x - s.x0) / 16); return [c - 1, c, c + 1].map((k) => (k < 0 || k >= s.cols ? 'end' : s.yb - 16 * (s.rows - s.top[k]) - L.ys)).join(); };   // a cell's tile depends on its neighbors
    const shift = (o) => B.placed.find((p) => p.group === o.group).x - A.placed.find((p) => p.group === o.group).x;
    let compared = 0;
    for (const o of filled(A)) {
      if (exits.some((p) => hit(sprite(o), p))) continue;   // a way out only exists at 640: it keeps the road open
      // the ragged edge is drawn per width, on a 16 px grid whose phase against the core changes too: a forest tree
      // follows the edge, so it only compares where the edge is the same and its roots are on the grass at both widths
      const moved = o.footprint && { ...o.footprint, x: o.footprint.x + shift(o) };
      if (o.kind === 'forest' && (edge(A, o.x) !== edge(B, o.x + shift(o)) || !inside(B.ground.island, moved))) continue;
      compared++;
      assert.ok(big.has(local(A, o)), `360x${h}: ${local(A, o)} missing at 640`);
    }
    assert.ok(compared >= 5, `360x${h}: only ${compared} compared`);
  }
});

// ---- Task 46b: neighbors, fields, extra pens, extra props, density

import { neighborCount, density } from '../../src/shared/village/fill.js';
import { network, doors } from '../../src/shared/village/invariants.js';

const NB = (L, g) => L.objects.filter((o) => o.kind === 'building' && o.neighbor && o.group === g);

test('neighborCount: 0-1 terminals none, 2-3 one, 4-6 two, 7+ three, minus the stamp\'s other buildings', () => {
  const two = { buildings: [{ main: true }, {}] }, one = { buildings: [{ main: true }] };
  assert.deepEqual([0, 1, 2, 3, 4, 6, 7, 9].map((c) => neighborCount(c, one)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([1, 3, 5, 7].map((c) => neighborCount(c, two)), [0, 0, 1, 2]);
});

test('Personal (5 terminals, a 2-building stamp) gets 1 neighbor when its lot has room, 0 at its minimum width; doors on the network', () => {
  const at = (w) => village(groups, counts, w, 326);
  assert.equal(NB(at(640), 'g1').length, 1);
  assert.equal(NB(at(360), 'g1').length, 0);   // 360: the lot is exactly the casona
  for (const w of [640, 1024]) {
    const L = at(w);
    assert.deepEqual(network(L), []);
    for (const b of NB(L, 'g1')) assert.ok(L.paths.some((p) => hit(p, b.door.apron)), `${w}: ${b.id}`);
    assert.deepEqual(doors(L, measure), []);
  }
});

test('the neighbors of a group are the same houses at 640 and 1024', () => {
  const houses = (L) => NB(L, 'g1').map((b) => b.name);
  assert.deepEqual(houses(village(groups, counts, 1024, 326)), houses(village(groups, counts, 640, 326)));
});

test('density: never over 18 %; under 12 % only after the second pass of groves and props', () => {
  const sets = [[groups, counts], ...[1, 2, 6, 8].map((n) => { const gs = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, name: `g${i}`, building: ['granja', 'deposito', 'forja', 'correo', 'molino', 'taller', 'posada', 'torre'][i], color: '#E69F00' })); return [gs, Object.fromEntries(gs.map((g, i) => [g.id, (i * 3) % 7]))]; })];
  for (const [gs, cs] of sets) for (const [w, h] of [[360, 176], [360, 251], [360, 326], [640, 326], [1024, 640]]) {
    const L = village(gs, cs, w, h), d = density(L, measure);
    assert.ok(d <= 0.18, `${gs.length} groups ${w}x${h}: ${(100 * d).toFixed(1)} %`);
    if (d < 0.12) assert.ok(L.passes === 2, `${gs.length} groups ${w}x${h}: ${(100 * d).toFixed(1)} % after ${L.passes} pass`);
    assert.deepEqual(checkAll(L).map((v) => v.msg), [], `${gs.length} groups ${w}x${h}`);
  }
});

test('the margins are claimed in order: neighbors, field columns, extra pens, extra props, then groves', () => {
  for (const [w, h] of [[640, 326], [1024, 640]]) {
    const L = village(groups, counts, w, h), order = ['neighbor', 'field', 'pen', 'prop', 'grove'];
    const rank = (o) => order.indexOf(o.slot?.split(':')[0] === 'xpen' ? 'pen' : o.neighbor ? 'neighbor' : o.slot?.split(':')[0]);
    const seq = L.objects.filter((o) => rank(o) >= 0).map(rank);
    assert.deepEqual(seq, [...seq].sort((a, b) => a - b), `${w}x${h}: pieces placed out of order`);
    assert.ok(L.objects.some((o) => o.slot?.startsWith('field')) || L.objects.some((o) => o.slot?.startsWith('prop')), `${w}x${h}: no field or prop in the margins`);
  }
});

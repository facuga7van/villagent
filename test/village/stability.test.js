// Stability (spec §5.9, Task 47b): the same inputs give the same village; a bigger island keeps each neighborhood's
// identity (stamp, main building, order), and within a profile its depths and spots too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACU, village } from './village.js';

const { groups, counts } = FACU;
const DEEP = [[360, 251], [640, 326], [640, 360], [1024, 640]], SHALLOW = [[360, 176], [640, 208], [1024, 224]];
const same = (A, B) => assert.deepEqual({ ...A, offset: null }, { ...B, offset: null });
const lotOf = (L, g) => L.lots.find((l) => l.group === g), placedOf = (L, g) => L.placed.find((p) => p.group === g);
const main = (L, g) => lotOf(L, g).buildings.find((b) => b.main).id;
const depths = (L, g) => lotOf(L, g).buildings.filter((b) => !b.neighbor).map((b) => `${b.id}:${b.y - L.ys}`);
// a lot as wide as its spots' span leaves them less room than a wider one: spots compare only where the lot allows
const roomy = (L, g) => { const p = placedOf(L, g), l = lotOf(L, g); return l.w >= Math.max(p.e.w, 24 * (counts[g] + 1)) + 4; };
const spots = (L, g) => { const p = placedOf(L, g); return L.walkAreas[g].spots.map((s) => `${s.x - p.x},${s.y - L.ys},${s.side}`); };

test('the same inputs give the same village; w and w + 15 with the same island columns too', () => {
  same(village(groups, counts, 640, 326), village(groups, counts, 640, 326));
  same(village(groups, counts, 360, 251), village(groups, counts, 375, 255));   // 22 columns, 240 high, both
  same(village(groups, counts, 632, 352, 3), village(groups, counts, 647, 367, 3));   // 39 columns, 352 high
});

test('360 -> 640 -> 360 and 251 -> 176 -> 251 give the first village again', () => {
  const a = village(groups, counts, 360, 251);
  village(groups, counts, 640, 251);
  same(village(groups, counts, 360, 251), a);
  village(groups, counts, 360, 176);
  same(village(groups, counts, 360, 251), a);
});

test('across sizes and both profiles every lot keeps its stamp, its main building and the group order', () => {
  const ref = village(groups, counts, 360, 251);
  for (const [w, h] of [...DEEP, ...SHALLOW]) {
    const L = village(groups, counts, w, h);
    assert.deepEqual(L.lots.map((l) => l.group), ref.lots.map((l) => l.group), `${w}x${h}`);
    for (const g of groups) {
      assert.equal(lotOf(L, g.id).stamp, lotOf(ref, g.id).stamp, `${w}x${h} ${g.id}`);
      assert.equal(main(L, g.id), main(ref, g.id), `${w}x${h} ${g.id}`);
    }
  }
});

test('within a profile every building keeps its depth, and the spots (lot-local) where the lot allows', () => {
  for (const sizes of [DEEP, SHALLOW]) {
    const all = sizes.map(([w, h]) => [`${w}x${h}`, village(groups, counts, w, h)]), [name0, ref] = all[0];
    for (const [name, L] of all.slice(1)) for (const g of groups) {
      assert.deepEqual(depths(L, g.id), depths(ref, g.id), `${name} vs ${name0}: ${g.id}`);
    }
    const wide = all.filter(([, L]) => groups.every((g) => roomy(L, g.id)));
    for (const [name, L] of wide.slice(1)) for (const g of groups) assert.deepEqual(spots(L, g.id), spots(wide[0][1], g.id), `${name} vs ${wide[0][0]}: ${g.id} spots`);
    if (sizes === DEEP) assert.ok(wide.length >= 2, 'no two roomy deep sizes to compare');
  }
});

test("each core keeps its fraction of the lot's free room (moves < 0.05)", () => {
  const f = (L, g) => { const p = placedOf(L, g), l = lotOf(L, g); return l.w > p.e.w ? (p.x - l.x) / (l.w - p.e.w) : null; };
  for (const g of groups) {
    const fs = [[640, 326], [1024, 640], [800, 326]].map(([w, h]) => f(village(groups, counts, w, h), g.id)).filter((x) => x !== null);
    for (const x of fs) assert.ok(Math.abs(x - fs[0]) < 0.05, `${g.id}: ${fs}`);
  }
});

test('adding a 5th group: the other four keep stamp, buildings and depths (a stamp changes only with its tier)', () => {
  const five = [...groups, { id: 'g5', name: 'nuevo', color: '#CC79A7', building: 'posada' }], c5 = { ...counts, g5: 1 };
  for (const [w, h] of [[640, 326], [1024, 640]]) {
    const A = village(groups, counts, w, h), B = village(five, c5, w, h);
    for (const g of groups) {
      if (lotOf(A, g.id).tier !== lotOf(B, g.id).tier) continue;
      assert.equal(lotOf(B, g.id).stamp, lotOf(A, g.id).stamp, `${w}x${h} ${g.id}`);
      assert.deepEqual(depths(B, g.id), depths(A, g.id), `${w}x${h} ${g.id}`);
    }
  }
});

test('level is carried through untouched: always 1', () => {
  for (const [w, h] of [[360, 176], [1024, 640]]) for (const l of village(groups, counts, w, h).lots) assert.equal(l.level, 1);
});

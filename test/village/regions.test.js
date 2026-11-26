import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contains, segmentInside, sleepSpots } from '../../src/shared/village/regions.js';
import { spots as spotRule, doors } from '../../src/shared/village/invariants.js';
import { boxAt, hit, grow, FEET, BODY } from '../../src/shared/village/geom.js';
import { inside } from '../../src/shared/village/island.js';
import { measure } from './measure.js';
import { FACU, village, checkAll } from './village.js';

const { groups, counts } = FACU;
const sprite = (o) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot, w: s.w, h: s.h }; };

test("region: a union of rects inside its lot, off footprints, buildings and pens, 6 px in from the island's edge", () => {
  for (const [w, h] of [[360, 251], [640, 360], [360, 176]]) {
    const L = village(groups, counts, w, h), sil = L.ground.island;
    for (const lot of L.lots) {
      const R = L.walkAreas[lot.group].rects;
      assert.ok(R.length > 0, lot.group);
      for (const r of R) {
        assert.ok(r.w > 0 && r.h > 0 && r.x >= lot.x && r.x + r.w <= lot.x + lot.w, `${lot.group} ${JSON.stringify(r)}`);
        assert.ok(inside(sil, grow(r, 6)), `${lot.group} ${JSON.stringify(r)} near the edge`);
        for (const o of L.objects) {
          if (o.footprint) assert.ok(!hit(r, grow(o.footprint, 2)), `${lot.group}: ${o.name}`);
          if (o.kind === 'building') assert.ok(!hit(r, sprite(o)), `${lot.group}: ${o.name}`);
        }
        for (const p of L.pens) assert.ok(!hit(r, p.rect), `${lot.group}: ${p.id}`);
      }
    }
  }
});

test('segmentInside: false across a building, true along a path', () => {
  const L = village(groups, counts, 640, 360), lot = L.lots.find((l) => l.group === 'g3'), R = L.walkAreas.g3.rects;
  const b = L.objects.find((o) => o.id === 'g3.b0'), r = sprite(b), y = r.y + (r.h >> 1);
  assert.equal(segmentInside(R, { x: r.x - 4, y }, { x: r.x + r.w + 4, y }), false);
  const st = L.paths.find((p) => p.id === 'street'), sy = st.y + 8;
  assert.equal(segmentInside(R, { x: lot.x + 2, y: sy }, { x: lot.x + lot.w - 2, y: sy }), true);
  assert.equal(contains(R, { x: lot.x + 2, y: sy }), true);
  assert.equal(contains(R, { x: b.x, y }), false);
});

test("the spots rule of check() holds, and every group gets a spot per villager (+1 where its lot allows) at 3+ depths (Facu's 4 groups)", () => {
  for (const [w, h] of [[360, 251], [360, 326], [640, 326], [640, 360]]) for (let seed = 1; seed <= 5; seed++) {
    const L = village(groups, counts, w, h, seed), tag = `${w}x${h} seed ${seed}`;
    assert.deepEqual(checkAll(L).map((v) => v.msg), [], tag);
    for (const g of groups) {
      // one spot per villager always, plus the spare where the lot is wider than its stamp: at 360 every lot is exactly its
      // stamp, and whatsnap's label covers the back of its yard
      const S = L.walkAreas[g.id].spots, tight = L.lots.find((l) => l.group === g.id).w <= L.placed.find((p) => p.group === g.id).e.w, n = counts[g.id] + (tight ? 0 : 1);
      assert.ok(S.length >= n && S.length <= counts[g.id] + 1, `${tag} ${g.id}: ${S.length} spots`);
      assert.ok(new Set(S.map((s) => Math.floor(s.y / 8))).size >= Math.min(3, n), `${tag} ${g.id}: depths ${S.map((s) => s.y)}`);
      for (const s of S) assert.ok(['left', 'right'].includes(s.side) && s.kind);
    }
  }
  const short = village(groups, counts, 360, 176);
  assert.deepEqual(spotRule({ ...short, labels: [] }), []);
});

test('the spots of a group are the same in lot-local coordinates at every width its stamp, depths and street stay the same', () => {
  const local = (L, g) => { const p = L.placed.find((q) => q.group === g); return { id: `street ${p.y}: ` + p.e.objects.map((o) => `${o.name}@${o.y}`).join(), spots: L.walkAreas[g].spots.map((s) => ({ ...s, x: s.x - p.x, y: s.y - p.y })) }; };
  let compared = 0;
  for (const h of [251, 326]) for (const [a, b] of [[360, 640], [640, 1024]]) {
    const A = village(groups, counts, a, h), B = village(groups, counts, b, h);
    for (const g of groups) {
      const x = local(A, g.id), y = local(B, g.id);
      // a lot no wider than its stamp leaves a designed spot no room for its bench (Westock at 360): that is "when the lot allows"
      const tight = A.lots.find((l) => l.group === g.id).w - A.placed.find((q) => q.group === g.id).e.w < 24;
      if (x.id !== y.id || tight) continue;
      compared++;
      assert.deepEqual(x.spots, y.spots, `${g.id} ${a} vs ${b} x ${h}`);
    }
  }
  assert.ok(compared >= 6, `${compared}`);
});

test('sleepSpots: beside the door, the feet off its apron and the body off the door', () => {
  const L = village(groups, counts, 640, 360);
  for (const b of L.objects.filter((o) => o.kind === 'building')) {
    const S = sleepSpots(b, measure);
    assert.equal(S.length, 2, b.id);
    for (const s of S) {
      assert.ok(!hit(boxAt(FEET, s.x, s.y), b.door.apron), `${b.id} (${s.x},${s.y})`);
      if (b.door.side === 'front') assert.ok(!hit(boxAt(BODY, s.x, s.y), b.door.rect));
      assert.ok(Math.abs(s.x - b.door.x) <= 40 && ['left', 'right'].includes(s.facing));
      const one = { ...L, labels: [], objects: [b], lots: [{ group: 'x', sleep: [s] }], walkAreas: {} };
      assert.deepEqual(doors(one, measure).filter((v) => !/not on the path/.test(v.msg)), [], `${b.id}`);
    }
  }
});

test('a walk region keeps a standing villager whole on the island, and off the fields', () => {
  for (const [w, h] of [[360, 176], [360, 251], [640, 360], [1024, 640]]) {
    const L = village(groups, counts, w, h), sil = L.ground.island;
    for (const g of groups) for (const r of L.walkAreas[g.id].rects) {
      for (const [x, y] of [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]]) assert.ok(inside(sil, boxAt(BODY, x, y)), `${w}x${h} ${g.id}: a villager at (${x},${y}) hangs off the island`);
      for (const d of L.ground.decals) assert.ok(!hit(r, { x: d.x, y: d.y, w: 16, h: 12 }), `${w}x${h} ${g.id}: region on a field`);
    }
  }
});

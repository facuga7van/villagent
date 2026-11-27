import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widths, minWidth, pickStamp, depths, core, restamp, span, BACK, FRONT } from '../../src/shared/village/lots.js';
import { expand, validate } from '../../src/shared/village/stamps.js';
import { BUILDINGS, PALETTE } from '../../src/shared/palette.js';
import { measure } from './measure.js';
import { catalog, FACU, village, checkAll } from './village.js';

const { groups, counts } = FACU;
const ones = (n) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, building: BUILDINGS[i % 8] }));
const pickAll = (gs, cs, w, seed = 7) => widths(gs, cs, w).map((l, i) => ({ ...l, stamp: pickStamp(gs[i], l, seed, catalog) }));
const mainOf = (stamp) => stamp.buildings.findIndex((b) => b.main);

// the lots cover the island, not the window: 22 columns from x 4 at 360, 39 from x 8 at 640
test("widths: Facu's 4 groups at 360 are 128/72/80/72, at 640 the same order and every lot wider", () => {
  const a = widths(groups, counts, 360), b = widths(groups, counts, 640);
  assert.deepEqual([span(360), span(640)], [{ x0: 4, cols: 22 }, { x0: 8, cols: 39 }]);
  [128, 72, 80, 72].forEach((w, i) => assert.ok(Math.abs(a[i].w - w) <= 1, `lot ${i}: ${a[i].w}`));
  assert.deepEqual(a.map((l) => l.group), ['g1', 'g2', 'g3', 'g4']);
  assert.deepEqual(b.map((l) => l.group), ['g1', 'g2', 'g3', 'g4']);
  for (const [i, l] of b.entries()) assert.ok(l.w >= a[i].w, `lot ${i}`);
  for (const L of [a, b]) {
    assert.equal(L.reduce((s, l) => s + l.w, 0), L === a ? 352 : 624);
    assert.equal(L[0].x, L === a ? 4 : 8);
    L.forEach((l, i) => { assert.equal(l.tier, 'full'); if (i) assert.equal(l.x, L[i - 1].x + L[i - 1].w); });
  }
});

test('widths: 8 groups at 360 are all compact, 44 px, and every one gets a stamp', () => {
  const L = widths(ones(8), {}, 360);
  for (const l of L) { assert.equal(l.tier, 'compact'); assert.equal(l.w, 44); }
  assert.equal(L.reduce((s, l) => s + l.w, 0), 352);
  for (let seed = 1; seed <= 20; seed++) ones(8).forEach((g, i) => assert.ok(pickStamp(g, L[i], seed, catalog), `${g.building} seed ${seed}`));
});

test('pickStamp: a full lot never gets a 44 px stamp while a bigger one fits', () => {
  for (let seed = 1; seed <= 40; seed++) for (const g of ones(8)) for (const w of [72, 100, 360]) assert.ok(pickStamp(g, { w }, seed, catalog).w > 44, `${g.building} ${w} seed ${seed}`);
});

test("check() is clean for 8 groups at 360 and for Facu's 4 groups at 360 (whatsnap's villagers inside the island)", () => {
  const eight = ones(8), c8 = Object.fromEntries(eight.map((g, i) => [g.id, 1]));
  for (const h of [176, 251, 326]) for (let seed = 1; seed <= 5; seed++) {
    for (const [gs, cs] of [[eight, c8], [groups, counts]]) {
      const L = village(gs.map((g, i) => ({ color: PALETTE[i], ...g })), cs, 360, h, seed);
      assert.equal(L.placed.length, gs.length, `${gs.length} groups 360x${h} seed ${seed}: a lot without a stamp`);
      assert.deepEqual(checkAll(L).map((v) => v.msg), [], `${gs.length} groups 360x${h} seed ${seed}`);
    }
  }
});

test("minWidth: Facu's 4 groups fit in 360, 8 groups of 1 need exactly 360; the lots always fit the island at minWidth", () => {
  assert.ok(minWidth(groups, counts) <= 360, `${minWidth(groups, counts)}`);
  assert.equal(minWidth(ones(8), Object.fromEntries(ones(8).map((g) => [g.id, 1]))), 360);
  for (let n = 1; n <= 8; n++) for (let c = 0; c <= 9; c++) {
    const gs = ones(n), cs = Object.fromEntries(gs.map((g, i) => [g.id, (c + i) % 10])), w = minWidth(gs, cs);
    assert.ok(widths(gs, cs, w).every((l) => l.w >= 44), `${n} groups, counts from ${c}: ${w}`);
  }
});

test('pickStamp: of its type; the same at 360, 640 and 1024 and with a 5th group', () => {
  const at = (gs, cs, w) => pickAll(gs, cs, w).map((l) => l.stamp?.id);
  const b = at(groups, counts, 640);
  pickAll(groups, counts, 360).forEach((l, i) => { assert.equal(l.stamp.type, groups[i].building); assert.ok(l.stamp.w <= l.w); });
  assert.deepEqual(at(groups, counts, 360), b);
  assert.deepEqual(at(groups, counts, 1024), b);
  const five = [...groups, { id: 'g5', building: 'posada' }];
  assert.deepEqual(at(five, { ...counts, g5: 1 }, 640).slice(0, 4), b);
});

// the approved mockup (docs/research/village-mock/aldea-village-mockup-1080.png) is the default village
test("Facu's 4 groups at 360x251 are the approved mockup's four neighborhoods, and check() is clean", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const L = village(groups, counts, 360, 251, seed);
    assert.deepEqual(L.placed.map((p) => p.e.id ?? pickAll(groups, counts, 360, seed).find((l) => l.group === p.group).stamp.id),
      ['granja.casona', 'deposito.galpon-adelante', 'forja.taller-y-casita', 'correo.casita-y-huerta'], `seed ${seed}`);
    assert.deepEqual(checkAll(L).map((v) => v.msg), [], `seed ${seed}`);
  }
});

test('pickStamp: a lead stamp comes first when it fits; adding a stamp to the catalog never reorders the others', () => {
  for (const g of ones(8)) for (let seed = 1; seed <= 20; seed++) {
    const lead = catalog.find((s) => s.type === g.building && s.lead), got = pickStamp(g, { w: 1024 }, seed, catalog);
    if (lead) assert.equal(got, lead);
    const extra = { ...catalog.find((s) => s.type === g.building && !s.lead && s.w > 44), id: 'zz.extra' };
    const order = (cat) => { const out = [], left = [...cat]; for (let p; (p = pickStamp(g, { w: 1024 }, seed, left)); ) { out.push(p.id); left.splice(left.indexOf(p), 1); } return out; };
    assert.deepEqual(order([...catalog, extra]).filter((id) => id !== 'zz.extra'), order(catalog));
  }
});

test('pickStamp: changes only when the lot gets narrower than the stamp, and comes back when it widens', () => {
  for (const g of groups) {
    const wide = pickStamp(g, { w: 1024 }, 7, catalog);
    assert.equal(pickStamp(g, { w: wide.w }, 7, catalog), wide);
    const narrow = pickStamp(g, { w: wide.w - 1 }, 7, catalog);
    assert.notEqual(narrow, wide);
    assert.ok(!narrow || narrow.w < wide.w);
    assert.equal(pickStamp(g, { w: 640 }, 7, catalog), wide);
  }
  assert.equal(pickStamp(groups[0], { w: 20 }, 7, catalog), null);   // nothing fits: no stamp, never a forced one
});

test('depths: two neighbor lots never share a main-building depth (deep); every depth from the set', () => {
  for (let seed = 1; seed <= 60; seed++) for (const [gs, cs] of [[groups, counts], [ones(6), {}]]) {
    const L = pickAll(gs, cs, 640, seed).filter((l) => l.stamp), D = depths(L, seed, 'deep', measure);
    L.forEach((l, i) => {
      l.stamp.buildings.forEach((b, k) => assert.ok((b.y < 0 ? BACK : FRONT).includes(D[i][k]) || D[i][k] === b.y, `${l.stamp.id} ${k}: ${D[i][k]}`));
      if (i) assert.notEqual(D[i][mainOf(l.stamp)], D[i - 1][mainOf(L[i - 1].stamp)], `seed ${seed}: lots ${i - 1}/${i}`);
    });
  }
});

test('depths: shallow puts the main building at 14 and the rest at 18, behind the street', () => {
  const L = pickAll(groups, counts, 360), D = depths(L, 7, 'shallow', measure);
  L.forEach((l, i) => l.stamp.buildings.forEach((b, k) => assert.equal(D[i][k], b.main ? -14 : -18)));
});

test('depths: a depth that needs more room than the island has is not offered', () => {
  const L = pickAll(groups, counts, 640), room = { back: 76, front: 88 };
  for (let seed = 1; seed <= 30; seed++) depths(L, seed, 'deep', measure, room).forEach((ys, i) => {
    const s = L[i].stamp, t = restamp(s, Object.fromEntries(Object.entries(ys).filter(([k, y]) => y !== s.buildings[k].y)));
    assert.ok(t.back <= Math.max(room.back, s.back) && t.front <= Math.max(room.front, s.front), `${s.id} seed ${seed}: ${JSON.stringify(ys)}`);
  });
});

test('restamp: every catalog stamp stays legal at every depth depths() can give it', () => {
  for (const s of catalog.filter((x) => x.role !== 'neighbor')) for (let seed = 1; seed <= 20; seed++) {
    const [ys] = depths([{ group: `g${seed}`, stamp: s }], seed, 'deep', measure);
    assert.deepEqual(validate(restamp(s, ys), measure), [], `${s.id} at ${JSON.stringify(ys)}`);
  }
});

test('restamp: a moved building takes its door path, its chimney and its sleeper along', () => {
  const s = catalog.find((x) => x.id === 'granja.casona'), t = restamp(s, { 1: -26 });
  assert.equal(t.buildings[1].y, -26);
  assert.deepEqual(t.paths[1], { ...s.paths[1], y: -26, h: 26 });
  const chimney = (x) => expand(x, measure, PALETTE[0], 'deep').objects.find((o) => o.name.startsWith('part.chimney'));
  assert.equal(chimney(t).y, chimney(s).y - 14);   // derived from its building (Task 60)
  assert.equal(t.sleep[0].y, s.sleep[0].y - 14);
  assert.equal(t.buildings[0], s.buildings[0]);
  const d = catalog.find((x) => x.id === 'deposito.galpon-adelante'), u = restamp(d, { 0: 92 });
  assert.equal(u.paths[2].y, d.paths[2].y + 16);   // the L's foot beside the door
  assert.equal(u.paths[1].h, d.paths[1].h + 16);   // its vertical run, longer
  assert.equal(u.paths[0], d.paths[0]);            // the way out is not the door's
});

test('core: the same fraction of the free room at every width, 0.3-0.7', () => {
  const s = catalog.find((x) => x.id === 'granja.casona');
  const f = (w) => (core({ group: 'g1', x: 10, w }, s, 7) - 10) / (w - s.w);
  assert.ok(f(640) >= 0.29 && f(640) <= 0.71);
  assert.ok(Math.abs(f(640) - f(1024)) < 0.01 && Math.abs(f(300) - f(1024)) < 0.02);
  assert.equal(core({ group: 'g1', x: 10, w: s.w }, s, 7), 10);
});

test('a group has the same stamp and the same main building in shallow and deep', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const L = pickAll(groups, counts, 360, seed), D = depths(L, seed, 'deep', measure);
    L.forEach((l, i) => {
      const main = (e) => e.objects.find((o) => o.main).id;
      assert.equal(main(expand(restamp(l.stamp, D[i]), measure, PALETTE[i], 'deep')), main(expand(l.stamp, measure, PALETTE[i], 'shallow')), l.stamp.id);
    });
  }
});

// The scene's town and its sleepers' z's, without the DOM (src/renderer/scene/town-view.js, zees.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { townView, villagerList } from '../src/renderer/scene/town-view.js';
import { zees } from '../src/renderer/scene/zees.js';
import { FACU, BOX, sceneMeasure as measure, terminalsOf } from './village/village.js';
import { boxAt, BODY } from '../src/shared/village/geom.js';

const model = () => ({ groups: FACU.groups.map((g, i) => ({ ...g, site: i })), list: terminalsOf(FACU.groups, FACU.counts), terminals: [], active: null });

test('a fresh view lays the town out with no earlier state: every group colored, every villager a spot', () => {
  const v = townView(measure), m = model(), f = v.fit(m, BOX), { L, colorOf } = v.layout(m, f, f.w, f.h, false);   // layout first, nothing prepared
  assert.equal(L.lots.length, 4);
  assert.deepEqual([...colorOf.keys()], m.groups.map((g) => g.id));
  for (const g of m.groups) assert.equal(L.walkAreas[g.id].spots.length, FACU.counts[g.id]);
});

test('the town is generated again only when its groups or terminals change', () => {
  const v = townView(measure), m = model(), a = v.town(m);
  assert.equal(v.town({ ...m, ui: { motion: false } }), a);
  assert.notEqual(v.town({ ...m, list: m.list.slice(1) }), a);
  // no groups: the terminals wait on the plaza (groups design 1.A); nothing at all: the plaza and its well still stand (2.F)
  const loose = v.layout({ ...m, groups: [] }, { S: 2, w: 400, h: 400 }, 400, 400, false).L;
  assert.deepEqual(loose.lots.map((l) => [l.group, l.homes.length]), [['~plaza', m.list.length]]);
  const none = townView(measure).layout({ ...m, groups: [], list: [] }, { S: 2, w: 200, h: 200 }, 200, 200, false).L;
  assert.deepEqual([none.lots.length, none.objects.some((o) => o.id === 'plaza.well')], [0, true]);
});

test('full and panned (a free rect too short for the town): the layout spans the view, the town centered across an axis it fits, nothing around it', () => {
  const v = townView(measure), m = model(), t = v.town(m), need = t.cut().need;
  const f = { S: 2, w: need.w + 120, h: need.h - 100, crop: true, pan: true, need };   // wider than the cut island, shorter
  const { L } = v.layout(m, f, f.w, f.h, true);
  assert.ok(L.width >= f.w && L.height >= f.h, `${L.width}x${L.height} under a ${f.w}x${f.h} view`);
  // the view's top-left corner is past the town's side (it is centered in a wider view): no ground tile covers it
  const at = (x, y) => L.ground.filter((g) => { const z = measure.size(g.name); return x >= g.x && y >= g.y && x < g.x + (g.w ?? z.w) && y < g.y + (g.h ?? z.h); });
  assert.ok(L.bounds.x > 0 && at(0, 0).length === 0 && !L.ground.some((g) => /sea/.test(g.name)), JSON.stringify(at(0, 0)));
  assert.ok(Math.abs(L.bounds.x - (f.w - L.bounds.x - L.bounds.w)) <= 1, JSON.stringify(L.bounds));   // centered across
  const o = v.layout(m, f, f.w, f.h, false).L;   // the overlay's pan is as it was: the layout is the cut island
  assert.equal(o.width, need.w);
});

test("a sleeper's z's rise over its own head, inside its body's width, never 20 px past it", () => {
  for (const flip of [false, true]) for (let f = 0; f < 12; f++) for (const still of [false, true]) {
    const body = boxAt(BODY, 100, 200), Z = zees(100, 200, flip, f, still);
    assert.ok(Z.length >= 1 && Z.length <= 3);
    for (const z of Z) assert.ok(z.x >= body.x - 2 && z.x + 6 <= body.x + body.w + 2 && z.y < 200 - 21 && z.y >= 200 - 21 - 20, `${flip} ${f}: ${JSON.stringify(z)}`);
  }
});

test('villagerList: a loose terminal (no group, or one that no longer exists) belongs to the plaza lot; the rest untouched', () => {
  const m = { groups: [{ id: 'g1' }], list: [{ id: 'a', group: 'g1' }, { id: 'b', group: null }, { id: 'c', group: 'gone' }] };
  assert.deepEqual(villagerList(m).map((t) => t.group), ['g1', '~plaza', '~plaza']);
  const all = { groups: [{ id: 'g1' }], list: [{ id: 'a', group: 'g1' }] };
  assert.equal(villagerList(all), all.list); // nothing loose: the same list (no copy every frame)
});

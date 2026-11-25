// The village layout interface (src/shared/village.js): what any implementation must keep true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, minHeight } from '../src/shared/village.js';

const SIZES = { house: { w: 32, h: 59, foot: 59 }, 'deco.pine': { w: 14, h: 35, foot: 33 } };
const measure = { size: (n) => SIZES[n] ?? { w: 16, h: 16, foot: 15 }, text: (s) => s.length * 6 }; // m5x7 is ~6 px a letter
const facu = [['g1', 'Personal'], ['g2', 'Westock'], ['g3', 'dardo'], ['g4', 'whatsnap']].map(([id, name], order) => ({ id, name, order, color: '#E69F00' }));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

for (const [w, h, gs, counts] of [
  [360, 182, facu, { g1: 5, g2: 1, g3: 2, g4: 1 }],
  [360, 120, facu, {}],
  [960, 162, facu, { g1: 5 }],
  [360, 59, facu, { g1: 5, g2: 1, g3: 2, g4: 1 }], // shorter than minHeight: roofs run off the top, the rest still fits
  [360, 182, Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: `Grupo con nombre largo ${i}`, order: i, color: '#56B4E9' })), {}],
]) {
  test(`layout ${w}x${h}, ${gs.length} groups`, () => {
    const L = layout(gs, counts, w, h, 7, measure);
    assert.equal(L.lots.length, gs.length);
    assert.equal(L.labels.length, gs.length);
    assert.ok(L.width >= w);
    L.lots.forEach((l, i) => {
      assert.equal(l.group, gs[i].id);
      const p = L.labels[i];
      assert.ok(p.x >= 0 && p.x + p.w <= L.width, `label ${p.name} inside the village`);
      assert.ok(p.w === measure.text(p.name) + 16 && p.name.length > 0);
      for (const o of L.labels.slice(i + 1)) assert.ok(!overlap(p, o), `labels ${p.name} / ${o.name} overlap`);
      const a = L.walkAreas[l.group];
      assert.ok(a && a.w > 0 && a.h > 0, 'a walk area with room');
      assert.ok(a.x >= l.x && a.x + a.w <= l.x + l.w && a.y >= 0 && a.y + a.h <= h, 'walk area inside its lot and the scene');
      assert.ok(a.y >= p.y + p.h, 'the walk area starts under the names');
      for (const s of l.sleep) {
        assert.ok(s.x < p.x || s.x > p.x + p.w, 'a sleeper never stands on the name');
        assert.ok(s.y >= 0 && s.y <= h && s.x >= l.x && s.x <= l.x + l.w, 'a sleep spot inside the scene');
      }
    });
    for (const o of L.objects) assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && o.name, 'objects by foot point');
    assert.equal(L.objects.filter((o) => o.name === 'house').length, gs.length);
    assert.ok(L.ground.every((g) => g.name.startsWith('ground.')));
    assert.deepEqual(layout(gs, counts, w, h, 7, measure), L, 'same seed, same village');
  });
}

test('minHeight fits a whole house, the road and a walk area', () => {
  const H = minHeight(measure), L = layout(facu, {}, 360, H, 7, measure);
  assert.ok(L.lots.every((l) => l.house.y >= 0), 'whole houses at minHeight');
  assert.ok(Object.values(L.walkAreas).every((a) => a.h >= 28));
});

test('a name that fits is never cut (Facu\'s 4 groups at 360 px)', () => {
  const L = layout(facu, { g1: 5, g2: 1, g3: 2, g4: 1 }, 360, 182, 7, measure);
  assert.deepEqual(L.labels.map((l) => l.name), ['Personal', 'Westock', 'dardo', 'whatsnap']);
});

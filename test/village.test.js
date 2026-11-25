// The village layout interface (src/shared/village.js): what any implementation must keep true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layout } from '../src/shared/village.js';

const measure = { house: { w: 32, h: 59 }, text: (s) => s.length * 6 }; // m5x7 is ~6 px a letter
const facu = [['g1', 'Personal'], ['g2', 'Westock'], ['g3', 'dardo'], ['g4', 'whatsnap']].map(([id, name], order) => ({ id, name, order }));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

for (const [w, h, gs, counts] of [
  [360, 182, facu, { g1: 5, g2: 1, g3: 2, g4: 1 }],
  [360, 120, facu, {}],
  [360, 182, Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: `Grupo con nombre largo ${i}`, order: i })), {}],
]) {
  test(`layout ${w}x${h}, ${gs.length} groups`, () => {
    const L = layout(gs, counts, w, h, 7, measure);
    assert.equal(L.lots.length, gs.length);
    assert.ok(L.width >= w);
    L.lots.forEach((l, i) => {
      assert.equal(l.group, gs[i].id);
      const p = l.plate;
      assert.ok(p.x >= 0 && p.x + p.w <= L.width, `plate ${p.name} inside the village`);
      assert.ok(p.w === measure.text(p.name) + 16 && p.name.length > 0);
      for (const o of L.lots.slice(i + 1)) assert.ok(!overlap(p, o.plate), `plates ${p.name} / ${o.plate.name} overlap`);
      for (const s of l.sleep) assert.ok(s.x < p.x || s.x > p.x + p.w, 'a sleeper never stands on the name');
      const a = L.walkAreas[l.group];
      assert.ok(a && a.x >= l.x && a.x + a.w <= l.x + l.w && a.y + a.h <= h, 'walk area inside its lot and the scene');
      assert.ok(a.y >= p.y + p.h, 'the walk area starts under the names');
    });
    assert.equal(layout(gs, counts, w, h, 7, measure).decor.length, L.decor.length, 'same seed, same village');
  });
}

test('a name that fits is never cut (Facu\'s 4 groups at 360 px)', () => {
  const L = layout(facu, { g1: 5, g2: 1, g3: 2, g4: 1 }, 360, 182, 7, measure);
  assert.deepEqual(L.lots.map((l) => l.plate.name), ['Personal', 'Westock', 'dardo', 'whatsnap']);
});

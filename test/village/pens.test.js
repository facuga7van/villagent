import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pen, stock, hop, room, fit, NEED } from '../../src/shared/village/pens.js';
import { fences, animals, footprints } from '../../src/shared/village/invariants.js';
import { hit, rngFor } from '../../src/shared/village/geom.js';
import { measure } from './measure.js';

const each = (f) => { for (let cols = 3; cols <= 5; cols++) for (let rows = 2; rows <= 4; rows++) for (const side of ['top', 'bottom']) for (let col = 0; col < cols; col++) f({ cols, rows, gate: { side, col } }); };
const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const at = (o) => ({ id: 'p', x: 40, y: 60, kind: 'pen', ...o });

test('pen: a closed fence with exactly one gate, the cell in front of it outside the pen', () => {
  each((o) => {
    const p = pen(at(o), measure), F = p.objects;
    assert.deepEqual(p.rect, { x: 40, y: 60, w: 16 * o.cols, h: 16 * o.rows });
    assert.equal(F.filter((f) => f.name === 'fence.gate').length, 1);
    assert.equal(F.length, 2 * o.cols + 2 * (o.rows - 2));   // every border cell, nothing loose
    assert.ok(F.every((f) => f.kind === 'fence' && f.grp === 'p' && f.footprint));
    assert.ok(!hit(p.front, p.rect) && hit(p.gate, p.rect));
    assert.deepEqual(p.inner, { x: 58, y: 80, w: 16 * o.cols - 36, h: 16 * o.rows - 30 });
  });
  assert.throws(() => pen(at({ cols: 2, rows: 3, gate: { side: 'top', col: 1 } }), measure), /3 columns/);
});

test('fences() and animals() pass for every pen 3-5 x 2-4, both gate sides, stocked', () => {
  each((o) => {
    const p = pen(at(o), measure), A = stock(p, undefined, 7, measure);
    const L = { objects: [...p.objects, ...A], pens: [p], paths: [{ id: 'to', ...p.front }] };
    assert.deepEqual([...fences(L), ...animals(L)], [], JSON.stringify(o));
    assert.deepEqual(footprints({ ...L, paths: [] }).filter((v) => /animal/.test(v.msg)), [], JSON.stringify(o));
  });
});

test('stock: 1 animal per 600 px² of inner, 1-4, unless the stamp lists them; seeded, never overlapping', () => {
  const big = pen(at({ cols: 5, rows: 4, gate: { side: 'top', col: 2 } }), measure);   // inner 44 x 34 = 1496 px²
  assert.equal(stock(big, undefined, 7, measure).length, 2);
  assert.equal(stock(pen(at({ cols: 3, rows: 2, gate: { side: 'top', col: 1 } }), measure), undefined, 7, measure).length, 1);
  const listed = stock(big, ['cow', 'pig', 'chicken'], 7, measure);
  assert.deepEqual(listed.map((a) => a.name), ['animal.cow', 'animal.pig', 'animal.chicken']);
  assert.deepEqual(stock(big, ['cow', 'pig', 'chicken'], 7, measure), listed);
  assert.notDeepEqual(stock(big, ['cow', 'pig', 'chicken'], 8, measure), listed);
  for (const a of listed) { assert.equal(a.pen, 'p'); assert.equal(a.kind, 'animal'); assert.ok(inRect(big.inner, a)); }
  listed.forEach((a, i) => listed.slice(i + 1).forEach((b) => assert.ok(!hit(a.footprint, b.footprint))));
});

test('hop: 1000 hops stay inside the inner rect, 4-10 px each, never onto a rail or another animal', () => {
  each((o) => {
    const p = pen(at(o), measure), A = stock(p, ['sheep', 'chicken'], 3, measure), rng = rngFor(1, 'hop', JSON.stringify(o));
    const rails = p.objects.map((f) => f.footprint);
    let moved = 0;
    for (let k = 0; k < 1000; k++) {
      const i = k % A.length, a = A[i], b = hop(p, a, rng, A.filter((x) => x !== a).map((x) => x.footprint));
      assert.ok(inRect(p.inner, b), `${JSON.stringify(o)} hop ${k}`);
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      assert.ok(d === 0 || (d >= 4 && d <= 10), `distance ${d}`);
      assert.ok(!rails.some((r) => hit(r, b.footprint)) && !A.some((x) => x !== a && hit(x.footprint, b.footprint)));
      if (b !== a) moved++;
      A[i] = b;
    }
    if (p.inner.w >= 28 && p.inner.h >= 18) assert.ok(moved > 300, `${JSON.stringify(o)}: ${moved} of 1000 hops moved`);
  });
});

// Task 60b (lint F7): 300 px² per cow, pig or sheep, 120 per chicken or duck, in the room between the rails
test('room and fit: a 3x3 pen holds a cow and a chicken; a 3x2 one turns its big animals into chickens', () => {
  const R = (cols, rows) => room({ x: 0, y: 0, w: 16 * cols, h: 16 * rows });
  assert.deepEqual([R(3, 3), R(3, 2), R(4, 3)], [676, 260, 1092]);
  assert.deepEqual(fit(['cow', 'chicken'], R(3, 3)), ['cow', 'chicken']);
  assert.deepEqual(fit(['cow', 'chicken'], R(3, 2)), ['chicken', 'chicken']);
  assert.deepEqual(fit(['sheep', 'sheep', 'sheep'], R(3, 3)), ['sheep', 'sheep']);   // the third finds no room at all: 600 + 120 > 676
  assert.deepEqual(fit(['duck'], 100), []);
});

test('stock never puts more animals in a pen than its room holds', () => {
  for (const rows of [2, 3]) for (const cols of [3, 4]) for (let seed = 1; seed <= 40; seed++) {
    const pn = pen({ id: 'p', x: 0, y: 0, cols, rows, gate: { side: 'top', col: 1 } }, measure);
    const need = stock(pn, undefined, seed, measure).reduce((s, a) => s + NEED[a.name.split('.')[1]], 0);
    assert.ok(need <= room(pn.rect), `${cols}x${rows} seed ${seed}: ${need} > ${room(pn.rect)}`);
  }
});

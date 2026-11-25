// Villager behaviour (src/shared/villagers.js): time is injected, so every case is deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/shared/villagers.js';
import { layout } from '../src/shared/village.js';

const measure = { size: (n) => (n === 'house' ? { w: 32, h: 59, foot: 59 } : { w: 16, h: 16, foot: 15 }), text: (s) => s.length * 6 };
const env = { frozen: false, hairs: 6, skins: 3, tool: () => ({ dx: 10 }) };
const groups = [{ id: 'g1', name: 'Personal', order: 0, color: '#E69F00' }, { id: 'g2', name: 'Westock', order: 1, color: '#56B4E9' }];

function setup(list) {
  const counts = {};
  for (const t of list) counts[t.group] = (counts[t.group] ?? 0) + 1;
  const L = layout(groups, counts, 360, 182, 7, measure), w = B.world();
  w.zones = B.zonesFrom(L);
  for (const l of L.lots) w.lots.set(l.group, l);
  w.labels = L.labels;
  return w;
}
const list = [{ id: 'ta', group: 'g1' }, { id: 'tb', group: 'g1' }, { id: 'tc', group: 'g2' }];
const st = (o) => Object.fromEntries(Object.entries(o).map(([id, state]) => [id, { state }]));

test('a look comes from the id alone', () => {
  assert.deepEqual(B.look('ta', 6, 3), B.look('ta', 6, 3));
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  const before = w.V.get('tb').look;
  B.sync(w, list.slice(1), st({ tb: 'idle', tc: 'idle' }), 1, env); // ta leaves: tb keeps its look
  assert.deepEqual(w.V.get('tb').look, before);
  assert.deepEqual(before, B.look('tb', 6, 3));
});

test('after a quiet spell nobody teleports: movement integrates at most 100 ms', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  B.sync(w, list, st({ ta: 'dormido', tb: 'idle', tc: 'idle' }), 1, env); // /exit: walks home
  const v = w.V.get('ta'), x0 = v.x, y0 = v.y;
  assert.equal(v.home, 'going');
  B.update(w, 7, 7, 8, env); // the loop slept 7 s
  const moved = Math.hypot(v.x - x0, v.y - y0);
  assert.ok(moved <= B.SPEED * 1.3 * 0.1 + 1e-9, `moved ${moved} px in one frame`);
});

test('waits still count every second the loop slept through', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  const v = w.V.get('tc');
  v.walking = false; v.wait = 5;
  B.update(w, 0, 6, 6, env); // dtMove 0 (just woken), dtWait 6
  assert.ok(v.wait === 0 || v.walking, 'the wait ended');
});

test('exit: walks to the door, stays inside 1.2 s, then sleeps on a lot spot', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  B.sync(w, list, st({ ta: 'dormido', tb: 'idle', tc: 'idle' }), 0, env);
  const v = w.V.get('ta');
  let t = 0;
  while (v.home === 'going' && t < 30) { t += 0.05; B.update(w, 0.05, 0.05, t, env); }
  assert.equal(v.home, 'inside');
  B.update(w, 0.05, 0.05, t + 1.3, env);
  assert.equal(v.home, null);
  const lot = w.lots.get('g1');
  assert.deepEqual({ x: v.sx, y: v.sy }, { x: lot.sleep[0].x, y: lot.sleep[0].y });
});

test('a villager with a bubble steps where the bubble never covers a name', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  const v = w.V.get('tc'), a = w.zones.get('g2').walks[0];
  Object.assign(v, { x: a.x + a.w / 2, y: a.y + 10, tx: a.x + a.w / 2, ty: a.y + 10, walking: false }); // right under the road
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'attn' }), 1, env);
  assert.ok(v.settle, 'it moves');
  assert.ok(!B.coversName(w, v.tx, v.ty), 'to a spot whose bubble clears every label');
});

test('frozen (reduced motion): idle villagers never move', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, { ...env, frozen: true });
  const v = w.V.get('ta'), x0 = v.x, y0 = v.y;
  for (let t = 0.1; t < 20; t += 0.1) B.update(w, 0.1, 0.1, t, { ...env, frozen: true });
  assert.deepEqual([v.x, v.y], [x0, y0]);
});

test('a layout change mid-settle keeps the villager going to a free spot', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  const v = w.V.get('tc'), a = w.zones.get('g2').walks[0];
  Object.assign(v, { x: a.x + a.w / 2, y: a.y + 10, tx: a.x + a.w / 2, ty: a.y + 10, walking: false });
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'error' }), 1, env);
  assert.ok(v.settle);
  B.clampAll(w, env); // a resize
  assert.ok(v.settle && !B.coversName(w, v.tx, v.ty), 'still on its way, still to a spot that clears the names');
});

test('a group with several walk rects: each villager keeps to one', () => {
  const w = setup(list), [a] = w.zones.get('g1').walks;
  const b = { x: a.x, y: a.y + a.h + 40, w: a.w, h: 30 };
  w.zones.get('g1').walks = [a, b];
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  for (let t = 0.1; t < 60; t += 0.1) B.update(w, 0.1, 0.1, t, env);
  for (const id of ['ta', 'tb']) {
    const v = w.V.get(id), r = [a, b][B.hash(id) % 2];
    assert.ok(v.x >= r.x && v.x <= r.x + r.w && v.y >= r.y && v.y <= r.y + r.h, `${id} inside its rect`);
  }
});

test('a bubble never lands on another villager standing still, nor on its number', () => {
  const w = setup(list);
  B.sync(w, list, st({ ta: 'idle', tb: 'idle', tc: 'idle' }), 0, env);
  const a = w.zones.get('g1').walks[0], ta = w.V.get('ta'), tb = w.V.get('tb');
  const at = (v, x, y) => Object.assign(v, { x, y, tx: x, ty: y, walking: false });
  at(ta, a.x + 40, a.y + 30);
  B.sync(w, list, st({ ta: 'working', tb: 'idle', tc: 'idle' }), 1, env);
  at(ta, a.x + 40, a.y + 30); ta.settle = false; // pinned: the one that stays put
  at(tb, a.x + 40, a.y + 30 + 40); // its bubble (y-47..y-18) would sit on ta's number plate (y+2..y+13)
  const hit = (b, c) => b.x0 < c.x1 && b.x1 > c.x0 && b.y0 < c.y1 && b.y1 > c.y0;
  assert.ok(hit(B.bubbleBox(tb.x, tb.y), B.bodyBox(ta.x, ta.y)), 'the setup really overlaps');
  B.sync(w, list, st({ ta: 'working', tb: 'attn', tc: 'idle' }), 2, env);
  assert.ok(tb.settle, 'it moves');
  assert.ok(!hit(B.bubbleBox(tb.tx, tb.ty), B.bodyBox(ta.x, ta.y)), 'to where its bubble clears ta and its number');
});

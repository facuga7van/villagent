// Villager behaviour (src/shared/villagers.js): time is injected, so every case is deterministic. The world comes from
// the real layout (the generator behind village.js, Task 48).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as B from '../src/shared/villagers.js';
import { layout } from '../src/shared/village.js';
import { segmentInside, contains } from '../src/shared/village/regions.js';
import { inside as onIsland } from '../src/shared/village/island.js';
import { hit, boxAt, BUBBLE, BODY } from '../src/shared/village/geom.js';
import { measure as m } from './village/measure.js';
import { FACU } from './village/village.js';

const measure = { ...m, catalog: JSON.parse(fs.readFileSync(new URL('../assets/stamps.json', import.meta.url), 'utf8')) };
const env = { frozen: false, hairs: 6, skins: 3, tool: () => ({ dx: 10 }) };
const { groups } = FACU;
// Facu's 9 terminals (sceneSeed: Personal 5, Westock 1, dardo 2, whatsnap 1)
const list = [['t1', 'g1'], ['t2', 'g1'], ['t3', 'g1'], ['t4', 'g1'], ['t5', 'g1'], ['t6', 'g2'], ['t7', 'g3'], ['t8', 'g3'], ['t9', 'g4']].map(([id, group]) => ({ id, group }));
const counts = { g1: 5, g2: 1, g3: 2, g4: 1 };
const st = (o, rest = 'idle') => Object.fromEntries(list.map((x) => [x.id, { state: o[x.id] ?? rest }]));

function setup(w = 360, h = 251) {
  const L = layout(groups, counts, w, h, 7, measure), W = B.world();
  B.useLayout(W, L);
  return { W, L };
}
const run = (W, from, to, dt = 0.05) => { for (let t = from; t < to; t += dt) B.update(W, dt, dt, t, env); };

test('a look comes from the id alone', () => {
  assert.deepEqual(B.look('t1', 6, 3), B.look('t1', 6, 3));
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  const before = W.V.get('t2').look;
  B.sync(W, list.slice(1), st({}), 1, env);
  assert.deepEqual(W.V.get('t2').look, before);
});

test('a new villager starts inside its region', () => {
  const { W, L } = setup();
  B.sync(W, list, st({}), 0, env);
  for (const v of W.V.values()) assert.ok(contains(L.walkAreas[v.gid].rects, v), v.id);
});

test("a wandering villager's 2000 legs all stay inside its region", () => {
  const { W, L } = setup();
  B.sync(W, list, st({}), 0, env);
  const legs = new Map([...W.V.keys()].map((id) => [id, 0]));
  let t = 0;
  while ([...legs.values()].some((n) => n < 2000 / 9) && t < 4000) {
    const before = new Map([...W.V.values()].map((v) => [v.id, { walking: v.walking, x: v.x, y: v.y }]));
    B.update(W, 0.2, 0.2, (t += 0.2), env);
    for (const v of W.V.values()) {
      const b = before.get(v.id);
      if (!b.walking && v.walking) { // a new leg: its whole segment inside
        legs.set(v.id, legs.get(v.id) + 1);
        assert.ok(segmentInside(L.walkAreas[v.gid].rects, { x: b.x, y: b.y }, { x: v.tx, y: v.ty }), `${v.id} leg leaves its region`);
      }
    }
  }
  assert.ok([...legs.values()].reduce((a, b) => a + b) >= 2000, `${[...legs.values()]}`);
});

test('a stopped villager walks to its own spot (its order in the group); two never share one', () => {
  const { W, L } = setup();
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t1: 'working', t2: 'attn', t3: 'listo', t5: 'error', t7: 'working', t8: 'attn' }), 1, env);
  run(W, 1, 30);
  const mine = { t1: ['g1', 0], t2: ['g1', 1], t3: ['g1', 2], t5: ['g1', 4], t7: ['g3', 0], t8: ['g3', 1] };
  for (const [id, [g, k]] of Object.entries(mine)) {
    const v = W.V.get(id), s = L.walkAreas[g].spots[k];
    assert.deepEqual([v.x, v.y], [s.x, s.y], `${id} on spot ${k} of ${g}`);
  }
  const at = [...W.V.values()].filter((v) => v.st !== 'idle').map((v) => `${v.x},${v.y}`);
  assert.equal(new Set(at).size, at.length);
});

test("no spot left for a villager (a shallow island): it settles where its bubble clears every name and villager", () => {
  const { W, L } = setup(360, 176);
  B.sync(W, list, st({}), 0, env);
  const n = L.walkAreas.g1.spots.length;
  assert.ok(n < 5, `the shallow lot has ${n} spots for 5`);
  B.sync(W, list, st({ t1: 'attn', t2: 'attn', t3: 'attn', t4: 'attn', t5: 'attn' }), 1, env);
  run(W, 1, 40);
  const vs = ['t1', 't2', 't3', 't4', 't5'].map((id) => W.V.get(id));
  for (const v of vs) {
    assert.ok(contains(L.walkAreas.g1.rects, v), `${v.id} inside its region`);
    for (const l of L.labels) assert.ok(!hit(boxAt(BUBBLE, v.x, v.y), l), `${v.id}'s bubble on ${l.name}`);
  }
});

test('exit: walks to the door, stays inside 1.2 s, then sleeps on its lot spot', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t6: 'dormido' }), 0, env);
  const v = W.V.get('t6');
  let t = 0;
  while (v.home === 'going' && t < 30) { t += 0.05; B.update(W, 0.05, 0.05, t, env); }
  assert.equal(v.home, 'inside');
  B.update(W, 0.05, 0.05, t + 1.3, env);
  assert.equal(v.home, null);
  const lot = W.lots.get('g2');
  assert.deepEqual({ x: v.sx, y: v.sy }, { x: lot.sleep[0].x, y: lot.sleep[0].y });
});

test("homeDoor: where /exit walks to is the villager's own group's MAIN door (front: 2 px under the foot; back: behind the roof)", () => {
  const { L } = setup();
  for (const l of L.lots) {
    const b = l.buildings.find((x) => x.main);
    assert.deepEqual(B.homeDoor(l), { x: b.door.x, y: b.door.side === 'front' ? b.y + 2 : b.door.apron.y + 8 }, l.group);
  }
  const back = { buildings: [{ main: true, x: 50, y: 100, door: { side: 'back', x: 50, apron: { x: 42, y: 28, w: 16, h: 16 } } }] };
  assert.deepEqual(B.homeDoor(back), { x: 50, y: 36 });
  assert.deepEqual(B.homeDoor({ x: 10, w: 80, buildings: [] }), { x: 50, y: 0 });   // no building: never undefined
  const W = B.world();
  B.useLayout(W, { ...L, lots: L.lots.map((l, i) => (i ? l : { ...l, buildings: [] })) });
  assert.ok([...W.lots.values()].every((l) => Number.isFinite(l.home.x) && Number.isFinite(l.home.y)) && !('door' in W.lots.get('g1')));
});

test('after a quiet spell nobody teleports: movement integrates at most 100 ms', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t1: 'dormido' }), 1, env);
  const v = W.V.get('t1'), x0 = v.x, y0 = v.y;
  B.update(W, 7, 7, 8, env);
  assert.ok(Math.hypot(v.x - x0, v.y - y0) <= B.SPEED * 1.3 * 0.1 + 1e-9);
});

test('frozen (reduced motion): idle villagers never move', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, { ...env, frozen: true });
  const v = W.V.get('t1'), x0 = v.x, y0 = v.y;
  for (let t = 0.1; t < 20; t += 0.1) B.update(W, 0.1, 0.1, t, { ...env, frozen: true });
  assert.deepEqual([v.x, v.y], [x0, y0]);
});

test('360 -> 640: nobody jumps in that frame, and each walks to the same point of its new core', () => {
  const a = setup(360, 251), W = a.W;
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t1: 'working', t7: 'attn' }), 1, env);
  run(W, 1, 20);
  const before = new Map([...W.V.values()].map((v) => [v.id, { x: v.x, y: v.y }]));
  const core = (L, g) => L.lots.find((l) => l.group === g).core;
  const local = new Map([...W.V.values()].map((v) => [v.id, { x: v.x - core(a.L, v.gid).x, y: v.y - core(a.L, v.gid).y }]));
  const L2 = layout(groups, counts, 640, 251, 7, measure);
  B.relocate(W, a.L, L2, env);
  let stayed = 0;
  const moved = new Set();
  for (const v of W.V.values()) {
    const b = before.get(v.id);
    if (!onIsland(L2.island, { x: Math.floor(b.x), y: Math.floor(b.y), w: 1, h: 1 })) { moved.add(v.id); continue; }   // off the new island: moved (spec §5.9)
    stayed++;
    assert.deepEqual({ x: v.x, y: v.y }, b, `${v.id} jumped`);
  }
  assert.ok(stayed >= 6, `${stayed} on the new island`);
  // everyone walks: the stopped ones to their spot, the rest to the same lot-local point; where each first comes to rest
  const rest = new Map();
  for (let t = 20; t < 80 && rest.size < W.V.size; t += 0.05) {
    B.update(W, 0.05, 0.05, t, env);
    for (const v of W.V.values()) if (!rest.has(v.id) && !v.walking && !v.settle) rest.set(v.id, { x: v.x, y: v.y });
  }
  for (const v of W.V.values()) {
    const r = rest.get(v.id);
    if (v.st === 'idle' && !moved.has(v.id)) { const p = local.get(v.id), c = core(L2, v.gid); assert.ok(r && Math.hypot(r.x - (c.x + p.x), r.y - (c.y + p.y)) < 1, `${v.id} not at its relative point`); }
  }
  assert.deepEqual([W.V.get('t1').x, W.V.get('t1').y], [L2.walkAreas.g1.spots[0].x, L2.walkAreas.g1.spots[0].y]);
});

test('relocate: one left outside the new island is moved at once into its region; reduced motion places everyone', () => {
  const a = setup(1024, 640), W = a.W;
  B.sync(W, list, st({}), 0, env);
  const v = W.V.get('t1');
  Object.assign(v, { x: 5000, y: 5000, tx: 5000, ty: 5000, walking: false });
  const L2 = layout(groups, counts, 360, 251, 7, measure);
  B.relocate(W, a.L, L2, env);
  assert.ok(contains(L2.walkAreas.g1.rects, v) && onIsland(L2.island, { x: v.x, y: v.y, w: 1, h: 1 }), 'moved into its region');
  B.relocate(W, L2, a.L, { ...env, frozen: true });
  for (const u of W.V.values()) assert.deepEqual([u.x, u.y], [u.tx, u.ty], `${u.id} placed at once`);
});

test('bubbleBox and bodyBox are geom.js BUBBLE and BODY', () => {
  assert.deepEqual(B.bubbleBox(100, 100), boxAt(BUBBLE, 100, 100));
  assert.deepEqual(B.bodyBox(100, 100), boxAt(BODY, 100, 100));
});

test('a wanderer never stops on a sleeper: it keeps 28 px from every sleep spot of its group', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t1: 'dormido', t2: 'dormido' }), 0.1, env);
  run(W, 0.1, 30, 0.1);   // the two get home and lie down
  const sleepers = ['t1', 't2'].map((id) => W.V.get(id)), was = new Map();
  for (let t = 30; t < 600; t += 0.1) {
    B.update(W, 0.1, 0.1, t, env);
    for (const v of W.V.values()) {
      if (v.gid === 'g1' && v.st === 'idle' && !v.walking && was.get(v.id)) {   // just stopped
        for (const s of sleepers) assert.ok(Math.hypot(v.x - s.sx, v.y - s.sy) >= 28 - 1e-9, `${v.id} stopped ${Math.hypot(v.x - s.sx, v.y - s.sy).toFixed(1)} px from ${s.id}`);
      }
      was.set(v.id, v.walking);
    }
  }
});

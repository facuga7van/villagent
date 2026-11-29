// Villager behaviour (src/shared/villagers.js): time is injected, so every case is deterministic. The world comes from
// the real layout (the generator behind village.js, Task 48).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as B from '../src/shared/villagers.js';
import { layout } from '../src/shared/village.js';
import { contains } from '../src/shared/village/regions.js';
import * as nav from '../src/shared/village/nav.js';
import { silhouette } from '../src/shared/village/island.js';
import { inside as onIsland } from '../src/shared/village/island.js';
import { hit, boxAt, BUBBLE, BODY, FEET, BENCH } from '../src/shared/village/geom.js';
import { measure as m } from './village/measure.js';
import { FACU, BOX, windowLayout } from './village/village.js';

const measure = { ...m, catalog: JSON.parse(fs.readFileSync(new URL('../assets/stamps.json', import.meta.url), 'utf8')) };
const env = { frozen: false, hairs: 6, skins: 3, tool: () => ({ dx: 10 }) };
const { groups } = FACU;
// the author's 9 terminals (sceneSeed: Personal 5, Colmena 1, horno 2, campanas 1)
const list = [['t1', 'g1'], ['t2', 'g1'], ['t3', 'g1'], ['t4', 'g1'], ['t5', 'g1'], ['t6', 'g2'], ['t7', 'g3'], ['t8', 'g3'], ['t9', 'g4']].map(([id, group]) => ({ id, group }));
const counts = { g1: 5, g2: 1, g3: 2, g4: 1 };
const st = (o, rest = 'idle') => Object.fromEntries(list.map((x) => [x.id, { state: o[x.id] ?? rest }]));

// the town fitted to a w x h box at 2x (the old generator's sizes: a small box crops or pans the same town)
const at = (w, h) => ({ ...BOX, boxW: 2 * w, boxH: 2 * h });
function setup(w, h) {
  const L = windowLayout(groups, counts, w ? at(w, h) : BOX), W = B.world();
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

test('a wander target is always a reachable cell of its neighborhood; a leg is straight only when clear, else a route', () => {
  const { W, L } = setup();
  B.sync(W, list, st({}), 0, env);
  let legs = 0, routed = 0, t = 0;
  const seen = new Map();
  while (legs < 600 && t < 4000) {
    B.update(W, 0.2, 0.2, (t += 0.2), env);
    for (const v of W.V.values()) {
      if (!v.walking || !v.path || seen.get(v.id) === v.path) continue;
      seen.set(v.id, v.path);
      legs++;
      const goal = v.path.at(-1), c = nav.cellAt(W.g, goal.x, goal.y);
      assert.ok(W.g.cost[c] > 0 && contains(L.walkAreas[v.gid].rects, goal), `${v.id} wanders to a free cell of its region`);
      assert.ok(nav.route(W.g, v.path[0], goal), `${v.id} wanders to a reachable cell`);
      if (v.path.length === 2) assert.ok(nav.clear(W.g, v.path[0], goal), `${v.id} straight leg across a blocker`);
      else routed++;
      const from = nav.cellAt(W.g, v.path[0].x, v.path[0].y);
      for (let i = W.g.cost[from] ? 1 : 2; i < v.path.length; i++) assert.ok(nav.clear(W.g, v.path[i - 1], v.path[i]), `${v.id} leg ${i}`);
    }
  }
  assert.ok(legs >= 600, `${legs} legs`);
  assert.ok(routed > 0, 'some legs needed a route');
});

test('a stopped villager walks to its own spot (its order in the group); two never share one', () => {
  const { W, L } = setup();
  B.sync(W, list, st({}), 0, env);
  B.sync(W, list, st({ t1: 'working', t2: 'attn', t3: 'listo', t5: 'error', t7: 'working', t8: 'attn' }), 1, env);
  run(W, 1, 30);
  const mine = { t1: ['g1', 0], t2: ['g1', 1], t3: ['g1', 2], t5: ['g1', 4], t7: ['g3', 0], t8: ['g3', 1] };
  // the town makes every spot reachable (invariants.js reach): each one stands on its own
  for (const [id, [g, k]] of Object.entries(mine)) {
    const v = W.V.get(id), s = L.walkAreas[g].spots[k];
    assert.deepEqual([v.x, v.y], [s.x, s.y], `${id} off its spot ${k} of ${g}`);
  }
  const at = [...W.V.values()].filter((v) => v.st !== 'idle').map((v) => `${v.x},${v.y}`);
  assert.equal(new Set(at).size, at.length);
});

test("no spot left for a villager (a layout whose group lost spots): it settles where its bubble clears every name and villager", () => {
  // the town gives every terminal its plot's spot: the case comes from a layout with fewer spots than villagers
  const L0 = windowLayout(groups, counts), L = { ...L0, walkAreas: { ...L0.walkAreas, g1: { ...L0.walkAreas.g1, spots: L0.walkAreas.g1.spots.slice(0, 2) } } }, W = B.world();
  B.useLayout(W, L);
  B.sync(W, list, st({}), 0, env);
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
  const L2 = windowLayout(groups, counts, at(640, 251));
  B.relocate(W, a.L, L2, env);
  let stayed = 0;
  const moved = new Set();
  for (const v of W.V.values()) {
    const b = before.get(v.id);
    if (!onIsland(L2.island, { x: Math.floor(b.x), y: Math.floor(b.y), w: 1, h: 1 })) { moved.add(v.id); continue; }   // off the new island: moved (spec §5.9)
    stayed++;
    assert.deepEqual({ x: v.x, y: v.y }, b, `${v.id} jumped`);
  }
  assert.ok(stayed >= 5, `${stayed} on the new island`);   // the cut island lost its false end staircase (Task 68 follow-up): one fewer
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

// the AUTO scene's scene-exit-home (864x877 island): a 10th terminal in g1 shifts the town 16 px; t9's relocate walk
// ended on a region edge, and when the 10th closed the town shifted back under it: a pocket between trunks and the
// island's edge where no route starts, so /exit left it 'going' forever. (238,80): a pocket with a free cell but no
// way to the door, so a route starts and never ends
test('a re-layout never strands a villager: idle ones walk to a walkable cell, one the shift boxed in is moved; /exit still gets home', () => {
  const box = { ...BOX, boxW: 864, boxH: 877 }, l10 = [...list.slice(0, 5), { id: 't10', group: 'g1' }, ...list.slice(5)];
  const L9 = windowLayout(groups, counts, box), L10 = windowLayout(groups, { ...counts, g1: 6 }, box);
  const st10 = (o = {}) => Object.fromEntries(l10.map((x) => [x.id, { state: o[x.id] ?? 'idle' }]));
  for (const [x, y] of [[402, 80], [238, 80]]) {
    const W = B.world();
    B.useLayout(W, L9);
    B.sync(W, list, st({}), 0, env);
    B.relocate(W, L9, L10, env); B.sync(W, l10, st10(), 0, env);
    for (const v of W.V.values()) if (v.path) assert.ok(W.g.cost[nav.cellAt(W.g, v.tx, v.ty)] > 0, `${v.id} walks to a blocked cell (${v.tx},${v.ty})`);
    const v = W.V.get('t9');
    Object.assign(v, { x, y, tx: x, ty: y, path: null, want: null, walking: false, wait: 1e9 });   // where AUTO left it
    B.relocate(W, L10, L9, env); B.sync(W, list, st({}), 1, env);
    B.sync(W, list, st({ t9: 'dormido' }), 1, env);
    let t = 1;
    while (v.home === 'going' && t < 13) { t += 0.05; B.update(W, 0.05, 0.05, t, env); }
    assert.equal(v.home, 'inside', `from (${x},${y}): stuck at (${v.x.toFixed(1)},${v.y.toFixed(1)})`);
  }
});

test('relocate: one left outside the new island is moved at once into its region; reduced motion places everyone', () => {
  const a = setup(1024, 640), W = a.W;
  B.sync(W, list, st({}), 0, env);
  const v = W.V.get('t1');
  Object.assign(v, { x: 5000, y: 5000, tx: 5000, ty: 5000, walking: false });
  const L2 = windowLayout(groups, counts, at(360, 251));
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

// ---- navigation (Task 66c, organic town spec §12) on hand-built ground: a flat 256x192 island, one group
const flat = (spots, objects = [], more = {}) => ({
  island: silhouette(16, 12, 0, { full: true, x0: 0, yb: 192 }), objects, paths: [], ground: [], labels: [],
  walkAreas: { g1: { rects: [{ x: 8, y: 24, w: 240, h: 150 }], spots } }, lots: [{ group: 'g1', x: 0, w: 256, buildings: [], sleep: [] }], ...more });
const prop = (x, y, w, h) => ({ name: 'prop.bench', kind: 'prop', x: x + (w >> 1), y: y + h, footprint: { x, y, w, h } });
const ids = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, group: 'g1' }));
function flatWorld(L, n) {
  const W = B.world();
  B.useLayout(W, L);
  const vs = ids(n);
  B.sync(W, vs, Object.fromEntries(vs.map((x) => [x.id, { state: 'idle' }])), 0, env);
  return { W, vs };
}
const put = (W, id, x, y) => Object.assign(W.V.get(id), { x, y, tx: x, ty: y, path: null, walking: false, settle: false, wait: 1e9 });
const feet = (v) => boxAt(FEET, v.x, v.y);
const setState = (W, vs, o, t) => B.sync(W, vs, Object.fromEntries(vs.map((x) => [x.id, { state: o[x.id] ?? 'idle', tool: 'Edit' }])), t, env);

test('a long move follows smooth(route()): with a bench between a villager and its spot, no step touches the bench', () => {
  const bench = prop(112, 84, 24, 30), L = flat([{ x: 210, y: 100, side: 'right', kind: 'yard' }], [bench]), { W, vs } = flatWorld(L, 1);
  put(W, 'v0', 40, 100);
  assert.equal(nav.clear(W.g, { x: 40, y: 100 }, { x: 210, y: 100 }), false);
  setState(W, vs, { v0: 'attn' }, 1);
  const v = W.V.get('v0');
  assert.ok(v.settle && v.path.length > 2, 'it walks a route');
  for (let t = 1; t < 30 && v.settle; t += 0.05) {
    B.update(W, 0.05, 0.05, t, env);
    assert.ok(!hit(feet(v), bench.footprint), `(${v.x.toFixed(1)},${v.y.toFixed(1)}) on the bench`);
  }
  assert.deepEqual([v.x, v.y], [210, 100]);
});

test('a stopped villager and its bench block the others: a route planned after it stops goes around', () => {
  const L = flat([{ x: 128, y: 100, side: 'right', kind: 'yard' }, { x: 220, y: 100, side: 'left', kind: 'yard' }]), { W, vs } = flatWorld(L, 2);
  put(W, 'v0', 128, 100); put(W, 'v1', 30, 100);
  setState(W, vs, { v0: 'working' }, 1);
  for (let t = 1; t < 2; t += 0.05) B.update(W, 0.05, 0.05, t, env);
  const a = W.V.get('v0'), b = W.V.get('v1');
  assert.equal(a.bench, 'right');
  const benchBox = boxAt(BENCH.right, a.x, a.y);
  setState(W, vs, { v0: 'working', v1: 'attn' }, 2);
  assert.ok(b.path.length > 2, 'around, not straight through');
  for (let t = 2; t < 30 && b.settle; t += 0.05) {
    B.update(W, 0.05, 0.05, t, env);
    assert.ok(!hit(feet(b), feet(a)) && !hit(feet(b), benchBox), `(${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
  assert.deepEqual([b.x, b.y], [220, 100]);
});

test('two walkers on a collision course: the higher id waits, then replans; neither overlaps; both arrive', () => {
  const L = flat([{ x: 210, y: 100, side: 'right', kind: 'yard' }, { x: 40, y: 100, side: 'left', kind: 'yard' }]), { W, vs } = flatWorld(L, 2);
  put(W, 'v0', 40, 100); put(W, 'v1', 210, 100);
  setState(W, vs, { v0: 'attn', v1: 'attn' }, 1);
  const a = W.V.get('v0'), b = W.V.get('v1'), pb = new Set();
  let t = 1, pa = null;
  for (; t < 31 && (a.settle || b.settle || a.want || b.want); t += 0.05) {
    B.update(W, 0.05, 0.05, t, env);
    assert.ok(!hit(feet(a), feet(b)), `overlap at ${t.toFixed(2)}`);
    pa ??= a.path;
    if (a.settle) assert.equal(a.path, pa, 'the lower id keeps its route');
    if (b.path) pb.add(b.path);
  }
  assert.ok(pb.size > 1, 'the higher id replanned');
  assert.deepEqual([a.x, a.y, b.x, b.y], [210, 100, 40, 100], `both arrive (${t.toFixed(1)} s)`);
});

test('a bench appears only on free ground: it waits for a villager in the way, tries the other side, then works without', () => {
  // v1 (waiting on its spot) stands where v0's right bench goes
  const L = flat([{ x: 128, y: 100, side: 'right', kind: 'yard' }, { x: 145, y: 96, side: 'right', kind: 'yard' }, { x: 30, y: 160, side: 'right', kind: 'yard' }]);
  const { W, vs } = flatWorld(L, 3), a = W.V.get('v0');
  put(W, 'v0', 128, 100); put(W, 'v1', 145, 96); put(W, 'v2', 30, 160);
  const states = (tool) => ({ v0: { state: 'working', tool }, v1: { state: 'attn' }, v2: { state: 'attn' } });
  B.sync(W, vs, states('Edit'), 1, env);
  let t = 1;
  for (; t < 2.9; t += 0.05) { B.update(W, 0.05, 0.05, t, env); assert.equal(a.bench, undefined, `no bench yet at ${t.toFixed(2)}`); assert.equal(a.propX, undefined); }
  for (; t < 3.3; t += 0.05) B.update(W, 0.05, 0.05, t, env);
  assert.equal(a.bench, 'left', 'the other side after 2 s');
  assert.ok(a.propX < a.x);
  // both sides taken: it works without one, and asks again on the next tool
  put(W, 'v2', 111, 96);
  B.sync(W, vs, states('Bash'), 4, env);
  for (t = 4; t < 7; t += 0.05) B.update(W, 0.05, 0.05, t, env);
  assert.equal(a.bench, null);
  put(W, 'v1', 220, 160);
  B.sync(W, vs, states('Read'), 8, env);
  B.update(W, 0.05, 0.05, 8.05, env);
  assert.equal(a.bench, 'right');
});

test('a bench never lands on a door, a gate or a path (V1)', () => {
  const door = { side: 'front', x: 152, y: 90, rect: { x: 144, y: 79, w: 16, h: 11 }, apron: { x: 144, y: 90, w: 16, h: 16 } };
  const house = { name: 'bld.hut', kind: 'building', x: 152, y: 90, footprint: { x: 137, y: 78, w: 30, h: 12 }, door };
  const L = flat([{ x: 128, y: 100, side: 'right', kind: 'yard' }], [house], { paths: [{ id: 'p', x: 100, y: 96, w: 16, h: 40 }] });
  const { W, vs } = flatWorld(L, 1), a = W.V.get('v0');
  put(W, 'v0', 128, 100);
  setState(W, vs, { v0: 'working' }, 1);
  for (let t = 1; t < 4; t += 0.05) B.update(W, 0.05, 0.05, t, env);
  assert.equal(a.bench, null, 'right is on the apron, left on the path');
});

test('no pathfinding per frame: 0 routes over 1000 quiet updates, one per new target', () => {
  const { W } = setup();
  B.sync(W, list, st({}, 'attn'), 0, env);
  run(W, 0, 40);
  assert.ok([...W.V.values()].every((v) => !v.path), 'everyone settled');
  const n = B.stats.routes;
  for (let i = 0; i < 1000; i++) B.update(W, 0.05, 0.05, 40 + i * 0.05, env);
  assert.equal(B.stats.routes, n);
  B.sync(W, list, st({ t1: 'dormido' }, 'attn'), 100, env);
  assert.equal(B.stats.routes, n + 1, 'going home: one route');
});

// Task 68: growth on screen
test('a closed terminal: its villager walks into its house and only then is gone; reduced motion: gone at once', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  run(W, 0, 3);
  const v = W.V.get('t6'), door = W.lots.get('g2').homes[0];
  B.sync(W, list.filter((x) => x.id !== 't6'), st({}), 3, env);
  assert.ok(W.V.has('t6') && v.gone && B.leaving(W), 'still there, on its way home');
  assert.deepEqual([v.tx, v.ty], [door.x, door.y]);
  let t = 3;
  while (W.V.has('t6') && t < 15) { t += 0.05; B.update(W, 0.05, 0.05, t, env); }
  assert.ok(!W.V.has('t6') && !B.leaving(W), 'in, and gone');
  assert.ok(t < 3 + 8, `walked in (${t.toFixed(1)} s), not the timeout`);
  B.sync(W, list.filter((x) => x.id !== 't7'), st({}), t, { ...env, frozen: true });
  assert.ok(!W.V.has('t7'));
});

test('a closed terminal whose villager sleeps by its door gets up there, and one already inside goes at once', () => {
  const { W } = setup();
  B.sync(W, list, st({ t9: 'dormido' }), 0, { ...env, frozen: true });
  const v = W.V.get('t9'), lie = B.sleepSpots(W).get('t9');
  B.sync(W, list.filter((x) => x.id !== 't9'), st({}), 1, env);
  assert.ok(v.gone && v.home === 'going');
  assert.ok(Math.hypot(v.path[0].x - lie.x, v.path[0].y - lie.y) < 1e-9, 'it walks from where it lay');
  const u = W.V.get('t8');
  u.home = 'inside';
  B.sync(W, list.filter((x) => x.id !== 't9' && x.id !== 't8'), st({}), 1, env);
  assert.ok(!W.V.has('t8'));
});

test("a new house's villager waits inside until it is built, then walks out of its door", () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  B.house(W, 't6', 2);
  const v = W.V.get('t6'), door = W.lots.get('g2').homes[0];
  assert.equal(v.home, 'inside');
  run(W, 0, 1.9);
  assert.equal(v.home, 'inside');
  B.update(W, 0.05, 0.05, 2, env);
  assert.equal(v.home, null);
  assert.deepEqual([v.x, v.y], [door.x, door.y]);
  run(W, 2.05, 6);
  assert.ok(Math.hypot(v.x - door.x, v.y - door.y) > 4, 'it walked off');
});

test('shift: the same town moved in its box carries everyone with it, mid-walk too', () => {
  const { W } = setup();
  B.sync(W, list, st({ t1: 'working' }), 0, env);
  run(W, 0, 2);
  const before = new Map([...W.V.values()].map((v) => [v.id, { x: v.x, y: v.y, path: v.path?.map((p) => ({ ...p })) }]));
  B.shift(W, 16, -8);
  for (const v of W.V.values()) {
    const b = before.get(v.id);
    assert.deepEqual([v.x, v.y], [b.x + 16, b.y - 8]);
    if (b.path) assert.deepEqual(v.path.map((p) => [p.x, p.y]), b.path.map((p) => [p.x + 16, p.y - 8]));
  }
});

// the gate's 12-house town (8 groups, Personal 12, the rest 3): every group's region shares the well's plaza, so its
// villagers meet there. The feet alone let one stop in front of another's body; now no villager standing idle has its
// figure (geom FIGURE, 17x22) over anyone standing still, or over an apprentice, for more than a passing step (moving),
// and never with reduced motion (it is placed at once). Lint V5 agrees on the people standing still
test('idle villagers keep their figures apart round the well plaza (12 houses + 8 groups, moving and reduced motion)', async () => {
  const { NAMES } = await import('./village/village.js');
  const { BUILDINGS, PALETTE } = await import('../src/shared/palette.js');
  const { RULES } = await import('../src/shared/village/lint.js');
  const { mulberry32 } = await import('../src/shared/wander.js');
  const { FIGURE, MINI } = await import('../src/shared/village/geom.js');
  const V5 = RULES.find((r) => r.id === 'V5');
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: NAMES[i], color: PALETTE[i], building: BUILDINGS[i], order: i }));
  const n = Object.fromEntries(eight.map((g, i) => [g.id, i === 0 ? 12 : 3]));
  const all = eight.flatMap((g) => Array.from({ length: n[g.id] }, (_, k) => ({ id: `${g.id}.t${k}`, group: g.id })));
  const STATES = ['idle', 'idle', 'idle', 'idle', 'working', 'attn', 'dormido'];
  for (const seed of [7, 11]) {
    const L = windowLayout(eight, n, BOX, seed), well = L.objects.find((o) => /^prop\.well/.test(o.name));
    assert.ok(well, `seed ${seed}: a well`);
    assert.ok(eight.every((g) => contains(L.walkAreas[g.id].rects, { x: well.x, y: well.y - 24 })), `seed ${seed}: the plaza is in every region`);
    for (const frozen of [false, true]) {
      const e = { ...env, frozen }, W = B.world(), rng = mulberry32(seed), states = Object.fromEntries(all.map((x) => [x.id, { state: 'idle' }]));
      B.useLayout(W, L);
      W.crew = [{ x: well.x - 40, y: well.y + 30 }]; // an apprentice seated on the plaza's edge
      B.sync(W, all, states, 0, e);
      const runs = new Map();
      let longest = 0, worst = '';
      for (let t = 0, k = 0; t < 240; t += 0.1, k++) {
        if (rng() < 0.05) { const x = all[Math.floor(rng() * all.length)]; states[x.id] = { state: STATES[Math.floor(rng() * STATES.length)], tool: 'Edit' }; B.sync(W, all, states, t, e); }
        B.update(W, 0.1, 0.1, t, e);
        const S = [...W.V.values()].filter((v) => !v.home && !v.path), now = new Set();
        for (const a of S.filter((v) => v.st === 'idle')) {
          const f = boxAt(FIGURE, a.sx, a.sy);
          for (const [key, r] of [...S.filter((b) => b !== a).map((b) => [`${a.id} over ${b.id} (${b.st})`, boxAt(FIGURE, b.sx, b.sy)]), [`${a.id} over the apprentice`, boxAt(MINI, W.crew[0].x, W.crew[0].y)]]) {
            if (!hit(f, r)) continue;
            now.add(key); runs.set(key, (runs.get(key) ?? 0) + 1);
            if (runs.get(key) > longest) { longest = runs.get(key); worst = `${key} at ${t.toFixed(1)} s`; }
          }
        }
        for (const key of [...runs.keys()]) if (!now.has(key)) runs.delete(key);
        if (k % 100 === 0) {
          const people = S.filter((v) => v.st === 'idle').map((v) => ({ x: Math.round(v.sx), y: Math.round(v.sy) }));
          assert.deepEqual(V5.check({ ...L, people }, measure, {}), [], `seed ${seed} frozen ${frozen} at ${t.toFixed(1)} s`);
        }
      }
      assert.ok(longest <= (frozen ? 0 : 5), `seed ${seed} frozen ${frozen}: ${worst}, ${(longest / 10).toFixed(1)} s`);
      const near = [...W.V.values()].filter((v) => !v.home && Math.hypot(v.sx - well.x, v.sy - well.y) < 40);
      assert.ok(near.length <= 5, `seed ${seed} frozen ${frozen}: ${near.length} round the well`);
    }
  }
});

// ---- the aging feature (shared/aging.js)
test('aging: the context % sets the age stage and the stroll pace; Opciones off keeps everyone young', () => {
  const { W } = setup();
  const s = st({});
  s.t1 = { state: 'idle', ctx: 92, compactions: 2 }; s.t2 = { state: 'idle', ctx: 60 }; s.t3 = { state: 'idle', ctx: 75 };
  B.sync(W, list, s, 0, env);
  const v = (id) => W.V.get(id);
  assert.deepEqual([v('t1').age, v('t2').age, v('t3').age, v('t4').age], [3, 1, 2, 0]);
  assert.deepEqual([v('t1').slow, v('t3').slow, v('t4').slow], [0.65, 0.8, 1]);
  assert.equal(v('t1').marks, 2);
  B.sync(W, list, s, 1, { ...env, aging: false });
  assert.deepEqual([v('t1').age, v('t1').marks, v('t1').slow], [0, 0, 1]);
});

test('aging: compacting walks it home and keeps it in (no wake scheduled for it); done, it comes out at once', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  const v = W.V.get('t2'), door = W.lots.get('g1').homes[1];
  B.sync(W, list, { ...st({}), t2: { state: 'working', tool: 'Bash', compacting: true } }, 1, env);
  assert.equal(v.home, 'going'); assert.equal(v.compact, true);
  run(W, 1, 30);
  assert.equal(v.home, 'inside'); assert.deepEqual([v.x, v.y], [door.x, door.y]);
  run(W, 30, 40);
  assert.equal(v.home, 'inside');                                   // still in, long past the usual 1.2 s
  assert.ok(B.nextWake(W, 40, false) > 40 || [...W.V.values()].some((o) => o !== v && o.st === 'idle'));
  assert.ok(B.homeBuilding(W, v), 'its house is found from its door');
  B.sync(W, list, { ...st({}), t2: { state: 'working', tool: 'Bash', compacting: false, compactions: 1 } }, 40, env);
  run(W, 40, 41);
  assert.notEqual(v.home, 'inside'); assert.equal(v.marks, 1);
});

test('aging: a "!" wins over the compaction (attn comes out), and reduced motion puts it in and out at once', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  const v = W.V.get('t6');
  B.sync(W, list, { ...st({}), t6: { state: 'working', compacting: true } }, 1, env);
  run(W, 1, 30);
  assert.equal(v.home, 'inside');
  B.sync(W, list, { ...st({}), t6: { state: 'attn', compacting: true } }, 30, env);
  run(W, 30, 31);
  assert.notEqual(v.home, 'inside'); assert.equal(v.compact, false);
  const F = { ...env, frozen: true }, { W: W2 } = setup();
  B.sync(W2, list, st({}), 0, F);
  const u = W2.V.get('t6');
  B.sync(W2, list, { ...st({}), t6: { state: 'idle', compacting: true } }, 1, F);
  assert.equal(u.home, 'inside');
  B.sync(W2, list, { ...st({}), t6: { state: 'idle' } }, 2, F);
  B.update(W2, 0.05, 0.05, 2, F);
  assert.equal(u.home, null);
});

test('aging: a state change on the way home (working -> attn -> working) still ends inside', () => {
  const { W } = setup();
  B.sync(W, list, st({}), 0, env);
  const v = W.V.get('t7');
  B.sync(W, list, { ...st({}), t7: { state: 'idle', compacting: true } }, 1, env);
  run(W, 1, 1.5);
  B.sync(W, list, { ...st({}), t7: { state: 'working', tool: 'Edit', compacting: true } }, 1.5, env);
  run(W, 1.5, 40);
  assert.equal(v.home, 'inside');
});

test('aging: "terminó" and an error keep their bubble outside too (a compacting villager with listo or error stays out)', () => {
  for (const st of ['listo', 'error']) {
    const { W } = setup();
    B.sync(W, list, st0(), 0, env);
    const v = W.V.get('t6');
    B.sync(W, list, { ...st0(), t6: { state: 'idle', compacting: true } }, 1, env);
    run(W, 1, 30);
    assert.equal(v.home, 'inside');
    B.sync(W, list, { ...st0(), t6: { state: st, compacting: true } }, 30, env);
    run(W, 30, 31);
    assert.notEqual(v.home, 'inside', st); assert.equal(v.compact, false);
  }
});
function st0() { return st({}); }

test('aging: with no house to go into (a loose one, an unmatched door) it never vanishes: it stays put, writing, until done', () => {
  const { W } = setup();
  B.sync(W, list, st0(), 0, env);
  W.lots.get('g2').buildings = [];                                   // t6's door matches no building any more
  const v = W.V.get('t6');
  run(W, 0, 3);
  B.sync(W, list, { ...st0(), t6: { state: 'idle', compacting: true } }, 3, env);
  const at = { x: v.x, y: v.y };
  run(W, 3, 40);
  assert.deepEqual([v.home, v.writing, v.compact, !!v.path], [null, true, true, false]);
  assert.deepEqual({ x: v.x, y: v.y }, at);                           // never strolled off
  B.sync(W, list, { ...st0(), t6: { state: 'idle', compactions: 1 } }, 40, env);
  assert.deepEqual([v.writing, v.compact, v.marks], [false, false, 1]);
  let moved = false;
  for (let t = 40; t < 80 && !moved; t += 0.05) { B.update(W, 0.05, 0.05, t, env); moved = v.x !== at.x || v.y !== at.y; }
  assert.ok(moved, 'it strolls again');
});

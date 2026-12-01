// Ambient life (src/shared/village/ambient.js, plan Task 51): every ambient thing is a timer event on the author's real town.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, ambient, rectOf, FPS, SMOKE_FPS } from '../../src/shared/village/ambient.js';
import { hit, boxAt, BUBBLE, grow } from '../../src/shared/village/geom.js';
import { body } from '../../src/shared/village/pens.js';
import { FACU, sceneMeasure as measure, windowLayout } from './village.js';

const L = windowLayout(FACU.groups, FACU.counts), groupOf = new Map(L.objects.map((o) => [o, o.group]));
const env = (o = {}) => ({ working: () => false, motion: true, ...o });
// run from 0 to `secs` waking only when ambient asks (as the scene does), calling fn after each step
function run(secs, e, fn = () => {}) {
  let s = setup(L, measure, 7), t = 0, steps = 0;
  while (t < secs) {
    const r = ambient(s, t, e);
    fn(r, t, s);
    s = r.state; t = r.next; steps++;
  }
  return { s, steps };
}

test('nothing is on for a group with nobody working; its chimney smokes and its forge burns while someone does', () => {
  const off = ambient(setup(L, measure, 7), 5, env()).state;
  assert.ok(off.actors.filter((a) => a.kind === 'smoke' || a.kind === 'fire').every((a) => !a.on));
  assert.ok(off.actors.some((a) => a.kind === 'smoke'), 'the author has a chimney');   // no loose forge in a yard any more (F15): a fire burns only where a house brings one
  const smokeGroup = off.actors.find((a) => a.kind === 'smoke').group;
  const on = ambient(setup(L, measure, 7), 5, env({ working: (g) => g === smokeGroup })).state;
  for (const a of on.actors.filter((q) => q.kind === 'smoke' || q.kind === 'fire')) assert.equal(a.on, a.group === smokeGroup, `${a.kind} ${a.group}`);
});

test('over a simulated hour every animal foot stays in its pen, off the rails and the other animals, and some hop', () => {
  const pens = new Map(L.pens.map((p) => [p.id, p])), start = new Map();
  let hops = 0;
  run(3600, env(), (r) => {
    for (const a of r.state.actors.filter((q) => q.kind === 'animal')) {
      const p = pens.get(a.pen), x = Math.round(a.x), y = Math.round(a.y);
      if (!start.has(a.id)) start.set(a.id, `${x},${y}`); else if (start.get(a.id) !== `${x},${y}`) { hops++; start.set(a.id, `${x},${y}`); }
      assert.ok(x >= p.inner.x && x < p.inner.x + p.inner.w && y >= p.inner.y && y < p.inner.y + p.inner.h, `${a.id} ${x},${y} out of ${JSON.stringify(p.inner)}`);
      const fp = { ...a.o.footprint, x: a.o.footprint.x + x - a.o.x, y: a.o.footprint.y + y - a.o.y };
      for (const f of L.objects.filter((o) => o.kind === 'fence' && o.grp === a.pen)) assert.ok(!hit(f.footprint, fp), `${a.id} on a rail`);
    }
    // two animals never overlap (lint F11), mid-hop too
    const A = r.state.actors.filter((q) => q.kind === 'animal').map((q) => ({ id: q.id, b: body({ name: q.name, x: Math.round(q.x), y: Math.round(q.y) - q.lift }, measure) }));
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) assert.ok(!hit(A[i].b, A[j].b), `${A[i].id} on ${A[j].id}`);
  });
  assert.ok(hops > 40, `${hops} hops in an hour`);   // one per pen every 10-30 s (a pen with room to move)
});

test('dirty rects cover exactly the sprites that changed', () => {
  let checked = 0;
  run(300, env({ working: () => true }), (r, t, before) => {
    const was = new Map(before.actors.map((a) => [a.id, a])), want = [];
    for (const a of r.state.actors) {
      const b = was.get(a.id);
      if (b && (b.f !== a.f || b.x !== a.x || b.y !== a.y || b.lift !== a.lift || b.on !== a.on || b.at !== a.at)) want.push(...[b, a].filter((q) => q.on !== false && q.name).map((q) => rectOf(q, measure)));
    }
    for (const w of want) assert.ok(r.dirty.some((d) => d.x <= w.x && d.y <= w.y && d.x + d.w >= w.x + w.w && d.y + d.h >= w.y + w.h), `${JSON.stringify(w)} not dirty at ${t}`);
    // and nothing else: every dirty rect is one of them
    for (const d of r.dirty) assert.ok(want.some((w) => w.x === d.x && w.y === d.y && w.w === d.w && w.h === d.h), `extra dirty ${JSON.stringify(d)} at ${t}`);
    checked += want.length;
  });
  assert.ok(checked > 100);
});

test('with motion off only smoke (and a fire, still) changes: no idle, no hop, no gust, no bird', () => {
  run(600, env({ motion: false, working: () => true }), (r, t, before) => {
    const was = new Map(before.actors.map((a) => [a.id, a]));
    for (const a of r.state.actors) {
      if (a.kind === 'smoke' || a.kind === 'fire') continue;
      const b = was.get(a.id);
      assert.deepEqual([a.f, a.x, a.y, a.on ?? null], [b.f, b.x, b.y, b.on ?? null], `${a.kind} ${a.id} moved at ${t}`);
    }
  });
});

test('next is never in the past and, with no hop under way, never under 250 ms away (125 ms while a chimney smokes)', () => {
  for (const working of [() => false, () => true]) run(1200, env({ working }), (r, t) => {
    assert.ok(r.next > t, `${r.next} <= ${t}`);
    const smoke = r.state.actors.some((a) => a.kind === 'smoke' && a.on);
    if (!r.state.actors.some((a) => a.hop)) assert.ok(r.next - t >= 1 / (smoke ? SMOKE_FPS : FPS) - 1e-9, `${r.next - t} at ${t}`);
  });
});

test('chimney smoke plays at the villagers\' 8 fps (4 with motion off): one frame per 1/8 s, its 30 frames in 3.75 s', () => {
  const g = setup(L, measure, 7).actors.find((a) => a.kind === 'smoke').group, at = (t, motion) => {
    let s = setup(L, measure, 7);
    for (const u of [0, t]) s = ambient(s, u, env({ motion, working: (x) => x === g })).state;
    return s.actors.find((a) => a.kind === 'smoke' && a.group === g).f;
  };
  assert.equal(SMOKE_FPS, 8);
  assert.deepEqual([0.1, 0.13, 0.26, 1, 3.75].map((t) => at(t, true)), [0, 1, 2, 8, 0]);
  assert.deepEqual([0.13, 0.26, 1].map((t) => at(t, false)), [0, 1, 4]);
});

test('a bird lands every 1-3 min for 10-20 s on a roof ridge, never on a label nor within 24 px of a bubble shown', () => {
  const landings = [], spots = Object.values(L.walkAreas).flatMap((a) => a.spots).filter(Boolean);
  // the first half hour nobody asks; then every spot shows a bubble from minute 30 to 40
  const shown = (t) => (t >= 1800 && t < 2400 ? spots.map((s) => boxAt(BUBBLE, s.x, s.y)) : []);
  let cur = null, s = setup(L, measure, 7), t = 0;
  while (t < 3600) {
    const r = ambient(s, t, env({ bubbles: shown(t) })), b = r.state.actors.find((a) => a.kind === 'bird');
    if (b.on && !cur) cur = { t, at: { x: b.x, y: b.y } };
    if (!b.on && cur) { landings.push({ ...cur, end: t }); cur = null; }
    if (b.on) {
      const box = rectOf(b, measure);
      assert.ok(!L.labels.some((l) => hit(l, box)), 'on a label');
      assert.ok(L.lots.some((l) => l.buildings.some((q) => box.y + box.h > q.rect.y && box.y + box.h < q.rect.y + 12 && box.x >= q.rect.x - 8 && box.x + box.w <= q.rect.x + q.rect.w + 8)), 'on a roof ridge');
      for (const q of shown(t)) assert.ok(!hit(grow(q, 24), box), `near a bubble at ${t}`);
    }
    s = r.state; t = r.next;
  }
  const quiet = landings.filter((l) => l.end < 1800 || l.t >= 2400);
  assert.ok(quiet.length >= 12 && landings.length <= 60, `${landings.length} landings`);
  for (const l of quiet) assert.ok(l.end - l.t >= 10 - 0.5 && l.end - l.t <= 20 + 0.5, `${l.end - l.t} s`);
  // between two landings 1-3 min (none skipped: no bubble near any roof then)
  for (let i = 1; i < landings.length; i++) { if (landings[i - 1].t < 1800 !== landings[i].t < 1800) continue; const gap = landings[i].t - landings[i - 1].end; assert.ok(gap >= 60 - 0.5 && gap <= 180 + 0.5, `gap ${gap}`); }
  assert.ok(!landings.some((l) => l.t >= 1800 && l.t < 2400), 'no landing with every bubble up');
});

test('trees are still but in a gust: one every 30-60 s sweeps left to right in 2 s', () => {
  const swayed = [];
  run(600, env(), (r, t) => {
    for (const a of r.state.actors.filter((q) => q.kind === 'tree' && q.f)) swayed.push({ t, x: a.x });
  });
  assert.ok(swayed.length > 0);
  const gusts = [];
  for (const s of swayed) { const g = gusts.at(-1); if (g && s.t - g.end < 5) { g.end = s.t; g.pts.push(s); } else gusts.push({ start: s.t, end: s.t, pts: [s] }); }
  assert.ok(gusts.length >= 9 && gusts.length <= 21, `${gusts.length} gusts in 10 min`);
  for (const g of gusts) {
    assert.ok(g.end - g.start <= 2 + 1 + 0.5, `a gust of ${g.end - g.start} s`);
    const first = new Map();
    for (const p of g.pts) if (!first.has(p.x)) first.set(p.x, p.t);
    const xs = [...first.keys()].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) assert.ok(first.get(xs[i]) >= first.get(xs[i - 1]) - 1e-9, 'left to right');
  }
});

test('at night a pair of eyes blinks between two back trees; by day nothing', () => {
  const day = ambient(setup(L, measure, 7), 10, env()).state.actors.find((a) => a.kind === 'eyes');
  const night = ambient(setup(L, measure, 7), 10, env({ night: true })).state.actors.find((a) => a.kind === 'eyes');
  assert.ok(day && !day.on && night.on && night.raw);
  const trees = L.objects.filter((o) => o.kind === 'forest'), near = trees.filter((t) => Math.abs(t.x - night.x) <= 15 && Math.abs(t.y - night.y) <= 10);
  assert.ok(near.length >= 2, 'between two trees');
  let s = setup(L, measure, 7);
  for (let t = 0; t < 600;) { const r = ambient(s, t, env({ night: true })); assert.ok(!r.state.actors.find((a) => a.kind === 'bird').on, 'no bird at night'); s = r.state; t = r.next; }
});

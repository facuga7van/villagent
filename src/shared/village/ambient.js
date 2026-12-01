// Ambient life (generator spec §7, plan Task 51): what moves in the town besides its villagers. Pure: every ambient thing is
// a timer event on the scene's clock t (seconds), never a free-running loop, and every choice comes from the seed.
//
//   setup(L, measure, seed) -> state: the actors of a placed layout (village.js place()), all at rest
//   ambient(state, t, env) -> { state, dirty: [rect], next }: the actors at t; dirty = the sprite rect (before and after)
//              of every one that changed; next = when the next one changes (the scene sleeps until then). env =
//              { working(group) -> bool, motion, bubbles: [rect] (the bubbles on screen) }
//   rectOf(actor, measure) -> its sprite's rect
//
// The actors ({ id, kind, name, x, y (foot), f (frame), lift, on?, z (draw order) }):
//   smoke    over each chimney, one of the pack's 5 strips fixed per chimney, at SMOKE_FPS; on while someone of its group works,
//            or env.hearth(building id) says someone writes its memories in that house (the aging feature: compacting)
//   fire     on a forge or a campfire, on while someone of its group works
//   animal   its 4-frame idle at FPS, a phase each; per pen, every 10-30 s one hops 4-10 px (0.3 s) inside its pen
//            (pens.js hop: off the rails, its body off the other animals')
//   tree     still; a gust every 30-60 s sweeps the island left to right in 2 s, each tree playing its strip once
//   glint    on an ore, every 20-40 s
//   bird     every 1-3 min one lands for 10-20 s on a roof's ridge: never on a label, never within 24 px of a bubble
//            (env.bubbles: the ones shown now; one that shows up near it sends it away); none at night
//   eyes     at night (env.night), a pair blinks in the dark between two trees at the back of the forest (never
//            remapped: raw, like a fire)
// With motion off only the smoke moves (a fire burns, still; the eyes stay open). Not here: the mill's blades (no mill is
// built yet), the grove mushrooms (the fill plants none).
import { hit, grow, rngFor } from './geom.js';
import { hop, body } from './pens.js';
import { hash } from '../villagers.js';

export const FPS = 4;
// chimney smoke plays its 30-frame strip at the villagers' 8 fps (Task 69: at 4 it stuttered beside them; a working
// villager already wakes the scene at 8 fps, so it costs no extra frame); with motion off, at 4
export const SMOKE_FPS = 8;
const HOP = 0.1, HOPS = 3;          // a hop: 3 steps of 0.1 s, lifted 2 px in the air
const GUST = 2;                     // a gust's sweep, s
const SMOKES = ['smoke', 'smoke.2', 'smoke.3', 'smoke.4', 'smoke.5'];
// where a fire sits on its prop, from the prop's foot: the forge's mouth, the campfire's ring
export const FIRES = { 'prop.forge': { name: 'fire.1', dx: -4, dy: -2 }, 'prop.forgeB': { name: 'fire.1', dx: -3, dy: -2 }, 'prop.campfire': { name: 'fire.2', dx: 0, dy: -7 } };
const SWAYS = new Set(['tree.oak', 'tree.fir']);   // the trees with a strip (the pines are one sprite)
const ORES = new Set(['prop.ore', 'prop.oreGold', 'prop.oreIron']);

const between = (r, lo, hi) => lo + r() * (hi - lo);
export const rectOf = (a, measure) => { const s = measure.size(a.name); return { x: Math.round(a.x) - (s.w >> 1), y: Math.round(a.y) - s.foot - (a.lift ?? 0), w: s.w, h: s.h }; };
// the next whole frame boundary after t of an animation at FPS with a phase (in frames)
const tickAfter = (t, ph = 0) => (Math.floor(t * FPS + ph + 1e-6) + 1 - ph) / FPS;

export function setup(L, measure, seed) {
  const actors = [], sched = { seed };
  const fences = (id) => L.objects.filter((o) => o.kind === 'fence' && o.grp === id);
  for (const o of L.objects) {
    if (o.name.startsWith('part.chimney')) {
      const s = measure.size(o.name), top = o.y - (o.lift ?? 0) - s.foot;
      actors.push({ id: `smoke:${o.grp ?? o.x}`, kind: 'smoke', group: o.group, building: o.grp, name: SMOKES[hash(`${o.grp}:${o.x},${o.y}`) % SMOKES.length], x: o.x, y: top + 3, f: 0, lift: 0, on: false, z: (o.z ?? o.y) + 0.01 });
    } else if (FIRES[o.name]) {
      const F = FIRES[o.name];
      actors.push({ id: `fire:${o.id ?? `${o.x},${o.y}`}`, kind: 'fire', group: o.group, name: F.name, x: o.x + F.dx, y: o.y + F.dy, f: 0, lift: 0, on: false, raw: true, z: (o.z ?? o.y) + 0.01 });
    } else if (o.kind === 'animal') {
      actors.push({ id: `animal:${o.pen}:${o.x},${o.y}`, kind: 'animal', o, pen: o.pen, name: o.name, x: o.x, y: o.y, f: 0, lift: 0, footprint: o.footprint, body: body(o, measure), ph: hash(`${o.x},${o.y}`) % 4, z: o.z ?? o.y });
    } else if (SWAYS.has(o.name)) {
      actors.push({ id: `tree:${o.slot ?? `${o.x},${o.y}`}`, kind: 'tree', o, name: o.name, x: o.x, y: o.y, f: 0, lift: o.lift ?? 0, z: o.z ?? o.y });
    } else if (ORES.has(o.name)) {
      const s = measure.size(o.name);
      actors.push({ id: `glint:${o.x},${o.y}`, kind: 'glint', name: 'glint', x: o.x + 2, y: o.y - s.foot + 8, f: 0, lift: 0, on: false, z: (o.z ?? o.y) + 0.01 });
    }
  }
  // the pens that hop, each on its own clock
  const pens = L.pens.filter((p) => actors.some((a) => a.kind === 'animal' && a.pen === p.id)).map((p) => ({ id: p.id, inner: p.inner, objects: fences(p.id) }));
  sched.pens = pens.map((p) => ({ id: p.id, pn: p, k: 0, at: between(rngFor(seed, 'hop', p.id, 0), 10, 30) }));
  // a gust's start; the trees' sweep runs from the leftmost to the rightmost
  const trees = actors.filter((a) => a.kind === 'tree');
  sched.gust = { k: 0, at: between(rngFor(seed, 'gust', 0), 30, 60), x0: Math.min(...trees.map((a) => a.x)), x1: Math.max(...trees.map((a) => a.x)) };
  sched.glints = actors.filter((a) => a.kind === 'glint').map((a) => ({ id: a.id, k: 0, at: between(rngFor(seed, 'glint', a.id, 0), 20, 40) }));
  // the bird's perches: two along each roof's ridge, off the labels (the bubbles are checked when it lands: env.bubbles). Not
  // a fence post: on one the pack's bird reads as a loose duck by the pen (seen in the Task 51 renders)
  const perches = L.lots.flatMap((l) => l.buildings).flatMap((b) => [1, 2].map((k) => ({ x: b.rect.x + Math.round((b.rect.w * k) / 3), y: b.rect.y + 5, z: b.y + 0.6 })))
    .filter((p) => !L.labels.some((l) => hit(l, rectOf({ ...p, name: 'bird' }, measure))));
  // the eyes: the backmost pair of forest trees side by side (14-30 px apart, feet within 6 px), at their trunks
  const forest = L.objects.filter((o) => o.kind === 'forest').sort((a, b) => a.y - b.y);
  const pair = forest.flatMap((a) => forest.filter((b) => b.x - a.x >= 14 && b.x - a.x <= 30 && Math.abs(b.y - a.y) <= 6).map((b) => [a, b]))[0];
  if (pair) actors.push({ id: 'eyes', kind: 'eyes', name: 'eyes', x: Math.round((pair[0].x + pair[1].x) / 2), y: Math.min(pair[0].y, pair[1].y) - 3, f: 0, lift: 0, on: false, raw: true, z: Math.max(pair[0].y, pair[1].y) + 0.1 });
  actors.push({ id: 'bird', kind: 'bird', name: 'bird', x: 0, y: 0, f: 0, lift: 0, on: false, at: -1, flip: false, z: 0 });
  sched.bird = { k: 0, perches, at: between(rngFor(seed, 'bird', 0), 20, 60), until: 0 };
  return { actors, sched, measure };
}

export function ambient(state, t, env) {
  const { seed } = state.sched, motion = env.motion !== false;
  const pens = state.sched.pens.map((p) => ({ ...p })), glints = state.sched.glints.map((g) => ({ ...g }));
  let gust = { ...state.sched.gust }, bird = { ...state.sched.bird };
  const actors = state.actors.map((a) => ({ ...a })), byId = new Map(actors.map((a) => [a.id, a]));
  const times = [];
  // ---- pens: a hop due starts now; one under way advances its step
  for (const a of actors.filter((q) => q.kind === 'animal' && q.hop)) {
    const k = Math.min(HOPS, Math.floor((t - a.hop.t0) / HOP + 1e-6));
    if (k >= HOPS || !motion) { Object.assign(a, { x: a.hop.to.x, y: a.hop.to.y, lift: 0 }); a.footprint = a.hop.fp; a.body = a.hop.body; delete a.hop; continue; }
    Object.assign(a, { x: Math.round(a.hop.from.x + ((a.hop.to.x - a.hop.from.x) * k) / HOPS), y: Math.round(a.hop.from.y + ((a.hop.to.y - a.hop.from.y) * k) / HOPS), lift: k ? 2 : 0 });
    times.push(a.hop.t0 + (k + 1) * HOP);
  }
  if (motion) for (const p of pens) {
    while (t >= p.at) {
      const r = rngFor(seed, 'hop', p.id, p.k + 1), herd = actors.filter((a) => a.kind === 'animal' && a.pen === p.id && !a.hop);
      const a = herd[Math.floor(r() * herd.length)];
      if (a) {
        const others = actors.filter((q) => q.kind === 'animal' && q.pen === p.id && q !== a).map((q) => q.hop?.body ?? q.body);
        const to = hop(p.pn, { x: a.x, y: a.y, footprint: a.footprint, body: a.body }, r, others);
        // every step of the jump (lifted 2 px) clear of the others too: no animal ever overlaps another, mid-air either
        const air = [1, 2].map((k) => ({ ...a.body, x: a.body.x + Math.round(((to.x - a.x) * k) / HOPS), y: a.body.y + Math.round(((to.y - a.y) * k) / HOPS) - 2 }));
        if ((to.x !== a.x || to.y !== a.y) && !air.some((b) => others.some((q) => hit(q, b)))) { a.hop = { t0: p.at, from: { x: a.x, y: a.y }, to: { x: to.x, y: to.y }, fp: to.footprint, body: to.body }; times.push(p.at + HOP); }
      }
      p.k++; p.at += between(r, 10, 30);
    }
    times.push(p.at);
  }
  // ---- gusts: the one now (or the next one)
  if (motion) {
    while (t >= gust.at + GUST + 4 / FPS) { gust.k++; gust.at += between(rngFor(seed, 'gust', gust.k), 30, 60); }
    times.push(gust.at);
  }
  const span = Math.max(1, gust.x1 - gust.x0);
  // ---- the bird: lands where no bubble is within 24 px, stays, leaves (at once when a bubble shows up near it)
  const near = (i) => { const r = grow(rectOf({ ...bird.perches[i], name: 'bird' }, state.measure), 24); return (env.bubbles ?? []).some((b) => hit(b, r)); };
  if (motion) {
    if (bird.until > bird.at && t >= bird.at && t < bird.until && bird.perch >= 0 && near(bird.perch)) bird.until = t;
    while (t >= (bird.until > bird.at ? bird.until : bird.at)) {
      if (bird.until > bird.at) { bird.k++; bird.at = bird.until + between(rngFor(seed, 'bird', bird.k), 60, 180); }
      else {
        const r = rngFor(seed, 'bird', bird.k, 'stay'), free = bird.perches.map((_, i) => i).filter((i) => !near(i));
        bird.until = bird.at + between(r, 10, 20); bird.perch = free.length ? free[Math.floor(r() * free.length)] : -1; bird.flip = r() < 0.5;
      }
    }
    times.push(bird.until > bird.at ? bird.until : bird.at);
  }
  // ---- glints
  for (const g of glints) {
    while (t >= g.at + 6 / FPS) { g.k++; g.at += between(rngFor(seed, 'glint', g.id, g.k), 20, 40); }
    times.push(g.at);
  }
  // ---- each actor's frame at t
  for (const a of actors) {
    if (a.kind === 'smoke' || a.kind === 'fire') {
      const on = !!env.working(a.group) || (a.kind === 'smoke' && !!env.hearth?.(a.building));   // hearth: someone compacts in that house (the aging feature)
      if (on && !a.on) a.t0 = t;
      a.on = on;
      const fps = a.kind === 'smoke' && motion ? SMOKE_FPS : FPS;
      a.f = on && (motion || a.kind === 'smoke') ? Math.floor((t - a.t0) * fps + 1e-6) % (a.kind === 'smoke' ? 30 : 4) : 0;
      if (on && (motion || a.kind === 'smoke')) times.push(a.t0 + (Math.floor((t - a.t0) * fps + 1e-6) + 1) / fps);
    } else if (a.kind === 'animal') {
      a.f = motion ? Math.floor(t * FPS + a.ph + 1e-6) % 4 : 0;
      if (motion) times.push(tickAfter(t, a.ph));
    } else if (a.kind === 'tree') {
      const ts = gust.at + (GUST * (a.x - gust.x0)) / span, k = Math.floor((t - ts) * FPS + 1e-6);
      a.f = motion && k >= 0 && k < 4 ? k : 0;
      if (motion && k >= -1 && k < 4) times.push(ts + (Math.max(-1, k) + 1) / FPS);
    } else if (a.kind === 'glint') {
      const g = glints.find((q) => q.id === a.id), k = Math.floor((t - g.at) * FPS + 1e-6);
      a.on = k >= 0 && k < 6; a.f = a.on ? k : 0;
      if (a.on) times.push(g.at + (k + 1) / FPS);
    } else if (a.kind === 'eyes') {
      a.on = !!env.night;
      a.f = a.on && motion ? Math.floor(t * FPS + 1e-6) % 12 : 0;
      if (a.on && motion) times.push(tickAfter(t));
    } else if (a.kind === 'bird') {
      const p = bird.perch >= 0 ? bird.perches[bird.perch] : null, on = motion && !env.night && !!p && bird.until > bird.at && t >= bird.at && t < bird.until;   // birds sleep at night
      a.on = on;
      if (on) { Object.assign(a, { x: p.x, y: p.y, z: p.z, at: bird.perch, flip: bird.flip }); a.f = Math.floor((t - bird.at) * FPS + 1e-6) % 4; times.push(tickAfter(t - bird.at) + bird.at); }
      else a.f = 0;
    }
  }
  // ---- what changed: the rect it was drawn in and the one it is drawn in now
  const dirty = [], seen = new Set();
  const add = (q) => { if (q.on === false) return; const r = rectOf(q, state.measure), k = `${r.x},${r.y},${r.w},${r.h}`; if (!seen.has(k)) { seen.add(k); dirty.push(r); } };
  for (const b of state.actors) {
    const a = byId.get(b.id);
    if (b.f !== a.f || b.x !== a.x || b.y !== a.y || b.lift !== a.lift || b.on !== a.on || b.at !== a.at) { add(b); add(a); }
  }
  const hopping = actors.some((a) => a.hop);
  let next = Math.min(...times.filter((x) => x > t + 1e-9));
  const smoking = motion && actors.some((a) => a.kind === 'smoke' && a.on);
  if (!hopping) next = Math.max(next, t + 1 / (smoking ? SMOKE_FPS : FPS));
  return { state: { ...state, actors, sched: { ...state.sched, pens, gust, bird, glints } }, dirty, next };
}

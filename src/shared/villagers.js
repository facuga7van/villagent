// Villager behaviour (spec §4, §4.4, §4.5; generator spec §5.5, §5.9): who stands where, who walks, who goes home.
// Pure apart from what's injected: the time t (seconds), the rng on each villager, and env = { frozen, hairs, skins,
// tool(name) -> { dx } }. The world it works on: { V: Map id -> villager, zones: Map group -> { id, x, w, rects, spots },
// lots: Map group -> lot, labels: [rect] } (from village.js's layout: useLayout() fills it). A group's region is a union
// of rects: a wanderer only takes a leg whose whole segment stays inside it. A villager that stops (a tool, a bubble)
// walks to ITS OWN spot: spot k for the k-th terminal of its group.
import { init as wanderInit, step, nearest, mulberry32 } from './wander.js';
import { boxAt, hit, BUBBLE, BODY } from './village/geom.js';
import { contains, segmentInside } from './village/regions.js';
import { inside as onIsland } from './village/island.js';

export const SPEED = 24; // logical px/s (spec §4.5)
const MAX_STEP = 0.1;   // a movement never integrates more than 100 ms: after a quiet spell nobody teleports

export function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// the look comes from the id alone: the same terminal always looks the same
export function look(id, hairs, skins) { const k = hash(id) % (hairs * skins); return { hair: k % hairs, skin: Math.floor(k / hairs) }; }

export const world = () => ({ V: new Map(), zones: new Map(), lots: new Map(), labels: [] });
export const zonesFrom = (L) => new Map(L.lots.map((l) => {
  const a = L.walkAreas[l.group] ?? {}, rects = a.rects ?? [].concat(a ?? []);
  return [l.group, { id: l.group, x: l.x, w: l.w, rects, spots: a.spots ?? [] }];
}));
// a layout's zones, lots and labels into the world
// where a villager of this lot goes home (/exit) and comes out: its group's main door. A front door's point is 2 px under
// the foot (on the apron); a back door's, the middle of its apron behind the roof. A lot with no building: its core
export function homeDoor(lot) {
  const b = lot.buildings?.find((x) => x.main) ?? lot.buildings?.[0];
  if (!b) return { x: lot.core?.x ?? lot.x + (lot.w >> 1), y: lot.core?.y ?? 0 };
  return { x: b.door.x, y: b.door.side === 'front' ? b.y + 2 : b.door.apron.y + 8 };
}
export function useLayout(w, L) {
  w.zones = zonesFrom(L);
  w.lots = new Map(L.lots.map((l) => [l.group, { ...l, home: homeDoor(l) }]));
  w.labels = L.labels;
  w.island = L.island;
}
const inside = (z) => (a, b) => segmentInside(z.rects, a, b);
const clampTo = (v, z) => { const p = nearest(z.rects, v); return { ...p, tx: p.x, ty: p.y, walking: false }; };

// one villager per terminal: new ones appear in their region, gone ones leave, state changes run transition()
export function sync(w, list, states, t, env) {
  const ids = new Set(list.map((x) => x.id)), order = new Map();
  for (const id of w.V.keys()) if (!ids.has(id)) w.V.delete(id);
  for (const x of list) {
    const s = states[x.id], st = s?.state && s.state in WORDS ? s.state : 'dormido', z = w.zones.get(x.group);
    const k = order.get(x.group) ?? 0;
    order.set(x.group, k + 1);
    if (!z || !z.rects.length) continue;
    let v = w.V.get(x.id);
    if (!v) {
      const rng = mulberry32(hash(x.id));
      v = { id: x.id, gid: x.group, k, rng, st, tool: null, stAt: t, home: null, facing: 'right', look: look(x.id, env.hairs, env.skins), ...wanderInit({}, z, rng) };
      w.V.set(x.id, v);
    }
    v.k = k; // its spot: the k-th of its group (a terminal that moves keeps its id; its order may change)
    if (v.gid !== x.group) { v.gid = x.group; Object.assign(v, clampTo(v, z)); v.home = null; v.settle = false; }
    const tool = st === 'working' ? s.tool ?? null : null;
    if (st !== v.st) transition(w, v, v.st, st, t, z, env);
    if (st === 'working' && tool !== v.tool) v.propAt = t; // a new tool: its prop pulls out in place
    v.tool = tool;
  }
  place(w, env);
}
const WORDS = { attn: 1, listo: 1, working: 1, idle: 1, dormido: 1, error: 1 };

// after a layout change (spec §5.9): nobody jumps. Each villager's target becomes the same point of its lot's new core
// (its spot if it is a stopped one), and it walks there from where it stands; only one left off the new island is moved,
// to the nearest point of its region. Reduced motion: everyone placed at once
export function relocate(w, oldL, newL, env) {
  useLayout(w, newL);
  const coreOf = (L) => new Map(L.lots.map((l) => [l.group, l.core ?? { x: l.x, y: 0 }]));
  const a = coreOf(oldL), b = coreOf(newL);
  for (const v of w.V.values()) {
    const z = w.zones.get(v.gid);
    if (!z || !z.rects.length) continue;
    if (!onIsland(newL.island, { x: Math.floor(v.x), y: Math.floor(v.y), w: 1, h: 1 })) Object.assign(v, nearest(z.rects, v));
    const lot = w.lots.get(v.gid);
    if (v.home === 'going' && lot) { v.tx = lot.home.x; v.ty = lot.home.y; continue; }
    if (v.home || v.st === 'dormido') continue; // sleepers lie on their lot's spots (place() reads them every frame)
    const s = v.st !== 'idle' ? z.spots[v.k] : null, o = a.get(v.gid) ?? { x: 0, y: 0 }, n = b.get(v.gid) ?? o;
    let p = s ? { x: s.x, y: s.y } : { x: n.x + (v.x - o.x), y: n.y + (v.y - o.y) };
    if (!s && !contains(z.rects, p)) p = nearest(z.rects, p);
    if (!s && v.st !== 'idle') p = freeSpot(w, v, z) ?? p; // a stopped one without a spot looks for a free place again
    if (env.frozen) { Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y, walking: false, settle: false }); continue; }
    Object.assign(v, { tx: p.x, ty: p.y, wait: 0, facing: p.x < v.x ? 'left' : p.x > v.x ? 'right' : v.facing });
    if (v.st === 'idle') v.walking = true; else { v.walking = true; v.settle = true; }
  }
  place(w, env);
}

export function transition(w, v, from, to, t, z, env) {
  v.st = to; v.stAt = t;
  v.vari = null;
  const lot = w.lots.get(v.gid);
  if (to === 'dormido' && from !== 'dormido') {
    // /exit and friends: walk into the house, then sleep by its door (spec §4.4)
    if (lot && !env.frozen) { v.home = 'going'; v.settle = false; v.tx = lot.home.x; v.ty = lot.home.y; v.walking = true; v.facing = lot.home.x < v.x ? 'left' : 'right'; }
    return;
  }
  if (from === 'dormido') {
    // waking up: out of the door and off to a free place of its region
    v.home = null;
    if (lot) { v.x = lot.home.x; v.y = lot.home.y; }
    if (lot && to === 'idle' && !env.frozen) {
      const taken = [...w.V.values()].filter((o) => o !== v && o.gid === v.gid).map((o) => ({ x: o.tx ?? o.x, y: o.ty ?? o.y }));
      let p = null;
      for (let i = 0; i < 8 && (!p || taken.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 18)); i++) p = wanderInit({}, z, v.rng);
      Object.assign(v, { tx: p.x, ty: p.y, walking: true, wait: 0, facing: p.x < v.x ? 'left' : 'right' });
    } else Object.assign(v, clampTo(v, z));
  }
  if (to !== 'idle') { v.walking = false; v.tx = v.x; v.ty = v.y; settle(w, v, z, env); }
  if (to === 'working') v.propAt = t;
  if (to === 'attn' || to === 'listo' || to === 'error') v.popAt = t;
}

const talks = (st) => st === 'attn' || st === 'listo' || st === 'error';
// the biggest bubble over a villager at (x, y), and its body with the number plate under the feet (geom.js, spec §6)
export const bubbleBox = (x, y) => boxAt(BUBBLE, x, y);
export const bodyBox = (x, y) => boxAt(BODY, x, y);
export const coversName = (w, x, y) => w.labels.some((p) => hit(bubbleBox(x, y), p));
// what a stopped villager takes around itself: its body and its prop beside it
const busyBox = (x, y) => ({ x: x - 26, y: y - 21, w: 52, h: 34 });

// a stopped villager walks to its own spot (spot k of its group); with no spot for it (a small shallow lot), to the
// nearest free place of its region (its bubble clear of the names and of everyone standing still)
export function settle(w, v, z, env) {
  if (env.frozen) return;
  const s = z.spots[v.k];
  const p = s ? { x: s.x, y: s.y } : free(w, v, v.x, v.y) ? null : freeSpot(w, v, z);
  if (!p) { makeRoom(w, v); return; }
  if (p.x === v.x && p.y === v.y) { makeRoom(w, v); return; }
  Object.assign(v, { tx: p.x, ty: p.y, walking: true, settle: true, facing: p.x < v.x ? 'left' : 'right' });
}
// may v stand still at (x, y)? Its bubble clear of the names, its body and bubble clear of everyone standing still
function free(w, v, x, y) {
  const still = [...w.V.values()].filter((o) => o !== v && !o.home && o.st !== 'idle').map((o) => {
    const ox = o.st === 'dormido' ? o.sx ?? o.x : o.tx ?? o.x, oy = o.st === 'dormido' ? o.sy ?? o.y : o.ty ?? o.y;
    return { body: bodyBox(ox, oy), bubble: talks(o.st) ? bubbleBox(ox, oy) : null, busy: o.gid === v.gid && o.st !== 'dormido' ? busyBox(ox, oy) : null };
  });
  return !(talks(v.st) && coversName(w, x, y)) && !still.some((o) => hit(bubbleBox(x, y), o.body) || (o.bubble && hit(o.bubble, bodyBox(x, y))) || (o.busy && hit(o.busy, busyBox(x, y))));
}
function freeSpot(w, v, z) {
  let best = null, bd = Infinity;
  for (const r of z.rects) for (let y = r.y + 2; y < r.y + r.h - 1; y += 4) for (let x = r.x + 2; x < r.x + r.w - 1; x += 4) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && free(w, v, x, y) && onIsland(w.island ?? { x0: -1e9, yb: 1e9, cols: 0, rows: 0, top: [], bottom: [] }, bubbleBox(x, y))) { bd = d; best = { x, y }; }
  }
  if (best || !talks(v.st)) return best;
  // a crowded lot: a bubble still never covers a name
  for (const r of z.rects) for (let y = r.y + 2; y < r.y + r.h - 1; y += 4) for (let x = r.x + 2; x < r.x + r.w - 1; x += 4) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && !coversName(w, x, y)) { bd = d; best = { x, y }; }
  }
  return best;
}
// idle villagers standing where someone just stopped move on
function makeRoom(w, v) {
  const b = busyBox(v.x, v.y);
  for (const o of w.V.values()) if (o !== v && o.gid === v.gid && o.st === 'idle' && !o.walking && o.x > b.x && o.x < b.x + b.w && o.y > b.y - 6 && o.y < b.y + b.h + 6) o.wait = 0;
}

// where each dormido lies: its lot's sleep spots in order (beside the doors), then rows on its region. Once per frame
export function sleepSpots(w) {
  const out = new Map(), byGroup = new Map();
  for (const v of w.V.values()) if (v.st === 'dormido' && !v.home) (byGroup.get(v.gid) ?? byGroup.set(v.gid, []).get(v.gid)).push(v);
  for (const [gid, vs] of byGroup) {
    const lot = w.lots.get(gid), a = w.zones.get(gid)?.rects.reduce((m, r) => (r.w * r.h > m.w * m.h ? r : m), { w: 0, h: 0 });
    vs.sort((p, q) => p.k - q.k).forEach((v, k) => {
      if (lot && k < lot.sleep.length) return out.set(v.id, lot.sleep[k]);
      if (!a?.w) return out.set(v.id, { x: v.x, y: v.y, facing: v.facing });
      const j = k - (lot?.sleep.length ?? 0), cols = Math.max(1, Math.floor((a.w - 8) / 16));
      out.set(v.id, { x: a.x + 8 + (j % cols) * 16, y: Math.min(a.y + a.h - 1, a.y + 14 + Math.floor(j / cols) * 24), facing: 'right' });
    });
  }
  return out;
}

// what the scene draws: v.sx/v.sy (a dormido's spot, else its position), and a worker's prop side: its spot's bench
// side when it stands on its spot, else the side that keeps the prop inside its lot
export function place(w, env) {
  const spots = sleepSpots(w);
  for (const v of w.V.values()) {
    const s = spots.get(v.id), z = w.zones.get(v.gid);
    if (s) { v.sx = s.x; v.sy = s.y; v.sface = s.facing; } else { v.sx = v.x; v.sy = v.y; v.sface = v.facing; }
    v.dir = 0; v.propX = undefined;
    if (v.st === 'working' && !v.settle && z) {
      const dx = env.tool(v.tool).dx, spot = z.spots[v.k], on = spot && spot.x === v.x && spot.y === v.y;
      const fits = (d) => v.x + d * (dx + 8) <= z.x + z.w - 2 && v.x + d * (dx + 8) >= z.x + 2;
      const d = on ? (spot.side === 'left' ? -1 : 1) : v.facing === 'left' ? -1 : 1;
      v.dir = on || fits(d) ? d : -d;
      v.propX = v.x + v.dir * dx;
    }
  }
}

// one step of everyone. dtMove: since the last frame (capped); dtWait: real time since the last update (waits must
// count every second, even the ones the loop slept through). -> true while someone walks
export function update(w, dtMove, dtWait, t, env) {
  const mv = Math.min(Math.max(0, dtMove), MAX_STEP);
  let walking = false;
  const move = (v, speed) => {
    const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy), m = speed * mv;
    if (d <= m) { v.x = v.tx; v.y = v.ty; return true; }
    v.x += (dx / d) * m; v.y += (dy / d) * m; walking = true;
    return false;
  };
  // who a wanderer must not stop on: the busy ones (and their props), the sleepers (28 px: their spots are on the region),
  // where the other wanderers are headed
  const spots = sleepSpots(w), avoidOf = new Map();
  const avoid = (gid) => {
    if (!avoidOf.has(gid)) {
      const a = [];
      for (const o of w.V.values()) {
        if (o.gid !== gid || o.home) continue;
        if (o.st === 'dormido') { const s = spots.get(o.id); if (s) a.push({ x: s.x, y: s.y, id: o.id, r: 28 }); }   // never stop on a sleeper (it would hide it from a click)
        else if (o.st !== 'idle') { a.push({ x: o.x, y: o.y, id: o.id }); if (o.propX !== undefined) a.push({ x: o.propX, y: o.y, id: o.id }); }
        else a.push({ x: o.tx, y: o.ty, id: o.id });
      }
      avoidOf.set(gid, a);
    }
    return avoidOf.get(gid);
  };
  for (const v of w.V.values()) {
    const z = w.zones.get(v.gid);
    if (!z || !z.rects.length) continue;
    if (v.home === 'going') { if (move(v, SPEED * 1.3)) Object.assign(v, { home: 'inside', insideUntil: t + 1.2, walking: false }); continue; }
    if (v.home === 'inside') { if (t >= v.insideUntil) v.home = null; continue; }
    if (v.settle) { if (move(v, SPEED * 1.5)) { Object.assign(v, { settle: false, walking: false, propAt: t, popAt: t }); makeRoom(w, v); } continue; }
    if (v.st !== 'idle') continue;
    // one standing where a sleeper just lay down moves on now
    if (!v.walking && v.wait > 0 && avoid(v.gid).some((p) => p.r && p.id !== v.id && Math.hypot(p.x - v.x, p.y - v.y) < p.r)) v.wait = 0;
    const was = v.walking;
    Object.assign(v, step(v, v.walking ? mv : Math.max(0, dtWait), z, v.rng, { speed: SPEED, frozen: env.frozen, avoid: avoid(v.gid).filter((p) => p.id !== v.id), avoidRadius: 18, inside: inside(z) }));
    if (v.walking) walking = true;
    // just stopped: sometimes an idle variation (look around) somewhere inside the wait (plan VISUAL QUALITY)
    if (was && !v.walking && v.rng() < 0.6) v.vari = { at: t + 1 + v.rng() * Math.max(0, v.wait - 3), anim: v.rng() < 0.5 ? 'look' : 'idle' };
  }
  place(w, env);
  return walking;
}

// the soonest time something changes without anyone walking: a wait ends, a variation starts, someone leaves the house
export function nextWake(w, t, frozen) {
  let at = Infinity;
  for (const v of w.V.values()) {
    if (v.st === 'idle' && !v.walking && !frozen) at = Math.min(at, t + v.wait);
    if (v.vari && v.vari.at > t) at = Math.min(at, v.vari.at);
    if (v.home === 'inside') at = Math.min(at, v.insideUntil);
  }
  return at;
}

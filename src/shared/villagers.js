// Villager behaviour (spec §4, §4.4, §4.5): who stands where, who walks, who goes home. Pure apart from what's
// injected: the time t (seconds), the rng on each villager, and env = { frozen, hairs, skins, tool(name) -> { dx } }.
// The world it works on: { V: Map id -> villager, zones: Map group -> { id, x, w, walks: [rect] }, lots: Map group ->
// lot, labels: [{ x, y, w, h }] } (from village.js's layout: zonesFrom() builds the zones). A group may have several
// walk rects: each villager keeps to one of them, picked by its id (wander.js walks one rect).
import { init as wanderInit, step, clampTo, mulberry32 } from './wander.js';

export const SPEED = 24; // logical px/s (spec §4.5)
const MAX_STEP = 0.1;   // a movement never integrates more than 100 ms: after a quiet spell nobody teleports

export function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// the look comes from the id alone: the same terminal always looks the same
export function look(id, hairs, skins) { const k = hash(id) % (hairs * skins); return { hair: k % hairs, skin: Math.floor(k / hairs) }; }

export const world = () => ({ V: new Map(), zones: new Map(), lots: new Map(), labels: [] });
export const zonesFrom = (L) => new Map(L.lots.map((l) => [l.group, { id: l.group, x: l.x, w: l.w, walks: [].concat(L.walkAreas[l.group] ?? []) }]));
// the zone wander.js sees for one villager: its group's extent and the walk rect it keeps to
function zoneOf(w, id, gid) {
  const g = w.zones.get(gid);
  return g && g.walks.length ? { id: gid, x: g.x, w: g.w, walk: g.walks[hash(id) % g.walks.length] } : null;
}

// one villager per terminal: new ones appear in their zone, gone ones leave, state changes run transition()
export function sync(w, list, states, t, env) {
  const ids = new Set(list.map((x) => x.id));
  for (const id of w.V.keys()) if (!ids.has(id)) w.V.delete(id);
  for (const x of list) {
    const s = states[x.id], st = s?.state && s.state in WORDS ? s.state : 'dormido', z = zoneOf(w, x.id, x.group);
    if (!z) continue;
    let v = w.V.get(x.id);
    if (!v) {
      const rng = mulberry32(hash(x.id));
      v = { id: x.id, gid: x.group, rng, st, tool: null, stAt: t, home: null, facing: 'right', look: look(x.id, env.hairs, env.skins), ...wanderInit({}, z, rng) };
      w.V.set(x.id, v);
    }
    if (v.gid !== x.group) { v.gid = x.group; Object.assign(v, clampTo(v, z)); v.home = null; v.settle = false; }
    const tool = st === 'working' ? s.tool ?? null : null;
    if (st !== v.st) transition(w, v, v.st, st, t, z, env);
    if (st === 'working' && tool !== v.tool) v.propAt = t; // a new tool: its prop pulls out in place
    v.tool = tool;
  }
  place(w, env);
}
const WORDS = { attn: 1, listo: 1, working: 1, idle: 1, dormido: 1, error: 1 };

// after a layout change: everyone awake back inside their (new) zone. One on its way to a free spot keeps going
// (its target clamped); one standing still with a bubble or a prop looks for a free spot again
export function clampAll(w, env) {
  for (const v of w.V.values()) {
    const z = zoneOf(w, v.id, v.gid);
    if (!z || v.home || v.st === 'dormido') continue;
    if (v.settle) { const p = clampTo({ x: v.tx, y: v.ty }, z); v.tx = p.x; v.ty = p.y; continue; }
    Object.assign(v, clampTo(v, z));
    if (v.st !== 'idle') settle(w, v, z, env);
  }
}

export function transition(w, v, from, to, t, z, env) {
  v.st = to; v.stAt = t;
  v.vari = null;
  const lot = w.lots.get(v.gid);
  if (to === 'dormido' && from !== 'dormido') {
    // /exit and friends: walk into the house, then sleep by its door (spec §4.4)
    if (lot && !env.frozen) { v.home = 'going'; v.settle = false; v.tx = lot.door.x; v.ty = lot.door.y; v.walking = true; v.facing = lot.door.x < v.x ? 'left' : 'right'; }
    return;
  }
  if (from === 'dormido') {
    // waking up: out of the door and off to a free spot of the walk area
    v.home = null;
    if (lot) { v.x = lot.door.x; v.y = lot.door.y; }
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

// a villager that stops (to work, or to wait for Facu) first steps to a free spot: two benches or two bubbles never
// pile up, and its bubble never covers a group's name. A stopped villager takes about 40x36 around itself and its prop
const busyBox = (o, x = o.tx ?? o.x, y = o.ty ?? o.y) => ({ x0: x - 20, x1: x + 20, y0: y - 24, y1: y + 12 });
const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const talks = (st) => st === 'attn' || st === 'listo' || st === 'error';
// the biggest bubble over a villager at (x, y), active or not
export const bubbleBox = (x, y) => ({ x0: x - 4, x1: x + 16, y0: y - 47, y1: y - 18 });
export const coversName = (w, x, y) => w.labels.some((p) => hits(bubbleBox(x, y), { x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + p.h }));
// a villager's body and the number plate under its feet, standing at (x, y)
export const bodyBox = (x, y) => ({ x0: x - 8, x1: x + 9, y0: y - 21, y1: y + 13 });

export function settle(w, v, z, env) {
  if (env.frozen) return;
  const others = [...w.V.values()].filter((o) => o !== v && o.gid === v.gid && o.st !== 'idle' && o.st !== 'dormido').map((o) => busyBox(o));
  // whoever stands still anywhere (a sleeper at its spot): my bubble must clear their body and number, and theirs mine
  const still = [...w.V.values()].filter((o) => o !== v && !o.home && o.st !== 'idle').map((o) => {
    const x = o.st === 'dormido' ? o.sx ?? o.x : o.tx ?? o.x, y = o.st === 'dormido' ? o.sy ?? o.y : o.ty ?? o.y;
    return { body: bodyBox(x, y), bubble: talks(o.st) ? bubbleBox(x, y) : null };
  });
  const clearOfOthers = (x, y) => !still.some((o) => (talks(v.st) && hits(bubbleBox(x, y), o.body)) || (o.bubble && hits(o.bubble, bodyBox(x, y))));
  const free = (x, y) => !(talks(v.st) && coversName(w, x, y)) && clearOfOthers(x, y) && !others.some((o) => hits(busyBox(v, x, y), o));
  if (free(v.x, v.y)) { makeRoom(w, v); return; }
  let best = null, bd = Infinity;
  for (const a of w.zones.get(v.gid)?.walks ?? [z.walk]) for (let y = a.y + 10; y <= a.y + a.h - 10; y += 6) for (let x = a.x + 20; x <= a.x + a.w - 20; x += 6) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && free(x, y)) { bd = d; best = { x, y }; }
  }
  // no spot clear of everyone: a crowded zone. A bubble still never covers a name: then only that counts
  if (!best && talks(v.st)) {
    for (const a of w.zones.get(v.gid)?.walks ?? [z.walk]) for (let y = a.y + 10; y <= a.y + a.h - 10; y += 6) for (let x = a.x + 20; x <= a.x + a.w - 20; x += 6) {
      const d = Math.hypot(x - v.x, y - v.y);
      if (d < bd && !coversName(w, x, y)) { bd = d; best = { x, y }; }
    }
    if (best && !coversName(w, v.x, v.y)) best = null; // already fine where it is
  }
  if (best) Object.assign(v, { tx: best.x, ty: best.y, walking: true, settle: true, facing: best.x < v.x ? 'left' : 'right' });
}
// idle villagers standing where someone just stopped move on
function makeRoom(w, v) {
  const b = busyBox(v);
  for (const o of w.V.values()) if (o !== v && o.gid === v.gid && o.st === 'idle' && !o.walking && o.x > b.x0 && o.x < b.x1 && o.y > b.y0 - 6 && o.y < b.y1 + 6) o.wait = 0;
}

// where each dormido stands: the lot's sleep spots in order, then rows on the walk area. Built once per frame
export function sleepSpots(w) {
  const out = new Map(), byGroup = new Map();
  for (const v of w.V.values()) if (v.st === 'dormido' && !v.home) (byGroup.get(v.gid) ?? byGroup.set(v.gid, []).get(v.gid)).push(v);
  for (const [gid, vs] of byGroup) {
    const lot = w.lots.get(gid), a = w.zones.get(gid)?.walks[0];
    vs.forEach((v, k) => {
      if (lot && k < lot.sleep.length) return out.set(v.id, lot.sleep[k]);
      if (!a) return out.set(v.id, { x: v.x, y: v.y, facing: v.facing });
      const j = k - (lot?.sleep.length ?? 0), cols = Math.max(1, Math.floor((a.w - 8) / 16));
      out.set(v.id, { x: a.x + 12 + (j % cols) * 16, y: Math.min(a.y + a.h, a.y + 14 + Math.floor(j / cols) * 24), facing: 'right' });
    });
  }
  return out;
}

// what the scene draws: v.sx/v.sy (a dormido's spot, else its position), and a worker's prop side (it turns so the
// prop fits inside its zone) and prop x
export function place(w, env) {
  const spots = sleepSpots(w);
  for (const v of w.V.values()) {
    const s = spots.get(v.id), z = zoneOf(w, v.id, v.gid);
    if (s) { v.sx = s.x; v.sy = s.y; v.sface = s.facing; } else { v.sx = v.x; v.sy = v.y; v.sface = v.facing; }
    v.dir = 0; v.propX = undefined;
    if (v.st === 'working' && !v.settle && z) {
      const dx = env.tool(v.tool).dx, fits = (d) => v.x + d * (dx + 8) <= z.x + z.w - 2 && v.x + d * (dx + 8) >= z.x + 2;
      const d = v.facing === 'left' ? -1 : 1;
      v.dir = fits(d) ? d : -d;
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
  // who a wanderer must not stop on: the busy ones (and their props), the sleepers out on the grass, where the
  // other wanderers are headed. Built once per group
  const spots = sleepSpots(w), avoidOf = new Map();
  const avoid = (gid) => {
    if (!avoidOf.has(gid)) {
      const a = [];
      for (const o of w.V.values()) {
        if (o.gid !== gid || o.home) continue;
        if (o.st === 'dormido') { const s = spots.get(o.id); if (s) a.push({ x: s.x, y: s.y, id: o.id }); }
        else if (o.st !== 'idle') { a.push({ x: o.x, y: o.y, id: o.id }); if (o.propX !== undefined) a.push({ x: o.propX, y: o.y, id: o.id }); }
        else a.push({ x: o.tx, y: o.ty, id: o.id });
      }
      avoidOf.set(gid, a);
    }
    return avoidOf.get(gid);
  };
  for (const v of w.V.values()) {
    const z = zoneOf(w, v.id, v.gid);
    if (!z) continue;
    if (v.home === 'going') { if (move(v, SPEED * 1.3)) Object.assign(v, { home: 'inside', insideUntil: t + 1.2, walking: false }); continue; }
    if (v.home === 'inside') { if (t >= v.insideUntil) v.home = null; continue; }
    if (v.settle) { if (move(v, SPEED * 1.5)) { Object.assign(v, { settle: false, walking: false, propAt: t, popAt: t }); makeRoom(w, v); } continue; }
    if (v.st !== 'idle') continue;
    const was = v.walking;
    Object.assign(v, step(v, v.walking ? mv : Math.max(0, dtWait), z, v.rng, { speed: SPEED, frozen: env.frozen, avoid: avoid(v.gid).filter((p) => p.id !== v.id), avoidRadius: 18 }));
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

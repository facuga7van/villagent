// Villager behaviour (spec §4, §4.4, §4.5; generator spec §5.5, §5.9; organic town spec §12): who stands where, who walks,
// who goes home. Pure apart from what's injected: the time t (seconds), the rng on each villager, and env = { frozen,
// hairs, skins, tool(name) -> { dx } }. The world it works on: { V: Map id -> villager, zones: Map group -> { id, x, w,
// rects, spots }, lots: Map group -> lot, labels: [rect], g: the nav grid } (from village.js's layout: useLayout() fills
// it). A villager that stops (a tool, a bubble) walks to ITS OWN spot: spot k for the k-th terminal of its group.
//
// Walking (spec §12): a villager carries { path: [pts], leg } and update() advances along it. A path is planned only on
// events (a new target, a state change, a layout change, a replan after a bump), never per frame: a long move is
// smooth(route()) on the grid plus the dynamic layer (whoever stands still, and their benches); a wander leg goes
// straight when clear(), else it is routed too. Before each step, if the feet would touch another's, it waits that step;
// the higher id gives up after 0.6 s and replans with the other as a blocker, the lower one keeps its route.
import { nearest, mulberry32 } from './wander.js';
import { boxAt, hit, BUBBLE, BODY, FEET, BENCH, FIGURE, MINI } from './village/geom.js';
import { contains } from './village/regions.js';
import { inside as onIsland } from './village/island.js';
import * as nav from './village/nav.js';
import { stageOf, SLOW } from './aging.js';

export const SPEED = 24; // logical px/s (spec §4.5)
const MAX_STEP = 0.1;   // a movement never integrates more than 100 ms: after a quiet spell nobody teleports
const PACE = { wander: 1, move: 1, settle: 1.5, home: 1.3 };
export const stats = { routes: 0 };   // route() calls: the tests count them (no pathfinding per frame)

export function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// the look comes from the id alone: the same terminal always looks the same
export function look(id, hairs, skins) { const k = hash(id) % (hairs * skins); return { hair: k % hairs, skin: Math.floor(k / hairs) }; }

export const world = () => ({ V: new Map(), zones: new Map(), lots: new Map(), labels: [], g: null, comps: [], cands: new Map(), ev: 0, blocks: [], soil: [], ways: [], aprons: [] });
export const zonesFrom = (L) => new Map(L.lots.map((l) => {
  const a = L.walkAreas[l.group] ?? {}, rects = a.rects ?? [].concat(a ?? []);
  return [l.group, { id: l.group, x: l.x, w: l.w, rects, spots: a.spots ?? [] }];
}));
// where a villager of this lot goes home (/exit) and comes out: its group's main door. A front door's point is 2 px under
// the foot (on the apron); a back door's, the middle of its apron behind the roof. A lot with no building: its core
export function homeDoor(lot) {
  const b = lot.buildings?.find((x) => x.main) ?? lot.buildings?.[0];
  if (!b) return { x: lot.core?.x ?? lot.x + (lot.w >> 1), y: lot.core?.y ?? 0 };
  return { x: b.door.x, y: b.door.side === 'front' ? b.y + 2 : b.door.apron.y + 8 };
}
// the door villager v goes in and out of: its own house (the town's lots carry one per terminal, in order), else its group's
const homeOf = (w, v) => { const l = w.lots.get(v.gid); return l?.homes?.[v.k] ?? l?.home; };

// the scene's layout (village.js: island, ground tiles with the soil) or the generator's (ground.island, decals)
export const islandOf = (L) => L.island ?? L.ground.island;
export const soilOf = (L) => (L.decals ?? (Array.isArray(L.ground) ? L.ground : L.ground?.decals) ?? []).filter((t) => t.name.startsWith('decal.soil')).map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }));
// the grid villagers walk on: every footprint and the soil blocked, and the whole body on the island (a head never hangs
// over the top edge, nor the number plate over the bottom one)
export const walkGrid = (L) => nav.grid({ ground: { island: islandOf(L) }, objects: L.objects ?? [], paths: L.paths ?? [], decals: soilOf(L).map((r) => ({ name: 'decal.soil', ...r })) }, { body: BODY });

// a layout's zones, lots, labels and nav grid into the world
export function useLayout(w, L) {
  w.zones = zonesFrom(L);
  w.lots = new Map(L.lots.map((l) => [l.group, { ...l, home: homeDoor(l) }]));
  w.labels = L.labels;
  w.island = islandOf(L);
  w.g = walkGrid(L); w.comps = []; w.cands = new Map(); w.ev++;
  const objects = L.objects ?? [], doors = objects.filter((o) => o.kind === 'building' && o.door);
  // what a bench may not stand on: a blocker, a door or its apron, a gate or the cell before it, a path (spec §12, lint V1)
  w.blocks = objects.filter((o) => o.footprint && o.kind !== 'animal').map((o) => o.footprint); w.soil = soilOf(L);
  w.aprons = doors.map((o) => o.door.apron);
  w.ways = [...doors.flatMap((o) => [o.door.rect, o.door.apron]), ...(L.pens ?? []).flatMap((p) => [p.gate, p.front]), ...(L.paths ?? [])];
}

// ---- the grid's cells and their components
const centerOf = (g, i) => ({ x: g.x0 + nav.CELL * (i % g.cols) + nav.CELL / 2, y: g.y0 + nav.CELL * Math.floor(i / g.cols) + nav.CELL / 2 });
// the free cell under p, or the nearest one within 3 cells (a door's point sits on its house's grown footprint)
function freeCell(g, p) {
  const c = nav.cellAt(g, p.x, p.y);
  if (c >= 0 && g.cost[c]) return c;
  let best = -1, bd = Infinity;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const i = nav.cellAt(g, p.x + dx * nav.CELL, p.y + dy * nav.CELL);
    if (i < 0 || !g.cost[i]) continue;
    const q = centerOf(g, i), d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
// which flood fill p is in (one reachable() per component and layout) -> its index, or -1
function compOf(w, p) {
  const c = freeCell(w.g, p);
  if (c < 0) return -1;
  let k = w.comps.findIndex((R) => R[c]);
  if (k < 0) k = w.comps.push(nav.reachable(w.g, centerOf(w.g, c))) - 1;
  return k;
}
// the cells a villager of gid in component k may stop on: reachable, with their center in its region. Once per layout
function cands(w, gid, k) {
  const key = `${gid}:${k}`;
  if (!w.cands.has(key)) {
    const g = w.g, R = w.comps[k], list = [], mask = new Uint8Array(g.cost.length), H = nav.CELL / 2;
    const lo = (v, o) => Math.max(0, Math.ceil((v - o - H) / nav.CELL)), hi = (v, o, n) => Math.min(n - 1, Math.ceil((v - o - H) / nav.CELL) - 1);
    for (const r of w.zones.get(gid)?.rects ?? []) for (let y = lo(r.y, g.y0); y <= hi(r.y + r.h, g.y0, g.rows); y++) for (let x = lo(r.x, g.x0); x <= hi(r.x + r.w, g.x0, g.cols); x++) {
      const i = y * g.cols + x;
      if (R[i] && !mask[i]) { mask[i] = 1; list.push(i); }
    }
    w.cands.set(key, { list, mask });
  }
  return w.cands.get(key);
}

// ---- who stands where
const talks = (st) => st === 'attn' || st === 'listo' || st === 'error';
const feetAt = (p) => boxAt(FEET, p.x, p.y);
export const figAt = (p) => boxAt(FIGURE, p.x, p.y);
const crewFigs = (w) => (w.crew ?? []).map((p) => boxAt(MINI, p.x, p.y));   // Task 70: the apprentices the scene seated (w.crew: their feet points)
// where o's feet are for the others: a sleeper on its sleep spot, nobody while inside its house
function standing(w, o) {
  if (o.home === 'inside') return null;
  return o.st === 'dormido' && !o.home ? sleepAt(w, o) : { x: o.x, y: o.y };
}
const benchOf = (o) => (o.bench ? boxAt(BENCH[o.bench], o.x, o.y) : null);
// a rect r as a blocker for a point: every point whose feet box would touch r, shrunk by what the grid grows (nav.FEET)
const zone = (r) => ({ x: r.x - FEET.dx - FEET.w + nav.FEET, y: r.y - FEET.dy - FEET.h + nav.FEET, w: r.w + FEET.w - 2 * nav.FEET, h: r.h + FEET.h - 2 * nav.FEET });
// the dynamic layer for v's plan: whoever stands still and isn't about to leave, and the benches
function still(w, v) {
  const out = [];
  for (const o of w.V.values()) {
    if (o === v) continue;
    const p = !o.path && !o.want && standing(w, o), b = benchOf(o);
    if (p) out.push(zone(feetAt(p)));
    if (b) out.push(zone(b));
  }
  for (const p of w.crew ?? []) out.push(zone(feetAt(p))); // Task 70: the apprentices' feet (the scene sets them)
  return out;
}
// is p free for v's feet: nobody's feet nor bench there
function clearAt(w, v, p) {
  const f = feetAt(p);
  for (const o of w.V.values()) {
    if (o === v) continue;
    const q = standing(w, o), b = benchOf(o);
    if ((q && hit(f, feetAt(q))) || (b && hit(f, b))) return false;
  }
  return !(w.crew ?? []).some((p) => hit(f, feetAt(p)));
}
// the idle ones standing on p (feet touching) move on
function nudge(w, v, p) {
  const f = feetAt(p);
  for (const o of w.V.values()) if (o !== v && o.st === 'idle' && !o.home && !o.path && hit(f, feetAt(o))) o.wait = 0;
}

// ---- planning and walking
// the exact rule the grid's cells approximate with a margin: feet stand STAND px off every footprint and off the soil
// (regions.js cuts both the same way), the body on the island, off the others' feet
const onRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const standBox = (p) => ({ x: p.x - nav.STAND, y: p.y - nav.STAND, w: 2 * nav.STAND, h: 2 * nav.STAND });
const bodyOn = (w, p) => !w.island || onIsland(w.island, bodyBox(Math.round(p.x), Math.round(p.y)));   // as drawn: whole pixels
// where p gets on the grid: its own cell when free, else the nearest free one it reaches in a straight line standing all
// the way (a spot or a door's point can sit in a cell the grid's margin blocks). What p already stands in doesn't count:
// one a new layout left inside a house walks out of it -> the point, or null
function entry(w, v, g, p) {
  const c = nav.cellAt(g, p.x, p.y);
  if (c >= 0 && g.cost[c]) return p;
  const f0 = feetAt(p), s0 = standBox(p), isle = bodyOn(w, p);
  const others = [...w.V.values()].filter((o) => o !== v).flatMap((o) => { const q = standing(w, o), b = benchOf(o); return [...(q ? [feetAt(q)] : []), ...(b ? [b] : [])]; }).filter((r) => !hit(f0, r));
  const blocks = w.blocks.filter((r) => !hit(s0, r) && Math.abs(r.x + r.w / 2 - p.x) < r.w / 2 + 40 && Math.abs(r.y + r.h / 2 - p.y) < r.h / 2 + 40);
  const soil = w.soil.filter((r) => !onRect(r, p));
  const ok = (q) => !blocks.some((r) => hit(standBox(q), r)) && !soil.some((r) => onRect(r, q)) && (!isle || bodyOn(w, q)) && !others.some((r) => hit(feetAt(q), r));
  const near = [];
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    const i = nav.cellAt(g, p.x + dx * nav.CELL, p.y + dy * nav.CELL);
    if (i >= 0 && g.cost[i]) { const q = centerOf(g, i); near.push([Math.hypot(q.x - p.x, q.y - p.y), q]); }
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [d, q] of near) {
    const n = Math.max(1, Math.ceil(2 * d));   // every half pixel
    let good = true;
    for (let k = 1; good && k <= n; k++) good = ok({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n });
    if (good) return q;
  }
  return null;
}
// v stands where no walk reaches its door: no way onto the grid, or only into a pocket cut off from the door's cells
function boxed(w, v) {
  const a = entry(w, v, w.g, v), b = entry(w, v, w.g, homeOf(w, v) ?? v);
  return !a || !b || compOf(w, a) !== compOf(w, b);
}
function plan(w, v, to, kind, extra = []) {
  const g = nav.withBlockers(w.g, [...still(w, v), ...extra]);
  if (kind === 'wander' && nav.clear(g, v, to)) return [{ x: v.x, y: v.y }, { x: to.x, y: to.y }];
  stats.routes++;
  const a = entry(w, v, g, v), b = entry(w, v, g, to), mid = a && b && nav.smooth(g, nav.route(g, a, b));
  if (!mid) return null;
  return [...(a === v ? [] : [{ x: v.x, y: v.y }]), ...mid, ...(b === to ? [] : [{ x: to.x, y: to.y }])];
}
function stop(v) { Object.assign(v, { path: null, want: null, walking: false, settle: false, stuck: 0 }); }
// v sets off to `to`. No route: it stays where it is and tries again on the next event (a wander leg: in a second); it
// never walks through
function go(w, v, to, kind, extra) {
  Object.assign(v, { tx: to.x, ty: to.y, kind, stuck: 0 });
  if (kind === 'home') v.home = 'going';
  const path = plan(w, v, to, kind, extra);
  if (!path) {
    Object.assign(v, { path: null, walking: false, settle: false, want: kind === 'wander' ? null : kind, wantEv: w.ev });
    nudge(w, v, to);
    return false;
  }
  Object.assign(v, { path, leg: 1, want: null, walking: kind === 'wander' || kind === 'move', settle: kind === 'settle' });
  if (to.x !== v.x) v.facing = to.x < v.x ? 'left' : 'right';
  w.ev++;
  return true;
}
// the first one whose feet (or bench) the step to n would touch; a step away from one already touched is free
function bump(w, v, n) {
  const a = feetAt(n), b = feetAt(v);
  for (const o of w.V.values()) {
    if (o === v) continue;
    const p = standing(w, o), q = p && feetAt(p), r = benchOf(o);
    if (q && hit(a, q) && !(hit(b, q) && Math.hypot(n.x - p.x, n.y - p.y) > Math.hypot(v.x - p.x, v.y - p.y))) return o;
    if (r && hit(a, r) && !hit(b, r)) return o;
  }
  return null;
}
// along the path for m px; -> the villager in the way, if any
function advance(w, v, m) {
  while (m > 1e-9 && v.leg < v.path.length) {
    const p = v.path[v.leg], dx = p.x - v.x, dy = p.y - v.y, d = Math.hypot(dx, dy), s = Math.min(d, m);
    if (d < 1e-9) { v.leg++; continue; }
    const n = s === d ? { x: p.x, y: p.y } : { x: v.x + (dx / d) * s, y: v.y + (dy / d) * s }, o = bump(w, v, n);
    if (o) return o;
    if (Math.abs(dx) > 0.01) v.facing = dx < 0 ? 'left' : 'right';
    v.x = n.x; v.y = n.y; m -= s;
    if (s === d) v.leg++;
  }
  return null;
}
// waiting on o: one standing idle in the way moves on; after its patience v replans with o as a blocker (the higher
// id after 0.6 s, the lower one only when the other stays stuck); a wander leg with no way round ends there
function blocked(w, v, o, dt) {
  if (o.st === 'idle' && !o.home && !o.path) o.wait = 0;
  v.stuck = (v.stuck ?? 0) + dt;
  if (v.stuck < (!o.path || v.id > o.id ? 0.6 : 3)) return;
  v.stuck = 0;
  const p = standing(w, o), extra = [...(p ? [zone(feetAt(p))] : []), ...(benchOf(o) ? [zone(benchOf(o))] : [])];
  const path = plan(w, v, { x: v.tx, y: v.ty }, v.kind === 'wander' ? 'move' : v.kind, extra);
  if (path) { v.path = path; v.leg = 1; } else if (v.kind === 'wander' || v.kind === 'move') { stop(v); v.wait = 1 + v.rng() * 2; w.ev++; }
}
function arrive(w, v, t) {
  const kind = v.kind;
  stop(v); w.ev++;
  if (kind === 'home' && v.gone) { w.V.delete(v.id); return; }   // a closed terminal's villager: in, and gone
  if (kind === 'home') { v.home = 'inside'; v.insideUntil = t + 1.2; return; }
  if (kind === 'settle') { v.propAt = t; v.popAt = t; makeRoom(w, v); return; }
  v.wait = 5 + v.rng() * 7;
  // just stopped: sometimes an idle variation (look around) somewhere inside the wait (plan VISUAL QUALITY)
  if (v.rng() < 0.6) v.vari = { at: t + 1 + v.rng() * Math.max(0, v.wait - 3), anim: v.rng() < 0.5 ? 'look' : 'idle' };
}

// ---- where villagers appear and stop
// a free cell of gid's region, near p when given (else drawn), its figure clear of everyone but `self`
function snap(w, gid, rng, p, self) {
  const z = w.zones.get(gid), lot = w.lots.get(gid), mid = (r) => ({ x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) });
  let C = [];
  for (const q of [...(lot?.buildings?.length ? [lot.home] : []), ...z.spots, ...z.rects.map(mid)]) {   // the walkable part of its region
    const k = compOf(w, q);
    if (k >= 0 && (C = cands(w, gid, k).list.map((i) => centerOf(w.g, i))).length) break;
  }
  // ponytail: a region with no free cell at all (squeezed between footprints): its plain points, where it can only stand
  if (!C.length) C = z.rects.flatMap((r) => Array.from({ length: Math.ceil((r.w - 2) / 4) * Math.ceil((r.h - 2) / 4) }, (_, i) => ({ x: r.x + 1 + 4 * (i % Math.ceil((r.w - 2) / 4)), y: r.y + 1 + 4 * Math.floor(i / Math.ceil((r.w - 2) / 4)) })));
  if (!C.length) { const q = nearest(z.rects, p ?? z.rects[0]); return { x: q.x, y: q.y }; }
  // no figure over anyone standing (or about to: a walker's target), nor over an apprentice (geom FIGURE: feet alone let two
  // figures stand one in front of the other)
  const taken = [...[...w.V.values()].flatMap((o) => { const s = o !== self && standing(w, o); return s ? [figAt(s), ...(o.path ? [figAt({ x: o.tx, y: o.ty })] : [])] : []; }), ...crewFigs(w)];
  const ok = (q) => { const f = figAt(q); return !taken.some((r) => hit(f, r)); };
  if (p) {
    let best = null, bd = Infinity;
    for (const q of C) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd && ok(q)) { bd = d; best = q; } }
    return best ?? C[0];
  }
  for (let i = 0; i < 30; i++) { const q = C[Math.floor(rng() * C.length)]; if (ok(q)) return q; }
  return C.find(ok) ?? C[0];
}
// a wander target: a reachable cell of its region 1-2 s away (else anywhere on it), off the avoid points
function pickWander(w, v, avoid) {
  const k = compOf(w, v);
  if (k < 0) return null;
  const C = cands(w, v.gid, k);
  if (!C.list.length) return null;
  const ok = (p) => !crowds(avoid, v, p);
  for (let i = 0; i < 16; i++) {
    const ang = v.rng() * 2 * Math.PI, d = SPEED * (1 + v.rng()), c = nav.cellAt(w.g, v.x + Math.cos(ang) * d, v.y + Math.sin(ang) * d);
    const p = i < 8 ? (c >= 0 && C.mask[c] ? centerOf(w.g, c) : null) : centerOf(w.g, C.list[Math.floor(v.rng() * C.list.length)]);
    if (p && ok(p)) return p;
  }
  return null;
}
// what a wanderer's figure (geom FIGURE) must not stop over: the figures of the busy ones (where they stand and where
// they are headed) and their benches, the sleepers (and 28 px round them: a sleeper hidden from a click), the other idle
// ones (where they stand, or where they are headed), the apprentices. Entries: { id, box } or { id, x, y, r, box }
function avoidList(w) {
  const a = [];
  for (const o of w.V.values()) {
    if (o.home) continue;
    if (o.st === 'dormido') { const s = sleepAt(w, o); if (s) a.push({ x: s.x, y: s.y, id: o.id, r: 28, box: figAt(s) }); }
    else if (o.st !== 'idle') {
      a.push({ id: o.id, box: figAt(o) });
      if (o.path) a.push({ id: o.id, box: figAt({ x: o.tx, y: o.ty }) });
      const b = benchOf(o); if (b) a.push({ id: o.id, box: b });
    } else a.push({ id: o.id, box: figAt(o.path ? { x: o.tx, y: o.ty } : o) });
  }
  for (const box of crewFigs(w)) a.push({ id: null, box });
  return a;
}
// would v's figure at p stand over (or a sleeper's 28 px round) any of `avoid` but its own?
const crowds = (avoid, v, p) => { const f = figAt(p); return avoid.some((a) => a.id !== v.id && ((a.r && Math.hypot(a.x - p.x, a.y - p.y) < a.r) || hit(f, a.box))); };

// Task 68: a closed terminal's villager walks into its house first (v.gone), then it is deleted (arrive); at once when
// it is already inside, with reduced motion, with no house or no way there. GONE_S: one that never gets there goes anyway
const GONE_S = 8;
export function retire(w, list, t, env) {
  const ids = new Set(list.map((x) => x.id));
  for (const [id, v] of w.V) {
    if (ids.has(id) || v.gone) continue;
    const door = homeOf(w, v);
    if (env.frozen || v.home === 'inside' || !door) { w.V.delete(id); w.ev++; continue; }
    if (v.st === 'dormido' && !v.home) { const s = sleepAt(w, v); Object.assign(v, { x: s.x, y: s.y }); }   // up from where it lies
    Object.assign(v, { gone: true, goneAt: t, st: 'idle', vari: null, bench: undefined, benchAsk: null });
    if (v.home !== 'going') { stop(v); if (!go(w, v, door, 'home')) { w.V.delete(id); w.ev++; } }
  }
}
// someone still walking home to be removed (the scene keeps the old town until nobody is)
export const leaving = (w) => [...w.V.values()].some((v) => v.gone);
// Task 68: a new house's villager waits inside it until its house is built, then walks out of its door (comeOut)
export function house(w, id, until) {
  const v = w.V.get(id), d = v && homeOf(w, v);
  if (!d) return;
  stop(v);
  Object.assign(v, { home: 'inside', insideUntil: until, x: d.x, y: d.y, tx: d.x, ty: d.y });
  w.ev++;
}
// the same town moved in its box (a refit): everyone moves with the ground, mid-walk too
export function shift(w, dx, dy) {
  const mv = (p) => { if (p) { p.x += dx; p.y += dy; } };
  for (const v of w.V.values()) {
    v.x += dx; v.y += dy;
    if (v.tx !== undefined) { v.tx += dx; v.ty += dy; }
    if (v.sx !== undefined) { v.sx += dx; v.sy += dy; }
    if (v.propX !== undefined) v.propX += dx;
    if (v.path) { v.path = v.path.map((p) => ({ ...p })); v.path.forEach(mv); }
  }
}

// one villager per terminal: new ones appear in their region, gone ones leave, state changes run transition()
export function sync(w, list, states, t, env) {
  const order = new Map();
  retire(w, list, t, env);
  for (const x of list) {
    const s = states[x.id], st = s?.state && s.state in WORDS ? s.state : 'dormido', z = w.zones.get(x.group);
    const k = order.get(x.group) ?? 0;
    order.set(x.group, k + 1);
    if (!z || !z.rects.length) continue;
    let v = w.V.get(x.id);
    if (!v) {
      const rng = mulberry32(hash(x.id));
      v = { id: x.id, gid: x.group, k, rng, st, tool: null, stAt: t, home: null, facing: 'right', look: look(x.id, env.hairs, env.skins), path: null, want: null, walking: false, wait: rng() * 12 };
      const p = snap(w, x.group, rng);
      Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y });
      w.V.set(x.id, v);
      w.ev++;
    }
    v.k = k; // its spot: the k-th of its group (a terminal that moves keeps its id; its order may change)
    if (v.gid !== x.group) { v.gid = x.group; stop(v); const p = snap(w, x.group, v.rng, v, v); Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y, home: null }); w.ev++; }
    const tool = st === 'working' ? s.tool ?? null : null;
    if (st !== v.st) transition(w, v, v.st, st, t, z, env);
    if (st === 'working' && tool !== v.tool) { v.propAt = t; v.bench = undefined; v.benchAsk = null; w.ev++; } // a new tool: its bench is asked for again
    v.tool = tool;
    if (v.seen !== !!s?.seen) { v.seen = !!s?.seen; w.ev++; } // an error you looked at: its ✗ goes (the attention queue)
    age(w, v, s, st, t, z, env);
  }
  place(w, env);
}
const WORDS = { attn: 1, listo: 1, working: 1, idle: 1, dormido: 1, error: 1 };

// the aging feature (shared/aging.js): v.age (0..4) from the record's context %, v.marks (its compactions), v.slow (the
// stroll's pace); while its session compacts (s.compacting) it walks home and stays in ("writing its memories"), out again
// when it ends. Never while it has a bubble (the "!", "terminó", the error: they always show), asleep, or with env.aging
// false (Opciones)
function age(w, v, s, st, t, z, env) {
  const on = env.aging !== false;
  v.age = on ? stageOf(s?.ctx) : 0; v.marks = on ? s?.compactions ?? 0 : 0; v.slow = SLOW[v.age];
  const c = on && !!s?.compacting && !talks(st) && st !== 'dormido' && !v.gone, was = !!v.compact;   // a bubble (attn, listo, error) stays out
  const door = homeOf(w, v), going = v.home === 'going' && v.kind === 'home';
  // no house of its own to go into (a loose one on the plaza, a door we can't match to a building): it never vanishes. It
  // stays where it stands, still, writing its memories on a scroll (scene.js draws it), seen, hovered and clicked as ever
  const writes = c && !homeBuilding(w, v) && v.home !== 'inside' && !going;
  if (writes && !v.writing) { stop(v); v.vari = null; }
  if (!writes && v.writing) v.wait = 0;   // done: it strolls again
  v.writing = writes;
  v.compact = c;
  if (c !== was) w.ev++;
  if (c) {
    // (again on every sync while it compacts: a state change on the way, transition(), may have sent it to its spot)
    if (writes || v.home === 'inside' || going || !door) return;
    stop(v);
    if (env.frozen) Object.assign(v, { home: 'inside', insideUntil: t, x: door.x, y: door.y, tx: door.x, ty: door.y });
    else go(w, v, door, 'home');
    return;
  }
  if (!was) return;
  if (v.home === 'inside') v.insideUntil = t;   // out of its door as soon as it is clear (update: comeOut)
  else if (going) { stop(v); v.home = null; if (st === 'idle') v.wait = 0; else settle(w, v, z, env); }   // not in yet: turns round
}
// the building villager v lives in (its home door is that building's): its windows light and its chimney smokes while it
// compacts inside (scene.js)
export function homeBuilding(w, v) {
  const l = w.lots.get(v.gid), h = l?.homes?.[v.k] ?? l?.home;
  return h && l.buildings?.find((b) => b.door && b.door.x === h.x && homeDoor({ buildings: [b] }).y === h.y);
}

// after a layout change (spec §5.9): nobody jumps. Each villager's target becomes the same point of its lot's new core
// (its spot if it is a stopped one), and it walks there on the new grid from where it stands; only one left off the new
// island is moved, to the nearest free cell of its region. Reduced motion: everyone placed at once
export function relocate(w, oldL, newL, env) {
  useLayout(w, newL);
  const coreOf = (L) => new Map(L.lots.map((l) => [l.group, l.core ?? { x: l.x, y: 0 }]));
  const a = coreOf(oldL), b = coreOf(newL);
  for (const v of w.V.values()) {
    const z = w.zones.get(v.gid);
    if (!z || !z.rects.length) continue;
    // off the new island, or boxed in with no way to its door (the town shifted under it): moved, the one jump allowed
    const standingUp = v.home !== 'inside' && !(v.st === 'dormido' && !v.home);
    if (!onIsland(w.island, { x: Math.floor(v.x), y: Math.floor(v.y), w: 1, h: 1 }) || (standingUp && boxed(w, v))) { const p = snap(w, v.gid, v.rng, v, v); Object.assign(v, { x: p.x, y: p.y }); }
    const lot = w.lots.get(v.gid);
    if (v.home === 'going' && lot) { go(w, v, homeOf(w, v), 'home'); continue; }
    if (v.home || v.st === 'dormido') continue; // sleepers lie on their lot's spots (place() reads them every frame)
    const s = v.st !== 'idle' ? spotOf(w, v, z) : null, o = a.get(v.gid) ?? { x: 0, y: 0 }, n = b.get(v.gid) ?? o;
    let p = s ? { x: s.x, y: s.y } : { x: n.x + (v.x - o.x), y: n.y + (v.y - o.y) };
    // a cell it can stand and wander from; reduced motion: also off everyone's figure (it never walks off to make room)
    if (!s && v.st === 'idle' && (!(contains(z.rects, p) && w.g.cost[nav.cellAt(w.g, p.x, p.y)] > 0) || (env.frozen && over(w, v, p)))) p = snap(w, v.gid, v.rng, p, v);
    else if (!s && !contains(z.rects, p)) p = nearest(z.rects, p);
    if (!s && v.st !== 'idle') p = freeSpot(w, v, z) ?? p; // a stopped one without a spot looks for a free place again
    if (env.frozen) { stop(v); Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y }); continue; }
    if (p.x === v.x && p.y === v.y) { stop(v); continue; }
    v.bench = undefined; v.benchAsk = null;
    go(w, v, p, v.st === 'idle' ? 'move' : 'settle');
  }
  place(w, env);
}

// would v's figure at p cover someone else's standing figure, or an apprentice?
const over = (w, v, p) => { const f = figAt(p); return [...w.V.values()].some((o) => { if (o === v) return false; const s = standing(w, o); return s && hit(f, figAt(s)); }) || crewFigs(w).some((r) => hit(f, r)); };
export function transition(w, v, from, to, t, z, env) {
  Object.assign(v, { st: to, stAt: t, vari: null, bench: undefined, benchAsk: null });
  w.ev++;
  const lot = w.lots.get(v.gid);
  if (to === 'dormido' && from !== 'dormido') {
    // /exit and friends: walk into the house, then sleep by its door (spec §4.4)
    if (v.home === 'inside') return;   // still inside (it was coming out): it lies down from there
    stop(v);
    if (lot && !env.frozen) go(w, v, homeOf(w, v), 'home');
    return;
  }
  if (to === 'working') v.propAt = t;
  if (talks(to)) v.popAt = t;
  if (from === 'dormido') {
    // waking up: out of its door as soon as nobody stands in it (update), then off to its spot or a free place
    const was = v.home;
    stop(v);
    if (was === 'going') { v.home = null; if (to !== 'idle') settle(w, v, z, env); return; }   // not home yet: it turns round where it is
    if (env.frozen) { const p = snap(w, v.gid, v.rng, (lot && homeOf(w, v)) ?? v, v); Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y, home: null }); return; }
    Object.assign(v, { home: 'inside', insideUntil: t }, lot && { x: homeOf(w, v).x, y: homeOf(w, v).y });
    return;
  }
  if (to !== 'idle') { stop(v); settle(w, v, z, env); }
}
// out of the house when its spot is clear: a sleeper onto its sleep spot, a woken one out of its door
function comeOut(w, v, t, z, env) {
  const p = v.st === 'dormido' ? sleepAt(w, v) : homeOf(w, v) ?? v;
  if (p && !clearAt(w, v, p)) { nudge(w, v, p); v.insideUntil = t + 0.5; return; }
  v.home = null; w.ev++;
  if (v.st === 'dormido') return;
  // reduced motion: an idle one never walks off its door, so it stands at once on the nearest free place
  const q = env.frozen && v.st === 'idle' ? snap(w, v.gid, v.rng, p, v) : p;
  Object.assign(v, { x: q.x, y: q.y, tx: q.x, ty: q.y });
  if (v.st === 'idle') v.wait = 0; else settle(w, v, z, env);
}

// the biggest bubble over a villager at (x, y), and its body with the number plate under the feet (geom.js, spec §6)
export const bubbleBox = (x, y) => boxAt(BUBBLE, x, y);
export const bodyBox = (x, y) => boxAt(BODY, x, y);
export const coversName = (w, x, y) => w.labels.some((p) => hit(bubbleBox(x, y), p));
// what a stopped villager takes around itself: its body and its prop beside it
const busyBox = (x, y) => ({ x: x - 26, y: y - 21, w: 52, h: 34 });

// a stopped villager walks to its own spot (spot k of its group); with no spot for it (a small shallow lot), to the
// nearest free place of its region (its bubble clear of the names and of everyone standing still)
// v's own spot, unless no walk reaches it from where v stands (the generator didn't check: a spot boxed in by a field
// and a pen); then it is lost and v looks for a free place, as one with no spot does
function spotOf(w, v, z) {
  const s = z.spots[v.k];
  if (!s || !w.g) return s ?? null;
  const k = compOf(w, v);
  return k >= 0 && k === compOf(w, s) ? s : null;
}
export function settle(w, v, z, env) {
  if (env.frozen) return;
  const s = spotOf(w, v, z);
  const p = s ? { x: s.x, y: s.y } : free(w, v, v.x, v.y) ? null : freeSpot(w, v, z);
  if (!p || (p.x === v.x && p.y === v.y)) { makeRoom(w, v); return; }
  go(w, v, p, 'settle');
}
// may v stand still at (x, y)? Its bubble clear of the names, its body and bubble clear of everyone standing still
function free(w, v, x, y) {
  const still = [...w.V.values()].filter((o) => o !== v && !o.home && o.st !== 'idle').map((o) => {
    const ox = o.st === 'dormido' ? o.sx ?? o.x : o.tx ?? o.x, oy = o.st === 'dormido' ? o.sy ?? o.y : o.ty ?? o.y;
    return { body: bodyBox(ox, oy), bubble: talks(o.st) ? bubbleBox(ox, oy) : null, busy: o.gid === v.gid && o.st !== 'dormido' ? busyBox(ox, oy) : null };
  });
  return !(talks(v.st) && coversName(w, x, y)) && !w.aprons.some((a) => hit(a, feetAt({ x, y }))) && !still.some((o) => hit(bubbleBox(x, y), o.body) || (o.bubble && hit(o.bubble, bodyBox(x, y))) || (o.busy && hit(o.busy, busyBox(x, y))));
}
function freeSpot(w, v, z) {
  const k = w.g ? compOf(w, v) : -1, R = w.comps[k], walkable = (x, y) => !w.g || (R && R[nav.cellAt(w.g, x, y)] === 1);
  let best = null, bd = Infinity;
  for (const r of z.rects) for (let y = r.y + 2; y < r.y + r.h - 1; y += 4) for (let x = r.x + 2; x < r.x + r.w - 1; x += 4) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && walkable(x, y) && free(w, v, x, y) && onIsland(w.island ?? { x0: -1e9, yb: 1e9, cols: 0, rows: 0, top: [], bottom: [] }, bubbleBox(x, y))) { bd = d; best = { x, y }; }
  }
  if (best || !talks(v.st)) return best;
  // a crowded lot: a bubble still never covers a name
  for (const r of z.rects) for (let y = r.y + 2; y < r.y + r.h - 1; y += 4) for (let x = r.x + 2; x < r.x + r.w - 1; x += 4) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && walkable(x, y) && !coversName(w, x, y)) { bd = d; best = { x, y }; }
  }
  return best;
}
// idle villagers standing where someone just stopped move on
function makeRoom(w, v) {
  const b = busyBox(v.x, v.y);
  for (const o of w.V.values()) if (o !== v && o.gid === v.gid && o.st === 'idle' && !o.path && o.x > b.x && o.x < b.x + b.w && o.y > b.y - 6 && o.y < b.y + b.h + 6) o.wait = 0;
}

// ---- benches (spec §12): a worker's bench appears only where nobody's feet or bench are, off blockers, doors, gates
// and paths. Taken: it waits up to 2 s, then tries the other side once; still taken: it works without one until its next tool
function benchFree(w, v, side) {
  const r = boxAt(BENCH[side], v.x, v.y);
  if ((w.island && !onIsland(w.island, r)) || w.blocks.some((b) => hit(b, r)) || w.soil.some((b) => hit(b, r)) || w.ways.some((b) => hit(b, r))) return false;
  for (const o of w.V.values()) {
    if (o === v) continue;
    const p = standing(w, o), b = benchOf(o);
    if ((p && hit(feetAt(p), r)) || (b && hit(b, r))) return false;
  }
  return true;
}
function bench(w, v, z, t) {
  if (!v.benchAsk) {
    const s = z.spots[v.k], on = s && s.x === v.x && s.y === v.y;
    v.benchAsk = { side: on ? s.side : v.facing === 'left' ? 'left' : 'right', at: t, flipped: false };
  }
  const a = v.benchAsk, take = () => { Object.assign(v, { bench: a.side, benchAsk: null, propAt: t }); w.ev++; };
  if (benchFree(w, v, a.side)) return take();
  if (t - a.at < 2) return;
  if (!a.flipped) { a.side = a.side === 'left' ? 'right' : 'left'; a.flipped = true; if (benchFree(w, v, a.side)) return take(); }
  v.bench = null; v.benchAsk = null;
}

// where a dormido lies: spot k of its lot's sleep spots (beside the doors), then rows on its region: by its own order,
// so one that wakes never moves another sleeper
function sleepAt(w, v) {
  const lot = w.lots.get(v.gid), n = lot?.sleep?.length ?? 0;
  if (v.k < n) return lot.sleep[v.k];
  const a = w.zones.get(v.gid)?.rects.reduce((m, r) => (r.w * r.h > m.w * m.h ? r : m), { w: 0, h: 0 });
  if (!a?.w) return { x: v.x, y: v.y, facing: v.facing };
  const j = v.k - n, cols = Math.max(1, Math.floor((a.w - 8) / 16));
  return { x: a.x + 8 + (j % cols) * 16, y: Math.min(a.y + a.h - 1, a.y + 14 + Math.floor(j / cols) * 24), facing: 'right' };
}
export function sleepSpots(w) {
  const out = new Map();
  for (const v of w.V.values()) if (v.st === 'dormido' && !v.home) out.set(v.id, sleepAt(w, v));
  return out;
}

// what the scene draws: v.sx/v.sy (a dormido's spot, else its position), and a worker's bench side and prop
export function place(w, env) {
  const spots = sleepSpots(w);
  for (const v of w.V.values()) {
    const s = spots.get(v.id);
    if (s) { v.sx = s.x; v.sy = s.y; v.sface = s.facing; } else { v.sx = v.x; v.sy = v.y; v.sface = v.facing; }
    v.dir = 0; v.propX = undefined;
    if (v.st === 'working' && v.bench && !v.path) { v.dir = v.bench === 'left' ? -1 : 1; v.propX = v.x + v.dir * env.tool(v.tool).dx; }
  }
}

// one step of everyone. dtMove: since the last frame (capped); dtWait: real time since the last update (waits must
// count every second, even the ones the loop slept through). -> true while someone walks
export function update(w, dtMove, dtWait, t, env) {
  const mv = Math.min(Math.max(0, dtMove), MAX_STEP);
  let walking = false, avoid = null;
  for (const v of w.V.values()) {
    const z = w.zones.get(v.gid);
    if (!z || !z.rects.length) continue;
    if (v.gone && t - v.goneAt > GONE_S) { w.V.delete(v.id); w.ev++; continue; }
    if (v.home === 'inside') { if (t >= v.insideUntil && !v.compact) comeOut(w, v, t, z, env); continue; }   // compacting: it stays in
    if (v.want && v.wantEv !== w.ev) go(w, v, { x: v.tx, y: v.ty }, v.want);   // no route last time: something changed since
    if (v.path) {
      const o = advance(w, v, SPEED * PACE[v.kind] * (v.kind === 'wander' || v.kind === 'move' ? v.slow ?? 1 : 1) * mv);   // aging: an old one strolls slower
      if (v.leg >= v.path.length) arrive(w, v, t);
      else if (o) blocked(w, v, o, mv);
      else v.stuck = 0;
      if (v.path) walking = true;
      continue;
    }
    if (v.st === 'working' && !v.home && !v.want && v.bench === undefined) bench(w, v, z, t);
    if (v.st !== 'idle' || v.home || v.want || v.writing) continue;   // writing its memories (aging): it stays put
    avoid ??= avoidList(w);
    // reduced motion: an idle one never walks, so one someone now stands over (a sleeper lay down by it, a worker
    // stopped) is placed at once on the nearest free place
    if (env.frozen) {
      if (crowds(avoid, v, v)) { const p = snap(w, v.gid, v.rng, v, v); if (p.x !== v.x || p.y !== v.y) { Object.assign(v, { x: p.x, y: p.y, tx: p.x, ty: p.y }); avoid = null; w.ev++; } }
      continue;
    }
    // one standing where a sleeper just lay down, or over anyone's figure (one stopped in front of it, a bench pulled out,
    // an apprentice seated), moves on now
    if (v.wait > 0 && crowds(avoid, v, v)) v.wait = 0;
    v.wait -= Math.max(0, dtWait);
    if (v.wait > 0) continue;
    const p = pickWander(w, v, avoid);
    if (p && go(w, v, p, 'wander')) { walking = true; avoid = null; } else v.wait = 1;
  }
  place(w, env);
  return walking;
}

// the soonest time something changes without anyone walking: a wait ends, a variation starts, someone leaves the house,
// a bench stops waiting for its side
export function nextWake(w, t, frozen) {
  let at = Infinity;
  for (const v of w.V.values()) {
    if (v.st === 'idle' && !v.path && !v.home && !v.writing && !frozen) at = Math.min(at, t + Math.max(0, v.wait));
    if (v.vari && v.vari.at > t) at = Math.min(at, v.vari.at);
    if (v.home === 'inside' && !v.compact) at = Math.min(at, v.insideUntil);
    if (v.benchAsk) at = Math.min(at, v.benchAsk.at + 2);
  }
  return at;
}

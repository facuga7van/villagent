// The 9 invariants of the village (generator spec §6, organic town spec §8 rule 9), one pure function per rule; port of World.check in
// docs/internal/research/village-mock/scene3.py. Each returns [{ rule, msg, a?, b? }]; check() is their union (empty = legal).
//
// The layout they read (rects are { x, y, w, h }; every coordinate absolute, logical px):
//   ground.island  { x0, yb, cols, rows, top: [n], bottom: [n], cliffRows } (island.js silhouette): per 16 px column, the cells missing at the top / bottom
//   objects   [{ id?, name, kind, x, y, z?, lift?, grp?, pen?, footprint: rect | null, door? }]
//             x, y = the foot; z = draw order (default y); grp = composition group (same grp may overlap);
//             kind: building | part | prop | tree | forest | crop | fence | animal | flat | blades | sky;
//             building.door = { side: 'front' | 'back', rect, apron }; animal.pen = its pen id; fence.grp = its pen id
//   paths     [{ id, x, y, w, h, far, end: { kind: 'door' | 'gate' | 'edge' | 'path' | 'lane', ref } }], the root's id 'plaza' (or 'street')
//   pens      [{ id, rect, inner, gate, front }]
//   lots      [{ group, sleep: [{ x, y, facing }] }]
//   walkAreas { [group]: { rects: [rect], spots: [{ x, y, side, kind }] } }
//   labels    [{ group, name, x, y, w, h }]
// measure.size(name) -> { w, h, foot }: the sprite is centered on x with its foot line `foot` px from its top.
import { hit, touch, grow, boxAt, BUBBLE, BODY, FEET } from './geom.js';
import { inside, notch, NOTCH } from './island.js';
import { chimneyFault } from './sizes.js';
import * as nav from './nav.js';

const v = (rule, msg, a, b) => ({ rule, msg, a, b });
const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const key = (o) => o.id ?? o.name;

function sprite(o, measure) {
  const s = measure.size(o.name);
  if (!s) throw new Error(`unknown sprite ${o.name}`);
  return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
}

const allSpots = (L) => Object.values(L.walkAreas ?? {}).flatMap((w) => w.spots);
const allSleep = (L) => (L.lots ?? []).flatMap((l) => l.sleep ?? []);
const buildings = (L) => L.objects.filter((o) => o.kind === 'building');

// 1: no two footprints overlap unless they share a grp; no footprint (but a fence's) on a path
export function footprints(L) {
  const out = [], F = L.objects.filter((o) => o.footprint);
  F.forEach((a, i) => {
    for (const b of F.slice(i + 1)) if (!(a.grp !== undefined && a.grp === b.grp) && hit(a.footprint, b.footprint)) out.push(v('footprints', `footprints overlap: ${key(a)} / ${key(b)}`, key(a), key(b)));
    if (a.kind !== 'fence') for (const p of L.paths) if (hit(a.footprint, p)) out.push(v('footprints', `footprint on a path: ${key(a)} / ${p.id}`, key(a), p.id));
  });
  return out;
}

// 2: every building has a door; its apron is free and on the path network; a front door (or a back door's apron) stays visible
export function doors(L, measure) {
  const out = [], F = L.objects.filter((o) => o.footprint);
  const standing = [...allSpots(L), ...allSleep(L)];
  const bubbles = allSpots(L).map((s) => boxAt(BUBBLE, s.x, s.y));
  for (const b of buildings(L)) {
    const d = b.door, n = key(b);
    if (!d) { out.push(v('doors', `no door: ${n}`, n)); continue; }
    for (const o of F) if (hit(o.footprint, d.apron)) out.push(v('doors', `apron of ${n} blocked by ${key(o)}`, n, key(o)));
    for (const l of L.labels) if (hit(l, d.apron) || (d.side === 'front' && hit(l, d.rect))) out.push(v('doors', `label ${l.name} over the door/apron of ${n}`, n, l.name));
    for (const s of standing) if (hit(boxAt(FEET, s.x, s.y), d.apron)) out.push(v('doors', `villager spot (${s.x},${s.y}) in the apron of ${n}`, n));
    if (!L.paths.some((p) => hit(p, d.apron))) out.push(v('doors', `door of ${n} not on the path network`, n));
    const target = d.side === 'front' ? d.rect : d.apron;   // a hidden door: what must stay visible is where its path comes out
    const z = b.z ?? b.y, own = b.grp ?? b.id, cover = [   // its own parts (grp = the building) don't count
      ...L.objects.filter((o) => (o.z ?? o.y) > z && o.kind !== 'flat' && !(own !== undefined && o.grp === own)).map((o) => [key(o), sprite(o, measure)]),
      ...standing.filter((s) => s.y > b.y).map((s) => [`villager at (${s.x},${s.y})`, boxAt(BODY, s.x, s.y)]),
      ...bubbles.map((r) => ['a bubble', r]),
    ];
    for (const [what, r] of cover) if (hit(r, target)) out.push(v('doors', `door of ${n} hidden by ${what}`, n, what));
  }
  return out;
}

// the 16 px slab at a path's far end
function farEnd(p) {
  const h = Math.min(16, p.h), w = Math.min(16, p.w);
  return { top: { x: p.x, y: p.y, w: p.w, h }, bottom: { x: p.x, y: p.y + p.h - h, w: p.w, h }, left: { x: p.x, y: p.y, w, h: p.h }, right: { x: p.x + p.w - w, y: p.y, w, h: p.h } }[p.far];
}
// the pixel just past a path's far side
function beyond(p) {
  const cx = p.x + (p.w >> 1), cy = p.y + (p.h >> 1);
  const [x, y] = { top: [cx, p.y - 3], bottom: [cx, p.y + p.h + 2], left: [p.x - 3, cy], right: [p.x + p.w + 2, cy] }[p.far];
  return { x, y, w: 1, h: 1 };
}

// 3: every path reachable from the root (the town's plaza; the old generator's street until Task 67); each far end touches
// what it declares
export function network(L) {
  const out = [], street = L.paths.find((p) => p.id === 'plaza') ?? L.paths.find((p) => p.id === 'street');
  if (!street) return [v('network', 'no plaza')];
  const seen = new Set([street]), todo = [street];
  while (todo.length) { const a = todo.pop(); for (const p of L.paths) if (!seen.has(p) && touch(a, p)) { seen.add(p); todo.push(p); } }
  for (const p of L.paths) {
    if (!seen.has(p)) out.push(v('network', `path ${p.id} not connected to ${street.id === 'plaza' ? 'the plaza' : 'the street'}`, p.id));
    if (p === street) continue;
    const { kind, ref } = p.end ?? {}, far = p.far && farEnd(p);
    let ok = false;
    if (kind === 'door') ok = buildings(L).some((b) => b.id === ref && b.door && far && hit(far, b.door.apron));
    else if (kind === 'gate') ok = L.pens.some((e) => e.id === ref && far && touch(far, e.gate));
    else if (kind === 'edge') ok = !!far && !inside(L.ground.island, beyond(p));
    else if (kind === 'path') ok = L.paths.filter((q) => q !== p && touch(p, q)).length >= 2;
    else if (kind === 'lane') ok = L.paths.some((q) => q !== p && !q.id.startsWith('lane.') && touch(p, q));   // a cross street's arm: off its street
    if (!ok) out.push(v('network', `path ${p.id} ends nowhere (${kind} ${ref ?? ''})`, p.id));
  }
  return out;
}

// 4: fences exist only as pens; a pen has exactly one gate, and the cell in front of it is path
export function fences(L) {
  const out = [], ids = new Set(L.pens.map((e) => e.id)), F = L.objects.filter((o) => o.kind === 'fence');
  for (const o of F) if (!ids.has(o.grp)) out.push(v('fences', `loose fence ${o.name} (${o.x},${o.y})`, o.grp));
  for (const e of L.pens) {
    const gates = F.filter((o) => o.grp === e.id && o.name === 'fence.gate').length;
    if (gates !== 1) out.push(v('fences', `pen ${e.id} has ${gates} gates`, e.id));
    if (!L.paths.some((p) => hit(p, e.front))) out.push(v('fences', `gate of ${e.id} does not face a path`, e.id));
  }
  return out;
}

// 5: every animal stands inside its pen's inner rect, never on a crop
export function animals(L) {
  const out = [], crops = L.objects.filter((o) => o.kind === 'crop' && o.footprint);
  for (const a of L.objects.filter((o) => o.kind === 'animal')) {
    const e = L.pens.find((p) => p.id === a.pen), n = key(a);
    if (!e || !inRect(grow(e.inner, 1), a)) out.push(v('animals', `animal ${n} outside its pen ${a.pen}`, n, a.pen));
    const fp = a.footprint ?? { x: a.x - 6, y: a.y - 4, w: 12, h: 4 };
    for (const c of crops) if (hit(fp, grow(c.footprint, 2))) out.push(v('animals', `animal ${n} in a crop field`, n, key(c)));
  }
  return out;
}

// 6 + 8: only the forest may hang over the island's edge (it keeps its footprint on), and what flies (kind sky) past it;
// mill blades are checked as a disc
export function edges(L, measure) {
  const out = [], sil = L.ground.island, off = (what, r, inset) => { if (!inside(sil, r, inset)) out.push(v('edges', `off the island: ${what}`, what)); };
  for (const o of L.objects) {
    if (o.kind === 'blades') {
      const r = sprite(o, measure), hx = o.x, hy = r.y + (r.h >> 1);
      const ok = inside(sil, { x: hx - 34, y: hy - 34, w: 68, h: 68 }) && [[-47, 0], [47, 0], [0, -47], [0, 47]].every(([dx, dy]) => inside(sil, { x: hx + dx - 1, y: hy + dy - 1, w: 3, h: 3 }));
      if (!ok) out.push(v('edges', `mill blades leave the island: ${key(o)}`, key(o)));
    } else if (o.kind === 'forest') off(key(o), o.footprint);
    else if (o.kind !== 'sky') off(key(o), sprite(o, measure));   // sky: a theme's bat over the void (stream b-themes), no footprint
  }
  for (const l of L.labels) off(`label ${l.name}`, l);
  for (const b of buildings(L)) if (b.door) off(`apron of ${key(b)}`, b.door.apron);
  for (const s of allSpots(L)) { off(`bubble at (${s.x},${s.y})`, boxAt(BUBBLE, s.x, s.y)); off(`villager at (${s.x},${s.y})`, boxAt(BODY, s.x, s.y)); }
  for (const s of allSleep(L)) off(`sleeper at (${s.x},${s.y})`, boxAt(BODY, s.x, s.y));
  for (const p of L.paths) off(`path ${p.id}`, p, 1);
  return out;
}

// 7: labels never overlap each other nor a bubble
export function labels(L) {
  const out = [], bubbles = allSpots(L).map((s) => boxAt(BUBBLE, s.x, s.y));
  L.labels.forEach((a, i) => {
    for (const b of L.labels.slice(i + 1)) if (hit(a, b)) out.push(v('labels', `labels overlap: ${a.name} / ${b.name}`, a.name, b.name));
    for (const r of bubbles) if (hit(a, r)) out.push(v('labels', `label ${a.name} under a bubble at (${r.x},${r.y})`, a.name));
  });
  return out;
}

// every spot and sleep spot inside its group's walk region; no spot's bubble covers another villager
export function spots(L) {
  const out = [], region = (g) => L.walkAreas?.[g]?.rects ?? [];
  const placed = [
    ...Object.entries(L.walkAreas ?? {}).flatMap(([g, w]) => w.spots.map((s) => ({ g, s }))),
    ...(L.lots ?? []).flatMap((l) => (l.sleep ?? []).map((s) => ({ g: l.group, s }))),
  ];
  for (const { g, s } of placed) if (!region(g).some((r) => inRect(r, s))) out.push(v('spots', `spot (${s.x},${s.y}) outside the region of ${g}`, g));
  for (const s of allSpots(L)) {
    const r = boxAt(BUBBLE, s.x, s.y);
    for (const { s: t } of placed) if (t !== s && hit(r, boxAt(BODY, t.x, t.y))) out.push(v('spots', `bubble of (${s.x},${s.y}) covers the villager at (${t.x},${t.y})`));
  }
  return out;
}

// 9: a chimney stands over a plain ('p') wall column of its building, not the door's, and no other plain column is farther
// from the door (spec §8); a house with no plain column has none
export function chimneys(L, measure) {
  const out = [];
  for (const c of L.objects.filter((o) => o.name.startsWith('part.chimney'))) {
    const b = buildings(L).find((o) => o.id === c.grp), f = chimneyFault(b, c.x, measure);
    if (f?.faults[0] === 'nowall') out.push(v('chimneys', `chimney ${key(c)} on ${b ? key(b) : 'no building'}, which has no plain wall column`, key(c)));
    else if (f) out.push(v('chimneys', `chimney of ${key(b)} over column ${f.col} of '${b.wall}' (${f.faults.join(', ')}), door at column ${f.door}`, key(b)));
  }
  return out;
}

// 9b (Task 68 follow-up): the island is one landmass: neither edge bites into it deeper than NOTCH cells (island.js fill)
export function landmass(L) {
  const I = L.ground.island, out = [];
  for (const [edge, a] of [['top', I.top], ['bottom', I.bottom]]) { const n = notch(a); if (n > NOTCH) out.push(v('landmass', `the island's ${edge} edge bites ${n} cells in (at most ${NOTCH})`, edge)); }
  return out;
}

export const check = (L, measure) => [
  ...footprints(L), ...doors(L, measure), ...network(L), ...fences(L), ...animals(L), ...edges(L, measure), ...labels(L), ...spots(L), ...chimneys(L, measure), ...landmass(L),
];

// 10 (the town, Task 67): every spot, sleep spot and door (Task 69) is reachable on the walk grid villagers use (nav.grid with the whole
// body on the island, soil and footprints blocked): its cell, or the nearest free one within 3 cells (villagers.js
// freeCell: a spot stands 2 px off a footprint, which the grid's margin may close), is in the plaza's component. Not
// part of check(): a stamp alone on its box island has no plaza
export function reach(L) {
  const g = nav.grid({ ground: L.ground, objects: L.objects, paths: L.paths, decals: L.decals ?? L.ground.decals ?? [] }, { body: BODY });
  const free = (p) => {
    let best = -1, bd = Infinity;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const i = nav.cellAt(g, p.x + dx * nav.CELL, p.y + dy * nav.CELL);
      if (i < 0 || !g.cost[i]) continue;
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const plaza = L.paths.find((p) => p.id === 'plaza');
  if (!plaza) return [v('reach', 'no plaza')];
  const c = free({ x: plaza.x + (plaza.w >> 1), y: plaza.y + (plaza.h >> 1) });
  const R = c >= 0 ? nav.reachable(g, { x: g.x0 + nav.CELL * (c % g.cols) + 2, y: g.y0 + nav.CELL * Math.floor(c / g.cols) + 2 }) : new Uint8Array(g.cost.length);
  const out = [];
  for (const [what, s] of [...allSpots(L).map((s) => ['spot', s]), ...allSleep(L).map((s) => ['sleep spot', s])]) {
    const i = free(s);
    if (i < 0 || !R[i]) out.push(v('reach', `${what} (${s.x},${s.y}) not reachable from the plaza`));
  }
  // Task 69: every door can be walked to (a villager goes in and out by it): some cell of its apron is reachable
  for (const b of buildings(L)) {
    const a = b.door?.apron;
    if (!a) continue;
    let ok = false;
    for (let y = a.y; !ok && y < a.y + a.h; y += nav.CELL) for (let x = a.x; !ok && x < a.x + a.w; x += nav.CELL) { const i = nav.cellAt(g, x + 2, y + 2); ok = i >= 0 && !!R[i]; }
    if (!ok) out.push(v('reach', `the door of ${key(b)} not reachable from the plaza`, key(b)));
  }
  return out;
}

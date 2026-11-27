// Where things go in the village: THE layout interface the scene reads. The generator (village/generate.js) lays the town
// once per groups and terminals; this file fits it to a box (the fit ladder, organic town spec §7) and moves it there.
//   prepare(groups, terminals, seed, measure, env) -> the town (env.season: its crops and flowers, Task 52) (generate's result; .cut() = the same town with no meadow around
//              what is built: the town's meadow is already under a cell, so cutting it to one would cut nothing)
//   ladder(box, T) -> { S, w, h, crop, pan, need }. box = pickScale's { boxW, boxH, scaleFactor, figureH, size }:
//              1. the largest S in the villager-size range where the island fits;  2. else the cut island at such an S;
//              3. else the floor scale (a 24 DIP villager) with the cut island's need reported (main grows the box) and
//              4. pan: until the box grows, the scene centers the active neighborhood and cuts the rest. S 0: too small
//              for anything (strip only)
//   place(T, fit, { focus, full, measure, offset }) -> the layout in window space (w x h logical px):
//   width      = w, height = h (the scene scrolls over a bigger one: pan)
//   ground     [{ name, x, y, w?, h?, sx?, sy? }]: flat tiles, top-left, in paint order (island cells, their texture,
//              path dirt and its grass fringe, soil); w/h/sx/sy = a part of the tile (a fringe strip)
//   objects    [{ name, kind, x, y, z?, lift?, anim?, group?, footprint, flip }]: things that stand, by their FOOT point
//   walkAreas  { [groupId]: { rects: [rect], spots: [{ x, y, side, kind }] } }: where a villager may walk and its group's
//              spots (villager k of the group owns spot k: its k-th terminal's plot)
//   lots       [{ group, x, w, core: { x, y }, buildings: [{ id, name, x, y, door, apron, main, rect }], pens: [rect],
//              sleep: [{ x, y, facing }], homes: [{ x, y }] }]: one per group; sleep and homes by its terminals' order
//   labels     [{ group, x, y, w, h, name, foot }]: on each hall's roof; name cut with … to its plate; foot = its sort y
//   offset     where the town's origin (the plaza's well) lands in the window (opts.offset: held there, Task 68: a town
//              that grew in the same box keeps every house where it was); island, bounds (what it draws: the island and every
//              sprite past it, EDGE px clear), need, scale, crop, pan
//   layout(groups, terminals, box, seed, measure, opts) = the three at once (tests, tools)
// Pure: no DOM, no art. measure = { size, text, roof, catalog: the stamps.json data }.
import { generate, cropped } from './village/generate.js';
import { load } from './village/stamps.js';
import { pickScale, floorScale } from './scale.js';

const catalogs = new WeakMap();   // stamps.json data -> its frozen catalog, loaded once
const catalogOf = (json) => { if (!catalogs.has(json)) catalogs.set(json, load(json)); return catalogs.get(json); };

export function prepare(groups, terminals, seed, measure, env = {}) {
  const T = generate(groups, terminals, seed, measure, catalogOf(measure.catalog), env);
  let cut = null;
  return { ...T, cut: () => (cut ??= cropped(T, measure, 0)) };
}

export function ladder(box, T) {
  const at = (need) => pickScale({ ...box, need: { minW: need.w, minH: need.h } }), floor = floorScale(box.scaleFactor, box.figureH, box.size);
  const a = at(T.need);
  if (a.S >= floor) return { ...a, crop: false, pan: false, need: T.need };
  const need = T.cut().need, b = at(need);
  if (b.S >= floor) return { ...b, crop: true, pan: false, need };
  const w = Math.floor(Math.round(box.boxW * box.scaleFactor) / floor), h = Math.floor(Math.round(box.boxH * box.scaleFactor) / floor);
  return w >= 64 && h >= 64 ? { S: floor, w, h, crop: true, pan: true, need } : { S: 0, w: 0, h: 0, crop: true, pan: true, need };
}

// a name cut with … until its plate fits w
function fit(name, w, text) {
  let n = name;
  while (n.length > 1 && text(n) > w) n = `${n.slice(0, n.endsWith('…') ? -2 : -1)}…`;
  return n;
}

// what the town draws (B: its bounds) at rest on the box's bottom, centered across it; when it pans, the focus group's
// hall in the middle, the town's edges never inside the box
function offsetOf(B, need, w, h, pan, core) {
  const left = B.x, top = B.y;
  const clamp = (v, lo, hi) => Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), v));
  let ox = Math.round((w - need.w) / 2) - left, oy = h - need.h - top;
  if (pan && core && need.w > w) ox = clamp(Math.round(w / 2 - core.x), w - (left + need.w), -left);
  if (pan && core && need.h > h) oy = clamp(Math.round(h / 2 - core.y), h - (top + need.h), -top);
  return { x: ox, y: oy };
}

export function place(T0, f, opts = {}) {
  const T = f.crop ? T0.cut() : T0, { w, h } = f;
  const core = T.lots.find((l) => l.group === opts.focus)?.core ?? T.lots[0]?.core;
  const { x: dx, y: dy } = opts.offset ?? offsetOf(T.bounds, T.need, w, h, f.pan, core);
  const r = (q) => q && { ...q, x: q.x + dx, y: q.y + dy }, pt = r;
  const door = (d) => d && { ...d, x: d.x + dx, y: d.y + dy, rect: r(d.rect), apron: r(d.apron) };
  const obj = (o) => ({ ...o, x: o.x + dx, y: o.y + dy, ...(o.z !== undefined && { z: o.z + dy }), footprint: r(o.footprint), ...(o.door && { door: door(o.door) }), flip: false });
  const lots = T.lots.map((l) => ({ ...l, x: l.x + dx, core: pt(l.core), sleep: l.sleep.map(pt), homes: l.homes.map(pt), pens: l.pens.map(r),
    buildings: l.buildings.map((b) => { const o = obj(b), s = opts.measure.size(o.name); return { ...o, apron: r(b.apron), rect: { x: o.x - (s.w >> 1), y: o.y - s.foot, w: s.w, h: s.h } }; }) }));
  const halls = new Map(lots.map((l) => [l.group, l.buildings.find((b) => b.main)]));
  const labels = T.labels.map((l) => ({ ...r(l), name: fit(l.name, l.w, opts.measure.text), foot: (halls.get(l.group)?.y ?? l.y + dy) + 0.5 }));
  const island = { ...T.ground.island, x0: T.ground.island.x0 + dx, yb: T.ground.island.yb + dy };
  // window mode (Facu's gate: a floating island, never on a field): the pack's sea under the whole window first, its 64 px
  // tile laid from the town's origin so it never slides under the town
  const under = [];
  if (opts.full) for (let y = (dy % 64) - 64; y < h; y += 64) for (let x = (dx % 64) - 64; x < w; x += 64) under.push({ name: 'island.sea', x, y });
  const ground = [...under, ...T.ground.tiles.flatMap((t) => (t.over ? [r(t), { name: t.over, x: t.x + dx, y: t.y + dy }] : [r(t)])), ...T.ground.decals.map(r)];
  return {
    width: w, height: h, ground, objects: T.objects.map(obj), lots, labels, island, backdrop: !!opts.full,
    walkAreas: Object.fromEntries(Object.entries(T.walkAreas).map(([g, a]) => [g, { rects: a.rects.map(r), spots: a.spots.map(r) }])),
    paths: T.paths.map(r), pens: T.pens.map((p) => ({ ...p, rect: r(p.rect), inner: r(p.inner), gate: r(p.gate), front: r(p.front) })),
    offset: { x: dx, y: dy }, bounds: r(T.bounds), need: f.need, scale: f.S, crop: f.crop, pan: f.pan, decals: T.ground.decals.map(r),
  };
}

export function layout(groups, terminals, box, seed, measure, opts = {}) {
  const T = prepare(groups, terminals, seed, measure);
  return place(T, ladder(box, T), { ...opts, measure });
}

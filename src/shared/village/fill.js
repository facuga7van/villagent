// Backfill (spec §5.6, §5.8, §5.9): what fills the island around the stamps and is the only thing that changes with its
// size. Every piece has a slot and an index, drawn from rngFor(seed, group, slot, index) at a place measured from its
// lot's core, so growing the island only adds indexes and shrinking takes the last ones away. A piece that doesn't fit
// is left out, never forced. Pure.
//
// world: { profile, sil, ys, lots: [{ group, x, w }], placed: [{ group, x, y, e }], objects, paths, pens, labels, decals,
//          spots, sleep } (absolute); each filler returns new objects (with `slot` = 'kind:row:index') and adds nothing to world
import { hit, grow, boxAt, place, rngFor, BODY, BUBBLE, discHits } from './geom.js';
import { inside } from './island.js';
import { spotSpan } from './regions.js';

const CELL = 16;
export const forestRows = (back) => (back <= 100 ? 1 : back <= 130 ? 2 : 3);
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const grassTop = (sil, x) => { const c = Math.max(0, Math.min(sil.cols - 1, Math.floor((x - sil.x0) / CELL))); return sil.yb - CELL * (sil.rows - sil.top[c]); };
const FLATS = ['flat.tuft1', 'flat.tuft2', 'flat.tuft3', 'flat.tuft4', 'flat.clover1', 'flat.clover2', 'flat.grass1', 'flat.grass2', 'flat.sprout', 'flat.blue2', 'flat.blueL', 'flat.red2', 'flat.redL', 'flat.white2', 'flat.daisy', 'flat.daisyL'];
const MUSH = ['flat.mushroomBlue1', 'flat.mushroomBlue2', 'flat.mushroomBlue3', 'flat.mushroomRed'];

// what a new sprite must leave alone: footprints and paths under its own footprint; labels, doors, aprons, pens, standing
// villagers and every other sprite but the flats and the forest under its crown
function guard(world, measure) {
  const objs = world.objects, F = objs.filter((o) => o.footprint).map((o) => o.footprint);
  const crowns = [...world.labels, ...objs.filter((o) => o.door).flatMap((o) => [o.door.rect, o.door.apron]), ...world.pens.map((p) => p.rect),
    ...[...world.spots, ...world.sleep].flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y)]),
    ...objs.filter((o) => o.kind !== 'flat' && o.kind !== 'forest').map((o) => sprite(o, measure))];
  const feet = [...world.spots, ...world.sleep].map((s) => ({ x: s.x, y: s.y, w: 1, h: 1 }));
  return {
    F, crowns, feet,
    ok(o, r, extra = []) {
      if (o.footprint && (F.some((f) => hit(f, o.footprint)) || world.paths.some((p) => hit(p, o.footprint)) || feet.some((p) => hit(grow(o.footprint, 2), p)))) return false;
      return ![...crowns, ...extra].some((k) => hit(k, r));
    },
    // trees overlap like trees do: one only reserves its footprint, so a later index never depends on an earlier crown
    add(o) { if (o.footprint) F.push(o.footprint); },
  };
}

// the forest: per lot, trees every 19 px 15-20 px in from the back edge (rows 13 px apart, as in the mockup), outward from the core (index 0 at its middle,
// then left, right, left …), 15 % gaps, 1-3 rows by the depth of the back yard. Shallow: never behind a building
export function forest(world, seed, measure) {
  const { sil, ys, profile } = world, rows = forestRows(ys - (sil.yb - CELL * sil.rows)), g = guard(world, measure), out = [];
  const B = world.objects.filter((o) => o.kind === 'building'), roads = world.paths.filter((p) => p.end?.kind === 'edge');
  // a forest tree may stand behind roofs, props and labels (they draw over it: the mockup's band behind the houses), but it
  // never covers what is drawn before it, never roots under a label or a house, and keeps its crown off pens and doors
  const drawn = world.objects.filter((o) => o.kind !== 'flat' && o.kind !== 'forest').map((o) => [o.y, sprite(o, measure)]);
  const standing = [...world.spots, ...world.sleep].map((t) => [t.y, boxAt(BODY, t.x, t.y)]);
  const roots = [...world.labels, ...B.map((b) => sprite(b, measure))], fixed = [...world.pens.map((p) => grow(p.rect, 2)), ...world.objects.filter((o) => o.door).flatMap((o) => [o.door.rect, o.door.apron])];
  const hubs = world.objects.filter((o) => o.kind === 'blades').map((o) => { const r = sprite(o, measure); return { x: o.x, y: r.y + (r.h >> 1) }; });
  const swept = (r) => hubs.some((h) => discHits(h, r));   // lint M1
  const behind = (o, s) => !swept(s) && g.ok({ ...o }, { x: 0, y: -1e6, w: 0, h: 0 }) && !roots.some((r) => hit(r, o.footprint)) && !fixed.some((r) => hit(r, s))
    && ![...drawn, ...standing].some(([y, r]) => y < o.y && hit(r, s));
  for (const lot of world.lots) {
    const p = world.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const cx = p.x + (p.e.w >> 1);
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2 * Math.ceil(lot.w / 19) + 2; k++) {
      const rng = rngFor(seed, lot.group, 'forest', r, k), off = k === 0 ? 0 : (k % 2 ? -1 : 1) * 19 * Math.ceil(k / 2);
      const x = cx + off + (r % 2 ? 9 : 0) + Math.floor(rng() * 7) - 3, name = rng() < 0.7 ? 'tree.oak' : 'tree.fir', gap = rng() < 0.15, dy = 15 + Math.floor(rng() * 6);
      if (gap || x < lot.x || x >= lot.x + lot.w) continue;
      const o = place(name, x, grassTop(sil, x) + dy + 13 * r, measure, { kind: 'forest', group: lot.group, slot: `forest:${r}:${k}` }), s = sprite(o, measure);
      if (!inside(sil, o.footprint) || roads.some((q) => hit(q, s))) continue;
      if (profile !== 'deep' && B.some((b) => { const t = sprite(b, measure); return s.x < t.x + t.w && t.x < s.x + s.w && o.y < b.y; })) continue;
      if (!behind(o, s)) continue;
      g.add(o); out.push(o);
    }
  }
  return out;
}

// groves: clusters of 3-7 trees of mixed kinds with bushes, stumps and a mushroom at their edge, one per ~9000 px² of the
// lot outside its stamp's box (the side margins and the strips behind and in front of it), the k-th centered within
// 96 + 40k px of the core's middle, never in the stamp's box; centers keep 64 px apart, so open meadows stay between them.
// A cluster that can't plant 3 trees is left out whole. The crowns keep off labels, doors, aprons, pens, villagers, props
// and the forest. `centers` carries the clusters already planted (a second pass adds more, never on top of them)
const TREES = ['tree.oak', 'tree.oak', 'tree.fir', 'tree.pine', 'tree.pineL'], EDGE = ['prop.bush', 'prop.bushS', 'prop.stump', 'prop.log', 'prop.bushS', 'prop.rockA'];
export function groves(world, seed, measure, pass = 1, centers = []) {
  const { sil, ys } = world, g = guard(world, measure), out = [], top = sil.yb - CELL * sil.rows;
  g.crowns.push(...world.objects.filter((o) => o.kind === 'forest').map((o) => sprite(o, measure)));
  for (const lot of world.lots) {
    const p = world.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const [c0, c1] = spotSpan(p, world.counts?.[lot.group] ?? 0), stampBox = grow({ x: c0, y: p.y - p.e.back, w: c1 - c0, h: p.e.back + 16 + p.e.front }, 8);
    const n = Math.floor((lot.w * (sil.yb - top) - stampBox.w * stampBox.h) / 9000), mid = (c0 + c1) >> 1;
    for (let k = (pass - 1) * n; k < pass * n; k++) {
      const rng = rngFor(seed, lot.group, 'grove', k), cx = mid + Math.round((rng() * 2 - 1) * (96 + 40 * k)), cy = top + 44 + Math.floor(rng() * (sil.yb - top - 60));
      if (cx < lot.x + 8 || cx >= lot.x + lot.w - 8 || Math.abs(cy - ys - 8) < 40 || hit(stampBox, { x: cx, y: cy, w: 1, h: 1 }) || centers.some((c) => Math.hypot(c.x - cx, c.y - cy) < 64)) continue;
      const save = g.F.length, mine = [], m = 3 + Math.floor(rng() * 5);
      let reach = 0;
      for (let i = 0; i < m; i++) {
        const ang = i * 2.4 + rng() * 0.6, rad = i ? 8 + 7 * Math.sqrt(i) + rng() * 3 : 0, name = TREES[Math.floor(rng() * TREES.length)];
        const o = place(name, Math.round(cx + Math.cos(ang) * rad * 1.4), Math.round(cy + Math.sin(ang) * rad * 0.7), measure, { group: lot.group, slot: `grove:${i}:${k}` }), s = sprite(o, measure);
        if (!inside(sil, s) || !g.ok(o, s)) continue;
        g.add(o); mine.push(o); reach = Math.max(reach, rad);
      }
      if (mine.length < 3) { g.F.length = save; continue; }
      for (let i = 0, e = 1 + Math.floor(rng() * 3); i < e; i++) {   // the edge: bushes, a stump, a log
        const ang = rng() * 2 * Math.PI, o = place(EDGE[Math.floor(rng() * EDGE.length)], Math.round(cx + Math.cos(ang) * (reach + 14) * 1.4), Math.round(cy + 6 + Math.sin(ang) * (reach + 10) * 0.7), measure, { group: lot.group, slot: `grove:${m + i}:${k}` }), s = sprite(o, measure);
        if (inside(sil, s) && g.ok(o, s)) { g.add(o); mine.push(o); }
      }
      const t = mine[Math.floor(rng() * mine.length)], mu = place(MUSH[Math.floor(rng() * MUSH.length)], t.x + 9, t.y + 3, measure, { group: lot.group, slot: `grove:9:${k}`, z: 0 }), ms = sprite(mu, measure);
      if (inside(sil, ms) && !world.paths.some((q) => hit(q, ms)) && !g.F.some((f) => hit(f, ms))) mine.push(mu);
      centers.push({ x: cx, y: cy });
      out.push(...mine);
    }
  }
  return out;
}

// flowers and tufts: flat (no footprint), on free walkable grass, 8 px off every apron and off the paths; one per
// ~2500 px² of the lot, the k-th within 40 + 6k px of its core
export function flats(world, seed, measure) {
  const { sil } = world, out = [], top = sil.yb - CELL * sil.rows;
  const aprons = world.objects.filter((o) => o.door).map((o) => grow(o.door.apron, 8));
  const block = [...world.objects.filter((o) => o.footprint).map((o) => grow(o.footprint, 2)), ...world.objects.filter((o) => o.kind === 'building').map((o) => sprite(o, measure)), ...world.pens.map((p) => p.rect), ...world.paths, ...aprons, ...(world.decals ?? []).map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }))];
  for (const lot of world.lots) {
    const p = world.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const cx = p.x + (p.e.w >> 1), n = Math.floor((lot.w * (sil.yb - top)) / 2500);
    for (let k = 0; k < n; k++) {
      const rng = rngFor(seed, lot.group, 'flat', k), x = cx + Math.round((rng() * 2 - 1) * (40 + 6 * k)), y = top + 20 + Math.floor(rng() * (sil.yb - top - 26));
      const name = FLATS[Math.floor(rng() * FLATS.length)];
      if (x < lot.x || x >= lot.x + lot.w) continue;
      const o = place(name, x, y, measure, { group: lot.group, slot: `flat:0:${k}`, z: 0 }), s = sprite(o, measure);
      if (!inside(sil, s) || block.some((b) => hit(b, s))) continue;
      block.push(s); out.push(o);
    }
  }
  return out;
}

// ---- Task 46b: what claims the margins, in this order: neighbors, field columns, extra pens, extra props (then groves)

// houses by terminal count (spec §4), minus the buildings the stamp already has besides its main one
export const neighborCount = (count, stamp) => Math.max(0, (count <= 1 ? 0 : count <= 3 ? 1 : count <= 6 ? 2 : 3) - stamp.buildings.filter((b) => !b.main).length);

// density = visible coverage: the share of walkable grass (the island minus its paths) under some sprite, on a 4 px grid
export function coverage(L, measure) {
  // the grid starts at or before the island (a town has negative coordinates), on a multiple of C: same cells either way
  const s = L.ground.island, C = 4, ox = Math.min(0, C * Math.floor((s.x0 - 64) / C)), oy = Math.min(0, C * Math.floor((s.yb - CELL * s.rows - 64) / C));
  const cols = Math.ceil((s.x0 + CELL * s.cols + 64 - ox) / C), rows = Math.ceil((s.yb + 8 - oy) / C), on = new Uint8Array(cols * rows);
  for (const o of L.objects) {
    const r = sprite(o, measure);
    for (let cy = Math.max(0, Math.floor((r.y - oy) / C)); cy < Math.min(rows, Math.ceil((r.y + r.h - oy) / C)); cy++)
      for (let cx = Math.max(0, Math.floor((r.x - ox) / C)); cx < Math.min(cols, Math.ceil((r.x + r.w - ox) / C)); cx++) on[cy * cols + cx] = 1;
  }
  let grass = 0, covered = 0;
  for (let c = 0; c < s.cols; c++) {
    const y0 = s.yb - CELL * (s.rows - s.top[c]), y1 = s.yb - CELL * s.bottom[c];
    for (let y = y0 + 2; y < y1; y += C) for (let x = s.x0 + CELL * c + 2; x < s.x0 + CELL * (c + 1); x += C) {
      if (L.paths.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h)) continue;
      grass++;
      if (on[Math.floor((y - oy) / C) * cols + Math.floor((x - ox) / C)]) covered++;
    }
  }
  return covered / grass;
}

// a crop plot: cols x rows crops (11 px apart, odd rows 3 px over, rows 12 px apart) with their soil, at its top-left crop
function plot(x, y, cols, rows, kinds, measure, extra) {
  const objects = [], decals = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cx = x + 11 * c + (r % 2) * 3, cy = y + 12 * r;
    objects.push(place(`crop.${kinds[r % kinds.length]}.5`, cx, cy, measure, extra));
    decals.push({ name: 'decal.soil1', x: cx - 8, y: cy - 9 });
  }
  return { objects, decals };
}
const CROPS = ['wheat', 'cabbage', 'carrot', 'pumpkin', 'kale', 'potato', 'beetroot', 'parsnip', 'radish', 'cauliflower'];
const kindsOf = (stamp, rng) => { const own = [...new Set(stamp.crops.flatMap((c) => c.kinds))]; return Array.from({ length: 4 }, () => (own.length ? own : CROPS)[Math.floor(rng() * (own.length || CROPS.length))]); };

// x positions for a box w wide in a lot's margins, nearest the core first (left, right, left ...), 4 px apart
function slots(lot, [c0, c1], w, taken) {
  const out = [], free = (x) => x >= lot.x && x + w <= lot.x + lot.w && !taken.some(([a, b]) => x < b + 2 && a < x + w + 2);
  for (let d = 2; d < lot.w; d += 4) for (const x of [c0 - d - w, c1 + d]) if (free(x)) out.push(x);
  return out;
}
// a lot's core for the margins: the span its workspots live in (spots keep body, bubble and bench inside it)
const coreOf = (ctx, p) => spotSpan(p, ctx.counts[p.group] ?? 0);

// ctx: { profile, ys, box (the island's whole rows, end corners kept), lots, placed (the stamps, with .stamp), labels, avoid (spots' boxes),
//        measure, seed, catalog, counts, expand(stamp, group) -> lot-local pieces, at (stamps.js), pen and stock (pens.js) }
// what a new piece must leave alone before the paths exist: footprints, building sprites, paths and pens, doors and aprons
function preGuard(ctx, extra) {
  const { measure } = ctx, all = [...ctx.placed, ...extra].map((p) => ctx.at(p.e, p.x, p.y, p.group));
  return {
    F: all.flatMap((a) => a.objects.filter((o) => o.footprint).map((o) => o.footprint)),
    S: all.flatMap((a) => a.objects.filter((o) => o.kind === 'building').map((o) => sprite(o, measure))),
    P: all.flatMap((a) => [...a.paths, ...a.pens.map((q) => q.rect)]),
    A: [...all.flatMap((a) => a.objects.filter((o) => o.door).flatMap((o) => [o.door.rect, o.door.apron])), ...(ctx.avoid ?? [])],   // + the villagers' spots
    street: { x: -1e4, y: ctx.ys, w: 2e4, h: 16 },
  };
}

// neighbors: role 'neighbor' stamps beside the main building (back row) first, then in the front row (deep only), in the
// margins nearest the core, each with its own door path. -> placed entries { group: '<g>.n<i>', owner, x, y, e }
export function neighbors(ctx) {
  const out = [], N = ctx.catalog.filter((s) => s.role === 'neighbor');
  const back = N.filter((s) => s.buildings[0].y < 0), front = N.filter((s) => s.buildings[0].y > 0);
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    for (let i = 0; i < neighborCount(ctx.counts[lot.group] ?? 0, p.stamp); i++) {
      const rng = rngFor(ctx.seed, lot.group, 'neighbor', i);
      const rows = [back[Math.floor(rng() * back.length)], ...(ctx.profile === 'deep' ? [front[Math.floor(rng() * front.length)]] : [])];
      const core = coreOf(ctx, p), taken = [core, ...out.filter((q) => q.owner === lot.group).map((q) => [q.x, q.x + q.e.w])];
      const found = rows.some((s) => {
        const e = ctx.expand(s, lot.group);
        return slots(lot, core, e.w, taken).some((x) => {
          const cand = { group: `${lot.group}.n${i}`, owner: lot.group, x, y: ctx.ys, e, stamp: s }, g = preGuard(ctx, out), a = ctx.at(e, x, ctx.ys, cand.group);
          const mine = [...a.objects.filter((o) => o.footprint).map((o) => o.footprint), ...a.paths, ...a.objects.filter((o) => o.door).map((o) => o.door.apron)];
          if (mine.some((r) => [...g.F, ...g.P, ...g.A].some((f) => hit(f, r)))) return false;
          if (a.objects.map((o) => sprite(o, ctx.measure)).some((r) => [...g.S, ...ctx.labels, ...(ctx.avoid ?? [])].some((t) => hit(t, r)) || !inside(ctx.box, r))) return false;
          out.push(cand);
          return true;
        });
      });
      if (!found) break;   // no room for this one: none for the next either
    }
  }
  return out;
}

// extra pens: one per 64 px of margin (cap 2), 3-4 columns, 2-3 rows (deep), at a drawn depth (a second one 40 px deeper), in front of
// the street with their branch from it, stocked, and a crop plot against them on the side away from the core (when one fits)
export function extraPens(ctx, taken, exitsAt = []) {
  const out = [], { measure } = ctx;
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const core = coreOf(ctx, p), margin = lot.w - (core[1] - core[0]) - taken.filter((q) => q.owner === lot.group).reduce((a, q) => a + q.e.w, 0);
    for (let k = 0; k < Math.min(2, Math.floor(margin / 64)); k++) {
      const rng = rngFor(ctx.seed, lot.group, 'xpen', k), deep = ctx.profile === 'deep';
      const cols = 3 + (rng() < 0.4 ? 1 : 0), rows = deep ? 2 + Math.floor(rng() * 2) : 2, y = deep ? 40 + 16 * Math.floor(rng() * 4) + 40 * k : 24, W = 16 * cols;
      const pc = 2 + Math.floor(rng() * 2), pr = Math.max(2, Math.floor((16 * rows - 4) / 12)), pw = 11 * (pc - 1) + 19, kinds = kindsOf(p.stamp, rng);
      // the plot against the pen on the side away from the core (its soil 2 px under the rail's cell), the gate in the
      // straight run next to it: the branch passes 14 px from the soil, so the plot is reached (lint C4). Where neither
      // fits, the pen alone: a plot below it would be 30 px from any branch
      const shape = (where) => {
        const pn = ctx.pen({ id: `xp${k}`, x: where === 'left' ? pw - 2 : 0, y, cols, rows, gate: { side: 'top', col: where === 'left' ? 1 : cols - 2 } }), animals = ctx.stock(pn, undefined, ctx.seed, lot.group);
        const pl = where === 'alone' ? { objects: [], decals: [] } : plot(where === 'right' ? W + 6 : 8, y + 14, pc, pr, kinds, measure, { slot: `xpen:1:${k}` });
        return { w: where === 'alone' ? W : W + pw - 2, back: 0, front: y + 16 * rows, alone: where === 'alone', decals: pl.decals,
          objects: [...pn.objects, ...animals].map((o) => ({ ...o, slot: `xpen:0:${k}` })).concat(pl.objects),
          pens: [{ id: pn.id, rect: pn.rect, inner: pn.inner, gate: pn.gate, front: pn.front }],
          paths: [{ id: `to.xp${k}`, x: pn.gate.x, y: 16, w: 16, h: y - 16 + 8, far: 'bottom', end: { kind: 'gate', ref: pn.id } }], spots: [], sleep: [] };
      };
      const marks = [core, ...[...taken, ...out].filter((q) => q.owner === lot.group).map((q) => [q.x, q.x + q.e.w])];
      for (const e of [shape('right'), shape('left'), shape('alone')]) {
        const ok = slots(lot, core, e.w, marks).some((x) => {
          if (!e.alone && (x < core[0]) === (e.objects.at(-1).x > e.pens[0].rect.x)) return false;   // the plot goes on the far side
          const cand = { group: lot.group, owner: lot.group, x, y: ctx.ys, e }, g = preGuard(ctx, [...taken, ...out]), a = ctx.at(e, x, ctx.ys, cand.group);
          const keep = [a.pens[0].rect, a.paths[0], ...a.decals.map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }))];
          if (keep.some((r) => [...g.F, ...g.S, ...g.P, ...g.A, ...exitsAt].some((t) => hit(t, r)) || !inside(ctx.box, r))) return false;
          out.push(cand);
          return true;
        });
        if (ok) break;
      }
    }
  }
  return out;
}

// what fields and props keep off before the paths exist: the guard above, the street row, labels and the ways out
function looseGuard(ctx, extra, exitsAt) {
  const g = preGuard(ctx, extra);
  const cores = [...ctx.placed.map((p) => coreOf(ctx, p)), ...extra.map((p) => [p.x, p.x + p.e.w])];
  return { block: [...g.F.map((f) => grow(f, 1)), ...g.S, ...g.P, ...g.A, g.street, ...ctx.labels, ...exitsAt], inCore: (x0, x1) => cores.some(([a, b]) => x0 < b && a < x1) };
}

// field columns: a stamp's crop field grows into the margin on its side, a whole column every 11 px (its rows), cap 8.
// They are the stamp's own field: they may enter its spot strip (the spots are chosen later and keep off them)
export function fields(ctx, extra, exitsAt) {
  const objects = [], decals = [], { measure } = ctx, g = preGuard(ctx, extra);
  // soil may lie on soil: it keeps off buildings, paths, pens, doors, the street, labels and the ways out; the crop itself
  // keeps its footprint off every other footprint
  const hard = [...g.S, ...g.P, ...g.A, g.street, ...ctx.labels, ...exitsAt], feet = g.F.map((f) => grow(f, 1));
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group), crops = p ? p.e.objects.filter((o) => o.kind === 'crop') : [];
    if (!crops.length) continue;
    const minX = Math.min(...crops.map((o) => o.x)), maxX = Math.max(...crops.map((o) => o.x)), dir = minX < p.e.w - maxX ? -1 : 1;
    const rowsY = [...new Set(crops.map((o) => o.y))].sort((a, b) => a - b), cols = Math.max(...rowsY.map((y) => crops.filter((o) => o.y === y).length));
    for (let j = 1; cols + j <= 8; j++) {
      const col = rowsY.map((y) => {
        const row = crops.filter((o) => o.y === y), edge = dir < 0 ? Math.min(...row.map((o) => o.x)) : Math.max(...row.map((o) => o.x)), x = p.x + edge + dir * 11 * j;
        return { o: place(row[0].name, x, p.y + y, measure, { group: lot.group, slot: `field:0:${j}` }), d: { name: 'decal.soil0', x: x - 8, y: p.y + y - 9 } };
      });
      const ok = col.every(({ o, d }) => {
        const s = sprite(o, measure), dr = { x: d.x, y: d.y, w: 16, h: 12 };
        return dr.x >= lot.x && dr.x + 16 <= lot.x + lot.w && inside(ctx.box, s) && inside(ctx.box, dr) && !hard.some((b) => hit(b, dr)) && !feet.some((f) => hit(f, o.footprint));
      });
      if (!ok) break;
      for (const { o } of col) feet.push(grow(o.footprint, 1));
      for (const { o, d } of col) { objects.push(o); decals.push(d); }
    }
  }
  return { objects, decals };
}

// extra props: one of the stamp's own common prop kinds per 60 px of margin (a well, a statue, a forge or a stall stays
// the stamp's own landmark: never a second one), within 48 px of the core. A second pass (world given) continues the indexes
const COMMON = /^prop\.(barrel|crates|rock|stump|log|bush|haybale|pot|ore|bucket|ladder|pallet)/;
export function extraProps(ctx, extra, exitsAt, world, pass = 1) {
  const out = [], { measure } = ctx, gd = looseGuard(ctx, extra, exitsAt), top = ctx.box.yb - CELL * ctx.box.rows;
  if (world) gd.block.push(...world.paths, ...world.labels, ...[...world.spots, ...world.sleep].flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y)]),
    ...world.objects.filter((o) => o.footprint).map((o) => grow(o.footprint, 1)), ...world.objects.filter((o) => o.kind !== 'flat').map((o) => sprite(o, measure)));
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const kinds = [...new Set(p.stamp.parts.map((q) => q.name).filter((n) => COMMON.test(n)))];
    const core = coreOf(ctx, p), n = Math.floor((lot.w - (core[1] - core[0]) - extra.filter((q) => q.owner === lot.group).reduce((a, q) => a + q.e.w, 0)) / 60);
    if (!kinds.length) continue;
    for (let k = (pass - 1) * n; k < pass * n; k++) {
      const rng = rngFor(ctx.seed, lot.group, 'prop', k), side = rng() < 0.5 ? -1 : 1, d = 8 + Math.floor(rng() * Math.min(40, 16 + 8 * k));
      const x = side < 0 ? core[0] - d : core[1] + d, y = top + 30 + Math.floor(rng() * (ctx.box.yb - top - 40)), name = kinds[Math.floor(rng() * kinds.length)];
      if (x < lot.x || x >= lot.x + lot.w) continue;
      const o = place(name, x, y, measure, { group: lot.group, slot: `${pass === 1 ? 'prop' : 'prop2'}:0:${k}` }), s = sprite(o, measure);
      if (gd.inCore(s.x, s.x + s.w) || !inside(ctx.box, s) || gd.block.some((b) => hit(b, s) || hit(b, o.footprint))) continue;
      out.push(o);
      gd.block.push(grow(o.footprint, 1), s);
    }
  }
  return out;
}

// lanes: fields line the roads. Along every branch that runs straight away from the street outside the stamps (a pen's
// branch, a front house's path, a way out, front or back), crop plots on both sides, one after another down its length:
// 2-4 columns, 2-4 rows each, shrinking to 2x2 before giving up on that spot. -> { objects, decals }
export function lanes(world, seed, measure) {
  const { sil, ys } = world, g = guard(world, measure), objects = [], decals = [];
  g.crowns.push(...world.objects.filter((o) => o.kind === 'forest').map((o) => sprite(o, measure)));   // no crop under a crown (lint C3)
  const boxes = world.placed.map((p) => ({ x: p.x, y: p.y - p.e.back, w: p.e.w, h: p.e.back + 16 + p.e.front }));
  // soil keeps 4 px from other soil: two plots that touch read as one field with mixed furrows (lint C2, C5)
  const block = [...(world.decals ?? []).map((d) => grow({ x: d.x, y: d.y, w: 16, h: 12 }, 4)), ...world.objects.filter((o) => o.door).map((o) => grow(o.door.apron, 4)),
    ...world.paths, ...world.pens.map((q) => grow(q.rect, 2)), ...boxes, ...world.labels];
  world.paths.filter((q) => q.id !== 'street' && q.w === 16 && q.h >= 28 && (q.y >= ys + 16 || q.y + q.h <= ys)).forEach((q, i) => {
    for (const side of [-1, 1]) for (let y = q.y + 20, n = 0; y + 12 <= q.y + q.h - 4; n++) {
      const rng = rngFor(seed, q.id, 'lane', side, n), kinds = Array.from({ length: 4 }, () => CROPS[Math.floor(rng() * CROPS.length)]);
      let placed = 0;
      for (let cols = 2 + Math.floor(rng() * 3), rows = 2 + Math.floor(rng() * 3); cols >= 2 && rows >= 2; cols > rows ? cols-- : rows--) {
        if (y + 12 * (rows - 1) > q.y + q.h - 4) continue;
        const pw = 11 * (cols - 1) + 3, x = side < 0 ? q.x - 12 - pw : q.x + q.w + 12, pl = plot(x, y, cols, rows, kinds, measure, { slot: `lane:${side < 0 ? 0 : 1}:${i * 32 + n}`, group: q.group?.split('.')[0] });
        const ok = pl.decals.every((d) => { const r = { x: d.x, y: d.y, w: 16, h: 12 }; return inside(sil, r) && !block.some((b) => hit(b, r)) && !g.F.some((f) => hit(grow(f, 1), r)); })
          && pl.objects.every((o) => { const r = sprite(o, measure); return inside(sil, r) && g.ok(o, r); });
        if (!ok) continue;
        objects.push(...pl.objects); decals.push(...pl.decals);
        block.push(...pl.decals.map((d) => grow({ x: d.x, y: d.y, w: 16, h: 12 }, 4)));
        for (const o of pl.objects) g.add(o);
        placed = rows;
        break;
      }
      y += placed ? 12 * placed + 16 : 12;   // the next plot after a strip of grass, or a step down to look again
    }
  });
  return { objects, decals };
}

// ---- the organic town (spec §5, Task 66): what grows around the town. Every piece sits on its own fixed lattice in town
// coordinates, spaced so two pieces can never overlap, and is present only while it clears `blocked` (the plaza, the roads,
// the plots in use and the next free ones, the closings, the labels) and the island: it never looks at another piece. So a
// bigger town only removes the pieces under what is new and adds the ones its bigger island makes room for; nothing moves.
//   gap    a garden on each side of the east-west street, from a cross street's gap toward the plaza (up to 4 columns of 2
//          rows, each column its own piece), until that street is built
//   field  a crop plot within 16 px of a road (lint C4), one in a 72 x 56 cell
//   tree   a tree in a 20 x 18 cell: dense in grove blocks (4 x 4 cells), sparse elsewhere, never in a cross street's gap;
//          it frames the town at its edge and between its arms
//   bush   a bush, a stump or a rock in a grove's cell that got no tree: the grove's edge
//   bed    a garden in the next slot after each house in use (it yields to everything above)
//   flat   a flower or a tuft in a 16 px cell
// townFill(L, blocked, seed, measure, soft) -> { objects (each with its slot), decals }. soft: blocked rects a crop or a
// flower may still take (the next free plots: a house that comes takes them away; a tree never stands there). A tree
// further out on a neighborhood's future ground stays until a house or a street is built where it stands
const GROVE = 0.7, DENSE = 0.9, SPARSE = 0.55, BUSH = 0.1, FIELD = 0.15, FLOWER = 0.25;
const EDGES = ['prop.bushS', 'prop.stump', 'prop.rockA'];
function townPlot(x, y, cols, rows, kinds, measure, slot) {
  const pl = plot(x, y, cols, rows, kinds, measure, {});
  pl.objects.forEach((o, i) => { o.slot = `${slot}:${i}`; });
  const rs = [...pl.decals.map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 })), ...pl.objects.map((o) => sprite(o, measure))];
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
  return { ...pl, area: grow({ x: x0, y: y0, w: Math.max(...rs.map((r) => r.x + r.w)) - x0, h: Math.max(...rs.map((r) => r.y + r.h)) - y0 }, 2), rs };
}
export function townFill(L, blocked, seed, measure, soft = []) {
  const sil = L.ground.island, X0 = sil.x0, X1 = sil.x0 + CELL * sil.cols, Y0 = sil.yb - CELL * sil.rows, Y1 = sil.yb;
  // a field is reached from a road that never moves (lint C4): a street (they only grow), a stub, the plaza; not a pen's link
  const fixed = L.paths.filter((p) => !p.id.startsWith('link.'));
  const clear = (r) => !blocked.some((q) => hit(q, r)), near = (r) => fixed.some((p) => hit(grow(r, 16), p));
  const soft_ = (r) => !blocked.some((q) => !soft.includes(q) && hit(q, r));   // a next free plot is no obstacle (crops, flowers)
  const objects = [], decals = [], gardens = [];
  const take = (pl) => { objects.push(...pl.objects); decals.push(...pl.decals); };
  const fits = (pl) => pl.rs.every((r) => inside(sil, r) && soft_(r)) && pl.decals.some((d) => near({ x: d.x, y: d.y, w: 16, h: 12 }));
  // the gardens of the cross streets' gaps, and those gaps themselves (no tree there: the street comes through)
  const gaps = [];
  for (const s of L.town.sites.filter((q) => q.axis === 'h')) {
    const mid = s.sx * (s.cross + 8);
    gaps.push({ x: mid - 12, y: -1e4, w: 24, h: 2e4 });
    // one column at a time from the gap toward the plaza: each its own piece, so a house that comes later takes columns away
    for (const [side, y] of [['up', -26], ['down', 20]]) {
      const rng = rngFor(seed, 'gap', s.dir, side), kinds = [0, 1].map(() => CROPS[Math.floor(rng() * CROPS.length)]);
      for (let c = 0; c < 4; c++) {
        const pl = townPlot(mid - 2 - s.sx * 11 * c, y, 1, 2, kinds, measure, `gap:${s.dir}:${side}:${c}`);
        gardens.push(pl.area);
        if (fits(pl)) take(pl);
      }
    }
  }
  // fields: one candidate per cell, a pure function of the cell (built or not, it keeps trees and flowers off its place)
  const cand = new Map(), field = (i, j) => {
    const key = `${i}:${j}`;
    if (!cand.has(key)) {
      const rng = rngFor(seed, 'field', i, j);
      let pl = null;
      if (rng() < FIELD) {
        const kinds = [0, 1].map(() => CROPS[Math.floor(rng() * CROPS.length)]), cols = 2 + Math.floor(rng() * 2);
        pl = townPlot(i * 72 + 10 + Math.floor(rng() * 20), j * 56 + 14 + Math.floor(rng() * 16), cols, 2, kinds, measure, `field:${i}:${j}`);
        if (gardens.some((a) => hit(a, pl.area))) pl = null;   // a gap's garden has the place, built or not
      }
      cand.set(key, pl);
    }
    return cand.get(key);
  };
  const onCrops = (r) => gardens.some((a) => hit(a, r)) || (() => {
    for (let i = Math.floor((r.x - 72) / 72); i <= Math.floor((r.x + r.w) / 72); i++) for (let j = Math.floor((r.y - 56) / 56); j <= Math.floor((r.y + r.h) / 56); j++) {
      const pl = field(i, j);
      if (pl && hit(pl.area, r)) return true;
    }
    return false;
  })();
  for (let i = Math.floor(X0 / 72); i * 72 < X1; i++) for (let j = Math.floor(Y0 / 56); j * 56 < Y1; j++) { const pl = field(i, j); if (pl && fits(pl)) take(pl); }
  // trees: their crowns keep off every crop's place (lint C3) and the gaps
  for (let i = Math.floor(X0 / 20); i * 20 < X1; i++) for (let j = Math.floor(Y0 / 18); j * 18 < Y1; j++) {
    const rng = rngFor(seed, 'tree', i, j), grove = rngFor(seed, 'grove', Math.floor(i / 4), Math.floor(j / 4))() < GROVE, roll = rng();
    // a grove's cell with no tree gets a bush, a stump or a rock now and then: its edge. Both fit their 20 x 18 cell
    const bush = grove && roll >= DENSE && roll < DENSE + BUSH;
    if (roll >= (grove ? DENSE : SPARSE) && !bush) continue;
    const name = bush ? EDGES[Math.floor(rng() * EDGES.length)] : TREES[Math.floor(rng() * TREES.length)];
    const o = place(name, i * 20 + 7 + Math.floor(rng() * 7), j * 18 + 9 + Math.floor(rng() * 7), measure, bush ? { slot: `bush:${i}:${j}` } : { kind: 'forest', slot: `tree:${i}:${j}` });
    const s = sprite(o, measure);
    if (bush) { if (inside(sil, s) && clear(s) && !gaps.some((a) => hit(a, s)) && !onCrops(s)) objects.push(o); continue; }
    if (inside(sil, o.footprint) && clear(s) && !gaps.some((a) => hit(a, s)) && !onCrops(s)) objects.push(o);
  }
  // a garden beside each house: 2x2 crops in the next slot along its street, when that slot is one of its next free plots
  // (it goes when the next house comes), against the street (lint C4). It yields to anything already there
  const beds = [];
  for (const g of L.town.groups) for (const p of g.plots) {
    const s = g, r = p.reserve, rng = rngFor(seed, 'bed', g.site, p.k), kinds = [0, 1].map(() => CROPS[Math.floor(rng() * CROPS.length)]);
    let x, y;
    if (s.axis === 'h') { x = s.sx > 0 ? r.x + r.w + 10 : r.x - 24; y = p.k % 2 ? 20 : -26; }
    else { x = p.k % 2 ? s.x - 34 : s.x + 20; y = s.sy < 0 ? r.y - 17 : r.y + r.h + 11; }
    const pl = townPlot(x, y, 2, 2, kinds, measure, `bed:${g.site}:${p.k}`);
    const taken = [...objects.filter((o) => o.footprint).map((o) => sprite(o, measure)), ...decals.map((d) => grow({ x: d.x, y: d.y, w: 16, h: 12 }, 4)), ...beds];
    // only inside a next free plot: it comes with the house before it, and goes with the next one
    const within = (a) => soft.some((q) => a.x >= q.x && a.y >= q.y && a.x + a.w <= q.x + q.w && a.y + a.h <= q.y + q.h);
    if (!within(pl.area) || gaps.some((a) => hit(a, pl.area)) || pl.rs.some((q) => taken.some((t) => hit(t, q))) || !fits(pl)) continue;
    take(pl); beds.push(pl.area);
  }
  // flowers and tufts: flat, under everything
  for (let i = Math.floor(X0 / 16); i * 16 < X1; i++) for (let j = Math.floor(Y0 / 16); j * 16 < Y1; j++) {
    const rng = rngFor(seed, 'flat', i, j);
    if (rng() >= FLOWER) continue;
    const o = place(FLATS[Math.floor(rng() * FLATS.length)], i * 16 + 4 + Math.floor(rng() * 8), j * 16 + 6 + Math.floor(rng() * 8), measure, { z: 0, slot: `flat:${i}:${j}` }), s = sprite(o, measure);
    if (inside(sil, s) && soft_(s) && !onCrops(s) && !beds.some((a) => hit(a, s))) objects.push(o);
  }
  return { objects, decals };
}

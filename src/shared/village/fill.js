// Backfill (spec §5.6, §5.8, §5.9): what fills the island around the stamps and is the only thing that changes with its
// size. Every piece has a slot and an index, drawn from rngFor(seed, group, slot, index) at a place measured from its
// lot's core, so growing the island only adds indexes and shrinking takes the last ones away. A piece that doesn't fit
// is left out, never forced. Pure.
//
// world: { profile, sil, ys, lots: [{ group, x, w }], placed: [{ group, x, y, e }], objects, paths, pens, labels, decals,
//          spots, sleep } (absolute); each filler returns new objects (with `slot` = 'kind:row:index') and adds nothing to world
import { hit, grow, boxAt, place, rngFor, BODY, BUBBLE } from './geom.js';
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
  const behind = (o, s) => g.ok({ ...o }, { x: 0, y: -1e6, w: 0, h: 0 }) && !roots.some((r) => hit(r, o.footprint)) && !fixed.some((r) => hit(r, s))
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

// the lot's margins: what is left of it on each side of its stamp
const margins = (lot, p) => [{ x: lot.x, w: p.x - lot.x, side: -1 }, { x: p.x + p.e.w, w: lot.x + lot.w - p.x - p.e.w, side: 1 }].filter((m) => m.w > 0);

// groves: one tree per ~1500 px² of margin, the k-th within 32 + 16k px of the core (a narrow margin just has fewer
// that fit, a wider one reaches the later indexes); some with a mushroom at the foot. The crown keeps off labels, doors, aprons, pens, villagers and props
export function groves(world, seed, measure, pass = 1) {
  const { sil, ys } = world, g = guard(world, measure), out = [], top = sil.yb - CELL * sil.rows;
  g.crowns.push(...world.objects.filter((o) => o.kind === 'forest').map((o) => sprite(o, measure)));   // nor under the forest
  for (const lot of world.lots) {
    const p = world.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const n = Math.floor(margins(lot, p).reduce((a, m) => a + m.w, 0) * (sil.yb - top) / 1500);
    for (let k = (pass - 1) * n; k < pass * n; k++) {
      const rng = rngFor(seed, lot.group, 'grove', k), side = rng() < 0.5 ? -1 : 1, d = 8 + Math.floor(rng() * (24 + 16 * k));
      const x = side < 0 ? p.x - d : p.x + p.e.w + d, y = top + 40 + Math.floor(rng() * (sil.yb - top - 52));
      const name = ['tree.oak', 'tree.oak', 'tree.fir', 'tree.pine', 'tree.pineL'][Math.floor(rng() * 5)], mush = rng() < 0.3 ? MUSH[Math.floor(rng() * MUSH.length)] : null;
      if (x < lot.x || x >= lot.x + lot.w) continue;
      const o = place(name, x, y, measure, { group: lot.group, slot: `${pass === 1 ? 'grove' : 'grove2'}:0:${k}` }), s = sprite(o, measure);
      if (!inside(sil, s) || Math.abs(y - ys - 8) < 30 || !g.ok(o, s)) continue;   // not on the street's row: it would hide it
      g.add(o); out.push(o);
      if (mush) {
        const m = place(mush, x + 9, y + 3, measure, { group: lot.group, slot: `${pass === 1 ? 'grove' : 'grove2'}:1:${k}`, z: 0 }), ms = sprite(m, measure);
        if (inside(sil, ms) && !world.paths.some((q) => hit(q, ms)) && !g.F.some((f) => hit(f, ms))) out.push(m);
      }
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

// footprint area over walkable grass (the island minus its paths)
export function density(L) {
  const s = L.ground.island;
  let grass = 0;
  for (let c = 0; c < s.cols; c++) grass += CELL * CELL * (s.rows - s.top[c] - s.bottom[c]);
  const fp = L.objects.reduce((a, o) => a + (o.footprint ? o.footprint.w * o.footprint.h : 0), 0);
  return fp / (grass - L.paths.reduce((a, p) => a + p.w * p.h, 0));
}

// x positions for a box w wide in a lot's margins, nearest the core first (left, right, left ...), 4 px apart
function slots(lot, [c0, c1], w, taken) {
  const out = [], free = (x) => x >= lot.x && x + w <= lot.x + lot.w && !taken.some(([a, b]) => x < b + 2 && a < x + w + 2);
  for (let d = 2; d < lot.w; d += 4) for (const x of [c0 - d - w, c1 + d]) if (free(x)) out.push(x);
  return out;
}
// a lot's core for the margins: its stamp, or the wider span its workspots are looked for in
const coreOf = (ctx, p) => spotSpan(p, ctx.counts[p.group] ?? 0);

// ctx: { profile, ys, box (the island's whole rows, end corners kept), lots, placed (the stamps, with .stamp), labels,
//        measure, seed, catalog, counts, expand(stamp, group) -> lot-local pieces, at (stamps.js), pen and stock (pens.js) }
// what a new piece must leave alone before the paths exist: footprints, building sprites, paths and pens, doors and aprons
function preGuard(ctx, extra) {
  const { measure } = ctx, all = [...ctx.placed, ...extra].map((p) => ctx.at(p.e, p.x, p.y, p.group));
  return {
    F: all.flatMap((a) => a.objects.filter((o) => o.footprint).map((o) => o.footprint)),
    S: all.flatMap((a) => a.objects.filter((o) => o.kind === 'building').map((o) => sprite(o, measure))),
    P: all.flatMap((a) => [...a.paths, ...a.pens.map((q) => q.rect)]),
    A: all.flatMap((a) => a.objects.filter((o) => o.door).flatMap((o) => [o.door.rect, o.door.apron])),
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
          if (a.objects.map((o) => sprite(o, ctx.measure)).some((r) => g.S.some((t) => hit(t, r)) || ctx.labels.some((l) => hit(l, r)) || !inside(ctx.box, r))) return false;
          out.push(cand);
          return true;
        });
      });
      if (!found) break;   // no room for this one: none for the next either
    }
  }
  return out;
}

// extra pens: one per 110 px of margin (cap 2), 3 columns, in front of the street with their branch from it; stocked
export function extraPens(ctx, taken) {
  const out = [], rows = ctx.profile === 'deep' ? 3 : 2, y = ctx.profile === 'deep' ? 40 : 24;
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const core = coreOf(ctx, p), margin = lot.w - (core[1] - core[0]) - taken.filter((q) => q.owner === lot.group).reduce((a, q) => a + q.e.w, 0);
    for (let k = 0; k < Math.min(2, Math.floor(margin / 110)); k++) {
      const pn = ctx.pen({ id: `xp${k}`, x: 0, y, cols: 3, rows, gate: { side: 'top', col: 1 } }), animals = ctx.stock(pn, undefined, ctx.seed, lot.group);
      const e = { w: 48, back: 0, front: y + 16 * rows, objects: [...pn.objects, ...animals].map((o) => ({ ...o, slot: `xpen:0:${k}` })),
        pens: [{ id: pn.id, rect: pn.rect, inner: pn.inner, gate: pn.gate, front: pn.front }],
        paths: [{ id: `to.xp${k}`, x: 16, y: 16, w: 16, h: y - 16 + 8, far: 'bottom', end: { kind: 'gate', ref: pn.id } }], spots: [], sleep: [], decals: [] };
      const marks = [core, ...[...taken, ...out].filter((q) => q.owner === lot.group).map((q) => [q.x, q.x + q.e.w])];
      slots(lot, core, 48, marks).some((x) => {
        const cand = { group: lot.group, owner: lot.group, x, y: ctx.ys, e }, g = preGuard(ctx, [...taken, ...out]), a = ctx.at(e, x, ctx.ys, cand.group);
        const r = a.pens[0].rect, path = a.paths[0];
        if ([...g.F, ...g.S, ...g.P, ...g.A].some((t) => hit(t, r) || hit(t, path)) || !inside(ctx.box, r)) return false;
        out.push(cand);
        return true;
      });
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

// field columns: a stamp's crop field grows into the margin on its side, a whole column every 11 px (its rows), cap 8
export function fields(ctx, extra, exitsAt) {
  const objects = [], decals = [], { measure } = ctx, gd = looseGuard(ctx, extra, exitsAt);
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
        return dr.x >= lot.x && dr.x + 16 <= lot.x + lot.w && !gd.inCore(dr.x, dr.x + 16) && inside(ctx.box, s) && inside(ctx.box, dr) && !gd.block.some((b) => hit(b, dr));
      });
      if (!ok) break;
      for (const { o, d } of col) { objects.push(o); decals.push(d); gd.block.push({ x: d.x, y: d.y, w: 16, h: 12 }); }
    }
  }
  return { objects, decals };
}

// extra props: one of the stamp's own prop kinds per 60 px of margin, the k-th within 32 + 12k px of the core. A second
// pass (world given: after the paths and spots) continues the indexes
export function extraProps(ctx, extra, exitsAt, world, pass = 1) {
  const out = [], { measure } = ctx, gd = looseGuard(ctx, extra, exitsAt), top = ctx.box.yb - CELL * ctx.box.rows;
  if (world) gd.block.push(...world.paths, ...world.labels, ...[...world.spots, ...world.sleep].flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y)]),
    ...world.objects.filter((o) => o.footprint).map((o) => grow(o.footprint, 1)), ...world.objects.filter((o) => o.kind !== 'flat').map((o) => sprite(o, measure)));
  for (const lot of ctx.lots) {
    const p = ctx.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const kinds = [...new Set(p.stamp.parts.map((q) => q.name).filter((n) => n.startsWith('prop.') && !n.startsWith('prop.sign')))];
    const core = coreOf(ctx, p), n = Math.floor((lot.w - (core[1] - core[0]) - extra.filter((q) => q.owner === lot.group).reduce((a, q) => a + q.e.w, 0)) / 60);
    if (!kinds.length) continue;
    for (let k = (pass - 1) * n; k < pass * n; k++) {
      const rng = rngFor(ctx.seed, lot.group, 'prop', k), side = rng() < 0.5 ? -1 : 1, d = 8 + Math.floor(rng() * (24 + 12 * k));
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

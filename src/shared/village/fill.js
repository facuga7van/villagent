// Backfill (spec §5.6, §5.8, §5.9): what fills the island around the stamps and is the only thing that changes with its
// size. Every piece has a slot and an index, drawn from rngFor(seed, group, slot, index) at a place measured from its
// lot's core, so growing the island only adds indexes and shrinking takes the last ones away. A piece that doesn't fit
// is left out, never forced. Pure.
//
// world: { profile, sil, ys, lots: [{ group, x, w }], placed: [{ group, x, y, e }], objects, paths, pens, labels, decals,
//          spots, sleep } (absolute); each filler returns new objects (with `slot` = 'kind:row:index') and adds nothing to world
import { hit, grow, boxAt, place, rngFor, BODY, BUBBLE } from './geom.js';
import { inside } from './island.js';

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
export function groves(world, seed, measure) {
  const { sil, ys } = world, g = guard(world, measure), out = [], top = sil.yb - CELL * sil.rows;
  g.crowns.push(...world.objects.filter((o) => o.kind === 'forest').map((o) => sprite(o, measure)));   // nor under the forest
  for (const lot of world.lots) {
    const p = world.placed.find((q) => q.group === lot.group);
    if (!p) continue;
    const n = Math.floor(margins(lot, p).reduce((a, m) => a + m.w, 0) * (sil.yb - top) / 1500);
    for (let k = 0; k < n; k++) {
      const rng = rngFor(seed, lot.group, 'grove', k), side = rng() < 0.5 ? -1 : 1, d = 8 + Math.floor(rng() * (24 + 16 * k));
      const x = side < 0 ? p.x - d : p.x + p.e.w + d, y = top + 40 + Math.floor(rng() * (sil.yb - top - 52));
      const name = ['tree.oak', 'tree.oak', 'tree.fir', 'tree.pine', 'tree.pineL'][Math.floor(rng() * 5)], mush = rng() < 0.3 ? MUSH[Math.floor(rng() * MUSH.length)] : null;
      if (x < lot.x || x >= lot.x + lot.w) continue;
      const o = place(name, x, y, measure, { group: lot.group, slot: `grove:0:${k}` }), s = sprite(o, measure);
      if (!inside(sil, s) || Math.abs(y - ys - 8) < 30 || !g.ok(o, s)) continue;   // not on the street's row: it would hide it
      g.add(o); out.push(o);
      if (mush) {
        const m = place(mush, x + 9, y + 3, measure, { group: lot.group, slot: `grove:1:${k}`, z: 0 }), ms = sprite(m, measure);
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

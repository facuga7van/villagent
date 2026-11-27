// The village generator (spec §2, §5): groups and a size in, the whole island out. Pure: sizes come from `measure`, the
// stamps from `catalog`, randomness from rngFor(seed, ...). The order is what keeps it stable (spec §5.9):
//   1. lots, stamps, depths, cores (lots.js); the labels on the main roofs (spec §5.7)
//   2. the spots first, a neighborhood's identity: they see only the stamps and the island's rows (regions.js)
//   3. the margins around them: neighbors, the ways out, extra pens, field columns, props (fill.js)
//   4. the island follows the content (island.js flatten); the labels slide onto it
//   5. the path network (paths.js); the fill on the final island: forest, lanes, groves, flowers, groves to the 12 % floor
//   6. the walk regions around everything
// generate(groups, counts, w, h, seed, measure, catalog, opts) ->
//   { profile, ground: { island, tiles, decals, backdrop }, paths, objects, pens, walkAreas, lots, labels, minWidth, minHeight,
//     offset, and what the tests and Task 48 read: ys, placed, extra, dropped, passes, spots, sleep }
import { widths, pickStamp, depths, core, restamp, span, minWidth as lotsMinWidth } from './lots.js';
import { expand, at, fallback, SHALLOW } from './stamps.js';
import { silhouette, flatten, inside, cells } from './island.js';
import { branches, exits, tiles } from './paths.js';
import { region, spots, contains } from './regions.js';
import { forest, groves, flats, neighbors, extraPens, fields, extraProps, lanes, coverage } from './fill.js';
import { pen, stock } from './pens.js';
import { boxAt, bucket, BUBBLE, BODY, BENCH } from './geom.js';
import { hash } from '../villagers.js';

export const MIN_HEIGHT = 176, MAX = { w: 1024, h: 640 };
const plain = new WeakMap();   // fallback(stamp), once per stamp: depths() memoizes by the stamp object
// density = visible coverage of the walkable grass (spec §5.8): at least 12 % (more groves until then), and the fill never
// takes it past 60 %, the approved 360 mockup's own coverage; trimmed first: groves, extra props, lanes, field columns
const FLOOR = 0.12, CEILING = 0.6, TRIM = ['grove', 'prop', 'lane', 'field'];
const slotKind = (o) => o.slot?.split(':')[0], slotIndex = (o) => +o.slot.split(':')[2];
const soil = (decals) => decals.map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }));   // fields are not walked on
const spotBoxes = (s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y), boxAt(BENCH[s.side], s.x, s.y)];

// deep from 240, shallow from 176; below that (or under minWidth) the caller lowers the scale first: asking is a bug
export function profileOf(H) {
  if (H < MIN_HEIGHT) throw new Error(`village: ${H} px is under the minimum height ${MIN_HEIGHT}; lower the scale first`);
  return H >= 240 ? 'deep' : 'shallow';
}
export const minWidth = lotsMinWidth;

export function generate(groups, counts, w, h, seed, measure, catalog, opts = {}) {
  // the island steps in whole 16 px columns, 4 px in from each side: w..w+15 that give the same columns give the same village
  const W = 16 * span(Math.min(w, MAX.w)).cols + 8, H = bucket(Math.min(h, MAX.h)), offset = { x: (w - W) >> 1, y: (h - H) >> 1 };
  const profile = profileOf(H), need0 = lotsMinWidth(groups, counts);
  if (W < need0) throw new Error(`village: ${W} px is under the minimum width ${need0} for these groups; lower the scale first`);
  const L = build(groups, counts, W, H, seed, measure, catalog, profile, !!opts.full);
  const sil = L.ground.island;
  return { ...L, minWidth: need0, minHeight: MIN_HEIGHT, offset, size: { w: W, h: H },
    ground: { island: sil, tiles: [...cells(sil), ...tiles(L.paths)], decals: L.decals, backdrop: !!opts.full } };
}

function build(groups, counts, W, H, seed, measure, catalog, profile, full) {
  const sprite = (o) => {
    const s = measure.size(o.name), r = { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
    return o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r;
  };
  // what the island must keep under a sprite: mill blades as edges() checks them, a 68 px core and the 4 rim points
  const keepOf = (o) => {
    if (o.kind !== 'blades') return [sprite(o)];
    const d = sprite(o), hx = o.x, hy = d.y + 48;
    return [{ x: hx - 34, y: hy - 34, w: 68, h: 68 }, ...[[-47, 0], [47, 0], [0, -47], [0, 47]].map(([dx, dy]) => ({ x: hx + dx - 1, y: hy + dy - 1, w: 3, h: 3 }))];
  };
  const deep = profile === 'deep', colorOf = (g) => groups.find((q) => q.id === g)?.color;
  const picked = widths(groups, counts, W).map((lot, i) => ({ group: lot.group, lot, color: groups[i].color, stamp: pickStamp(groups[i], lot, seed, catalog) })).filter((p) => p.stamp);
  const { cols, x0 } = span(W), front = Math.max(...picked.map((p) => p.stamp.front));
  // the island of a height: the street at mid-grass, never closer to the bottom than the stamps' fronts
  const geo = (h) => { const yb = h - (deep ? 34 : 18), rows = Math.floor((yb - 14) / 16), top = yb - 16 * rows; return { yb, rows, top, ys: deep ? Math.min(top + ((16 * rows - 16) >> 1), yb - 16 - front) : yb - 16 - SHALLOW.front }; };
  const { yb, rows, top, ys } = geo(H);
  // the canonical island: the profile's smallest (240 deep, 176 shallow), placed around the same street. The depths, the
  // labels and the spots are decided on it, so a taller island only adds room around the same village (spec §5.9)
  const g0 = geo(deep ? 240 : MIN_HEIGHT), cTop = ys - (g0.ys - g0.top), cYb = ys + (g0.yb - g0.ys);
  // the top row stays clear: at the island's ends its cell is a diagonal corner
  // a mill needs its blades' room behind the street (needs.clear): without it, it stays a little house (spec §3)
  for (const p of picked) if (p.stamp.needs?.clear && p.stamp.back > ys - top - 4) { if (!plain.has(p.stamp)) plain.set(p.stamp, fallback(p.stamp)); p.stamp = plain.get(p.stamp); }
  const D = depths(picked, seed, profile, measure, { back: g0.ys - g0.top - 12, front: g0.yb - 16 - g0.ys });
  const E = picked.map((p, i) => expand(deep ? restamp(p.stamp, D[i]) : p.stamp, measure, p.color, profile));
  const lotOf = (i) => picked[i].lot;
  const placed = picked.map((p, i) => ({ group: p.group, x: core(p.lot, p.stamp, seed), y: ys, e: E[i], stamp: p.stamp }));
  const realBox = { ...silhouette(cols, rows, seed, { full: true, x0, yb }), cliffRows: deep ? 2 : 1 };   // the margins use the whole island
  // the top row is as high as the island goes, and at its two ends its cell is a diagonal corner that no flattening
  // removes. A core with a sprite cut there (by a corner, or poking above the top: a 3-row roof at 240 px) slides (up to
  // 15 px) until it clears, past its lot's edge if it must (a full lot has no room: 80 px of forja in an 80 px lot) but
  // never onto what the neighbor's core draws or walks
  const rectsOf = (p, x) => { const a = at(p.e, x, ys, p.group); return [...a.objects.flatMap(keepOf), ...a.paths]; };
  const reach = (p, x) => { const R = rectsOf(p, x); return { l: Math.min(...R.map((r) => r.x)), r: Math.max(...R.map((r) => r.x + r.w)) }; };
  for (const [i, p] of placed.entries()) {
    const clear = (x) => rectsOf(p, x).every((r) => r.y >= top + 16 || inside(realBox, r));
    if (clear(p.x)) continue;
    const left = i ? reach(placed[i - 1], placed[i - 1].x).r : x0, right = placed[i + 1] ? reach(placed[i + 1], placed[i + 1].x).l : x0 + 16 * cols;
    const fits = (x) => { const s = reach(p, x); return s.l >= left && s.r <= right; };
    const k = Array.from({ length: 15 }, (_, j) => j + 1).flatMap((d) => [p.x + d, p.x - d]).find((x) => fits(x) && clear(x));
    if (k !== undefined) { p.x = k; continue; }
    // no room to slide: a side building still cut is dropped, never forced (with what hangs on it, its path and its sleepers)
    const objs = at(p.e, p.x, ys, p.group).objects, cut = new Set(p.e.objects.filter((o, j) => o.kind === 'building' && !o.main
      && keepOf(objs[j]).some((r) => r.y < top + 16 && !inside(realBox, r))).map((o) => o.id));
    if (cut.size) p.e = { ...p.e, objects: p.e.objects.filter((o) => !cut.has(o.id) && !cut.has(o.grp)), paths: p.e.paths.filter((q) => !cut.has(q.end.ref)), sleep: p.e.sleep.filter((s) => !cut.has(s.of)) };
  }
  const box = { ...silhouette(cols, g0.rows, seed, { full: true, x0, yb: cYb }), cliffRows: deep ? 2 : 1 };   // the canonical island's rows, end corners kept
  const M = placed.map((p) => at(p.e, p.x, p.y, p.group));
  // provisional labels (Task 47a makes the real ones): on the main roof, 6 px into it, cut to the lot
  const labels = placed.map((p, i) => {
    const b = M[i].objects.find((o) => o.main) ?? M[i].objects.find((o) => o.kind === 'building'), s = sprite(b), lot = lotOf(i), name = groups.find((g) => g.id === p.group).name ?? p.group;
    const w = Math.min(measure.text(name), lot.w), l = { group: p.group, name, x: Math.max(lot.x, Math.min(lot.x + lot.w - w, b.x - (w >> 1))), y: s.y - 7, w, h: 13 };
    // a mill's blades turn over a 96 px disc: the label slides off it, away from the hub, inside its lot (lint M1)
    for (const o of M[i].objects.filter((q) => q.kind === 'blades')) {
      const d = sprite(o), hx = d.x + 48, hy = d.y + 48, near = () => Math.hypot(Math.max(l.x - hx, 0, hx - (l.x + l.w - 1)), Math.max(l.y - hy, 0, hy - (l.y + l.h - 1))) < 48;
      if (near()) l.x = Math.max(lot.x, Math.min(lot.x + lot.w - w, l.x + (w >> 1) >= hx ? hx + 48 : hx - 48 - w));
    }
    return l;
  });

  // (before anything reads them) a label with a corner off the island's rows moves down up to 6 px, then toward the middle of its lot (spec 5.7)
  labels.forEach((l, i) => {
    const lot = lotOf(i), mid = lot.x + (lot.w >> 1) - (l.w >> 1);
    for (let dy = 0; dy <= 12; dy++) if (inside(box, { ...l, y: l.y + dy })) { l.y += dy; return; }   // 6 px (spec §5.7), up to 12 when a roof is that close to the edge: still on it
    l.y += 6;
    for (let k = 1; Math.abs(mid - l.x) >= 1 && k < lot.w; k++) { l.x += Math.sign(mid - l.x); if (inside(box, l)) return; }
    // still cut (a lot as narrow as its label at an end corner): truncated from its outer side, as with an ellipsis
    const left = l.x - box.x0 < box.x0 + 16 * box.cols - l.x - l.w;
    while (l.w > 20 && !inside(box, l)) { l.w--; if (left) l.x++; }
  });
  // 1. the spots first: a neighborhood's identity. They see only the stamps (their objects, paths and pens, the street)
  // and the island's rows: deep, under the top row but where a sprite or a designed spot's bubble already needs it (so they
  // never flatten the ragged edge), or the whole of it for a group that can't place all its villagers otherwise
  const stampObjects = M.flatMap((a) => a.objects), stampPens = M.flatMap((a) => a.pens), sleep = M.flatMap((a) => a.sleep);
  const stampPaths = [...M.flatMap((a) => a.paths), { id: 'street', x: x0, y: ys, w: 16 * cols, h: 16 }];
  const need = Array(cols).fill(1);
  for (const r of [...stampObjects.map(sprite), ...M.flatMap((a) => a.spots.map((t) => boxAt(BUBBLE, t.x, t.y)))]) if (r.y < cTop + 16) for (let c = Math.floor((r.x - x0) / 16) - 1; c <= Math.floor((r.x + r.w - 1 - x0) / 16) + 1; c++) if (c >= 0 && c < cols) need[c] = 0;
  const under = { ...box, top: deep ? need : Array(cols).fill(0) }, world = { objects: stampObjects, paths: stampPaths, pens: stampPens, sleep, spots: [] };
  const chosen = placed.map((p, i) => {
    const pick = (isl) => spots(lotOf(i), { ...p, a: M[i] }, region(lotOf(i), isl, stampObjects, stampPens, measure, soil(M.flatMap((a) => a.decals))), labels, counts[p.group] ?? 0, seed, { ...world, sil: isl });
    let S = pick(under);
    if (S.length < (counts[p.group] ?? 0) + 1) { const T = pick(box); if (T.length > S.length) S = T; }
    world.spots.push(...S);
    return S;
  });
  const avoid = [...chosen.flat().flatMap(spotBoxes), ...sleep.map((s) => boxAt(BODY, s.x, s.y))];

  // 2. the margins (46b) around them, in their order of claim: neighbors, the ways out, extra pens, field columns, props
  const lots = picked.map((p, i) => ({ group: p.group, x: p.lot.x, w: p.lot.w, tier: p.lot.tier, level: 1, stamp: p.stamp.id, sleep: M[i].sleep }));
  const ctx = { profile, ys, box: realBox, lots, placed, labels, avoid, measure, seed, catalog, counts, at, pen: (q) => pen(q, measure),
    stock: (q, animals, sd, g) => stock(q, animals, (sd ^ hash(g)) >>> 0, measure), expand: (s, g) => expand(s, measure, colorOf(g), profile) };
  // opts.full (window mode): the mainland, grass over the whole W x H, no cliff and no transparent pixel; the village is the same
  const isl = silhouette(cols, rows, seed, { profile, x0, yb });
  let sil = full ? silhouette(Math.ceil(W / 16), H / 16, seed, { full: true, x0: 0, yb: H }) : isl;
  const nbs = neighbors(ctx), ways = exits([...placed, ...nbs], isl, seed, avoid), exitAt = ways.map((x) => ({ x: x.x - 2, y: top, w: 20, h: yb - top }));
  const xpens = extraPens(ctx, nbs, exitAt), extra = [...nbs, ...xpens], all = [...placed, ...extra];
  const fld = fields(ctx, extra, exitAt), props = extraProps(ctx, extra, exitAt);
  const A = all.map((p) => {
    const a = at(p.e, p.x, p.y, p.group);
    if (p.owner) a.objects = a.objects.map((o) => ({ ...o, group: p.owner, ...(p.stamp && o.kind === 'building' && { neighbor: true }) }));
    return a;
  });
  const loose = [...fld.objects, ...props];

  // 3. the island follows the content: every sprite, the spots, the labels, the paths, the ways out to the back edge
  const toTop = (r) => ({ ...r, y: top, h: r.y + r.h - top });
  sil = flatten(sil, [
    ...A.flatMap((a) => a.objects.flatMap(keepOf)), ...loose.map(sprite), ...avoid, ...labels,
    ...A.flatMap((a) => a.paths.filter((p) => p.far !== 'bottom' || p.end.kind !== 'edge').map((p) => (p.end.kind === 'edge' ? toTop(p) : p))),
    ...ways.filter((x) => x.far === 'top').map((x) => toTop({ x: x.x, y: ys, w: 16, h: 0 })),
  ]);

  // 4. the network, then the fill on the final island: forest, the lanes of the front half, groves, flowers; groves until the floor
  const { paths, dropped } = branches(all, sil, seed, ways), gone = new Set(dropped);
  const live = (o) => ![o.id, o.grp, o.pen].some((k) => gone.has(k));
  const objects = [...A.flatMap((a) => a.objects).filter(live), ...loose], pens = A.flatMap((a) => a.pens).filter((p) => !gone.has(p.id));
  const decals = [...A.flatMap((a) => a.decals), ...fld.decals];
  const fw = { profile, sil, ys, lots, placed, objects, paths, pens, labels, decals, counts, spots: chosen.flat(), sleep }, centers = [];
  fw.objects = [...fw.objects, ...forest(fw, seed, measure)];
  const ln = lanes(fw, seed, measure);
  fw.objects = [...fw.objects, ...ln.objects]; fw.decals = [...decals, ...ln.decals];
  fw.objects = [...fw.objects, ...groves(fw, seed, measure, 1, centers)];
  fw.objects = [...fw.objects, ...flats(fw, seed, measure)];
  const dens = () => coverage({ ground: { island: sil }, paths, objects: fw.objects }, measure);
  let passes = 1;
  for (; passes < 6 && dens() < FLOOR; passes++) fw.objects = [...fw.objects, ...groves(fw, seed, measure, passes + 1, centers)];
  for (let kind; dens() > CEILING && (kind = TRIM.find((k) => fw.objects.some((o) => slotKind(o) === k)));) {
    const victim = fw.objects.filter((o) => slotKind(o) === kind).reduce((m, o) => (slotIndex(o) > slotIndex(m) ? o : m));
    fw.objects = fw.objects.filter((o) => !(slotKind(o) === kind && slotIndex(o) === slotIndex(victim) && o.group === victim.group));
  }

  // 5. the walk regions around everything; a spot the final island or region lost is dropped (it never happens in the tests)
  const everything = fw.objects, kept = new Set(everything.filter((o) => slotKind(o) === 'field' || slotKind(o) === 'lane').map((o) => `${o.x}:${o.y}`));
  const walkAreas = {};
  placed.forEach((p, i) => {
    const rects = region(lotOf(i), sil, everything, pens, measure, soil(fw.decals));
    walkAreas[p.group] = { rects, spots: chosen[i].filter((s) => contains(rects, s) && [BODY, BUBBLE, BENCH[s.side]].every((b) => inside(sil, boxAt(b, s.x, s.y)))) };
  });
  for (const l of lots) {   // each lot's buildings (door, apron) and pens, as the scene reads them
    l.buildings = everything.filter((o) => o.kind === 'building' && o.group === l.group).map(({ id, name, x, y, door, main, neighbor }) => ({ id, name, x, y, door, apron: door.apron, main: !!main, neighbor: !!neighbor }));
    l.pens = pens.filter((q) => q.id.startsWith(`${l.group}.`)).map((q) => ({ id: q.id, ...q.rect }));
  }
  return { profile, ys, placed, extra, dropped, passes, ground: { island: sil }, paths, objects: everything, pens, walkAreas, lots, labels,
    decals: fw.decals.filter((d) => !(fld.decals.includes(d) || ln.decals.includes(d)) || kept.has(`${d.x + 8}:${d.y + 9}`)),
    spots: Object.values(walkAreas).flatMap((w) => w.spots), sleep };
}

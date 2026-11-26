// Shared fixtures for the village tests: the stamp catalog and Facu's 4 groups (sceneSeed() in src/main/auto.js,
// which imports electron and can't load here).
import fs from 'node:fs';
import { load } from '../../src/shared/village/stamps.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));

export const FACU = {
  groups: [['g1', 'Personal', '#E69F00', 'granja'], ['g2', 'Westock', '#56B4E9', 'deposito'], ['g3', 'dardo', '#009E73', 'forja'], ['g4', 'whatsnap', '#F0E442', 'correo']]
    .map(([id, name, color, building], order) => ({ id, name, color, building, order })),
  counts: { g1: 5, g2: 1, g3: 2, g4: 1 },
};

// A rough assembly of Tasks 40-46 for the tests and the throwaway renders, until Task 47a's generate(). Not the generator:
// provisional labels, and what gets dropped is only filtered out.
import { widths, pickStamp, depths, core, restamp, span } from '../../src/shared/village/lots.js';
import { expand, at, SHALLOW } from '../../src/shared/village/stamps.js';
import { silhouette, flatten, inside } from '../../src/shared/village/island.js';
import { branches, exits } from '../../src/shared/village/paths.js';
import { region, spots, contains } from '../../src/shared/village/regions.js';
import { forest, groves, flats, neighbors, extraPens, fields, extraProps, density } from '../../src/shared/village/fill.js';
import { pen, stock } from '../../src/shared/village/pens.js';
import { boxAt, BUBBLE, BODY, BENCH } from '../../src/shared/village/geom.js';
import { check } from '../../src/shared/village/invariants.js';
import { hash } from '../../src/shared/villagers.js';
import { measure } from './measure.js';

const sprite = (o) => {
  const s = measure.size(o.name), r = { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
  return o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r;
};
// trimmed first when a village is too dense (spec 5.8): groves, extra props, then field columns, highest index first
const TRIM = ['grove2', 'grove', 'prop2', 'prop', 'field'];
const slotKind = (o) => o.slot?.split(':')[0], slotIndex = (o) => +o.slot.split(':')[2];

export function village(groups, counts, W, H, seed = 7) {
  const deep = H >= 240, profile = deep ? 'deep' : 'shallow', colorOf = (g) => groups.find((q) => q.id === g)?.color;
  const picked = widths(groups, counts, W).map((lot, i) => ({ group: lot.group, lot, color: groups[i].color, stamp: pickStamp(groups[i], lot, seed, catalog) })).filter((p) => p.stamp);
  const { cols, x0 } = span(W), yb = H - (deep ? 34 : 18), rows = Math.floor((yb - 14) / 16), top = yb - 16 * rows;
  const ys = deep ? Math.min(top + ((16 * rows - 16) >> 1), yb - 16 - Math.max(...picked.map((p) => p.stamp.front))) : yb - 16 - SHALLOW.front;
  // the top row stays clear: at the island's ends its cell is a diagonal corner
  const D = depths(picked, seed, profile, measure, { back: ys - top - 12, front: yb - 16 - ys });
  const E = picked.map((p, i) => expand(deep ? restamp(p.stamp, D[i]) : p.stamp, measure, p.color, profile));
  const placed = picked.map((p, i) => ({ group: p.group, x: core(p.lot, p.stamp, seed), y: ys, e: E[i], stamp: p.stamp }));
  let sil = silhouette(cols, rows, seed, { profile, x0, yb });
  const box = { ...silhouette(cols, rows, seed, { full: true, x0, yb }), cliffRows: sil.cliffRows };   // the island's whole rows, end corners kept
  const M = placed.map((p) => at(p.e, p.x, p.y, p.group));
  // provisional labels (Task 47a makes the real ones): on the main roof, 6 px into it, cut to the lot
  const labels = placed.map((p, i) => {
    const b = M[i].objects.find((o) => o.main) ?? M[i].objects.find((o) => o.kind === 'building'), s = sprite(b), lot = picked[i].lot, name = groups.find((g) => g.id === p.group).name ?? p.group;
    const w = Math.min(measure.text(name), lot.w);
    return { group: p.group, name, x: Math.max(lot.x, Math.min(lot.x + lot.w - w, b.x - (w >> 1))), y: s.y - 7, w, h: 13 };
  });
  // the margins (46b), in their order of claim: neighbors, field columns, extra pens, extra props
  const lots = picked.map((p, i) => ({ group: p.group, x: p.lot.x, w: p.lot.w, sleep: M[i].sleep }));
  const ctx = { profile, ys, box, lots, placed, labels, measure, seed, catalog, counts, at, pen: (q) => pen(q, measure),
    stock: (q, animals, sd, g) => stock(q, animals, (sd ^ hash(g)) >>> 0, measure), expand: (s, g) => expand(s, measure, colorOf(g), profile) };
  const nbs = neighbors(ctx), xpens = extraPens(ctx, nbs), extra = [...nbs, ...xpens], all = [...placed, ...extra];
  const exitAt = exits(all, sil, seed).map((x) => ({ x: x.x, y: top, w: 16, h: yb - top }));
  const fld = fields(ctx, extra, exitAt), props = extraProps(ctx, extra, exitAt);
  const A = all.map((p) => {
    const a = at(p.e, p.x, p.y, p.group);
    if (p.owner) a.objects = a.objects.map((o) => ({ ...o, group: p.owner, ...(p.stamp && o.kind === 'building' && { neighbor: true }) }));
    return a;
  });
  const loose = [...fld.objects, ...props];
  const toTop = (r) => ({ ...r, y: top, h: r.y + r.h - top });   // a way out to the back edge: the ground under it is kept
  sil = flatten(sil, [
    ...A.flatMap((a) => a.objects.map(sprite)), ...loose.map(sprite), ...A.flatMap((a) => a.spots.flatMap((s) => [boxAt(BUBBLE, s.x, s.y), boxAt(BODY, s.x, s.y)])),
    ...A.flatMap((a) => a.sleep.map((s) => boxAt(BODY, s.x, s.y))), ...labels,
    ...A.flatMap((a) => a.paths.filter((p) => p.far !== 'bottom' || p.end.kind !== 'edge').map((p) => (p.end.kind === 'edge' ? toTop(p) : p))),
    ...exits(all, sil, seed).filter((x) => x.far === 'top').map((x) => toTop({ x: x.x, y: ys, w: 16, h: 0 })),
  ]);
  // a label with a corner off the island moves down up to 6 px, then toward the middle of its lot (spec 5.7)
  labels.forEach((l, i) => {
    const lot = picked[i].lot, mid = lot.x + (lot.w >> 1) - (l.w >> 1);
    for (let dy = 0; dy <= 6; dy++) if (inside(sil, { ...l, y: l.y + dy })) { l.y += dy; return; }
    l.y += 6;
    for (let k = 1; Math.abs(mid - l.x) >= 1 && k < lot.w; k++) { l.x += Math.sign(mid - l.x); if (inside(sil, l)) return; }
    // still cut (a lot as narrow as its label at an end corner): truncated from its outer side, as with an ellipsis
    const left = l.x - sil.x0 < sil.x0 + 16 * sil.cols - l.x - l.w;
    while (l.w > 20 && !inside(sil, l)) { l.w--; if (left) l.x++; }
  });
  const { paths: first, dropped } = branches(all, sil, seed), gone = new Set(dropped);
  const live = (o) => ![o.id, o.grp, o.pen].some((k) => gone.has(k));
  const objects = [...A.flatMap((a) => a.objects).filter(live), ...loose], pens = A.flatMap((a) => a.pens).filter((p) => !gone.has(p.id));
  const sleep = M.flatMap((a) => a.sleep), lotOf = (i) => picked[i].lot;
  // content first: the spots are chosen on a full island (only its rows count), then the island is kept under them,
  // so a group's spots don't depend on how ragged the edge came out at this width. That island keeps its two end corners
  // (no flatten removes them) and, deep, leaves the top row out but where a sprite or a designed spot's bubble already
  // needs it (flatten takes the neighbor columns too): bubbles never flatten the ragged edge, they only use what the buildings took anyway
  const need = Array(cols).fill(1);
  for (const r of [...objects.map(sprite), ...M.flatMap((a) => a.spots.map((t) => boxAt(BUBBLE, t.x, t.y)))]) if (r.y < top + 16) for (let c = Math.floor((r.x - x0) / 16) - 1; c <= Math.floor((r.x + r.w - 1 - x0) / 16) + 1; c++) if (c >= 0 && c < cols) need[c] = 0;
  const full = { ...box, top: deep ? need : Array(cols).fill(0) }, world = { sil: full, objects, paths: first, sleep, spots: [] };
  // a group that can't place all its villagers under the top row (whatsnap's yard at 360x251) gets the whole of it
  const chosen = placed.map((p, i) => {
    const pick = (isl) => spots(lotOf(i), { ...p, a: M[i] }, region(lotOf(i), isl, objects, pens, measure), labels, counts[p.group] ?? 0, seed, { ...world, sil: isl });
    let S = pick(full);
    if (S.length < (counts[p.group] ?? 0) + 1) { const T = pick(box); if (T.length > S.length) S = T; }
    world.spots.push(...S);
    return S;
  });
  sil = flatten(sil, chosen.flat().flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y), boxAt(BENCH[s.side], s.x, s.y)]));
  const { paths } = branches(all, sil, seed), walkAreas = {};
  const decals = [...A.flatMap((a) => a.decals), ...fld.decals];
  // the fill (46a) on the final island; under 12 % a second pass of groves and props, over 18 % a trim (spec 5.8)
  const fw = { profile, sil, ys, lots, placed, objects, paths, pens, labels, decals, spots: chosen.flat(), sleep };
  for (const f of [forest, groves, flats]) fw.objects = [...fw.objects, ...f(fw, seed, measure)];
  const dens = () => density({ ground: { island: sil }, paths, objects: fw.objects });
  let passes = 1;
  if (dens() < 0.12) {
    passes = 2;
    fw.objects = [...fw.objects, ...groves(fw, seed, measure, 2)];
    fw.objects = [...fw.objects, ...extraProps(ctx, extra, exitAt, fw, 2)];
  }
  for (let kind; dens() > 0.18 && (kind = TRIM.find((k) => fw.objects.some((o) => slotKind(o) === k)));) {
    const victim = fw.objects.filter((o) => slotKind(o) === kind).reduce((m, o) => (slotIndex(o) > slotIndex(m) ? o : m));
    fw.objects = fw.objects.filter((o) => !(slotKind(o) === kind && slotIndex(o) === slotIndex(victim) && o.group === victim.group));
  }
  const everything = fw.objects, kept = new Set(everything.filter((o) => slotKind(o) === 'field').map((o) => `${o.x}:${o.y}`));
  placed.forEach((p, i) => {
    const rects = region(lotOf(i), sil, everything, pens, measure);
    walkAreas[p.group] = { rects, spots: chosen[i].filter((s) => contains(rects, s) && [BODY, BUBBLE, BENCH[s.side]].every((b) => inside(sil, boxAt(b, s.x, s.y)))) };
  });
  return { profile, ys, placed, extra, dropped, passes, ground: { island: sil }, paths, objects: everything, pens, walkAreas, lots, labels,
    decals: decals.filter((d) => !fld.decals.includes(d) || kept.has(`${d.x + 8}:${d.y + 9}`)),
    spots: Object.values(walkAreas).flatMap((w) => w.spots), sleep };
}

// check() of an assembled village
export const checkAll = (L) => check(L, measure);

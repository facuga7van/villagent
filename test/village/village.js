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
import { forest, groves, flats, neighbors, extraPens, fields, extraProps, lanes, coverage } from '../../src/shared/village/fill.js';
import { pen, stock } from '../../src/shared/village/pens.js';
import { boxAt, BUBBLE, BODY, BENCH } from '../../src/shared/village/geom.js';
import { check } from '../../src/shared/village/invariants.js';
import { hash } from '../../src/shared/villagers.js';
import { measure } from './measure.js';

const sprite = (o) => {
  const s = measure.size(o.name), r = { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h };
  return o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r;
};
// density = visible coverage of the walkable grass (spec 5.8): at least 12 % (more groves until then), and the fill never
// takes it past 60 %, the approved 360 mockup's own coverage; trimmed first: groves, extra props, lanes, field columns
const FLOOR = 0.12, CEILING = 0.6, TRIM = ['grove', 'prop', 'lane', 'field'];
const slotKind = (o) => o.slot?.split(':')[0], slotIndex = (o) => +o.slot.split(':')[2];
const spotBoxes = (s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y), boxAt(BENCH[s.side], s.x, s.y)];

export function village(groups, counts, W, H, seed = 7) {
  const deep = H >= 240, profile = deep ? 'deep' : 'shallow', colorOf = (g) => groups.find((q) => q.id === g)?.color;
  const picked = widths(groups, counts, W).map((lot, i) => ({ group: lot.group, lot, color: groups[i].color, stamp: pickStamp(groups[i], lot, seed, catalog) })).filter((p) => p.stamp);
  const { cols, x0 } = span(W), yb = H - (deep ? 34 : 18), rows = Math.floor((yb - 14) / 16), top = yb - 16 * rows;
  const ys = deep ? Math.min(top + ((16 * rows - 16) >> 1), yb - 16 - Math.max(...picked.map((p) => p.stamp.front))) : yb - 16 - SHALLOW.front;
  // the top row stays clear: at the island's ends its cell is a diagonal corner
  const D = depths(picked, seed, profile, measure, { back: ys - top - 12, front: yb - 16 - ys });
  const E = picked.map((p, i) => expand(deep ? restamp(p.stamp, D[i]) : p.stamp, measure, p.color, profile));
  const placed = picked.map((p, i) => ({ group: p.group, x: core(p.lot, p.stamp, seed), y: ys, e: E[i], stamp: p.stamp }));
  const box = { ...silhouette(cols, rows, seed, { full: true, x0, yb }), cliffRows: deep ? 2 : 1 };   // the island's whole rows, end corners kept
  const M = placed.map((p) => at(p.e, p.x, p.y, p.group)), lotOf = (i) => picked[i].lot;
  // provisional labels (Task 47a makes the real ones): on the main roof, 6 px into it, cut to the lot
  const labels = placed.map((p, i) => {
    const b = M[i].objects.find((o) => o.main) ?? M[i].objects.find((o) => o.kind === 'building'), s = sprite(b), lot = lotOf(i), name = groups.find((g) => g.id === p.group).name ?? p.group;
    const w = Math.min(measure.text(name), lot.w);
    return { group: p.group, name, x: Math.max(lot.x, Math.min(lot.x + lot.w - w, b.x - (w >> 1))), y: s.y - 7, w, h: 13 };
  });

  // 1. the spots first: a neighborhood's identity. They see only the stamps (their objects, paths and pens, the street)
  // and the island's rows: deep, under the top row but where a sprite or a designed spot's bubble already needs it (so they
  // never flatten the ragged edge), or the whole of it for a group that can't place all its villagers otherwise
  const stampObjects = M.flatMap((a) => a.objects), stampPens = M.flatMap((a) => a.pens), sleep = M.flatMap((a) => a.sleep);
  const stampPaths = [...M.flatMap((a) => a.paths), { id: 'street', x: x0, y: ys, w: 16 * cols, h: 16 }];
  const need = Array(cols).fill(1);
  for (const r of [...stampObjects.map(sprite), ...M.flatMap((a) => a.spots.map((t) => boxAt(BUBBLE, t.x, t.y)))]) if (r.y < top + 16) for (let c = Math.floor((r.x - x0) / 16) - 1; c <= Math.floor((r.x + r.w - 1 - x0) / 16) + 1; c++) if (c >= 0 && c < cols) need[c] = 0;
  const under = { ...box, top: deep ? need : Array(cols).fill(0) }, world = { objects: stampObjects, paths: stampPaths, sleep, spots: [] };
  const chosen = placed.map((p, i) => {
    const pick = (isl) => spots(lotOf(i), { ...p, a: M[i] }, region(lotOf(i), isl, stampObjects, stampPens, measure), labels, counts[p.group] ?? 0, seed, { ...world, sil: isl });
    let S = pick(under);
    if (S.length < (counts[p.group] ?? 0) + 1) { const T = pick(box); if (T.length > S.length) S = T; }
    world.spots.push(...S);
    return S;
  });
  const avoid = [...chosen.flat().flatMap(spotBoxes), ...sleep.map((s) => boxAt(BODY, s.x, s.y))];

  // 2. the margins (46b) around them, in their order of claim: neighbors, the ways out, extra pens, field columns, props
  const lots = picked.map((p, i) => ({ group: p.group, x: p.lot.x, w: p.lot.w, sleep: M[i].sleep }));
  const ctx = { profile, ys, box, lots, placed, labels, avoid, measure, seed, catalog, counts, at, pen: (q) => pen(q, measure),
    stock: (q, animals, sd, g) => stock(q, animals, (sd ^ hash(g)) >>> 0, measure), expand: (s, g) => expand(s, measure, colorOf(g), profile) };
  let sil = silhouette(cols, rows, seed, { profile, x0, yb });
  const nbs = neighbors(ctx), ways = exits([...placed, ...nbs], sil, seed, avoid), exitAt = ways.map((x) => ({ x: x.x - 2, y: top, w: 20, h: yb - top }));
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
    ...A.flatMap((a) => a.objects.map(sprite)), ...loose.map(sprite), ...avoid, ...labels,
    ...A.flatMap((a) => a.paths.filter((p) => p.far !== 'bottom' || p.end.kind !== 'edge').map((p) => (p.end.kind === 'edge' ? toTop(p) : p))),
    ...ways.filter((x) => x.far === 'top').map((x) => toTop({ x: x.x, y: ys, w: 16, h: 0 })),
  ]);
  // a label with a corner off the island moves down up to 6 px, then toward the middle of its lot (spec 5.7)
  labels.forEach((l, i) => {
    const lot = lotOf(i), mid = lot.x + (lot.w >> 1) - (l.w >> 1);
    for (let dy = 0; dy <= 6; dy++) if (inside(sil, { ...l, y: l.y + dy })) { l.y += dy; return; }
    l.y += 6;
    for (let k = 1; Math.abs(mid - l.x) >= 1 && k < lot.w; k++) { l.x += Math.sign(mid - l.x); if (inside(sil, l)) return; }
    // still cut (a lot as narrow as its label at an end corner): truncated from its outer side, as with an ellipsis
    const left = l.x - sil.x0 < sil.x0 + 16 * sil.cols - l.x - l.w;
    while (l.w > 20 && !inside(sil, l)) { l.w--; if (left) l.x++; }
  });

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
    const rects = region(lotOf(i), sil, everything, pens, measure);
    walkAreas[p.group] = { rects, spots: chosen[i].filter((s) => contains(rects, s) && [BODY, BUBBLE, BENCH[s.side]].every((b) => inside(sil, boxAt(b, s.x, s.y)))) };
  });
  return { profile, ys, placed, extra, dropped, passes, ground: { island: sil }, paths, objects: everything, pens, walkAreas, lots, labels,
    decals: fw.decals.filter((d) => !(fld.decals.includes(d) || ln.decals.includes(d)) || kept.has(`${d.x + 8}:${d.y + 9}`)),
    spots: Object.values(walkAreas).flatMap((w) => w.spots), sleep };
}

// check() of an assembled village
export const checkAll = (L) => check(L, measure);

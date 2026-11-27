// The village generator (organic town spec): groups and terminals in, the whole island out. Pure: sizes come from
// `measure`, the house and yard types from `catalog`, every choice from the seed and each plot's own place (town.js).
// The order:
//   1. the town plan: a site per group, a plot per terminal, the closings (town.js); the roads (roads.js); what stands on
//      them (build); a label on each hall (regions.js)
//   2. the island: the hull of what is built plus a meadow margin (island.js hull)
//   3. the fill (fill.js townFill): gardens, fields, groves and flowers, off every plot in use and the next free ones
//   4. the walk regions and each villager's own spot and sleep spot (regions.js), in its terminal's order
// generate(groups, terminals, seed, measure, catalog) ->
//   { need: { w, h }, bounds, core: [rect], town, ground: { island, tiles, decals }, paths, objects, pens, walkAreas, lots, labels }
// in town coordinates (the plaza's well on the origin): village.js places the island in its box. bounds = what it draws
// (the island, its cliff, every sprite EDGE px clear); need = its size, in logical px. groups: [{ id, name, color, building, site }]; terminals: [{ id, group, plot }] in their order
// (villager k of a group stands on the spot of its group's k-th terminal). A missing or repeated site or plot (a model
// that hasn't caught up with main yet) takes the lowest free one, as the store does.
import { town, build, ahead, PLAZA } from './town.js';
import { roads } from './roads.js';
import { hull, inside, cells, crop as cropIsland } from './island.js';
import { townLabels, townRegion, townSpots } from './regions.js';
import { townFill } from './fill.js';
import { tiles } from './paths.js';
import { reach } from './invariants.js';

export const MEADOW = 10;   // the island's margin around what is built
const CELL = 16;
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const lowest = (used) => { let n = 0; while (used.has(n)) n++; return n; };
const soilOf = (decals) => decals.map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }));

// each group's site and its terminals' plots, valid and distinct (the lowest free one otherwise), in their order
function plan(groups, terminals) {
  const sites = new Set(), out = [];
  for (const g of groups) {
    const site = Number.isInteger(g.site) && g.site >= 0 && g.site < 8 && !sites.has(g.site) ? g.site : lowest(sites);
    if (site > 7) continue;   // a 9th group has no site (and no color): it isn't drawn
    sites.add(site);
    const plots = new Set(), ts = terminals.filter((t) => t.group === g.id).map((t) => {
      const plot = Number.isInteger(t.plot) && t.plot >= 0 && !plots.has(t.plot) ? t.plot : null;
      if (plot !== null) plots.add(plot);
      return { ...t, plot };
    });
    for (const t of ts) if (t.plot === null) { t.plot = lowest(plots); plots.add(t.plot); }
    out.push({ g, site, ts });
  }
  return out;
}

// the built town before the fill: plan, roads, buildings, labels, island, regions and spots
export function compose(groups, terminals, seed, measure, catalog) {
  const P = plan(groups, terminals);
  const t = town(seed, P.map(({ g, site, ts }) => ({ id: g.id, site, type: g.building, color: g.color, plots: ts.map((x) => x.plot) })), catalog, measure);
  const paths = roads(t), { objects, pens, lots } = build(t, measure, seed);
  const labels = townLabels(t, measure, Object.fromEntries(P.map(({ g }) => [g.id, g.name ?? g.id])));
  // a yard is no way in, only a decoration: the island doesn't grow for it, its props stay where the island already is
  const core = [PLAZA, ...paths, ...t.groups.flatMap((g) => [...g.plots.map((p) => p.reserve), ...(g.closing?.kind === 'pen' ? [g.closing.reserve] : [])]), ...labels];
  const sil = hull(core, MEADOW, seed);
  const kept = objects.filter((o) => !o.id?.startsWith('close.') || inside(sil, sprite(o, measure)));
  const built = [...core, ...kept.filter((o) => o.id?.startsWith('close.')).map((o) => sprite(o, measure))];   // + the yards' props
  return { town: t, plan: P, core, built, ground: { island: sil }, paths, objects: kept, pens, lots, labels, walkAreas: {}, decals: [] };
}

// the walk regions (around everything, the soil included) and each villager's spot, sleep spot and home, in its terminal's order
export function walkRegions(L, measure) {
  const soil = soilOf(L.decals), walkAreas = {};
  const lots = L.plan.map(({ g, ts }) => {
    const tg = L.town.groups.find((q) => q.id === g.id), rects = townRegion(L.town, tg, L.ground.island, L.objects, L.pens, L.paths, measure, soil);
    const own = townSpots(tg, rects, L.objects, L.labels), at = (k) => tg.plots.findIndex((p) => p.k === k);
    walkAreas[g.id] = { rects, spots: ts.map((t) => own.spots[at(t.plot)]) };
    const B = L.objects.filter((o) => o.kind === 'building' && o.group === g.id);
    const home = (p) => ({ x: p.door.x, y: p.door.side === 'front' ? p.y + 2 : p.door.apron.y + 8 });
    // an empty group (no terminal yet) has its site and nothing on it
    const hall = tg.plots.find((p) => p.k === 0) ?? tg.plots[0], rs = tg.plots.map((p) => p.reserve);
    const x = rs.length ? Math.min(...rs.map((r) => r.x)) : 0, w = rs.length ? Math.max(...rs.map((r) => r.x + r.w)) - x : 0;
    return { group: g.id, site: tg.site, x, w, core: hall ? { x: hall.x, y: hall.y } : null,
      buildings: B.map(({ id, name, x: bx, y, door, main }) => ({ id, name, x: bx, y, door, apron: door.apron, main: !!main })),
      pens: L.pens.filter((q) => q.group === g.id).map((q) => ({ id: q.id, ...q.rect })),
      sleep: ts.map((t) => own.sleep[at(t.plot)]), homes: ts.map((t) => home(tg.plots[at(t.plot)])) };
  });
  return { ...L, walkAreas, lots };
}

// what the town draws, in town coordinates: the island with its cliff, and every sprite or label that hangs past it (a
// crown at a side, a chimney), plus EDGE px only on a side where something does hang past (the overhang that exists, per
// edge). need = its size: the box never cuts a crown, nor lets one touch its edge
export const EDGE = 4;
function boundsOf(sil, objects, labels, measure) {
  const I = { x0: sil.x0, y0: sil.yb - CELL * sil.rows, x1: sil.x0 + CELL * sil.cols, y1: sil.yb + CELL * sil.cliffRows };
  const rs = [...objects.map((o) => sprite(o, measure)), ...labels];
  const x0 = Math.min(I.x0, ...rs.map((r) => r.x)), y0 = Math.min(I.y0, ...rs.map((r) => r.y));
  const x1 = Math.max(I.x1, ...rs.map((r) => r.x + r.w)), y1 = Math.max(I.y1, ...rs.map((r) => r.y + r.h));
  const pad = (v, edge, d) => (v === edge ? v : v + d);
  const x = pad(x0, I.x0, -EDGE), y = pad(y0, I.y0, -EDGE);
  return { x, y, w: pad(x1, I.x1, EDGE) - x, h: pad(y1, I.y1, EDGE) - y };
}
const needOf = (b) => ({ w: b.w, h: b.h });

// env.season (Task 52): the season's crops and flowers (manifest ambience.seasons[s]; none = stage 5, the goldens)
export function generate(groups, terminals, seed, measure, catalog, env = {}) {
  const L = compose(groups, terminals, seed, measure, catalog);
  const next = ahead(L.town, catalog, measure), f = townFill(L, [...L.built, ...next], seed, measure, next, env.season);
  const G = walkRegions({ ...L, objects: [...L.objects, ...f.objects], decals: f.decals }, measure);
  const sil = G.ground.island, bounds = boundsOf(sil, G.objects, G.labels, measure);
  return { ...G, bounds, need: needOf(bounds), ground: { island: sil, tiles: [...cells(sil), ...tiles(G.paths)], decals: G.decals } };
}

// the same town on its island with the meadow cut down to `n` cells around what is built (the fit ladder's second step,
// spec §7): what the cut leaves off the island goes (fill, a yard's prop), the regions are cut again
// (Task 69) A crop goes with its soil (stamps.js crops(): the 16x12 decal under its foot), or it stands on bare grass
// (lint C1). And a cut that leaves a spot, a sleep spot or a door out of walking reach from the plaza (reach(): a back
// view's villager under its house, the lowest door, once the meadow they walk around by is gone) keeps a cell more (spec §7:
// down to 1 cell around what is built), and if even that doesn't walk, it is no cut: the whole town
export function cropped(G, measure, n = 0) {
  const sil = cropIsland(G.ground.island, G.core, n);
  const soil = (o) => o.kind !== 'crop' || inside(sil, { x: o.x - 8, y: o.y - 9, w: 16, h: 12 });
  const on = (o) => (o.kind === 'forest' ? inside(sil, o.footprint) : inside(sil, sprite(o, measure)) && soil(o));
  const decals = G.decals.filter((d) => inside(sil, { x: d.x, y: d.y, w: 16, h: 12 }));
  const L = walkRegions({ ...G, ground: { island: sil }, objects: G.objects.filter(on), decals }, measure);
  const bounds = boundsOf(sil, L.objects, L.labels, measure);
  const C = { ...L, bounds, need: needOf(bounds), ground: { island: sil, tiles: [...cells(sil), ...tiles(L.paths)], decals } };
  return !reach(C).length ? C : n < 1 ? cropped(G, measure, 1) : G;
}

// The fill (organic town spec §5): what grows around the town and the only thing that changes as it grows. Every piece
// sits on its own fixed lattice in town coordinates and is there only while its place is free (townFill below), so growth
// adds pieces or takes away the ones under what is new, and never moves one. Pure.
import { hit, grow, place, rngFor } from './geom.js';
import { inside } from './island.js';

const CELL = 16;
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const FLATS = ['flat.tuft1', 'flat.tuft2', 'flat.tuft3', 'flat.tuft4', 'flat.clover1', 'flat.clover2', 'flat.grass1', 'flat.grass2', 'flat.sprout', 'flat.blue2', 'flat.blueL', 'flat.red2', 'flat.redL', 'flat.white2', 'flat.daisy', 'flat.daisyL'];
const TREES = ['tree.oak', 'tree.oak', 'tree.fir', 'tree.pine', 'tree.pineL'];
const CROPS = ['wheat', 'cabbage', 'carrot', 'pumpkin', 'kale', 'potato', 'beetroot', 'parsnip', 'radish', 'cauliflower'];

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

// ---- the organic town (spec §5, Task 66): what grows around the town. Every piece sits on its own fixed lattice in town
// coordinates, spaced so two pieces can never overlap, and is present only while it clears `blocked` (the plaza, the roads,
// the plots in use and the next free ones, the closings, the labels) and the island: it never looks at another piece. So a
// bigger town only removes the pieces under what is new and adds the ones its bigger island makes room for; nothing moves.
//   gap    a garden on each side of the east-west street, from a cross street's gap toward the plaza (up to 4 columns of 2
//          rows, each column its own piece), until that street is built
//   field  a crop plot within 16 px of a road (lint C4), one in a 72 x 56 cell
//   tree   a tree in a 20 x 18 cell: dense in grove blocks (4 x 4 cells), sparse elsewhere, never in a cross street's gap;
//          it frames the town at its edge and between its arms. Its crown never rises above the island's highest edge: the
//          box is sized to what the town draws (generate.js boundsOf), and a crown up there would make it taller (the author's 9
//          at the landscape Normal preset must stay whole). A crown over a lower column's edge, or past a side, may hang
//   bush   a bush, a stump or a rock in a grove's cell that got no tree: the grove's edge
//   bed    a garden in the next slot after each house in use (it yields to everything above)
//   flat   a flower or a tuft in a 16 px cell
// townFill(L, blocked, seed, measure, soft, season) -> { objects (each with its slot), decals }. soft: blocked rects a crop or a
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
// season (Task 52, manifest ambience.seasons[s]): { crops: [stage], pumpkins, flats }: the fields are placed as at stage 5
// (a season never moves or drops one), then each row grows the season's stage (seeded per row: same season, same town),
// autumn's front rows are pumpkins, winter's soil is bare; flats = how many flowers and tufts (x2 in spring). None: stage 5
export function townFill(L, blocked, seed, measure, soft = [], season = null) {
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
    if (inside(sil, o.footprint) && s.y >= Y0 && clear(s) && !gaps.some((a) => hit(a, s)) && !onCrops(s)) objects.push(o);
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
    if (rng() >= FLOWER * (season?.flats ?? 1)) continue;
    const o = place(FLATS[Math.floor(rng() * FLATS.length)], i * 16 + 4 + Math.floor(rng() * 8), j * 16 + 6 + Math.floor(rng() * 8), measure, { z: 0, slot: `flat:${i}:${j}` }), s = sprite(o, measure);
    if (inside(sil, s) && soft_(s) && !onCrops(s) && !beds.some((a) => hit(a, s))) objects.push(o);
  }
  return { objects: season ? grown(objects, season, seed, measure) : objects, decals };
}

// the crops of a season: per row (a plot's slot and its y) one stage of season.crops; autumn's front row of each plot
// becomes pumpkins (lint C5: still one species per row); no stage (winter): the soil alone
function grown(objects, season, seed, measure) {
  const rowOf = (o) => `${o.slot.slice(0, o.slot.lastIndexOf(':'))}@${o.y}`, plotOf = (o) => o.slot.slice(0, o.slot.lastIndexOf(':'));
  const front = new Map();
  for (const o of objects) if (o.kind === 'crop') front.set(plotOf(o), Math.max(front.get(plotOf(o)) ?? -Infinity, o.y));
  return objects.flatMap((o) => {
    if (o.kind !== 'crop') return [o];
    if (!season.crops?.length) return [];
    const [, kind] = o.name.split('.'), stages = season.crops, stage = stages[Math.floor(rngFor(seed, 'stage', rowOf(o))() * stages.length)];
    const k = season.pumpkins && o.y === front.get(plotOf(o)) ? 'pumpkin' : kind;
    return [place(`crop.${k}.${stage}`, o.x, o.y, measure, { slot: o.slot })];
  });
}

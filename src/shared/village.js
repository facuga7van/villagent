// Where things go in the village: THE layout interface. Since Task 48 the generator (src/shared/village/generate.js)
// fills it; this file adapts its result to the contract the scene reads.
//   layout(groups, counts, w, h, seed, measure, opts) -> { width, ground, objects, walkAreas, lots, labels, paths, pens,
//                                                          minWidth, minHeight, offset, profile, island }
//   groups     sorted by order; counts { [groupId]: terminals }; w, h in logical px (at least minWidth x minHeight)
//   measure    { size(name) -> { w, h, foot, footprint }, text(s) -> a label plate's width, roof(color), catalog: the
//              stamps.json data }: sizes come from the art (sprites.js / sizes.js), never from here
//   opts.full  window mode: the mainland, grass over the whole island area, no transparent pixel inside it
//   width      = w (no scroll)
//   ground     [{ name, x, y, w?, h?, sx?, sy? }]: flat tiles, top-left, in paint order (island cells, their texture,
//              path dirt and its grass fringe, soil); w/h/sx/sy = a part of the tile (a fringe strip)
//   objects    [{ name, kind, x, y, z?, lift?, anim?, group?, footprint, flip }]: things that stand, by their FOOT point
//              (x centered); z (default y) is the draw order; lift draws it higher than its foot
//   walkAreas  { [groupId]: { rects: [rect], spots: [{ x, y, side, kind }] } }: where a villager may walk (a union of
//              rects) and its group's workspots (villager k of the group owns spot k)
//   lots       [{ group, x, w, tier, level, stamp, core: { x, y }, buildings: [{ id, name, x, y, door, apron, main,
//              rect }], pens: [rect], sleep: [{ x, y, facing }], house: rect, door: { x, y } }]: one per group;
//              house / door = the main building's clickable rect and where /exit walks to (until Task 49)
//   labels     [{ group, x, y, w, h, name, foot }]: on the main roof; name cut with … to its plate; foot = its sort y
//   offset     where the island sits in the w x h window (the generator caps at 1024x640 and centers); every coordinate
//              above is already in window space
// Pure: no DOM, no art.
import { generate, minWidth as genMinWidth, MIN_HEIGHT } from './village/generate.js';
import { load } from './village/stamps.js';
import { sleepSpots } from './village/regions.js';

export const minHeight = () => MIN_HEIGHT;
export const minWidth = genMinWidth;

const catalogs = new WeakMap();   // stamps.json data -> its frozen catalog, loaded once
const catalogOf = (json) => { if (!catalogs.has(json)) catalogs.set(json, load(json)); return catalogs.get(json); };

// a name cut with … until its plate fits w
function fit(name, w, text) {
  let n = name;
  while (n.length > 1 && text(n) > w) n = `${n.slice(0, n.endsWith('…') ? -2 : -1)}…`;
  return n;
}

// everything moved by (dx, dy): the island sits at `offset` in the window
function shift(L, dx, dy) {
  if (!dx && !dy) return L;
  const r = (q) => q && { ...q, x: q.x + dx, y: q.y + dy };
  const door = (d) => d && { ...d, x: d.x + dx, y: d.y + dy, rect: r(d.rect), apron: r(d.apron) };
  const obj = (o) => ({ ...o, x: o.x + dx, y: o.y + dy, ...(o.z !== undefined && { z: o.z + dy }), footprint: r(o.footprint), ...(o.door && { door: door(o.door) }) });
  return {
    ...L,
    ys: L.ys + dy,
    ground: { ...L.ground, island: { ...L.ground.island, x0: L.ground.island.x0 + dx, yb: L.ground.island.yb + dy }, tiles: L.ground.tiles.map(r), decals: L.ground.decals.map(r) },
    objects: L.objects.map(obj), paths: L.paths.map(r), labels: L.labels.map(r), placed: L.placed.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    pens: L.pens.map((p) => ({ ...p, rect: r(p.rect), inner: r(p.inner), gate: r(p.gate), front: r(p.front) })),
    walkAreas: Object.fromEntries(Object.entries(L.walkAreas).map(([g, a]) => [g, { rects: a.rects.map(r), spots: a.spots.map(r) }])),
    lots: L.lots.map((l) => ({ ...l, x: l.x + dx, sleep: l.sleep.map(r), pens: l.pens.map(r), buildings: l.buildings.map((b) => ({ ...obj(b), apron: r(b.apron) })) })),
  };
}

export function layout(groups, counts, w, h, seed, measure, opts = {}) {
  const G = shift(generate(groups, counts, w, h, seed, measure, catalogOf(measure.catalog), opts), 0, 0);
  const L = shift(G, G.offset.x, G.offset.y);
  const rect = (b) => { const s = measure.size(b.name); return { x: b.x - (s.w >> 1), y: b.y - s.foot, w: s.w, h: s.h }; };
  const lots = L.lots.map((l) => {
    const p = L.placed.find((q) => q.group === l.group), main = l.buildings.find((b) => b.main) ?? l.buildings[0];
    const region = L.walkAreas[l.group]?.rects ?? [], inRegion = (s) => region.some((q) => s.x >= q.x && s.x < q.x + q.w && s.y >= q.y && s.y < q.y + q.h);
    // the stamp's own sleep spots first, then beside each building's door (on its region, 16 px from the others)
    const sleep = [...l.sleep];
    for (const s of l.buildings.flatMap((b) => sleepSpots(b, measure))) if (inRegion(s) && sleep.every((q) => Math.hypot(q.x - s.x, q.y - s.y) >= 16)) sleep.push(s);
    return { ...l, core: { x: p.x, y: p.y }, buildings: l.buildings.map((b) => ({ ...b, rect: rect(b) })), sleep,
      house: rect(main), door: { x: main.door.x, y: main.door.side === 'front' ? main.y + 2 : main.door.apron.y + 8 } };
  });
  const labels = L.labels.map((l) => {
    const main = lots.find((x) => x.group === l.group)?.buildings.find((b) => b.main);
    return { ...l, name: fit(l.name, l.w, measure.text), foot: (main?.y ?? l.y) + 0.5 };
  });
  // window mode: grass under the whole window first (the island area may be up to 15 px smaller, or capped at 1024x640)
  const under = [];
  if (opts.full) for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) under.push({ name: 'island.grass', x, y });
  const ground = [...under, ...L.ground.tiles.flatMap((t) => (t.over ? [t, { name: t.over, x: t.x, y: t.y }] : [t])), ...L.ground.decals];
  return {
    width: w, ground, objects: L.objects.map((o) => ({ ...o, flip: false })), walkAreas: L.walkAreas, lots, labels,
    paths: L.paths, pens: L.pens, minWidth: L.minWidth, minHeight: L.minHeight, offset: L.offset, profile: L.profile,
    island: L.ground.island, backdrop: L.ground.backdrop,
  };
}

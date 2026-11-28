// The realism lint's hand-built cases (Task 60b-c): per rule id, bad() = the smallest layout that breaks only that rule,
// good() = the same one fixed. Each returns { L, catalog?, measure? } for lint(L, measure, catalog).
//
// base(): a flat 256x192 island (grass x 0..256, y 16..208), the street at y 96..112. North of it a flat-3x2 house
// ('dwp', door in column 0, its chimney over column 2); south of it a hut with a back door, and a 3x3 pen with its gate
// on the top run, one cow inside. Everything every rule reads, and none of it breaks one.
import { pen } from '../../src/shared/village/pens.js';
import { place } from '../../src/shared/village/geom.js';
import { M, measure } from './measure.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

export function base() {
  const P = pen({ id: 'pen', x: 96, y: 128, cols: 3, rows: 3, gate: { side: 'top', col: 1 } }, measure);
  const cow = place('animal.cow', P.inner.x + 6, P.inner.y + 9, measure, { pen: 'pen' });
  return {
    ground: { island: { x0: 0, yb: 208, cols: 16, rows: 12, top: Array(16).fill(0), bottom: Array(16).fill(0), cliffRows: 2 } },
    objects: [
      place('bld.flat-3x2.orange', 60, 80, measure, { id: 'h', wall: 'dwp', main: true,
        door: { side: 'front', x: 44, y: 80, color: '#E69F00', rect: { x: 36, y: 69, w: 16, h: 11 }, apron: { x: 36, y: 80, w: 16, h: 16 } } }),
      place('part.chimney1', 76, 80, measure, { lift: 14, grp: 'h', z: 80.5 }),
      place('bld.hut.orange', 176, 184, measure, { id: 'barn',
        door: { side: 'back', x: 176, y: 128, color: '#E69F00', rect: { x: 168, y: 173, w: 16, h: 11 }, apron: { x: 168, y: 112, w: 16, h: 16 } } }),
      ...P.objects, cow,
    ],
    paths: [
      { id: 'street', x: 0, y: 96, w: 256, h: 16, end: null },
      { id: 'p.h', x: 36, y: 80, w: 16, h: 16, far: 'top', end: { kind: 'door', ref: 'h' } },
      { id: 'p.barn', x: 168, y: 112, w: 16, h: 16, far: 'bottom', end: { kind: 'door', ref: 'barn' } },
      { id: 'p.pen', x: 112, y: 112, w: 16, h: 24, far: 'bottom', end: { kind: 'gate', ref: 'pen' } },
    ],
    pens: [{ id: 'pen', rect: P.rect, inner: P.inner, gate: P.gate, front: P.front }],
    decals: [],
    lots: [{ group: 'g1', sleep: [] }],
    walkAreas: { g1: { rects: [{ x: 0, y: 112, w: 96, h: 96 }], spots: [] } },
    labels: [],
  };
}

const obj = (L, id) => L.objects.find((o) => o.id === id);
const named = (L, name) => L.objects.find((o) => o.name === name);
const fence = (L, x, y) => L.objects.find((o) => o.kind === 'fence' && o.x === x && o.y === y);   // the pen's cell centers: x 104/120/136, y 142/158/174
// a crop, and a field of them with their soil (a decal under each foot, as stamps.js lays them)
const crop = (kind, x, y) => place(`crop.${kind}.5`, x, y, measure);
const field = (L, cs) => { for (const [k, x, y] of cs) { L.objects.push(crop(k, x, y)); L.decals.push({ name: 'decal.soil0', x: x - 8, y: y - 9 }); } };
// P4: no cart in today's catalog, so a fixture sprite (spec §11: P4 covers carts when they land)
const CART = { ...measure, size: (n) => (n === 'prop.cart' ? { w: 24, h: 16, foot: 16, kind: 'cart', footprint: { dx: -11, dy: -6, w: 22, h: 6 } } : measure.size(n)) };
const withCart = (y) => { const L = base(); L.objects.push(place('prop.cart', 220, y, CART)); return L; };
// a walk as walkSweep records it: one villager along a polyline, 3 px a step
function walk(pts) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
    for (let k = i > 1 ? 1 : 0; k <= n; k++) out.push([{ id: 'a', x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n }]);
  }
  return out;
}
// a case: change(L) on base() for bad, fix(L) after it for good (default: base() untouched)
// a case whose measure draws every animal as a 1 px dot (its pad takes the whole frame but one pixel)
const dots = (c) => {
  const m = { ...measure, size: (n) => { const z = measure.size(n); return n.startsWith('animal.') ? { ...z, pad: [z.foot - 1, z.w - (z.w >> 1) - 1, z.h - z.foot, z.w >> 1] } : z; } };
  return { bad: () => ({ ...c.bad(), measure: m }), good: () => ({ ...c.good(), measure: m }) };
};
const pair = (bad, good = () => {}) => ({ bad: () => { const L = base(); bad(L); return { L }; }, good: () => { const L = base(); good(L); return { L }; } });

export const CASES = {
  // ---- houses
  H1: pair((L) => { named(L, 'part.chimney1').x = 44; }),                                   // the casona: over the door
  H2: pair((L) => { obj(L, 'h').wall = 'dpw'; },                                             // over a window ('dpw': no plain column is farther)
    (L) => { obj(L, 'h').wall = 'dpp'; }),
  H3: pair((L) => { L.ground.island.bottom[2] = 8; }),                                      // the cliff runs through the apron's left half
  H4: pair((L) => { Object.assign(obj(L, 'h'), { wall: 'wdp' }); },                          // a window in the door's column
    (L) => { Object.assign(obj(L, 'h'), { wall: 'dwp' }); }),
  H5: pair((L) => { L.paths.find((p) => p.id === 'p.barn').end = { kind: 'edge' }; }),       // a path there, but not to the hidden door
  H6: pair((L) => { obj(L, 'h').door.color = '#56B4E9'; }),                                 // a blue door on an orange roof
  H7: pair((L) => { L.ground.island.top[2] = 3; }),                                          // a notch under column 2: neither a corner nor the middle

  // ---- pens (cells: x 104/120/136, y 142/158/174; the gate is the top middle)
  F1: pair((L) => { L.objects = L.objects.filter((o) => o !== fence(L, 136, 158)); }),
  F2: pair((L) => { fence(L, 104, 174).name = 'fence.run'; }),                               // a run where the bottom-left corner goes
  F3: pair((L) => { fence(L, 120, 174).name = 'fence.gate'; }),                              // a second gate
  F4: pair((L) => { L.paths = L.paths.filter((p) => p.id !== 'p.pen'); }),
  F5: pair((L) => { L.walkAreas.g1.spots.push({ x: 120, y: 122, side: 'right', kind: 'yard' }); }),   // a villager working in the gateway
  F6: pair((L) => { L.objects.push(place('tree.pine', 136, 161, measure, { kind: 'tree' })); }),   // a trunk through the east side
  // F7 with a fixture measure whose animals are drawn as a dot (no body to overlap: F11 stays out of it)
  F7: dots(pair((L) => { L.objects.push(place('animal.sheep', 122, 166, measure, { pen: 'pen' }), place('animal.pig', 116, 150, measure, { pen: 'pen' })); },   // 900 px² in 676
    (L) => { L.objects.push(place('animal.chicken', 122, 166, measure, { pen: 'pen' }), place('animal.duck', 116, 150, measure, { pen: 'pen' })); })),     // 540
  F11: pair((L) => { L.objects.push(place('animal.chicken', 124, 162, measure, { pen: 'pen' })); },   // a chicken over the cow
    (L) => { const cow = L.objects.find((o) => o.kind === 'animal'); L.objects = L.objects.filter((o) => o !== cow); L.objects.push(place('animal.duck', 120, 150, measure, { pen: 'pen' }), place('animal.duck', 120, 164, measure, { pen: 'pen' })); }),   // two ducks, one above the other
  F8: pair((L) => { const a = L.objects.find((o) => o.kind === 'animal'); Object.assign(a, place('animal.cow', 120, 172, measure, { pen: 'pen' })); }),   // on the bottom boards
  F9: pair((L) => { L.objects.push(place('prop.trough', 120, 176, measure, { pen: 'pen' })); },   // a trough on the fence
    (L) => { L.objects.push(place('prop.bucket', 124, 164, measure, { pen: 'pen' })); }),          // a pail inside
  F10: pair((L) => { L.decals.push({ name: 'decal.soil0', x: 112, y: 150 }); }),

  // ---- fields (the street's bottom is y 112: a soil cell at 115 is 3 px from it)
  C1: pair((L) => { L.objects.push(crop('wheat', 20, 124)); }, (L) => { field(L, [['wheat', 20, 124]]); }),
  C2: pair((L) => { field(L, [['wheat', 16, 124], ['wheat', 27, 124], ['wheat', 19, 136], ['wheat', 30, 138]]); },   // a row out of its furrow
    (L) => { field(L, [['wheat', 16, 124], ['wheat', 27, 124], ['wheat', 19, 136], ['wheat', 30, 136]]); }),
  C3: pair((L) => { field(L, [['wheat', 27, 136]]); L.objects.push(place('tree.pine', 30, 150, measure, { kind: 'tree' })); },
    (L) => { field(L, [['wheat', 27, 136]]); L.objects.push(place('tree.pine', 70, 150, measure, { kind: 'tree' })); }),
  C4: pair((L) => { field(L, [['wheat', 20, 190]]); }, (L) => { field(L, [['wheat', 20, 124]]); }),
  C5: pair((L) => { field(L, [['wheat', 16, 124], ['kale', 27, 124]]); }, (L) => { field(L, [['kale', 16, 124], ['kale', 27, 124]]); }),

  // ---- plaza and props
  P1: pair((L) => { L.objects.push(place('prop.well', 20, 190, measure)); }, (L) => { L.objects.push(place('prop.well', 20, 132, measure)); }),
  P2: pair((L) => { L.objects.push(place('prop.signRed', 120, 60, measure)); }, (L) => { L.objects.push(place('prop.signRed', 120, 92, measure)); }),
  P3: pair((L) => { L.objects.push(place('prop.bench', 225, 150, measure), place('prop.crates1', 225, 166, measure)); },   // a crate stack in its front cell
    (L) => { L.objects.push(place('prop.bench', 225, 150, measure), place('prop.crates1', 225, 190, measure)); }),
  P4: { bad: () => ({ L: withCart(150), measure: CART }), good: () => ({ L: withCart(118), measure: CART }) },
  P5: pair((L) => { L.objects.push(place('prop.barrel', 44, 92, measure)); }, (L) => { L.objects.push(place('prop.barrel', 70, 92, measure)); }),

  // ---- the mill (blades alone: their hub is 49 px under the foot)
  M1: pair((L) => { L.objects.push(place('mill.blades', 130, 105, measure)); }, (L) => { L.objects.push(place('mill.blades', 220, 105, measure)); }),

  // ---- trees
  T1: pair((L) => { L.objects.push(place('tree.pine', 200, 108, measure, { kind: 'tree' })); }, (L) => { L.objects.push(place('tree.pine', 200, 92, measure, { kind: 'tree' })); }),
  T2: pair((L) => { L.objects.push(place('tree.oak', 60, 92, measure)); }, (L) => { L.objects.push(place('tree.oak', 80, 92, measure)); }),   // its crown over the door

  // ---- a world theme's decoration (stream x): a lantern in the walk region south-west (villagers would walk through its
  // post), then on the open grass north-east; a spire on the flat house, then on the hut's pointed roof
  D1: pair((L) => { L.objects.push(place('prop.df.lantern', 20, 150, measure, { id: 'theme.lamp.t' })); }, (L) => { L.objects.push(place('prop.df.lantern', 200, 60, measure, { id: 'theme.lamp.t' })); }),
  D2: pair((L) => { L.objects.push(place('part.df.spire', 60, 80, measure, { grp: 'h', lift: measure.size('bld.flat-3x2.orange').foot - 1 })); },
    (L) => { L.objects.push(place('part.df.spire', 176, 184, measure, { grp: 'barn', lift: measure.size('bld.hut.orange').foot - 1 })); }),

  // ---- villagers' spots
  V1: pair((L) => { L.walkAreas.g1.spots.push({ x: 60, y: 92, side: 'left', kind: 'street' }); }, (L) => { L.walkAreas.g1.spots.push({ x: 60, y: 92, side: 'right', kind: 'street' }); }),
  // two apprentices on the open grass south-west: 15 px apart they overlap at the ears, 17 px apart they don't
  V4: pair((L) => { L.crew = [{ x: 30, y: 180 }, { x: 45, y: 180 }]; }, (L) => { L.crew = [{ x: 30, y: 180 }, { x: 47, y: 180 }]; }),
  // an apprentice in front of a standing villager (feet apart, figures over each other), then 17 px aside; and two
  // villagers one in front of the other, then a figure's height apart
  V5: pair((L) => { L.people = [{ x: 30, y: 180 }, { x: 70, y: 180 }, { x: 70, y: 196 }]; L.crew = [{ x: 30, y: 190 }]; },
    (L) => { L.people = [{ x: 30, y: 180 }, { x: 70, y: 180 }, { x: 70, y: 202 }]; L.crew = [{ x: 47, y: 190 }]; }),
  V2: pair((L) => { L.lots[0].sleep.push({ x: 200, y: 60, facing: 'left', of: 'h' }); }, (L) => { L.lots[0].sleep.push({ x: 61, y: 84, facing: 'left', of: 'h' }); }),
  // a barrel on the grass and a villager's recorded walk: straight across it (the old straight-line legs), or around it
  V3: pair((L) => { L.objects.push(place('prop.barrelA', 48, 160, measure)); L.walks = walk([[20, 156], [80, 156]]); },
    (L) => { L.objects.push(place('prop.barrelA', 48, 160, measure)); L.walks = walk([[20, 156], [20, 175], [80, 175], [80, 156]]); }),
};

// H6 also reads the manifest's recipes: a kit whose wall tiles come from another color's band
CASES.H6.recipes = {
  bad: () => { const m = clone(M); m.buildings.flat.wall.p = 200; return { L: base(), catalog: { manifest: m } }; },
  good: () => ({ L: base(), catalog: { manifest: M } }),
};
// H4 also reads every stamp's wall
CASES.H4.stamps = {
  bad: () => ({ L: base(), catalog: { stamps: [{ id: 'x', buildings: [{ name: 'bld.flat-2x2.{roof}', x: 32, y: -14, wall: 'wd', door: { side: 'front', x: 24 } }] }] } }),
  good: () => ({ L: base(), catalog: { stamps: [{ id: 'x', buildings: [{ name: 'bld.flat-2x2.{roof}', x: 32, y: -14, wall: 'dw', door: { side: 'front', x: 24 } }] }] } }),
};

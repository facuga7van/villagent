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
// a case: change(L) on base() for bad, fix(L) after it for good (default: base() untouched)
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
  F7: pair((L) => { L.objects.push(place('animal.sheep', 122, 166, measure, { pen: 'pen' }), place('animal.pig', 116, 150, measure, { pen: 'pen' })); },   // 900 px² in 676
    (L) => { L.objects.push(place('animal.chicken', 122, 166, measure, { pen: 'pen' }), place('animal.duck', 116, 150, measure, { pen: 'pen' })); }),      // 540
  F8: pair((L) => { const a = L.objects.find((o) => o.kind === 'animal'); Object.assign(a, place('animal.cow', 120, 172, measure, { pen: 'pen' })); }),   // on the bottom boards
  F9: pair((L) => { L.objects.push(place('prop.trough', 120, 176, measure, { pen: 'pen' })); },   // a trough on the fence
    (L) => { L.objects.push(place('prop.bucket', 124, 164, measure, { pen: 'pen' })); }),          // a pail inside
  F10: pair((L) => { L.decals.push({ name: 'decal.soil0', x: 112, y: 150 }); }),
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

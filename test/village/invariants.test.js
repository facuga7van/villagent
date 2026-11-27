import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, footprints, doors, network, fences, animals, edges, labels, spots, chimneys, landmass } from '../../src/shared/village/invariants.js';
import { measure } from './measure.js';

// A small legal village on a flat 256x192 island (grass x 0..256, y 16..208): a hut with a front door north of the
// street, a hut with a back door south of it, a 3x2 pen with one cow, a crop, a road out to the back edge, one label,
// two workspots and a sleeper beside the front door.
function base() {
  const run = (x, y) => ({ name: 'fence.run', kind: 'fence', x, y, grp: 'pen', footprint: { x: x - 8, y: y - 6, w: 16, h: 6 } });
  return {
    ground: { island: { x0: 0, yb: 208, cols: 16, rows: 12, top: Array(16).fill(0), bottom: Array(16).fill(0), cliffRows: 2 } },
    objects: [
      { id: 'hut', name: 'house.orange', kind: 'building', x: 48, y: 80, footprint: { x: 33, y: 68, w: 30, h: 12 },
        door: { side: 'front', rect: { x: 40, y: 69, w: 16, h: 11 }, apron: { x: 40, y: 80, w: 16, h: 16 } } },
      { id: 'barn', name: 'house.orange', kind: 'building', x: 176, y: 184, footprint: { x: 161, y: 172, w: 30, h: 12 },
        door: { side: 'back', rect: { x: 168, y: 173, w: 16, h: 11 }, apron: { x: 168, y: 112, w: 16, h: 16 } } },
      { name: 'fence.gate', kind: 'fence', x: 120, y: 142, grp: 'pen', footprint: { x: 112, y: 136, w: 16, h: 6 } },
      run(104, 158), run(120, 158), run(136, 158),
      { name: 'animal.cow', kind: 'animal', x: 120, y: 149, pen: 'pen', footprint: { x: 114, y: 145, w: 12, h: 4 } },
      { name: 'crop.wheat.5', kind: 'crop', x: 24, y: 150, footprint: { x: 21, y: 147, w: 6, h: 3 } },
    ],
    paths: [
      { id: 'street', x: 0, y: 96, w: 256, h: 16, end: null },
      { id: 'p.hut', x: 48, y: 80, w: 16, h: 16, far: 'top', end: { kind: 'door', ref: 'hut' } },
      { id: 'p.barn', x: 168, y: 112, w: 16, h: 16, far: 'bottom', end: { kind: 'door', ref: 'barn' } },
      { id: 'p.pen', x: 112, y: 112, w: 16, h: 24, far: 'bottom', end: { kind: 'gate', ref: 'pen' } },
      { id: 'p.north', x: 200, y: 16, w: 16, h: 80, far: 'top', end: { kind: 'edge' } },
    ],
    pens: [{ id: 'pen', rect: { x: 96, y: 128, w: 48, h: 32 }, inner: { x: 114, y: 148, w: 12, h: 2 },
      gate: { x: 112, y: 128, w: 16, h: 16 }, front: { x: 112, y: 112, w: 16, h: 16 } }],
    lots: [{ group: 'g1', x: 0, w: 256, sleep: [{ x: 66, y: 82, facing: 'right' }] }],
    walkAreas: { g1: { rects: [{ x: 0, y: 112, w: 96, h: 96 }, { x: 64, y: 80, w: 16, h: 16 }],
      spots: [{ x: 60, y: 150, side: 'right', kind: 'yard' }, { x: 40, y: 190, side: 'left', kind: 'yard' }] } },
    labels: [{ group: 'g1', x: 28, y: 18, w: 40, h: 13, name: 'g1' }],
  };
}

const rules = (L) => [...new Set(check(L, measure).map((v) => v.rule))].sort();
const broken = (change) => { const L = base(); change(L); return rules(L); };
const obj = (L, id) => L.objects.find((o) => o.id === id);
const path = (L, id) => L.paths.find((p) => p.id === id);

test('the base village is legal', () => {
  assert.deepEqual(check(base(), measure), []);
});

test('every rule is its own export and check is their union', () => {
  const L = base();
  for (const f of [footprints, network, fences, animals, labels, spots, landmass]) assert.deepEqual(f(L), []);
  for (const f of [doors, edges, chimneys]) assert.deepEqual(f(L, measure), []);
});

test('1 footprints: a crate on a fence', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'prop.barrel', kind: 'prop', x: 104, y: 157, footprint: { x: 98, y: 150, w: 12, h: 7 } })), ['footprints']);
});

test('1 footprints: a path stub under a hut', () => {
  assert.deepEqual(broken((L) => Object.assign(path(L, 'p.hut'), { y: 64, h: 32, far: 'bottom' })), ['footprints']);
});

test('1 footprints: the same composition group may overlap', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'fence.run', kind: 'fence', x: 106, y: 158, grp: 'pen', footprint: { x: 98, y: 152, w: 16, h: 6 } })), []);
});

test('2 doors: a sign in a door apron', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'prop.barrel', kind: 'prop', x: 44, y: 90, footprint: { x: 41, y: 84, w: 6, h: 6 } })), ['doors']);
});

test('2 doors: a sleeper in an apron', () => {
  assert.deepEqual(broken((L) => { L.lots[0].sleep = [{ x: 48, y: 90, facing: 'right' }]; L.walkAreas.g1.rects.push({ x: 40, y: 80, w: 16, h: 16 }); }), ['doors']);
});

test('2 doors: a building without a door, and a door no path reaches', () => {
  assert.deepEqual(broken((L) => { delete obj(L, 'barn').door; L.paths = L.paths.filter((p) => p.id !== 'p.barn'); }), ['doors']);
  assert.deepEqual(broken((L) => { L.paths = L.paths.filter((p) => p.id !== 'p.barn'); }), ['doors']);
});

test('2 doors: a back door is hidden when its apron is covered', () => {
  assert.deepEqual(broken((L) => L.labels.push({ group: 'g1', x: 160, y: 114, w: 30, h: 13, name: 'x' })), ['doors']);
});

test('3 network: a path that ends nowhere, and one cut from the street', () => {
  assert.deepEqual(broken((L) => L.paths.push({ id: 'dead', x: 220, y: 112, w: 16, h: 16, far: 'bottom', end: { kind: 'edge' } })), ['network']);
  assert.deepEqual(broken((L) => L.paths.push({ id: 'far', x: 220, y: 176, w: 16, h: 16, far: 'bottom', end: { kind: 'edge' } })), ['network']);
});

test('3 network: a path ending on paths touches two of them', () => {
  assert.deepEqual(broken((L) => L.paths.push({ id: 'link', x: 216, y: 48, w: 16, h: 16, far: 'right', end: { kind: 'path' } })), ['network']);
  assert.deepEqual(broken((L) => L.paths.push({ id: 'link', x: 216, y: 80, w: 16, h: 16, far: 'right', end: { kind: 'path' } })), []);
});

test('4 fences: a lone fence segment, and a gate facing no path', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'fence.run', kind: 'fence', x: 24, y: 190, grp: 'stray', footprint: { x: 16, y: 184, w: 16, h: 6 } })), ['fences']);
  assert.deepEqual(broken((L) => { L.paths = L.paths.filter((p) => p.id !== 'p.pen'); }), ['fences']);
  assert.deepEqual(broken((L) => { L.objects = L.objects.filter((o) => o.name !== 'fence.gate'); }), ['fences']);
});

test('5 animals: a chicken in the crops, and one outside its pen', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'crop.wheat.5', kind: 'crop', x: 120, y: 152, footprint: { x: 117, y: 149, w: 6, h: 3 } })), ['animals']);
  assert.deepEqual(broken((L) => Object.assign(L.objects.find((o) => o.kind === 'animal'), { pen: 'nope' })), ['animals']);
});

test('6/8 edges: a hut cut by the edge', () => {
  assert.deepEqual(broken((L) => { L.ground.island.top[2] = 1; }), ['edges']);
});

test('6/8 edges: a label in the cut corner of a diagonal tile', () => {
  assert.deepEqual(broken((L) => Object.assign(L.labels[0], { x: 2, y: 17 })), ['edges']);   // column 0's top cell is 'tl'
  assert.deepEqual(broken((L) => Object.assign(L.labels[0], { x: 16, y: 17 })), []);
});

test('6/8 edges: mill blades are a disc', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'mill.blades', kind: 'blades', x: 128, y: 118 })), []);
  assert.deepEqual(broken((L) => L.objects.push({ name: 'mill.blades', kind: 'blades', x: 220, y: 118 })), ['edges']);
});

test('6/8 edges: the forest may hang over the edge, by its footprint', () => {
  assert.deepEqual(broken((L) => L.objects.push({ name: 'deco.pine', kind: 'forest', x: 240, y: 30, footprint: { x: 235, y: 24, w: 10, h: 5 } })), []);
  assert.deepEqual(broken((L) => L.objects.push({ name: 'deco.pine', kind: 'forest', x: 240, y: 18, footprint: { x: 235, y: 12, w: 10, h: 5 } })), ['edges']);
});

test('7 labels: two labels overlapping', () => {
  assert.deepEqual(broken((L) => L.labels.push({ group: 'g2', x: 50, y: 20, w: 40, h: 13, name: 'g2' })), ['labels']);
});

test('spots: a spot outside its region, and a bubble over another villager', () => {
  assert.deepEqual(broken((L) => L.walkAreas.g1.spots.push({ x: 130, y: 190, side: 'left', kind: 'yard' })), ['spots']);
  assert.deepEqual(broken((L) => L.walkAreas.g1.spots.push({ x: 60, y: 185, side: 'left', kind: 'yard' })), ['spots']);
});

// 9 chimneys: a flat-3x2 (64 px: beams 8, columns centered at x - 16, x, x + 16) with its door in column 0
function hearth(wall, cx) {
  const b = { id: 'h', name: 'bld.flat-3x2.orange', kind: 'building', x: 100, y: 80, wall, footprint: { x: 69, y: 68, w: 62, h: 12 },
    door: { side: 'front', x: 84, rect: { x: 76, y: 69, w: 16, h: 11 }, apron: { x: 76, y: 80, w: 16, h: 16 } } };
  return { objects: [b, { name: 'part.chimney1', kind: 'part', x: cx, y: 80, lift: 14, grp: 'h', footprint: null }] };
}
test('9 chimneys: over the plain column farthest from the door, never the door, a window or a nearer plain one', () => {
  assert.deepEqual(chimneys(hearth('dwp', 116), measure), []);
  assert.deepEqual(chimneys(hearth('dwp', 84), measure).map((v) => v.rule), ['chimneys']);    // the casona: over the door
  assert.deepEqual(chimneys(hearth('dwp', 100), measure).map((v) => v.rule), ['chimneys']);   // over a window
  assert.deepEqual(chimneys(hearth('dpp', 100), measure).map((v) => v.rule), ['chimneys']);   // a plain column, but not the farthest
  assert.deepEqual(chimneys(hearth('dw', 116), measure).map((v) => v.rule), ['chimneys']);    // off the wall
  const hut = hearth(undefined, 100); hut.objects[0].name = 'bld.hut-door.orange';
  assert.deepEqual(chimneys(hut, measure).map((v) => v.rule), ['chimneys']);                  // no plain column at all
});

test('a violation names its rule and what it is about', () => {
  const L = base(); L.labels.push({ group: 'g2', x: 50, y: 20, w: 40, h: 13, name: 'g2' });
  const [v] = check(L, measure);
  assert.equal(v.rule, 'labels'); assert.equal(typeof v.msg, 'string'); assert.deepEqual([v.a, v.b], ['g1', 'g2']);
});

test('9b landmass: a bite deeper than 2 cells into either edge breaks it; a 2-cell dip does not', () => {
  const bite = (edge, a) => { const L = base(); const I = L.ground.island; L.ground.island = { ...I, [edge]: a(I[edge].length) }; return L; };
  const v = (n) => Array.from({ length: n }, (_, c) => Math.max(0, 4 - Math.abs(c - (n >> 1))));   // a V 4 cells deep in the middle
  assert.deepEqual(landmass(bite('bottom', v)).map((x) => x.rule), ['landmass']);
  assert.deepEqual(landmass(bite('top', v)).map((x) => x.rule), ['landmass']);
  assert.deepEqual(landmass(bite('bottom', (n) => Array.from({ length: n }, (_, c) => (c === 3 ? 2 : c === 2 || c === 4 ? 1 : 0)))), []);
});

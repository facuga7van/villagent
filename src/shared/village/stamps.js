// Stamps (spec §4): the hand-drawn neighborhoods. Lot-local coordinates: x from the lot's left edge, y from the street's
// top edge (the street is y 0..16; negative = the back). A stamp is written for the deep profile; expand() derives the
// shallow one. Pure: the catalog comes in as JSON, sizes and the roof kit through `measure`.
//
// stamp: { id, type, role?, level, needs?, w, back, front,      back / front: px behind y = 0 / in front of y = 16
//   buildings: [{ name: 'bld.<recipe>.{roof}', x, y, main?, wall?, cross?, chimney?, smoke?, door: { side: 'front' | 'back', x, color?: 'kit' } }],
//   paths:  [{ x, y, w, h, far?, end: { kind: 'door' | 'gate' | 'edge' | 'path', ref?: building / pen index } }],
//   pens:   [{ x, y, cols, rows, gate: { side: 'top' | 'bottom', col }, animals: ['cow', …], shallowAnimals? }],   the 2-row
//           shallow pen holds 260 px² (pens.js room): a stamp whose animals need more says what goes there instead (lint F7)
//   parts:  [{ name, x, y, lift?, on?: building index, smoke?, only? }],     x = center, y = foot (like every sprite)
//   crops:  [{ x, y, w, kinds: [one per row], stage?, soil?, only? }],     columns every 11 px (odd rows +3), rows every 12
//   spots:  [{ x, y, side, kind, only? }], sleep: [{ x, y, facing, on?, only? }] }   expanded, a sleep spot with `on` keeps `of`: its building's id
// `on` = moves with that building; `only: 'deep' | 'shallow'` = that profile alone (the shallow mockup's own spots).
// chimney: true (part.chimney1) or a part.chimneyN name: the part goes over chimneyCol's column (spec §8 rule 9), on the
// roof row above the wall; a hand-written part.chimney is rejected by validate().
// A mill is `bld.mill.{roof}` + a `mill.blades` part on it at the foot + 3 (hub 10 px under the roof top), and the stamp
// declares `needs: { clear: 96 }`; without that room it is fallback(stamp): a hut-door, no blades.
import { hit, grow, boxAt, place, FEET } from './geom.js';
import { pen } from './pens.js';
import { silhouette } from './island.js';
import { check } from './invariants.js';
import { PALETTE } from '../palette.js';
import { chimneyCol, wallCol, colX } from './sizes.js';

const STREET = 16;
// the shallow profile (spec §5.2): 144 px of grass = 82 behind the street + the street + a 46 px front
export const SHALLOW = { back: 82, front: 46, main: -14, other: -18, pen: 24 };

const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
export const load = (json) => freeze((json.stamps ?? []).map((s) => ({ level: 1, buildings: [], paths: [], pens: [], parts: [], crops: [], spots: [], sleep: [], ...s })));

// the flat island a stamp is checked on: its own box, the top edge exactly at -back
function box(w, back, front) {
  const rows = Math.ceil((back + STREET + front) / 16);
  return silhouette(Math.ceil(w / 16), rows, 0, { full: true, x0: 0, yb: 16 * rows - back });
}

const spriteOf = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot, w: s.w, h: s.h }; };

// a flat house's chimney column (sizes.js chimneyCol, from its door's column); null: no wall, or no plain column
function hearth(b, measure) {
  if (!b.wall) return null;
  const { w } = measure.size(b.name.replace('{roof}', measure.roof(PALETTE[0]))), n = b.wall.length, col = chimneyCol(b.wall, wallCol(b.x, w, n, b.door.x));
  return col === null ? null : colX(b.x, w, n, col);
}
// the stamp with each building's chimney as a part on it, first among the parts (so it moves and drops with its building)
function hearths(stamp, measure) {
  const add = stamp.buildings.flatMap((b, i) => {
    const x = b.chimney ? hearth(b, measure) : null;
    return x === null ? [] : [{ name: b.chimney === true ? 'part.chimney1' : b.chimney, x, y: b.y, lift: 14, on: i, ...(b.smoke && { smoke: true }) }];
  });
  return add.length ? { ...stamp, parts: [...add, ...stamp.parts] } : stamp;
}

function building(b, i, measure, color) {
  const { name, x, y, door: d, chimney, smoke, ...rest } = b, full = name.replace('{roof}', measure.roof(color));
  const top = y - measure.size(full).foot, dx = d.x - 8;
  return place(full, x, y, measure, { id: `b${i}`, ...rest, door: {
    side: d.side, x: d.x, y: d.side === 'front' ? y : top, color: d.color === 'kit' ? 'kit' : color,
    rect: { x: dx, y: y - 11, w: 16, h: 11 },
    apron: { x: dx, y: d.side === 'front' ? y : top - 16, w: 16, h: 16 },   // a back door's apron: behind the roof, where its path comes out
  } });
}

// a stamp's pen (pens.js) with the animals it lists along the inner diagonal (World.enclosure in scene3.py), none on another
function stampPen(p, i, measure) {
  const { objects, ...q } = pen({ ...p, id: `pen${i}` }, measure), { inner } = q, n = p.animals.length;
  p.animals.forEach((a, k) => {
    const t = n === 1 ? 0.5 : 0.25 + (0.5 * k) / (n - 1);
    const o = place(`animal.${a}`, inner.x + Math.round(inner.w * t), inner.y + Math.round(inner.h * (1 - t)), measure, { pen: q.id });
    if (!objects.some((r) => r.kind === 'animal' && hit(r.footprint, o.footprint))) objects.push(o);
  });
  return { pen: q, objects };
}

const path = (p, id, sil) => {
  const r = { id, x: p.x, y: p.y, w: p.w, h: p.h, far: p.far ?? (p.y < 0 ? 'top' : 'bottom'), end: { kind: p.end.kind } };
  if (p.end.ref !== undefined) r.end.ref = `${p.end.kind === 'gate' ? 'pen' : 'b'}${p.end.ref}`;
  if (p.end.kind === 'edge' && r.far === 'top') { r.h += r.y - (sil.yb - 16 * sil.rows); r.y = sil.yb - 16 * sil.rows; }   // a way out runs to the edge
  if (p.end.kind === 'edge' && r.far === 'bottom') r.h = sil.yb - r.y;
  return r;
};

function crops(c, measure, rows) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let x = c.x + (r % 2) * 3; x < c.x + c.w; x += 11) {
    const y = c.y + 12 * r;
    out.push({ objects: [place(`crop.${c.kinds[r]}.${c.stage ?? 5}`, x, y, measure)], decals: [{ name: c.soil ?? 'decal.soil0', x: x - 8, y: y - 9 }] });
  }
  return out;
}

const EMPTY = () => ({ objects: [], paths: [], pens: [], spots: [], sleep: [], decals: [] });
const merge = (a, b) => { const o = EMPTY(); for (const k in o) o[k] = [...a[k], ...(b[k] ?? [])]; return o; };

// the stamp's pieces as the layout `check` reads, on its box island; feet must stand on free ground (Task 45's region rule)
function layoutOf(e, sil) {
  const W = 16 * sil.cols, top = sil.yb - 16 * sil.rows;
  return {
    ground: { island: sil }, objects: e.objects, pens: e.pens, labels: [],
    paths: [{ id: 'street', x: 0, y: 0, w: W, h: STREET, end: null }, ...e.paths],
    lots: [{ group: 'stamp', sleep: e.sleep }],
    walkAreas: { stamp: { rects: [{ x: 0, y: top, w: W, h: sil.yb - top }], spots: e.spots } },
  };
}
function violations(e, sil, measure) {
  const out = check(layoutOf(e, sil), measure), F = e.objects.filter((o) => o.footprint);
  for (const p of [...e.spots, ...e.sleep]) {
    const at = { x: p.x, y: p.y, w: 1, h: 1 };
    if (e.pens.some((q) => hit(at, q.rect)) || F.some((o) => hit(at, grow(o.footprint, 2)))) out.push({ rule: 'spots', msg: `(${p.x},${p.y}) stands in a pen or on a footprint` });
  }
  // a sleeper lies beside its door, off the road: one on a path hides the way to the door it sleeps by
  const roads = layoutOf(e, sil).paths;
  for (const p of e.sleep) if (roads.some((r) => hit(boxAt(FEET, p.x, p.y), r))) out.push({ rule: 'spots', msg: `sleeper (${p.x},${p.y}) on a path` });
  return out;
}

// the layout of a stamp alone on its box island, as check() and lint() read it (the soil decals included)
export function stampLayout(stamp, measure, color, profile) {
  const e = expand(stamp, measure, color, profile);
  return { ...layoutOf(e, e.island), decals: e.decals };
}

// the stamp without what it needs: the mill turns into a hut-door, its blades go
export function fallback(stamp) {
  if (!stamp.needs) return stamp;
  const { needs, ...rest } = stamp;
  return { ...rest, buildings: stamp.buildings.map((b) => ({ ...b, name: b.name.replace(/^bld\.mill\./, 'bld.hut-door.') })),
    parts: stamp.parts.filter((q) => q.name !== 'mill.blades') };
}

// expand(stamp, measure, color, profile) -> { profile, w, back, front, island, objects, paths, pens, spots, sleep, decals }
export function expand(stamp, measure, color, profile = 'deep') {
  stamp = hearths(stamp, measure);
  const deep = profile === 'deep', back = deep ? stamp.back : SHALLOW.back, front = deep ? stamp.front : SHALLOW.front;
  const sil = box(stamp.w, back, front), has = (o) => !o.only || o.only === profile;
  const bare = (o) => { const { only, on, ...r } = o; return r; };
  const head = { profile, w: stamp.w, back, front, island: sil };

  if (deep) {   // as written: validate() says whether it is legal
    const B = stamp.buildings.map((b, i) => building(b, i, measure, color)), P = stamp.pens.map((p, i) => stampPen(p, i, measure));
    const C = stamp.crops.filter(has).flatMap((c) => crops(c, measure, c.kinds.length));
    return { ...head,
      objects: [...B, ...stamp.parts.filter(has).map((q) => part(q, B, 0, 0, measure)), ...P.flatMap((p) => p.objects), ...C.flatMap((c) => c.objects)],
      paths: stamp.paths.map((p, i) => path(p, `p${i}`, sil)), pens: P.map((p) => p.pen),
      spots: stamp.spots.filter(has).map(bare), sleep: stamp.sleep.filter(has).map((s) => ({ ...bare(s), ...(s.on !== undefined && { of: `b${s.on}` }) })), decals: C.flatMap((c) => c.decals) };
  }

  // shallow: every building to the back row, pens to the front at 2 rows, then each piece only if it keeps the stamp legal.
  // 82 px behind the street hold neither mill blades (the fallback) nor a 3-row roof (72 px tall: it loses a roof row)
  stamp = fallback(stamp);
  let e = EMPTY();
  const take = (unit) => { const t = merge(e, unit); if (violations(t, sil, measure).length) return false; e = t; return true; };
  const mainB = stamp.buildings.find((b) => b.main), sprites = [];
  const order = stamp.buildings.map((b, i) => i).sort((a, b) => !!stamp.buildings[b].main - !!stamp.buildings[a].main);
  for (const i of order) {
    const b = stamp.buildings[i], y = b.main ? SHALLOW.main : SHALLOW.other, dir = mainB && b.x < mainB.x ? -1 : 1;
    // a house seen from behind turns around: in the back row its door faces the street
    const turned = { ...b, y, name: b.name.replace(/^bld\.hut\./, 'bld.hut-door.').replace(/^(bld\.flat-\d)x3\./, '$1x2.'), door: { ...b.door, side: 'front' } };
    for (let k = 0; k <= 8; k++) {   // up to 8 slides of 4 px away from the main building, then it is dropped
      const x = b.x + 4 * k * dir, o = building({ ...turned, x, door: { ...turned.door, x: b.door.x + x - b.x } }, i, measure, color);
      const r = spriteOf(o, measure);
      if (sprites.some((s) => hit(s, r))) continue;
      const unit = { objects: [o, ...stamp.parts.filter((q) => q.on === i && has(q)).map((q) => part(q, [], x - b.x, y - b.y, measure, o))],
        paths: [{ id: `p.b${i}`, x: o.door.x - 8, y, w: 16, h: -y, far: 'top', end: { kind: 'door', ref: o.id } }],
        sleep: stamp.sleep.filter((s) => s.on === i && has(s)).map((s) => ({ ...bare(s), x: s.x + x - b.x, y: s.y + y - b.y, of: o.id })) };
      if (take(unit)) { sprites.push(r); break; }
    }
  }
  stamp.pens.forEach((p, i) => {
    const q = stampPen({ ...p, animals: p.shallowAnimals ?? p.animals, y: SHALLOW.pen, rows: 2, gate: { side: 'top', col: p.gate.col } }, i, measure);
    take({ objects: q.objects, pens: [q.pen], paths: [{ id: `p.pen${i}`, x: q.pen.gate.x, y: STREET, w: 16, h: SHALLOW.pen - STREET + 8, far: 'bottom', end: { kind: 'gate', ref: q.pen.id } }] });
  });
  stamp.paths.forEach((p, i) => { if (p.end.kind === 'edge') take({ paths: [path(p, `p${i}`, sil)] }); });   // door and link paths were remade above
  for (const q of stamp.parts) if (q.on === undefined && has(q)) take({ objects: [part(q, [], 0, 0, measure)] });
  for (const c of stamp.crops) if (has(c)) for (const u of crops(c, measure, Math.min(2, c.kinds.length))) take(u);
  for (const s of stamp.spots) if (has(s)) take({ spots: [bare(s)] });
  for (const s of stamp.sleep) if (s.on === undefined && has(s)) take({ sleep: [bare(s)] });
  return { ...head, ...e };
}

// a part: on a building it is drawn just after it (and counts as the building for its door), moved with it
function part(q, B, dx, dy, measure, owner = B[q.on]) {
  const { name, x, y, on, only, ...rest } = q;
  return place(name, x + dx, y + dy, measure, { ...rest, ...(owner && { grp: owner.id, z: owner.y + 0.5 }) });
}

// check() of the stamp alone on a flat island of its own box, in both profiles -> [{ profile, rule, msg, … }]
// (plus the chimneys written by hand, or asked of a house with no plain wall column)
export const validate = (stamp, measure) => [
  ...stamp.parts.filter((q) => q.name.startsWith('part.chimney')).map((q) => ({ profile: 'deep', rule: 'chimneys', msg: `hand-written ${q.name} at x ${q.x}: say "chimney": true on its building` })),
  ...stamp.buildings.filter((b) => b.chimney && hearth(b, measure) === null).map((b) => ({ profile: 'deep', rule: 'chimneys', msg: `${b.name} at x ${b.x} asks for a chimney but has no plain wall column ('${b.wall ?? ''}')` })),
  ...['deep', 'shallow'].flatMap((profile) => {
    const e = expand(stamp, measure, PALETTE[0], profile);
    return violations(e, e.island, measure).map((v) => ({ profile, ...v }));
  }),
];

// an expanded stamp moved to its place in the village (origin dx, street top dy), every id and ref prefixed with the group
export function at(e, dx, dy, g) {
  const mv = (r) => r && { ...r, x: r.x + dx, y: r.y + dy }, id = (s) => `${g}.${s}`;
  const obj = (o) => {
    const r = { ...o, x: o.x + dx, y: o.y + dy, group: g, footprint: mv(o.footprint) };
    for (const k of ['id', 'grp', 'pen']) if (o[k] !== undefined) r[k] = id(o[k]);
    if (o.z !== undefined) r.z = o.z + dy;
    if (o.door) r.door = { ...o.door, x: o.door.x + dx, y: o.door.y + dy, rect: mv(o.door.rect), apron: mv(o.door.apron) };
    return r;
  };
  return {
    objects: e.objects.map(obj), decals: e.decals.map(mv), spots: e.spots.map(mv), sleep: e.sleep.map(mv),
    pens: e.pens.map((p) => ({ id: id(p.id), group: g, rect: mv(p.rect), inner: mv(p.inner), gate: mv(p.gate), front: mv(p.front) })),
    paths: e.paths.map((p) => ({ ...mv(p), id: id(p.id), group: g, end: p.end.ref === undefined ? p.end : { ...p.end, ref: id(p.end.ref) } })),
  };
}

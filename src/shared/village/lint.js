// The realism lint (organic town spec §11). The invariants (invariants.js) say the village is legal; this says it is
// believable: one composition rule per structure, each with its why (the spec's, verbatim). Pure. It reads the layout
// check() reads, plus L.decals (the soil: { name: 'decal.soil*', x, y }, 16x12) and, for H4 and H6, the catalog
// { stamps, manifest } (either may be missing: that half of the rule is skipped).
//
// RULES: [{ id, structure, why, check(L, measure, catalog) -> [{ id, msg, at }] }]; lint() = all of them.
import { hit, boxAt, FEET } from './geom.js';
import { inside } from './island.js';
import { chimneyCol, wallCol, blueprint } from './sizes.js';
import { NEED, room, interior } from './pens.js';
import { PALETTE } from '../palette.js';

const within = (outer, r) => r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
const key = (o) => o.id ?? `${o.name}@${o.x},${o.y}`;
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const buildings = (L) => L.objects.filter((o) => o.kind === 'building');
const soil = (L) => (L.decals ?? []).filter((d) => d.name.startsWith('decal.soil')).map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }));
const standing = (L) => [...Object.values(L.walkAreas ?? {}).flatMap((w) => w.spots), ...(L.lots ?? []).flatMap((l) => l.sleep ?? [])];

// a flat house's wall: its columns as sizes.js counts them, the door's and any x's (-1 / n = off the wall)
function wallOf(b, measure) {
  const { w } = measure.size(b.name.replace('{roof}', measure.roof(PALETTE[0]))), n = b.wall.length;
  return { n, col: (x) => wallCol(b.x, w, n, x), door: wallCol(b.x, w, n, b.door.x) };
}
const chimneysOn = (L) => L.objects.filter((o) => o.name.startsWith('part.chimney')).map((c) => [c, buildings(L).find((b) => b.id === c.grp)]);

// a pen's fences by cell (cx, cy) and what each perimeter cell should hold
function cellsOf(L, p) {
  const cols = p.rect.w / 16, rows = p.rect.h / 16, at = new Map();
  for (const o of L.objects.filter((f) => f.kind === 'fence' && f.grp === p.id)) {
    const k = `${Math.floor((o.x - p.rect.x) / 16)},${Math.floor((o.y - p.rect.y) / 16)}`;
    at.set(k, [...(at.get(k) ?? []), o]);
  }
  const ring = [];
  for (let cx = 0; cx < cols; cx++) for (let cy = 0; cy < rows; cy++) {
    if (cx > 0 && cx < cols - 1 && cy > 0 && cy < rows - 1) continue;
    const corner = (cx === 0 || cx === cols - 1) && (cy === 0 || cy === rows - 1);
    const want = corner ? [`fence.${cy === 0 ? 't' : 'b'}${cx === 0 ? 'l' : 'r'}`] : cy === 0 || cy === rows - 1 ? ['fence.run', 'fence.gate'] : ['fence.side'];
    ring.push({ cx, cy, corner, want, got: at.get(`${cx},${cy}`) ?? [] });
  }
  return ring;
}
// inside a pen: between its rails and off every board (the corner posts reach 4 px further in than the runs)
const penned = (L, p, r) => within(interior(p.rect), r) && !L.objects.some((o) => o.kind === 'fence' && o.grp === p.id && hit(o.footprint, r));

const rule = (id, structure, why, check) => ({ id, structure, why, check: (...a) => check(...a).map(([msg, at]) => ({ id, msg, at })) });

export const RULES = [
  // ---- houses. H1 + H2 together are rule 9 (invariants.js chimneys): not the door, not a window, the farthest plain column
  rule('H1', 'Casa', 'Sale del hogar, lejos de la entrada', (L, measure) => chimneysOn(L).flatMap(([c, b]) => {
    if (!b?.wall || !b.door) return [[`chimney ${key(c)} on ${b ? key(b) : 'nothing'}: no wall columns to stand on`, key(c)]];
    const w = wallOf(b, measure), col = w.col(c.x), best = chimneyCol(b.wall, w.door);
    const bad = col < 0 || col >= w.n || col === w.door || (best !== null && Math.abs(col - w.door) < Math.abs(best - w.door));
    return bad ? [[`chimney of ${key(b)} over column ${col} of '${b.wall}' (door in ${w.door}, hearth in ${best})`, key(b)]] : [];
  })),
  rule('H2', 'Casa', 'Debajo de una chimenea hay un hogar, no un vidrio', (L, measure) => chimneysOn(L).flatMap(([c, b]) => {
    if (!b?.wall || !b.door) return [];
    const col = wallOf(b, measure).col(c.x);
    return b.wall[col] === 'w' ? [[`chimney of ${key(b)} over the window in column ${col} of '${b.wall}'`, key(b)]] : [];
  })),
  // ponytail: there is no water in the village yet; when a pond lands it joins the list of what an apron can't hold
  rule('H3', 'Casa', 'Una puerta que no lleva a ningún lado no la construye nadie', (L) => {
    const F = L.objects.filter((o) => o.footprint && (o.kind === 'fence' || o.kind === 'building'));
    return buildings(L).filter((b) => b.door).flatMap((b) => {
      const a = b.door.apron, out = [];
      if (!inside(L.ground.island, a)) out.push([`apron of ${key(b)} off the island`, key(b)]);
      for (const o of F) if (o !== b && hit(o.footprint, a)) out.push([`apron of ${key(b)} on ${key(o)}`, key(b)]);
      for (const p of L.pens) if (hit(p.rect, a)) out.push([`apron of ${key(b)} in pen ${p.id}`, key(b)]);
      return out;
    });
  }),
  rule('H4', 'Casa', 'En esa columna está la puerta', (L, measure, catalog = {}) => {
    const bad = (b) => b.wall && b.door?.side === 'front' && b.wall[wallOf(b, measure).door] === 'w';
    return [
      ...buildings(L).filter(bad).map((b) => [`window in the door's column of ${key(b)} ('${b.wall}')`, key(b)]),
      ...(catalog.stamps ?? []).flatMap((s) => s.buildings.filter(bad).map((b) => [`stamp ${s.id}: window in the door's column of ${b.name} at x ${b.x} ('${b.wall}')`, s.id])),
    ];
  }),
  rule('H5', 'Casa', 'Si no se ve la puerta, se tiene que ver por dónde se entra', (L) => buildings(L).filter((b) => b.door?.side === 'back')
    .filter((b) => !L.paths.some((p) => p.end?.kind === 'door' && p.end.ref === b.id && hit(p, b.door.apron)))
    .map((b) => [`no path to the hidden door of ${key(b)}`, key(b)])),
  rule('H6', 'Casa', 'Una casa se hace de una vez, con un solo material', (L, measure, catalog = {}) => {
    const out = [];
    for (const b of buildings(L)) {
      const roof = b.name.split('.')[2], c = b.door?.color;
      if (b.name.startsWith('bld.') && c && c !== 'kit' && measure.roof(c) !== roof) out.push([`${key(b)}: a ${c} door on a ${roof} roof`, key(b)]);
    }
    const B = catalog.manifest?.buildings;
    if (B) {   // every recipe of every kit: roof, beams and wall from the kit's own band of the tileset
      const y0s = Object.values(B.y0).sort((a, b) => a - b), band = Math.min(...y0s.slice(1).map((y, i) => y - y0s[i]));
      const recipes = ['hut', 'hut-door', 'mill', ...[1, 2, 3, 4].flatMap((n) => [2, 3].map((r) => `flat-${n}x${r}`))];
      for (const [roof, y0] of Object.entries(B.y0)) for (const id of recipes) {
        const n = +(/^flat-(\d)/.exec(id)?.[1] ?? 0), bp = blueprint(catalog.manifest, `bld.${id}.${roof}`, n ? { wall: 'dwp'.repeat(2).slice(0, n), cross: [0] } : {});
        if (bp?.tiles.some((t) => t.sy < y0 || t.sy + t.h > y0 + band)) out.push([`recipe bld.${id}.${roof}: a tile from outside the ${roof} kit`, `bld.${id}.${roof}`]);
      }
    }
    return out;
  }),
  rule('H7', 'Casa', 'Nadie construye con media casa en el aire', (L, measure) => buildings(L)
    .filter((b) => !inside(L.ground.island, sprite(b, measure))).map((b) => [`${key(b)} over the island's edge or a notch`, key(b)])),

  // ---- pens
  rule('F1', 'Corral', 'Un corral abierto no encierra nada', (L) => L.pens.flatMap((p) => cellsOf(L, p).filter((c) => !c.got.length)
    .map((c) => [`pen ${p.id}: no fence in cell ${c.cx},${c.cy}`, p.id]))),
  rule('F2', 'Corral', 'Los postes de esquina sostienen dos lados', (L) => L.pens.flatMap((p) => cellsOf(L, p).flatMap((c) => c.got
    .filter((o) => !c.want.includes(o.name)).map((o) => [`pen ${p.id}: ${o.name} in cell ${c.cx},${c.cy} (wants ${c.want.join(' or ')})`, p.id])))),
  rule('F3', 'Corral', 'Se entra por un solo lugar, y un portón no dobla', (L) => L.pens.flatMap((p) => {
    const ring = cellsOf(L, p), gates = ring.flatMap((c) => c.got.filter((o) => o.name === 'fence.gate').map(() => c)), out = [];
    if (gates.length !== 1) out.push([`pen ${p.id} has ${gates.length} gates`, p.id]);
    for (const c of gates) if (c.corner) out.push([`pen ${p.id}: a gate in corner ${c.cx},${c.cy}`, p.id]);
    return out;
  })),
  rule('F4', 'Corral', 'Al corral se llega caminando', (L) => L.pens.filter((p) => !L.paths.some((q) => hit(q, p.front)))
    .map((p) => [`the gate of ${p.id} opens onto no path`, p.id])),
  rule('F5', 'Corral', 'Un portón tapado no abre', (L) => L.pens.flatMap((p) => [
    ...L.objects.filter((o) => o.footprint && hit(o.footprint, p.front)).map((o) => [`${key(o)} in front of the gate of ${p.id}`, p.id]),
    ...standing(L).filter((s) => hit(boxAt(FEET, s.x, s.y), p.front)).map((s) => [`a villager at (${s.x},${s.y}) in front of the gate of ${p.id}`, p.id]),
  ])),
  rule('F6', 'Corral', 'La cerca rodea las cosas, no las corta', (L) => {
    const F = L.objects.filter((o) => o.footprint && ['tree', 'forest', 'building', 'crop'].includes(o.kind));
    return L.objects.filter((o) => o.kind === 'fence').flatMap((f) => [
      ...F.filter((o) => hit(o.footprint, f.footprint)).map((o) => [`fence ${key(f)} through ${key(o)}`, f.grp]),
      ...(f.name === 'fence.gate' ? [] : L.paths.filter((q) => hit(q, f.footprint)).map((q) => [`fence ${key(f)} across path ${q.id}`, f.grp])),
    ]);
  }),
  rule('F7', 'Corral', 'Un animal necesita lugar para darse vuelta', (L) => L.pens.flatMap((p) => {
    const A = L.objects.filter((o) => o.kind === 'animal' && o.pen === p.id), need = A.reduce((s, a) => s + (NEED[a.name.split('.')[1]] ?? 300), 0);
    return need > room(p.rect) ? [[`pen ${p.id}: ${A.map((a) => a.name.split('.')[1]).join(', ')} need ${need} px², it has ${room(p.rect)}`, p.id]] : [];
  })),
  rule('F8', 'Corral', 'Para eso es la cerca', (L) => L.objects.filter((o) => o.kind === 'animal').flatMap((a) => {
    const p = L.pens.find((q) => q.id === a.pen);
    return p && penned(L, p, a.footprint) ? [] : [[`${key(a)} not inside the fences of ${a.pen}`, a.pen]];
  })),
  rule('F9', 'Corral', 'El agua es para los que están adentro', (L) => {
    const fences = L.objects.filter((o) => o.kind === 'fence');
    return L.objects.filter((o) => o.footprint && o.kind !== 'animal' && o.kind !== 'fence' && (o.pen !== undefined || /^prop\.trough/.test(o.name))).flatMap((o) => {
      const p = L.pens.find((q) => q.id === o.pen);
      if (o.pen !== undefined) return p && penned(L, p, o.footprint) ? [] : [[`${key(o)} of ${o.pen} not inside its fences`, o.pen]];
      return fences.some((f) => hit(f.footprint, o.footprint)) ? [[`${key(o)} on a fence`, key(o)]] : [];
    });
  }),
  rule('F10', 'Corral', 'Los animales se comen la huerta', (L) => {
    const S = [...soil(L), ...L.objects.filter((o) => o.kind === 'crop' && o.footprint).map((o) => o.footprint)];
    return L.pens.filter((p) => S.some((r) => hit(r, interior(p.rect)))).map((p) => [`the inside of pen ${p.id} on crop soil`, p.id]);
  }),
];

export const lint = (L, measure, catalog = {}) => RULES.flatMap((r) => r.check(L, measure, catalog));

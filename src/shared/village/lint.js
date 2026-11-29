// The realism lint (organic town spec §11). The invariants (invariants.js) say the village is legal; this says it is
// believable: one composition rule per structure, each with its why (the spec's, verbatim). Pure. It reads the layout
// check() reads, plus L.decals (the soil: { name: 'decal.soil*', x, y }, 16x12), the manifest's faces and kind through
// measure.size (signs, benches, carts) and, for H4 and H6, the catalog
// { stamps, manifest } (either may be missing: that half of the rule is skipped).
//
// RULES: [{ id, structure, why, check(L, measure, catalog) -> [{ id, msg, at }] }]; lint() = all of them.
import { hit, grow, boxAt, discHits, rngFor, FEET, BUBBLE, BODY, BENCH, FIGURE } from './geom.js';
import { STAND } from './nav.js';
import * as B from '../villagers.js';
import { inside } from './island.js';
import { chimneyFault, wallCol, blueprint } from './sizes.js';
import { NEED, room, interior, body } from './pens.js';
import { PALETTE } from '../palette.js';
import { SPRITE } from '../apprentices.js';

const within = (outer, r) => r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
const key = (o) => o.id ?? `${o.name}@${o.x},${o.y}`;
const z = (o) => o.z ?? o.y;   // draw order (invariants.js reads it the same way)
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const buildings = (L) => L.objects.filter((o) => o.kind === 'building');
const soil = (L) => (L.decals ?? []).filter((d) => d.name.startsWith('decal.soil')).map((d) => ({ x: d.x, y: d.y, w: 16, h: 12 }));
const standing = (L) => [...Object.values(L.walkAreas ?? {}).flatMap((w) => w.spots), ...(L.lots ?? []).flatMap((l) => l.sleep ?? [])];

// a flat house's door column, as sizes.js counts columns (a catalog name keeps its '{roof}': any kit has the same size)
const doorCol = (b, measure) => wallCol(b.x, measure.size(b.name.replace('{roof}', measure.roof(PALETTE[0]))).w, b.wall.length, b.door.x);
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

const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const crops = (L) => L.objects.filter((o) => o.kind === 'crop');
const soilOf = (c) => ({ x: c.x - 8, y: c.y - 9, w: 16, h: 12 });   // the soil decal under a crop's foot (stamps.js crops())
// the fields: crops whose feet are neighbors (11 px apart in a row, rows 12 apart), joined
function fields(L) {
  const C = crops(L), seen = new Set(), out = [];
  for (const c of C) if (!seen.has(c)) {
    const f = [c];
    seen.add(c);
    for (let i = 0; i < f.length; i++) for (const d of C) if (!seen.has(d) && Math.abs(d.x - f[i].x) <= 14 && Math.abs(d.y - f[i].y) <= 12) { seen.add(d); f.push(d); }
    out.push(f);
  }
  return out;
}
const props = (L, measure, kind) => L.objects.filter((o) => o.footprint).map((o) => [o, measure.size(o.name)]).filter(([, s]) => s.kind === kind);
const trees = (L) => L.objects.filter((o) => (o.kind === 'tree' || o.kind === 'forest') && o.footprint);
const spotsOf = (L) => Object.values(L.walkAreas ?? {}).flatMap((w) => w.spots);
// the 16 px slab at a path's far end: its mouth, where it meets what it leads to (invariants.js farEnd)
function farEnd(p) {
  const h = Math.min(16, p.h), w = Math.min(16, p.w);
  return { top: { x: p.x, y: p.y, w: p.w, h }, bottom: { x: p.x, y: p.y + p.h - h, w: p.w, h }, left: { x: p.x, y: p.y, w, h: p.h }, right: { x: p.x + p.w - w, y: p.y, w, h: p.h } }[p.far];
}

const rule = (id, structure, why, check) => ({ id, structure, why, check: (...a) => check(...a).map(([msg, at]) => ({ id, msg, at })) });

export const RULES = [
  // ---- houses. H1 + H2 together are rule 9 (invariants.js chimneys): not the door, not a window, the farthest plain column
  rule('H1', 'Casa', 'Sale del hogar, lejos de la entrada', (L, measure) => chimneysOn(L).flatMap(([c, b]) => {
    const f = chimneyFault(b, c.x, measure), why = f?.faults.filter((k) => k !== 'window') ?? [];
    if (why[0] === 'nowall') return [[`chimney ${key(c)} on ${b ? key(b) : 'nothing'}: no wall columns to stand on`, key(c)]];
    return why.length ? [[`chimney of ${key(b)} over column ${f.col} of '${b.wall}' (${why.join(', ')}; door in ${f.door}, hearth in ${f.best})`, key(b)]] : [];
  })),
  rule('H2', 'Casa', 'Debajo de una chimenea hay un hogar, no un vidrio', (L, measure) => chimneysOn(L).flatMap(([c, b]) => {
    const f = chimneyFault(b, c.x, measure);
    return f?.faults.includes('window') ? [[`chimney of ${key(b)} over the window in column ${f.col} of '${b.wall}'`, key(b)]] : [];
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
    const bad = (b) => b.wall && b.door?.side === 'front' && b.wall[doorCol(b, measure)] === 'w';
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
  rule('F11', 'Corral', 'Cada animal ocupa su lugar: dos no se enciman', (L, measure) => {
    const A = L.objects.filter((o) => o.kind === 'animal'), out = [];
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      if (hit(body(A[i], measure), body(A[j], measure))) out.push([`${key(A[i])} and ${key(A[j])} overlap`, A[i].pen]);
    }
    return out;
  }),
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
  // ---- fields: a field = crops whose feet are neighbors (11 px apart in a row, rows 12 apart)
  rule('C1', 'Huerta', 'No se siembra en el pasto', (L) => {
    const S = soil(L);
    return crops(L).filter((c) => !S.some((r) => inRect(r, c))).map((c) => [`${key(c)} on bare grass`, key(c)]);
  }),
  rule('C2', 'Huerta', 'Se siembra en surcos', (L) => fields(L).flatMap((f) => {
    const ys = [...new Set(f.map((c) => c.y))].sort((a, b) => a - b), out = [];
    for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < 12) out.push([`a field with rows at y ${ys[i - 1]} and ${ys[i]}`, key(f[0])]);
    const steps = new Set(ys.flatMap((y) => { const xs = f.filter((c) => c.y === y).map((c) => c.x).sort((a, b) => a - b); return xs.slice(1).map((x, i) => x - xs[i]); }));
    if (steps.size > 1) out.push([`a field with steps ${[...steps].join(', ')} between plants`, key(f[0])]);
    return out;
  })),
  rule('C3', 'Huerta', 'Ahí no da el sol', (L, measure) => {
    const over = L.objects.filter((o) => ['tree', 'forest', 'building'].includes(o.kind)).map((o) => [o, sprite(o, measure)]);
    return crops(L).flatMap((c) => over.filter(([, r]) => inRect(r, c)).map(([o]) => [`${key(c)} under ${key(o)}`, key(c)]));
  }),
  rule('C4', 'Huerta', 'Hay que poder llegar a cosechar', (L) => fields(L).filter((f) => {
    const near = f.some((c) => L.paths.some((p) => hit(grow(soilOf(c), 16), p)));
    const penned = L.pens.some((p) => f.every((c) => inRect(interior(p.rect), c)));
    return !near && !penned;
  }).map((f) => [`a field of ${f.length} at (${f[0].x},${f[0].y}) no path reaches`, key(f[0])])),
  rule('C5', 'Huerta', 'Cada surco se siembra de una cosa', (L) => fields(L).flatMap((f) => [...new Set(f.map((c) => c.y))]
    .filter((y) => new Set(f.filter((c) => c.y === y).map((c) => c.name.split('.')[1])).size > 1)
    .map((y) => [`a row at y ${y} of two kinds`, key(f[0])]))),

  // ---- plaza and props. faces and kind come from the manifest (sizes.js passes them)
  // ponytail: no plaza in the current village; when Task 62 lands it, P1 also reads its ring
  rule('P1', 'Plaza', 'Al agua va todo el pueblo', (L) => L.objects.filter((o) => /^prop\.well/.test(o.name) && o.footprint)
    .filter((o) => !L.paths.some((p) => hit(grow(o.footprint, 16), p))).map((o) => [`${key(o)}: no path within 16 px`, key(o)])),
  rule('P2', 'Props', 'Un cartel es para el que pasa', (L, measure) => props(L, measure, 'sign').filter(([o, s]) => {
    const ahead = s.faces === 'down' ? { x: o.footprint.x, y: o.y, w: o.footprint.w, h: 12 } : grow(o.footprint, 12);
    return !L.paths.some((p) => hit(ahead, p));
  }).map(([o]) => [`${key(o)} faces no street within 12 px`, key(o)])),
  rule('P3', 'Props', 'Nadie se sienta a mirar un muro', (L, measure) => props(L, measure, 'bench').filter(([o, s]) => s.faces === 'down').flatMap(([o]) => {
    const r = sprite(o, measure), ahead = { x: r.x, y: o.y, w: r.w, h: 16 };
    const walls = [...L.objects.filter((q) => q !== o && q.footprint && q.kind !== 'flat').map((q) => [key(q), q.footprint]),
      ...buildings(L).map((b) => [key(b), sprite(b, measure)]), ...L.pens.map((p) => [`pen ${p.id}`, p.rect])];
    return walls.filter(([, w]) => hit(w, ahead)).map(([what]) => [`${key(o)} faces ${what}`, key(o)]);
  })),
  rule('P4', 'Props', 'Un carro anda por donde hay camino', (L, measure) => props(L, measure, 'cart')
    .filter(([o]) => !L.paths.some((p) => hit(grow(o.footprint, 2), p))).map(([o]) => [`${key(o)} off the roads`, key(o)])),
  rule('P5', 'Props', 'Lo que estorba el paso se corre', (L, measure) => {
    const ways = [...buildings(L).filter((b) => b.door).map((b) => [`the door of ${key(b)}`, b.door.apron]),
      ...L.pens.flatMap((p) => [[`the gate of ${p.id}`, p.gate], [`the gate of ${p.id}`, p.front]]),
      ...L.paths.filter((p) => p.far).map((p) => [`the mouth of ${p.id}`, farEnd(p)])];
    const fronts = buildings(L).filter((b) => b.door?.side === 'front');
    return L.objects.filter((o) => o.kind === 'prop').flatMap((o) => [
      ...(o.footprint ? ways.filter(([, r]) => hit(o.footprint, r)).map(([what]) => [`${key(o)} in ${what}`, key(o)]) : []),
      ...fronts.filter((b) => z(o) > z(b) && hit(sprite(o, measure), b.door.rect)).map((b) => [`${key(o)} in front of the door of ${key(b)}`, key(o)]),
    ]);
  }),

  // ---- the mill
  rule('M1', 'Molino', 'Las aspas tienen que poder girar', (L, measure) => L.objects.filter((o) => o.kind === 'blades').flatMap((o) => {
    const r = sprite(o, measure), hub = { x: o.x, y: r.y + (r.h >> 1) }, near = (q) => discHits(hub, q);
    const what = [...buildings(L).filter((b) => b.id !== o.grp).map((b) => [key(b), sprite(b, measure)]),
      ...L.objects.filter((q) => q.kind === 'tree' || q.kind === 'forest').map((q) => [key(q), sprite(q, measure)]),
      ...L.labels.map((l) => [`label ${l.name}`, l])];
    return what.filter(([, q]) => near(q)).map(([n]) => [`the blades of ${key(o)} sweep ${n}`, key(o)]);
  })),

  // ---- trees
  rule('T1', 'Árboles', 'Un árbol en el camino se tala', (L) => {
    const S = [...soil(L), ...crops(L).map((c) => c.footprint)];
    return trees(L).filter((t) => L.paths.some((p) => hit(p, t.footprint)) || S.some((r) => hit(r, t.footprint)))
      .map((t) => [`the trunk of ${key(t)} on a path or a field`, key(t)]);
  }),
  rule('T2', 'Árboles', 'Lo que hay que leer no queda detrás de un árbol', (L, measure) => {
    const marks = [...buildings(L).filter((b) => b.door?.side === 'front').map((b) => [z(b), b.door.rect, `the door of ${key(b)}`]),
      ...L.pens.map((p) => [p.gate.y + 14, p.gate, `the gate of ${p.id}`]),
      ...props(L, measure, 'sign').map(([o]) => [z(o), sprite(o, measure), key(o)]),
      ...spotsOf(L).map((s) => [s.y, boxAt(BUBBLE, s.x, s.y), `the bubble at (${s.x},${s.y})`])];   // behind = drawn before: a crown rooted lower
    return trees(L).flatMap((t) => { const r = sprite(t, measure); return marks.filter(([y, m]) => z(t) > y && hit(r, m)).map(([, , n]) => [`${key(t)} covers ${n}`, key(t)]); });
  }),

  // ---- a world theme's decoration (stream x, village/decor.js): what it adds (id theme.*) and its spires
  rule('D1', 'Tema', 'Lo que pone el tema no estorba a nadie ni se encima', (L, measure) => {
    const add = L.objects.filter((o) => o.id?.startsWith('theme.')), out = [];
    const ways = [...buildings(L).filter((b) => b.door).flatMap((b) => [[b.door.rect, `the door of ${key(b)}`], [b.door.apron, `the door of ${key(b)}`]]),
      ...L.pens.map((p) => [p.rect, `pen ${p.id}`]), ...L.labels.map((l) => [l, `label ${l.name}`]),
      ...buildings(L).map((b) => [sprite(b, measure), key(b)]), ...soil(L).map((r) => [r, 'crop soil']),
      ...spotsOf(L).flatMap((q) => [[boxAt(BODY, q.x, q.y), `the spot at (${q.x},${q.y})`], [boxAt(BUBBLE, q.x, q.y), `the bubble at (${q.x},${q.y})`],
        [boxAt(BENCH.left, q.x, q.y), `the bench at (${q.x},${q.y})`], [boxAt(BENCH.right, q.x, q.y), `the bench at (${q.x},${q.y})`]]),
      ...(L.lots ?? []).flatMap((l) => (l.sleep ?? []).map((q) => [boxAt(BODY, q.x, q.y), `the sleeper at (${q.x},${q.y})`]))];
    const walk = Object.values(L.walkAreas ?? {}).flatMap((w) => w.rects);
    for (const o of add) {
      const r = sprite(o, measure);
      if (!inside(L.ground.island, r)) out.push([`${key(o)} off the island`, key(o)]);
      for (const [w, n] of ways) if (hit(w, r)) out.push([`${key(o)} on ${n}`, key(o)]);
      // on a road by its foot (one standing south of a road overlaps it in the picture, as anything there does)
      for (const p of L.paths) if (hit(p, o.footprint ?? r)) out.push([`${key(o)} on path ${p.id}`, key(o)]);
      for (const q of L.objects) if (q !== o && q.grp !== o.id && o.grp !== q.id && hit(sprite(q, measure), r)) out.push([`${key(o)} over ${key(q)}`, key(o)]);
      if (o.footprint && walk.some((w) => hit(w, o.footprint))) out.push([`${key(o)} in a walk region`, key(o)]);
    }
    return out;
  }),
  rule('D2', 'Tema', 'Una aguja de hierro corona un techo en punta', (L, measure) => L.objects.filter((o) => o.name === 'part.df.spire').flatMap((o) => {
    const b = buildings(L).find((q) => (q.grp ?? q.id) === o.grp), r = sprite(o, measure), out = [];
    if (!b || !/^bld\.(hut|hut-door)\./.test(b.name)) return [[`a spire at (${o.x},${o.y}) on no pointed roof`, `${o.x},${o.y}`]];
    const s = sprite(b, measure);
    if (o.x !== b.x || r.y + r.h <= s.y || r.y >= s.y) out.push([`the spire of ${key(b)} not on its peak`, key(b)]);
    for (const l of L.labels) if (hit(l, r)) out.push([`the spire of ${key(b)} under label ${l.name}`, key(b)]);
    return out;
  })),

  // ---- villagers' spots
  rule('V1', 'Aldeanos', 'Nadie arma el taller en la entrada', (L) => {
    const ways = [...buildings(L).filter((b) => b.door).flatMap((b) => [[b.door.rect, `the door of ${key(b)}`], [b.door.apron, `the door of ${key(b)}`]]),
      ...L.pens.flatMap((p) => [[p.gate, `the gate of ${p.id}`], [p.front, `the gate of ${p.id}`]])];
    return spotsOf(L).flatMap((s) => { const r = boxAt(BENCH[s.side], s.x, s.y); return ways.filter(([w]) => hit(w, r)).map(([, n]) => [`the bench at (${s.x},${s.y}) in ${n}`, `${s.x},${s.y}`]); });
  }),
  // the plaza's loose ones have no house (groups design 1.A): they sleep on their place there
  rule('V2', 'Aldeanos', 'Cada uno duerme en su casa', (L) => (L.lots ?? []).filter((l) => !l.plaza).flatMap((l) => (l.sleep ?? []).filter((s) => {
    const mine = buildings(L).filter((b) => b.door && (b.group === undefined || b.group === l.group));
    const own = s.of === undefined ? mine : mine.filter((b) => b.id === s.of || b.id === `${l.group}.${s.of}`);
    return !own.some((b) => Math.hypot(s.x - b.door.x, s.y - (b.door.side === 'front' ? b.y : b.door.apron.y + 8)) <= 28);
  }).map((s) => [`a sleeper of ${l.group} at (${s.x},${s.y}) beside no door of ${s.of ?? 'its lot'}`, l.group]))),
  // L.walks: what walkSweep recorded (none in a plain layout: nothing to check)
  rule('V3', 'Aldeanos', 'La gente rodea las cosas y no se atraviesa', (L) => walkFaults(L, L.walks ?? [])),
  // L.crew: the apprentices' feet the scene seated (apprentices.js slots; none in a plain layout: nothing to check)
  rule('V4', 'Aldeanos', 'Cada aprendiz tiene su lugar: dos no se enciman', (L) => {
    const C = L.crew ?? [], out = [];
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      if (hit(boxAt(SPRITE, C[i].x, C[i].y), boxAt(SPRITE, C[j].x, C[j].y))) out.push([`apprentices at (${C[i].x},${C[i].y}) and (${C[j].x},${C[j].y}) overlap`, `${C[i].x},${C[i].y}`]);
    }
    return out;
  }),
  // L.people: the villagers standing still the scene drew ([{ x, y }] feet; a worker at its spot is one of them), L.crew
  // the apprentices: no apprentice's figure over a villager's (nor over a workspot's: the parent at its bench), no two
  // villagers' figures one over the other (geom FIGURE: the feet alone let one stand in front of the other's body)
  rule('V5', 'Aldeanos', 'Nadie se para encima de otro: las figuras no se enciman', (L) => {
    const P = L.people ?? [], C = L.crew ?? [], fig = (p) => boxAt(FIGURE, p.x, p.y), out = [];
    if (C.length) {
      const by = [...P.map((p) => [fig(p), `the villager at (${p.x},${p.y})`]), ...spotsOf(L).map((s) => [fig(s), `the workspot at (${s.x},${s.y})`])];
      for (const c of C) for (const [r, n] of by) if (hit(boxAt(SPRITE, c.x, c.y), r)) out.push([`the apprentice at (${c.x},${c.y}) over ${n}`, `${c.x},${c.y}`]);
    }
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      if (hit(fig(P[i]), fig(P[j]))) out.push([`villagers at (${P[i].x},${P[i].y}) and (${P[j].x},${P[j].y}) overlap`, `${P[i].x},${P[i].y}`]);
    }
    return out;
  }),
];

// V3 over a walk: walks = [[{ id, x, y, lying?, bench? }] per step], every villager drawn at that step (a sleeper lying
// on its spot, a worker's bench rect). Faults: feet within STAND px of a footprint or on soil (the generator's own
// clearances, regions.js), a body off the island, a step across a fence, two feet boxes (geom FEET) touching, feet on someone's bench
export function walkFaults(L, walks) {
  const sil = B.islandOf(L), blocks = L.objects.filter((o) => o.footprint && o.kind !== 'animal').map((o) => o.footprint), fields = B.soilOf(L);
  const fences = L.objects.filter((o) => o.kind === 'fence' && o.footprint).map((o) => o.footprint);
  const stand = (p) => ({ x: p.x - STAND, y: p.y - STAND, w: 2 * STAND, h: 2 * STAND }), feet = (p) => boxAt(FEET, p.x, p.y);
  const across = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)); for (let k = 1; k < n; k++) { const r = stand({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }); if (fences.some((f) => hit(f, r))) return true; } return false; };
  const out = [];
  walks.forEach((step, k) => {
    const prev = new Map((walks[k - 1] ?? []).map((p) => [p.id, p]));
    for (const p of step) {
      const at = `step ${k}: ${p.id} at (${p.x.toFixed(1)},${p.y.toFixed(1)})`, q = prev.get(p.id);
      if (!p.lying) {
        if (blocks.some((r) => hit(r, stand(p))) || fields.some((r) => inRect(r, p))) out.push([`${at}: feet on a blocker`, p.id]);
        if (!inside(sil, boxAt(BODY, Math.round(p.x), Math.round(p.y)))) out.push([`${at}: off the island`, p.id]);
        if (q && !q.lying && across(q, p)) out.push([`${at}: across a fence`, p.id]);
        for (const o of step) if (o.bench && o !== p && hit(feet(p), o.bench)) out.push([`${at}: on the bench of ${o.id}`, p.id]);
      }
      for (const o of step) if (o.id > p.id && !(o.lying && p.lying) && hit(feet(p), feet(o))) out.push([`${at}: feet on ${o.id}'s`, p.id]);
    }
  });
  return out;
}

// walkSweep(L, { seed, steps, dt, list }) -> V3's faults over a simulation of the scene's villagers on layout L (the
// village.js one): `steps` updates of dt, a random state change (and tool) every ~2 s. list: the terminals (default: one
// per spot of each group but one, as the generator makes count + 1)
export function walkSweep(L, { seed = 1, steps = 1000, dt = 0.1, list } = {}) {
  const env = { frozen: false, hairs: 1, skins: 1, tool: () => ({ dx: 10 }) }, rng = rngFor(seed, 'walk');
  list ??= L.lots.flatMap((l) => Array.from({ length: Math.max(1, (L.walkAreas[l.group]?.spots.length ?? 1) - 1) }, (_, i) => ({ id: `${l.group}.${i}`, group: l.group })));
  const STATES = ['idle', 'idle', 'idle', 'working', 'working', 'attn', 'listo', 'error', 'dormido'], TOOLS = ['Edit', 'Bash', 'Read'];
  const states = Object.fromEntries(list.map((x) => [x.id, { state: 'idle' }])), W = B.world(), walks = [];
  B.useLayout(W, L);
  B.sync(W, list, states, 0, env);
  for (let k = 0, t = 0; k < steps; k++, t += dt) {
    if (rng() < dt / 2) {
      const x = list[Math.floor(rng() * list.length)];
      states[x.id] = { state: STATES[Math.floor(rng() * STATES.length)], tool: TOOLS[Math.floor(rng() * TOOLS.length)] };
      B.sync(W, list, states, t, env);
    }
    B.update(W, dt, dt, t, env);
    walks.push([...W.V.values()].filter((v) => v.home !== 'inside').map((v) => ({ id: v.id, x: v.sx, y: v.sy, lying: v.st === 'dormido' && !v.home,
      ...(v.bench && v.propX !== undefined && { bench: boxAt(BENCH[v.bench], v.x, v.y) }) })));
  }
  return walkFaults(L, walks).map(([msg, at]) => ({ id: 'V3', msg, at }));
}

export const lint = (L, measure, catalog = {}) => RULES.flatMap((r) => r.check(L, measure, catalog));

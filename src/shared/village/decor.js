// A world theme's decoration (stream x): what a theme adds to a laid-out town, as a pass AFTER the generator. Pure,
// deterministic per seed. It never moves a house, a road, a villager's spot, sleep spot or home, nor the town's bounds
// (the fit and the box stay the same: a theme change re-decorates in place). Classic decorates nothing.
//   swap    fill pieces become the theme's at the same foot: a tree a dead tree, a grove's bush a bramble, a rock a crystal,
//           a tuft dead grass or glowing mushrooms. Only into a sprite that fits inside the old one (rect and footprint):
//           nothing it could cover now that it didn't before
//   spire   an iron spire on the peak of a pointed roof (bld.hut.*), an overlay of that building (its grp): never under a
//           label or a bubble, never past the town's bounds
//   lantern ember lanterns along the roads, on the grass beside them, clear of every door, gate, spot, bench and bubble,
//           with room all around their post (a passage never narrows)
//   yard    a graveyard (stones, crosses, an iron fence, candles, ravens) with room around it; it clears the grove trees,
//           bushes and flats where it stands. A piece's kind by its name: flat.* lies on the ground (walked over), part.*
//           has no footprint (a rabbit); an animated one (frames) plays at its fps
//   perch   a bird on a yard's stone (`on` its names)
//   edge    bats over the void at the island's top edge (stream b-themes: embrujado), kind sky
// Every piece but the swaps is optional (stream b-themes: winter has no spire, perch nor edge bats). The walk regions are then
// cut around the lanterns and yards (villagers walk past them)
// decorate(T, themeId, seed, measure) -> T with objects (each added or swapped one has `theme`) and, with lanterns, the walk
// regions cut again. If that ever moved a spot, the lanterns are dropped (the spots are the rule).
import { hit, grow, boxAt, rngFor, BUBBLE, BODY, BENCH, FEET } from './geom.js';
import { inside, topAt } from './island.js';
import { walkRegions } from './generate.js';
import { PROPS } from '../themes/props.js';

const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };
const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const fpOf = (name, x, y, measure) => { const f = measure.size(name).footprint; return f ? { x: x + f.dx, y: y + f.dy, w: f.w, h: f.h } : null; };
const kindOf = (name) => (name.startsWith('flat.') ? 'flat' : name.startsWith('part.') ? 'part' : name.startsWith('tree.') ? 'tree' : 'prop');
const animOf = (name) => (PROPS[name]?.frames ? { anim: { fps: PROPS[name].fps } } : {});

const DF = {
  swaps: [
    { from: /^tree\.(oak|fir)$/, p: 0.6, to: ['tree.dead1', 'tree.dead2', 'tree.dead1', 'tree.dead2', 'tree.dead3'] },
    { from: /^tree\.pine/, p: 0.35, to: ['tree.dead3'] },
    { from: /^prop\.bushS$/, p: 0.7, to: ['prop.df.bramble'] },
    { from: /^prop\.rockA$/, p: 0.8, to: ['prop.df.crystal1', 'prop.df.crystal2'] },
    { from: /^flat\.(tuft|grass|clover|sprout)/, p: 0.45, to: ['flat.df.deadgrass', 'flat.df.mush1', 'flat.df.mush2'] },
    { from: /^flat\.(blue|red|white|daisy)/, p: 0.3, to: ['flat.df.mush2', 'flat.df.mush3'] },
  ],
  spire: { on: /^bld\.(hut|hut-door)\./, name: 'part.df.spire', sink: 1 },
  lantern: { name: 'prop.df.lantern', every: 72, max: 10, room: 9 },
  // graveyards: the first that fits at a cell's place. [name, dx, dy] feet from the yard's origin; ravens perch on stones
  yards: [
    [['prop.df.grave1', 0, 0], ['prop.df.cross', 13, 1], ['prop.df.grave2', 26, 0], ['prop.df.fence', 5, 12], ['prop.df.fence', 21, 12], ['prop.df.candles', -11, 2]],
    [['prop.df.ruin', 0, 0], ['prop.df.grave2', 13, 0], ['prop.df.fence', 6, 12]],
    [['prop.df.grave1', 0, 0], ['prop.df.cross', 14, 1], ['prop.df.grave2', 28, 0], ['prop.df.candles', 6, 13]],
    [['prop.df.grave2', 0, 0], ['prop.df.cross', 13, 1], ['prop.df.candles', -2, 12]],
    [['prop.df.grave1', 0, 0], ['prop.df.candles', 11, 2]],
  ],
  yardCell: { w: 64, h: 48, p: 0.5, max: 2, room: 10, clear: 8 },
  perch: { name: 'part.df.raven', p: 0.6, on: /grave|cross|ruin/ },
};
// stream b-themes: snowy conifers in three snow patterns, mirrored at random, one in four nearly bare, in mixed heights (a
// grove's slots take big, middle and small ones), a bare birch, drifts, snowy rocks, prints and twigs for the flowers, warm
// lamps at the road crossings, and winter corners (a 16 px snowman, a 2x1-tile frozen pond, rabbits, a sled). Its roofs
// snow in sprites.js (roofSnow)
const WI = {
  swaps: [
    { from: /^tree\.(oak|fir)$/, p: 0.6, flip: true, to: ['tree.wi.fir1', 'tree.wi.pine1', 'tree.wi.pine2', 'tree.wi.pineN', 'tree.wi.fir2', 'tree.wi.pine3', 'tree.wi.birch', 'tree.wi.pineS1'] },
    { from: /^tree\.pineL$/, p: 0.6, flip: true, to: ['tree.wi.pine1', 'tree.wi.pineS2', 'tree.wi.pine2', 'tree.wi.pineN', 'tree.wi.pine3', 'tree.wi.pineS1'] },
    { from: /^tree\.pine$/, p: 0.6, flip: true, to: ['tree.wi.pineS1', 'tree.wi.pineS2', 'tree.wi.pineSN', 'tree.wi.pineS1'] },
    { from: /^prop\.bushS$/, p: 0.7, to: ['prop.wi.drift'] },
    { from: /^prop\.rockA$/, p: 0.9, to: ['prop.wi.rock'] },
    { from: /^flat\.(tuft|grass|clover|sprout)/, p: 0.6, to: ['flat.wi.tuft', 'flat.wi.prints', 'flat.wi.twig'] },
    { from: /^flat\.(blue|red|white|daisy)/, p: 0.85, to: ['flat.wi.twig', 'flat.wi.prints', 'flat.wi.tuft'] },
  ],
  lantern: { name: 'prop.wi.lamp', junctions: true, every: 56, max: 7, room: 9 },
  vignettes: [[[['flat.wi.pond', 0, 0], ['part.wi.rabbit', 23, 1]], [['flat.wi.pond', 0, 0]]]],
  yards: [
    [['prop.wi.snowman', 0, 0], ['part.wi.rabbit', 15, 1], ['flat.wi.prints', 29, 4]],
    [['prop.wi.snowman', 0, 0], ['prop.wi.sled', 15, 1]],
    [['prop.wi.snowman', 0, 0], ['part.wi.rabbit', 15, 1]],
    [['flat.wi.pond', 0, 0], ['prop.wi.snowman', 24, 0]],
  ],
  yardCell: { w: 48, h: 40, p: 0.75, max: 4, room: 7, clear: 12 },
};
// stream b-themes v2 ("teal and pumpkin"): most trees dead, twisted, gnarled or orange (the pack's oaks turn orange in its
// autumn), the fields all pumpkins (a few carved, lit at dusk and night), jack-o-lanterns by the roads with a glow on the
// ground at night, no loose flowers; props clustered into vignettes, each once: a graveyard (fence, 4-5 stones, a dead
// tree, a ghost), a witch's corner (cauldron, crow, toadstools), a scarecrow's; crows on the stones, at most 2 ghosts, a few
// bats over the void at the island's top edge
const HW = {
  swaps: [
    { from: /^tree\.oak$/, p: 0.65, flip: true, to: ['tree.hw.gnarled', 'tree.hw.orange', 'tree.hw.gnarled', 'tree.hw.orange'] },
    { from: /^tree\.fir$/, p: 0.7, flip: true, to: ['tree.hw.twisted', 'tree.hw.orange', 'tree.hw.twisted', 'tree.hw.dead'] },
    { from: /^tree\.pine/, p: 0.68, flip: true, to: ['tree.hw.dead', 'tree.hw.sapling', 'tree.hw.dead'] },
    { from: /^prop\.bushS$/, p: 0.5, to: ['prop.hw.patch'] },
    { from: /^prop\.rockA$/, p: 0.6, to: ['prop.hw.tomb3'] },
    { from: /^crop\./, p: 1, to: ['crop.hw.pumpkin', 'crop.hw.pumpkin', 'crop.hw.jack'] },
    { from: /^flat\.(blue|red|white|daisy)/, p: 1, drop: true, to: [] },
    { from: /^flat\.(tuft|grass|clover|sprout)/, p: 0.3, to: ['flat.hw.leaves'] },
  ],
  lantern: { names: ['prop.hw.jack', 'prop.hw.pumpkin', 'prop.hw.jack'], every: 64, max: 8, room: 8, pool: { name: 'flat.hw.glow', on: /jack/ } },
  vignettes: [
    [
      [['tree.hw.dead', -17, 2], ['prop.hw.tomb1', 0, 0], ['prop.hw.tomb2', 13, 1], ['prop.hw.tomb1', 26, 0], ['prop.hw.tomb2', 39, 1], ['prop.hw.tomb3', 7, 13], ['prop.hw.tomb3', 30, 13],
        ['prop.hw.fence', 3, 25], ['prop.hw.fence', 21, 25], ['prop.hw.fence', 39, 25], ['part.hw.ghost', 52, -1]],
      [['tree.hw.dead', -17, 2], ['prop.hw.tomb1', 0, 0], ['prop.hw.tomb2', 13, 1], ['prop.hw.tomb1', 26, 0], ['prop.hw.tomb3', 7, 13], ['prop.hw.fence', 3, 25], ['prop.hw.fence', 21, 25], ['part.hw.ghost', 39, -1]],
      // v3: the compact one (5 stones in two rows, the fence, the dead tree) before the small fallback
      [['tree.hw.dead', -15, 1], ['prop.hw.tomb1', 0, 0], ['prop.hw.tomb2', 12, 1], ['prop.hw.tomb1', 24, 0], ['prop.hw.tomb3', 6, 12], ['prop.hw.tomb3', 20, 12], ['prop.hw.fence', 2, 23], ['prop.hw.fence', 20, 23]],
      [['prop.hw.tomb1', 0, 0], ['prop.hw.tomb2', 13, 1], ['prop.hw.tomb3', 7, 13], ['prop.hw.tomb1', 26, 0], ['part.hw.ghost', 39, -1]],
    ],
    [[['prop.hw.cauldron', 0, 0], ['part.hw.crow', 13, 1], ['flat.hw.toad', -12, 1], ['flat.hw.toad', 23, 3], ['prop.hw.jack', 0, 13]], [['prop.hw.cauldron', 0, 0], ['part.hw.crow', 13, 1], ['flat.hw.toad', -12, 1]]],
    [[['prop.hw.scarecrow', 0, 0], ['prop.hw.pumpkin', 14, 1], ['prop.hw.jack', -14, 1]], [['prop.hw.scarecrow', 0, 0], ['prop.hw.pumpkin', 14, 1]]],
  ],
  yards: [
    [['prop.hw.tomb2', 0, 0], ['prop.hw.tomb1', 13, 0]],
    [['prop.hw.pumpkin', 0, 0], ['prop.hw.jack', 13, 1]],
  ],
  yardCell: { w: 48, h: 40, p: 0.5, max: 5, room: 7, vroom: 5, clear: 18 },
  perch: { name: 'part.hw.crow', p: 0.4, on: /tomb[12]/ },
  edgeFlyer: { name: 'part.hw.bat', max: 3, every: 18, gap: 40, p: 0.6 },
  limits: { 'part.hw.ghost': 2 },
};
export const DECOR = { 'dark-fantasy': DF, winter: WI, halloween: HW };

// everything a villager uses: what an added piece's sprite must keep off
function keepOut(T) {
  const spots = Object.values(T.walkAreas).flatMap((a) => a.spots).filter(Boolean);
  const sleep = T.lots.flatMap((l) => l.sleep ?? []), homes = T.lots.flatMap((l) => l.homes ?? []);
  const far = (p) => ({ top: { x: p.x, y: p.y, w: p.w, h: 16 }, bottom: { x: p.x, y: p.y + p.h - 16, w: p.w, h: 16 }, left: { x: p.x, y: p.y, w: 16, h: p.h }, right: { x: p.x + p.w - 16, y: p.y, w: 16, h: p.h } }[p.far]);
  return [
    ...spots.flatMap((s) => [boxAt(BODY, s.x, s.y), boxAt(BUBBLE, s.x, s.y), boxAt(BENCH.left, s.x, s.y), boxAt(BENCH.right, s.x, s.y)].map((r) => grow(r, 2))),
    ...[...sleep, ...homes].map((s) => grow(boxAt(BODY, s.x, s.y), 2)),
    ...T.objects.filter((o) => o.door).flatMap((o) => [grow(o.door.rect, 3), grow(o.door.apron, 3)]),
    ...T.pens.flatMap((p) => [grow(p.rect, 3), p.gate, p.front]),
    ...T.paths.filter((p) => p.far).map(far),
    ...T.labels.map((l) => grow(l, 2)),
    ...(T.decals ?? []).map((d) => grow({ x: d.x, y: d.y, w: 16, h: 12 }, 2)),
  ];
}

export function decorate(T, themeId, seed, measure) {
  const D = DECOR[themeId];
  if (!D) return T;
  const sil = T.ground.island, B = T.bounds;
  // ---- swaps: each piece its own draw (its slot), into the first variant that fits inside it
  const objects = T.objects.map((o) => {
    const rule = !o.door && o.slot && D.swaps.find((r) => r.from.test(o.name));
    if (!rule) return o;
    const rng = rngFor(seed, 'theme', themeId, o.slot);
    if (rng() >= rule.p) return o;
    if (rule.drop && o.kind === 'flat') return null;   // v2: a speck the theme does without (it has no footprint)
    const was = sprite(o, measure), fp = o.footprint, start = Math.floor(rng() * rule.to.length), flip = rule.flip && rng() < 0.5;
    for (let k = 0; k < rule.to.length; k++) {
      const name = rule.to[(start + k) % rule.to.length], n = { ...o, name, theme: themeId, ...(rule.flip && { flip }) };
      const f = fp && fpOf(name, o.x, o.y, measure);
      if (within(sprite(n, measure), was) && (!fp || (f && within(f, fp)))) return { ...n, footprint: fp ? f : null };
    }
    return o;
  }).filter(Boolean);
  const out = keepOut(T), added = [];
  let live = objects;   // what stands now: a graveyard clears the grove pieces and flats where it goes
  // a flower or a tuft under an added piece goes (it never stands over one): free() looks past the flats, but a yard's
  // own flat (a frozen pond) is taken like any piece
  // (taken: those rects, kept up to date as pieces come and go, never rebuilt per attempt)
  const R = new WeakMap(), rectOf = (o) => { let r = R.get(o); if (!r) R.set(o, (r = grow(sprite(o, measure), 1))); return r; };
  let taken = live.filter((o) => o.kind !== 'flat').map(rectOf);
  // r: the piece's sprite; f: its footprint. On a road only by its footprint (a lamp south of a road overlaps it in the
  // picture, as anything standing there does), never over a way, a spot, a label or another piece
  const free = (r, f) => inside(sil, r) && within(r, B) && !out.some((q) => hit(q, r)) && !T.paths.some((p) => hit(p, f ? grow(f, 2) : r)) && !taken.some((q) => hit(q, r));
  const blocks = () => [...live, ...added].filter((o) => o.footprint).map((o) => o.footprint);
  // room all around a blocker the regions will be cut around: no other blocker, building or edge within `n` px
  const roomy = (r, n) => { const g = grow(r, n); return inside(sil, g) && !blocks().some((f) => hit(f, g)) && !T.objects.some((b) => (b.kind === 'building' || b.wing) && hit(sprite(b, measure), g)); };
  // ---- spires on pointed roofs (an overlay of the building: its grp, drawn just after it)
  const bubbles = Object.values(T.walkAreas).flatMap((a) => a.spots).filter(Boolean).map((p) => boxAt(BUBBLE, p.x, p.y));
  for (const b of D.spire ? T.objects.filter((o) => o.kind === 'building' && D.spire.on.test(o.name)) : []) {
    const s = measure.size(b.name), o = { name: D.spire.name, kind: 'part', x: b.x, y: b.y, z: (b.z ?? b.y) + 0.01, lift: s.foot - D.spire.sink, grp: b.grp ?? b.id, footprint: null, theme: themeId };
    const r = sprite(o, measure);
    if (within(r, B) && !T.labels.some((l) => hit(grow(l, 1), r)) && !bubbles.some((q) => hit(q, r))) added.push(o);
  }
  // ---- graveyards, with room around them (the regions are cut around them: villagers walk past). A grove's trees,
  // bushes and rocks and the flats where one goes are cleared (never a house, a field, a pen or anything of a lot)
  const clearable = (o) => o.kind === 'flat' || o.kind === 'forest' || /^bush:/.test(o.slot ?? '');
  const X0 = sil.x0, Y0 = sil.yb - 16 * sil.rows, C = D.yardCell;
  // the place a piece needs that what stands never changes (the island, the bounds, the ways and spots, the roads)
  const ground = (r, f) => inside(sil, r) && within(r, B) && !out.some((q) => hit(q, r)) && !T.paths.some((p) => hit(p, f ? grow(f, 2) : r));
  // one yard's pieces with their feet from (ox, oy) in cell (i, j): placed (true) when they fit, the grove pieces under it cleared
  const tryYard = (tpl, i, j, ox, oy, rn = C.room) => {
    const pcs = tpl.map(([name, dx, dy], k) => ({ name, kind: kindOf(name), x: ox + dx, y: oy + dy, footprint: fpOf(name, ox + dx, oy + dy, measure), theme: themeId, id: `theme.yard.${i}.${j}.${k}`, ...animOf(name) }));
    const rs = pcs.map(rectOf);
    if (rs.some((r, a) => rs.some((q, b) => a < b && hit(r, q))) || !rs.every((r, k) => ground(r, pcs[k].footprint))) return false;
    const box = rs.reduce((a, r) => ({ x: Math.min(a.x, r.x), y: Math.min(a.y, r.y), w: Math.max(a.x + a.w, r.x + r.w) - Math.min(a.x, r.x), h: Math.max(a.y + a.h, r.y + r.h) - Math.min(a.y, r.y) }));
    const room = grow(box, rn), gone = live.filter((o) => clearable(o) && (hit(sprite(o, measure), box) || (o.footprint && hit(o.footprint, room))));
    if (gone.length > C.clear) return false;
    const off = new Set(gone.map(rectOf)), t2 = gone.length ? taken.filter((r) => !off.has(r)) : taken;
    if (rs.some((r) => t2.some((q) => hit(q, r)))) return false;
    const was = live;
    live = live.filter((o) => !gone.includes(o));
    if (!roomy(box, rn)) { live = was; return false; }
    taken = [...t2, ...rs];
    added.push(...pcs);
    for (const [k, g] of D.perch ? pcs.entries() : []) {
      if (!D.perch.on.test(g.name) || rngFor(seed, 'theme', themeId, 'raven', i, j, k)() >= D.perch.p) continue;
      const s = measure.size(g.name), o = { name: D.perch.name, kind: 'part', x: g.x + 1, y: g.y, z: g.y + 0.01, lift: s.foot - 2, grp: g.id, footprint: null, theme: themeId, ...animOf(D.perch.name) };
      added.push(o); taken.push(rectOf(o));
    }
    yards++;
    return true;
  };
  let yards = 0;
  if (C) {   // a theme with yards (D.yardCell)
    const cells = [];
    for (let j = Math.floor(Y0 / C.h); j * C.h < sil.yb; j++) for (let i = Math.floor(X0 / C.w); i * C.w < X0 + 16 * sil.cols; i++) cells.push([i, j]);
    const spot = (i, j) => { const rng = rngFor(seed, 'theme', themeId, 'yard', i, j); return [rng(), i * C.w + 12 + Math.floor(rng() * 16), j * C.h + 16 + Math.floor(rng() * 12), rng()]; };
    // v2 vignettes (D.vignettes: [[template, its smaller fallbacks...], ...] in priority order): each at most once, at the
    // first place (cells in a seeded order, every 8 px in each) where its biggest template that fits anywhere fits; then
    // the random yards
    const order = cells.map((c) => [rngFor(seed, 'theme', themeId, 'order', ...c)(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
    const offs = [];
    for (let dy = 8; dy < C.h + 8; dy += 8) for (let dx = 8; dx < C.w + 8; dx += 8) offs.push([dx, dy]);
    for (const alts of D.vignettes ?? []) alts.some((tpl) => order.some(([i, j]) => offs.some(([dx, dy]) => tryYard(tpl, i, j, i * C.w + dx, j * C.h + dy, C.vroom ?? C.room))));
    for (const [i, j] of D.yards ? cells : []) {
      if (yards >= C.max) break;
      const [p, ox, oy, r] = spot(i, j);
      if (p >= C.p) continue;
      const t0 = Math.floor(r * D.yards.length);   // which yard this place tries first (then the others)
      [...D.yards.slice(t0), ...D.yards.slice(0, t0)].some((tpl) => tryYard(tpl, i, j, ox, oy));
    }
  }
  // ---- lanterns beside the roads, sampled every 4 px on both sides and kept `every` px apart: their post has room
  // all around (no passage narrows), off every way and spot
  const L = D.lantern, lamps = [];
  const lamp = (x, y, id) => {
    if (lamps.length >= L.max || lamps.some((q) => Math.hypot(q.x - x, q.y - y) < L.every)) return;
    const name = L.names ? L.names[Math.floor(rngFor(seed, 'theme', themeId, 'lamp', id)() * L.names.length)] : L.name;
    const o = { name, kind: 'prop', x, y, footprint: fpOf(name, x, y, measure), theme: themeId, id: `theme.lamp.${id}` };
    if (!free(rectOf(o), o.footprint) || !roomy(o.footprint, L.room)) return;
    lamps.push(o); added.push(o); taken.push(rectOf(o));
    const pool = L.pool && L.pool.on.test(name) && { name: L.pool.name, kind: 'flat', x, y: y + 3, footprint: null, theme: themeId };
    if (pool && inside(sil, sprite(pool, measure))) { added.push(pool); taken.push(rectOf(pool)); }
  };
  // v2 junctions: the grass corners where a horizontal road meets a vertical one (lamps light the crossings)
  if (L?.junctions) for (const h of T.paths.filter((p) => p.w > p.h)) for (const v of T.paths.filter((p) => p.h >= p.w)) {
    if (!hit(grow(h, 1), grow(v, 1))) continue;
    for (const d of [0, 8, 16]) for (const [x, y, k] of [[v.x - 6 - d, h.y - 3, 0], [v.x + v.w + 5 + d, h.y - 3, 1], [v.x - 6 - d, h.y + h.h + 10, 2], [v.x + v.w + 5 + d, h.y + h.h + 10, 3]]) lamp(x, y, `${h.id}.${v.id}.${k}.${d}`);
  }
  for (const p of L ? T.paths : []) {   // then along the roads (a town of short road pieces has few free crossing corners)
    const horiz = p.w >= p.h, len = horiz ? p.w : p.h, rng = rngFor(seed, 'theme', themeId, 'lantern', p.id), flip = rng() < 0.5;
    for (let a = 6; a < len - 6 && lamps.length < L.max; a += 4) for (const side of flip ? [1, 0] : [0, 1]) {
      const x = horiz ? p.x + a : side ? p.x - 6 : p.x + p.w + 5, y = horiz ? (side ? p.y - 3 : p.y + p.h + 10) : p.y + a;
      lamp(x, y, `${p.id}.${a}.${side}`);
    }
  }
  // v2: bats over the void just above the island's top edge (on the grass they read as dirt): a few, inside the bounds,
  // clear of the island, every label and bubble
  const E = D.edgeFlyer;
  for (let x = B.x + 10, n = 0; E && x < B.x + B.w - 10 && n < E.max; x += E.every) {
    const o = { name: E.name, kind: 'sky', x, y: topAt(sil, x) - 3, footprint: null, theme: themeId, z: B.y, ...animOf(E.name) };
    const r = sprite(o, measure), clear = (q) => !inside(sil, { x: q.x, y: q.y, w: 1, h: 1 });
    if (r.y < B.y || !within(r, B) || ![[r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]].every(([X, Y]) => clear({ x: X, y: Y })) || T.labels.some((l) => hit(l, r)) || bubbles.some((q) => hit(q, r))) continue;
    if (rngFor(seed, 'theme', themeId, 'edge', x)() < E.p) { added.push(o); n++; x += E.gap; }
  }
  for (const [name, max] of Object.entries(D.limits ?? {})) { let n = 0; for (let k = 0; k < added.length; k++) if (added[k].name === name && ++n > max && !added[k].footprint) added.splice(k--, 1); }
  const under = (o) => o.kind === 'flat' && added.some((a) => hit(sprite(a, measure), sprite(o, measure)));
  const D2 = { ...T, objects: [...live.filter((o) => !under(o)), ...added] };
  if (!added.some((o) => o.footprint)) return D2;
  // the regions cut around what was added: every spot, sleep spot and home must come out where it was
  const G = walkRegions(D2, measure), key = (X) => JSON.stringify([Object.values(X.walkAreas).map((a) => a.spots), X.lots.map((l) => [l.sleep, l.homes])]);
  if (key(G) === key(T)) return { ...D2, walkAreas: G.walkAreas, lots: G.lots };
  return { ...T, objects: [...objects, ...added.filter((o) => !o.id?.startsWith('theme.') && !String(o.grp).startsWith('theme.'))] };   // ponytail: never seen; the sweep would catch it
}

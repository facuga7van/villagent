// Growth on screen (Task 68): what a change of the town looks like between two layouts placed at the SAME offset (the
// old town and the new one, every house that stays on the same pixel). Pure, no DOM: scene.js asks it what to draw at
// time t (seconds since the change), it never decides a layout.
//
// plan(L0, L1, size) -> { end, built, events, born, gone, anim, phases, ground(t), labels(t), sinkAt(a, t), stage(t),
// next(t) }. The order, each phase 0 s when it has nothing to do (STEP = one frame at 8 fps):
//   1. sink  (3 frames)   what goes and is big (a house, its chimney, a pen: fence and animals) sinks into the ground:
//                          2 px, then all but its top 3 px, then gone. Small fill that goes (a tree, flowers, crops on a
//                          new house's plot, its soil) is simply gone from the first frame
//   2. out   (1 per ring)  the roads that go retract cell by cell, from their far end
//   3. in    (1 per ring)  the island's new ground grows a ring per frame from the old edge outward (between(): every
//                          frame a whole legal island, its cliff under its own edge), and the new roads draw cell by
//                          cell from the network outward, a cell never before the ground under it; the fringes that
//                          change where a new road meets an old one switch at this phase's start
//   4. rise  (3 frames)   what is new and big pulls out of the ground, as a bench does: its top 3 px, then 2 px sunk,
//                          then in place. `built` = the end of it: the labels show, a new house's villager walks out
//   5. pop   (a few per frame) new small fill appears whole, nearest the new house first; soil with its first crop
// size(name) -> { w, h, foot } (the sprite sizes, measure.size). An object's key is its id, name and foot: a house that
// stays has the same one in both layouts (organic town spec §2).
//
// between(O, N, off) -> the islands from O to N (window space, the layouts' offset off), one ring of new ground more each,
// N last; null when N doesn't hold all of O (a shrink: one step).
// keepPlace(prev, next, L) -> may the town stay at its old offset: same scale and box, nothing panned, and L (the new
// town placed there) whole inside the box. Else the ladder re-fits it (after the animation, never during it).
// panAt(p, t) -> the scroll of a pan { from, to, t0 } at t: whole pixels, 6 steps over 250 ms (CSS steps(6)).
// leanOf, fitShift: which side a grown island sticks out of its box (main grows the box that way), and the one slide that
// puts it whole in the box when main couldn't (a dock pins that side).
// scrollTo(core, W, H, w, h) -> the scroll that centers core in a W x H view of a w x h layout, its edges never inside
// (a side narrower than the view: centered, the scroll negative).
import { cells, inside, legal, legalize } from '../../shared/village/island.js';

export const STEP = 1 / 8;
const RISE = 3, CELL = 16;
const BIG = new Set(['building', 'part', 'fence', 'animal']);   // what rises and sinks; the rest pops

export const keyOf = (o) => `${o.id ?? ''}|${o.name}|${o.x},${o.y}`;
const tileKey = (t) => `${t.name}|${t.x},${t.y},${t.w ?? ''},${t.h ?? ''},${t.sx ?? ''},${t.sy ?? ''}`;
const cellKey = (t) => `${t.x},${t.y},${t.w},${t.h}`;
const labelKey = (l) => `${l.group}|${l.name}|${l.x},${l.y},${l.w}`;
const isDirt = (t) => t.name.startsWith('path.dirt');
const isFringe = (t) => /^path\.(top|bottom|left|right)$/.test(t.name);
const isIsle = (t) => t.name.startsWith('island.');
const touch = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
const onCell = (t, c) => t.x >= c.x && t.x < c.x + c.w && t.y >= c.y && t.y < c.y + c.h;

// each cell's ring: how many cells away from `base` (BFS over touching cells); one never reached: the last ring + 1
function rings(cells, base) {
  const ring = new Map();
  let front = base;
  for (let r = 0; front.length && ring.size < cells.length; r++) {
    const next = cells.filter((c) => !ring.has(c) && front.some((f) => touch(f, c)));
    for (const c of next) ring.set(c, r);
    front = next;
  }
  const last = Math.max(-1, ...ring.values());
  for (const c of cells) if (!ring.has(c)) ring.set(c, last + 1);
  return ring;
}

export function between(O, N) {
  if (!O || !N || O.cliffRows !== N.cliffRows) return null;
  const ytop = N.yb - CELL * N.rows;
  // O's ground in N's columns and rows: { top, bottom } per column (null: none)
  const old = Array.from({ length: N.cols }, (_, c) => {
    const k = (N.x0 + CELL * c - O.x0) / CELL;
    if (k < 0 || k >= O.cols) return null;
    return { top: (O.yb - CELL * (O.rows - O.top[k]) - ytop) / CELL, bottom: (N.yb - (O.yb - CELL * O.bottom[k])) / CELL };
  });
  const a = old.findIndex(Boolean), b = old.findLastIndex(Boolean);
  if (a < 0 || b - a + 1 !== O.cols || old.some((o, c) => o && (!Number.isInteger(o.top) || !Number.isInteger(o.bottom) || o.top < N.top[c] || o.bottom < N.bottom[c]))) return null;
  const out = [], same = (s, q) => s.x0 === q.x0 && s.cols === q.cols && s.top.every((v, i) => v === q.top[i]) && s.bottom.every((v, i) => v === q.bottom[i]);
  // a new column d cells beside the old ones starts as the old edge column d cells shorter at each end (a one-cell slope,
  // what the pack's diagonals draw), and shows from frame d; every column then gains a cell at each end per frame, down
  // to N's own
  const v = old.map((o, c) => o ?? (c < a ? { top: old[a].top + a - c, bottom: old[a].bottom + a - c, d: a - c } : { top: old[b].top + c - b, bottom: old[b].bottom + c - b, d: c - b }));
  for (let k = 1; k <= N.cols + N.rows; k++) {
    const top = v.map((o, c) => Math.max(N.top[c], o.top - k)), bottom = v.map((o, c) => Math.max(N.bottom[c], o.bottom - k));
    const shows = (c) => (v[c].d ?? 0) <= k && N.rows - top[c] - bottom[c] >= 1;
    let c0 = a, c1 = b;
    while (c0 > 0 && shows(c0 - 1)) c0--;
    while (c1 < N.cols - 1 && shows(c1 + 1)) c1++;
    const t = legalize(top.slice(c0, c1 + 1)).map((v, i) => Math.max(v, N.top[c0 + i])), u = legalize(bottom.slice(c0, c1 + 1)).map((v, i) => Math.max(v, N.bottom[c0 + i]));
    const s = { ...N, x0: N.x0 + CELL * c0, cols: c1 - c0 + 1, top: t, bottom: u };
    if (same(s, N)) break;
    if (legal(t) && legal(u) && t.every((v, i) => N.rows - v - u[i] >= 1) && !(out.length && same(s, out.at(-1)))) out.push(s);
  }
  return [...out, N];
}
// a silhouette's tiles as place() lays them (its texture by town coordinates: off = where the town's origin is)
const tilesOf = (s, off) => cells({ ...s, x0: s.x0 - off.x, yb: s.yb - off.y }).flatMap((t) => {
  const q = { name: t.name, x: t.x + off.x, y: t.y + off.y };
  return t.over ? [q, { name: t.over, x: q.x, y: q.y }] : [q];
});

export function plan(L0, L1, size) {
  // ---- objects: big ones sink or rise (a part, a chimney, with its building), small fill goes at once or pops in
  const k0 = new Set(L0.objects.map(keyOf)), k1 = new Set(L1.objects.map(keyOf));
  const gone = L0.objects.filter((o) => !k1.has(keyOf(o))), born = L1.objects.filter((o) => !k0.has(keyOf(o)));
  const anim = new Map();
  const entry = (o, list, kind) => {
    const b = o.kind === 'part' && list.find((q) => q.kind === 'building' && q.id === o.grp);
    const s = size((b || o).name), bottom = b ? b.y : o.y - (o.lift ?? 0) - s.foot + s.h;
    anim.set(o, { kind, h: s.h, bottom });
  };
  for (const o of gone) if (BIG.has(o.kind)) entry(o, L0.objects, 'gone'); else anim.set(o, { kind: 'out' });
  for (const o of born) if (BIG.has(o.kind)) entry(o, L1.objects, 'born');
  const bigGone = gone.some((o) => BIG.has(o.kind)), bigBorn = born.filter((o) => BIG.has(o.kind)), small = born.filter((o) => !BIG.has(o.kind));

  // ---- the roads that go
  const g0 = new Set(L0.ground.map(tileKey)), g1 = new Set(L1.ground.map(tileKey));
  const dirt0 = L0.ground.filter(isDirt), dirt1 = L1.ground.filter(isDirt);
  const c0 = new Set(dirt0.map(cellKey)), c1 = new Set(dirt1.map(cellKey));
  const goneCells = dirt0.filter((c) => !c1.has(cellKey(c))), newCells = dirt1.filter((c) => !c0.has(cellKey(c)));
  const outRing = rings(goneCells, dirt0.filter((c) => c1.has(cellKey(c)))), inRing = rings(newCells, dirt1.filter((c) => c0.has(cellKey(c))));
  const nOut = goneCells.length ? Math.max(...outRing.values()) + 1 : 0;
  const s1 = bigGone ? RISE * STEP : 0, s2 = s1 + nOut * STEP;

  // ---- the island: a ring of new ground per frame from s2 (unchanged: no frame; a shrink: one step at s2)
  const isle0 = L0.ground.filter(isIsle), isle1 = L1.ground.filter(isIsle);
  const changed = isle0.length !== isle1.length || isle1.some((t) => !g0.has(tileKey(t)));
  const frames = !changed ? [] : (!L1.backdrop && L0.island && L1.island && between(L0.island, L1.island)) || [L1.island];
  const K = frames.length, isleTiles = frames.map((s, i) => (i === K - 1 ? isle1 : tilesOf(s, L1.offset)));
  const groundAt = (c) => { const i = frames.findIndex((s) => s && inside(s, c)); return s2 + (i < 0 ? Math.max(0, K - 1) : i) * STEP; };

  // ---- the new roads: by ring, each cell after one it touches and never before the ground under it
  const at = new Map();
  for (const c of [...newCells].sort((p, q) => inRing.get(p) - inRing.get(q))) {
    const r = inRing.get(c), parents = newCells.filter((p) => at.has(p) && inRing.get(p) < r && touch(p, c)).map((p) => at.get(p));
    const after = r === 0 || !parents.length ? -Infinity : Math.min(...parents) + STEP;
    at.set(c, Math.max(s2 + r * STEP, groundAt(c), after));
  }
  const s3 = Math.max(s2 + K * STEP, at.size ? Math.max(...at.values()) + STEP : s2), s4 = s3 + (bigBorn.length ? RISE * STEP : 0);

  // ---- the pop: nearest the new houses (else what else rises, the new roads, the town's origin) first, a few per frame
  const houses = bigBorn.filter((o) => o.kind === 'building'), anchors = houses.length ? houses : bigBorn.length ? bigBorn : newCells.length ? newCells : [{ x: L1.offset?.x ?? 0, y: L1.offset?.y ?? 0 }];
  const dist = (o) => Math.min(...anchors.map((p) => Math.hypot(o.x - p.x, o.y - p.y)));
  const per = Math.max(4, Math.ceil(small.length / 8));
  [...small].sort((p, q) => dist(p) - dist(q)).forEach((o, i) => anim.set(o, { kind: 'pop', at: s4 + Math.floor(i / per) * STEP }));
  const end = small.length ? s4 + Math.ceil(small.length / per) * STEP : s4;

  // ---- when each other changed tile shows: new ones [from, Infinity), old ones [0, to)
  const owner = (t, cs) => cs.find((c) => onCell(t, c));
  const soilAt = (d) => Math.min(s4, ...small.filter((o) => o.kind === 'crop' && o.x >= d.x - 2 && o.x < d.x + 18 && o.y >= d.y - 2 && o.y < d.y + 16).map((o) => anim.get(o).at));
  const from = new Map(), to = new Map();
  for (const t of L1.ground) {
    if (isIsle(t) || g0.has(tileKey(t))) continue;
    const c = isDirt(t) ? t : isFringe(t) ? owner(t, newCells) : null;
    from.set(t, c ? at.get(c) : t.name.startsWith('decal.') ? soilAt(t) : s2);
  }
  const old = L0.ground.filter((t) => !isIsle(t) && !g1.has(tileKey(t)));
  for (const t of old) {
    const c = isDirt(t) ? t : isFringe(t) ? owner(t, goneCells) : null;
    to.set(t, c ? s1 + (nOut - 1 - outRing.get(c)) * STEP : t.name.startsWith('decal.') ? 0 : s2);
  }
  const l0 = new Set(L0.labels.map(labelKey)), l1 = new Set(L1.labels.map(labelKey));
  const isleAt = (t) => (!K || t < s2 ? (K ? isle0 : isle1) : isleTiles[Math.min(K - 1, Math.floor((t - s2) / STEP + 1e-6))]);

  const times = [...from.values(), ...to.values(), ...frames.map((_, i) => s2 + i * STEP), ...(bigGone ? [1, 2, 3].map((k) => k * STEP) : []),
    ...(bigBorn.length ? [0, 1, 2, 3].map((k) => s3 + k * STEP) : []), ...small.map((o) => anim.get(o).at), s4, end];
  const events = end ? [...new Set([0, ...times])].filter((x) => x >= 0).sort((p, q) => p - q) : [];
  return {
    end, built: s4, events, born, gone, anim, frames: K, phases: { sink: [0, s1], out: [s1, s2], in: [s2, s3], rise: [s3, s4], pop: [s4, end] },
    // the ground at t, in paint order: the island, then L1's other tiles that show, then L0's that still do
    ground: (t) => [...isleAt(t), ...L1.ground.filter((x) => !isIsle(x) && (!from.has(x) || t >= from.get(x))), ...old.filter((x) => t < to.get(x))],
    labels: (t) => [...L1.labels.filter((l) => l0.has(labelKey(l)) || t >= s4), ...L0.labels.filter((l) => !l1.has(labelKey(l)) && t < s1)],
    // how many px a changing object is sunk at t: null = not drawn, 0 = in place (whole)
    sinkAt: (a, t) => {
      if (t < 0) return a.kind === 'gone' || a.kind === 'out' ? 0 : null;   // before the change's own clock (a slide first)
      if (a.kind === 'out') return null;
      if (a.kind === 'pop') return t < a.at - 1e-9 ? null : 0;
      if (a.kind === 'gone') { const k = Math.floor(t / STEP + 1e-6); return k >= RISE - 1 ? null : [2, a.h - 3][k]; }
      if (t < s3) return null;
      return [a.h - 3, 2][Math.floor((t - s3) / STEP + 1e-6)] ?? 0;
    },
    // the stage at t: it changes exactly when the baked ground or labels do
    stage: (t) => events.filter((x) => x <= t + 1e-9).length,
    next: (t) => events.find((x) => x > t + 1e-9) ?? Infinity,
  };
}

export function keepPlace(prev, next, L) {
  if (!prev || !next || !L?.island || prev.pan || next.pan || prev.S !== next.S || prev.w !== next.w || prev.h !== next.h || prev.crop !== next.crop) return false;
  // the island L stands on, with its cliff (L.need is the fit's, maybe the old town's)
  const I = L.island, x = I.x0, y = I.yb - 16 * I.rows;
  return x >= 0 && y >= 0 && x + 16 * I.cols <= next.w && y + 16 * (I.rows + I.cliffRows) <= next.h;
}

export const PAN = 0.25;
const PAN_STEPS = 6;
export function panAt(p, t) {
  const k = Math.min(PAN_STEPS, Math.max(0, Math.floor(((t - p.t0) * PAN_STEPS) / PAN + 1e-6)));
  return { x: Math.round(p.from.x + ((p.to.x - p.from.x) * k) / PAN_STEPS), y: Math.round(p.from.y + ((p.to.y - p.from.y) * k) / PAN_STEPS), done: k >= PAN_STEPS, next: k < PAN_STEPS ? p.t0 + ((k + 1) * PAN) / PAN_STEPS : Infinity };
}
// leanOf(I, W, H) -> the side an island (layout coords) sticks out of a W x H box: { x, y } in -1, 0, 1 (both sides: 0)
export function leanOf(I, W, H) {
  const x0 = I.x0, x1 = I.x0 + 16 * I.cols, y0 = I.yb - 16 * I.rows, y1 = I.yb + 16 * I.cliffRows;
  const side = (lo, hi, n) => (lo < 0 && hi <= n ? -1 : hi > n && lo >= 0 ? 1 : 0);
  return { x: side(x0, x1, W), y: side(y0, y1, H) };
}
// fitShift(I, W, H) -> the least move { x, y } that puts the island whole in the box (0 on an axis where it can't fit)
export function fitShift(I, W, H) {
  const axis = (lo, hi, n) => (hi - lo > n ? 0 : lo < 0 ? -lo : hi > n ? n - hi : 0);
  return { x: axis(I.x0, I.x0 + 16 * I.cols, W), y: axis(I.yb - 16 * I.rows, I.yb + 16 * I.cliffRows, H) };
}
export function scrollTo(core, W, H, w, h) {
  const c = (v, n) => (n < 0 ? Math.round(n / 2) : Math.max(0, Math.min(n, Math.round(v))));   // narrower than the view: centered
  return { x: c(core.x - W / 2, w - W), y: c(core.y - H / 2, h - H) };
}

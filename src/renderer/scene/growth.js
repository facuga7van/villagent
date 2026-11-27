// Growth on screen (Task 68): what a change of the town looks like between two layouts placed at the SAME offset (the
// old town and the new one, every house that stays on the same pixel). Pure, no DOM: scene.js asks it what to draw at
// time t (seconds since the change), it never decides a layout.
//
// plan(L0, L1, size) -> { end, events, born, gone, ground(t), labels(t), sinkAt(a, t) }. The order, each phase 0 s
// when it has nothing to do (STEP = one frame at 8 fps):
//   1. sink  (3 frames)   what goes sinks into the ground: 2 px, then all but its top 3 px, then gone (a closed
//                          terminal's house once its villager is inside; the flowers on a new house's plot)
//   2. out   (1 per ring)  the roads that go retract cell by cell, from their far end
//   3. in    (1 per ring)  the new roads draw cell by cell from the network outward; the island's new ground, the
//                          fringes that change where a new road meets an old one, all at this phase's start
//   4. rise  (3 frames)   what is new pulls out of the ground, as a bench does: its top 3 px, then 2 px sunk, then in
//                          place (houses, their chimneys with them, a pen that moved, new trees); new soil and labels
//                          with it (labels once it stands)
// size(name) -> { w, h, foot } (the sprite sizes, measure.size). An object's key is its id, name and foot: a house that
// stays has the same one in both layouts (organic town spec §2).
//
// keepPlace(prev, next, L) -> may the town stay at its old offset: same scale and box, nothing panned, and L (the new
// town placed there) whole inside the box. Else the ladder re-fits it (after the animation, never during it).
// panAt(p, t) -> the scroll of a pan { from, to, t0 } at t: whole pixels, 6 steps over 250 ms (CSS steps(6)).
// scrollTo(core, W, H, w, h) -> the scroll that centers core in a W x H view of a w x h layout, its edges never inside
// (a side narrower than the view: centered, the scroll negative).
export const STEP = 1 / 8;
const RISE = 3;

export const keyOf = (o) => `${o.id ?? ''}|${o.name}|${o.x},${o.y}`;
const tileKey = (t) => `${t.name}|${t.x},${t.y},${t.w ?? ''},${t.h ?? ''},${t.sx ?? ''},${t.sy ?? ''}`;
const cellKey = (t) => `${t.x},${t.y},${t.w},${t.h}`;
const labelKey = (l) => `${l.group}|${l.name}|${l.x},${l.y},${l.w}`;
const isDirt = (t) => t.name.startsWith('path.dirt');
const isFringe = (t) => /^path\.(top|bottom|left|right)$/.test(t.name);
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

export function plan(L0, L1, size) {
  // ---- objects: the ones only in L0 sink, the ones only in L1 rise; a part (a chimney) moves with its building
  const k0 = new Set(L0.objects.map(keyOf)), k1 = new Set(L1.objects.map(keyOf));
  const gone = L0.objects.filter((o) => !k1.has(keyOf(o))), born = L1.objects.filter((o) => !k0.has(keyOf(o)));
  const anim = new Map();
  const entry = (o, list, kind) => {
    const b = o.kind === 'part' && list.find((q) => q.kind === 'building' && q.id === o.grp);
    const s = size((b || o).name), bottom = b ? b.y : o.y - (o.lift ?? 0) - s.foot + s.h;
    anim.set(o, { kind, h: s.h, bottom });
  };
  for (const o of gone) entry(o, L0.objects, 'gone');
  for (const o of born) entry(o, L1.objects, 'born');

  // ---- ground: road cells by ring, everything else at a phase boundary
  const g0 = new Set(L0.ground.map(tileKey)), g1 = new Set(L1.ground.map(tileKey));
  const dirt0 = L0.ground.filter(isDirt), dirt1 = L1.ground.filter(isDirt);
  const c0 = new Set(dirt0.map(cellKey)), c1 = new Set(dirt1.map(cellKey));
  const goneCells = dirt0.filter((c) => !c1.has(cellKey(c))), newCells = dirt1.filter((c) => !c0.has(cellKey(c)));
  const outRing = rings(goneCells, dirt0.filter((c) => c1.has(cellKey(c)))), inRing = rings(newCells, dirt1.filter((c) => c0.has(cellKey(c))));
  const nOut = goneCells.length ? Math.max(...outRing.values()) + 1 : 0, nIn = newCells.length ? Math.max(...inRing.values()) + 1 : 0;
  const s1 = gone.length ? RISE * STEP : 0, s2 = s1 + nOut * STEP, s3 = s2 + nIn * STEP, end = s3 + (born.length ? RISE * STEP : 0);

  // when each changed tile shows: new ones [from, Infinity), old ones [0, to)
  const owner = (t, cells) => cells.find((c) => onCell(t, c));
  const from = new Map(), to = new Map();
  for (const t of L1.ground) {
    if (g0.has(tileKey(t))) continue;
    const c = isDirt(t) ? t : isFringe(t) ? owner(t, newCells) : null;
    from.set(t, c ? s2 + inRing.get(c) * STEP : t.name.startsWith('decal.') ? s3 : s2);
  }
  const old = L0.ground.filter((t) => !g1.has(tileKey(t)));
  for (const t of old) {
    const c = isDirt(t) ? t : isFringe(t) ? owner(t, goneCells) : null;
    to.set(t, c ? s1 + (nOut - 1 - outRing.get(c)) * STEP : t.name.startsWith('decal.') ? s1 : s2);
  }
  const l0 = new Set(L0.labels.map(labelKey)), l1 = new Set(L1.labels.map(labelKey));

  const events = [...new Set([...from.values(), ...to.values(), ...[0, 1, 2, 3].flatMap((k) => (gone.length ? [k * STEP] : [])), ...[0, 1, 2, 3].flatMap((k) => (born.length ? [s3 + k * STEP] : [])), end])].filter((x) => x > 0).sort((a, b) => a - b);
  return {
    end, events, born, gone, anim, phases: { sink: [0, s1], out: [s1, s2], in: [s2, s3], rise: [s3, end] },
    // the ground at t, in paint order: L1's own tiles that show, then L0's that still do
    ground: (t) => [...L1.ground.filter((x) => !from.has(x) || t >= from.get(x)), ...old.filter((x) => t < to.get(x))],
    labels: (t) => [...L1.labels.filter((l) => l0.has(labelKey(l)) || t >= end), ...L0.labels.filter((l) => !l1.has(labelKey(l)) && t < s1)],
    // how many px a changing object is sunk at t: null = not drawn, 0 = in place
    sinkAt: (a, t0) => {
      const t = Math.max(0, t0);   // a frame drawn a hair before the change's own clock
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
  const I = L.island, x = I.x0, y = I.yb - 16 * I.rows;
  return x >= 0 && y >= 0 && x + L.need.w <= next.w && y + L.need.h <= next.h;
}

const PAN = 0.25, PAN_STEPS = 6;
export function panAt(p, t) {
  const k = Math.min(PAN_STEPS, Math.max(0, Math.floor(((t - p.t0) * PAN_STEPS) / PAN + 1e-6)));
  return { x: Math.round(p.from.x + ((p.to.x - p.from.x) * k) / PAN_STEPS), y: Math.round(p.from.y + ((p.to.y - p.from.y) * k) / PAN_STEPS), done: k >= PAN_STEPS, next: k < PAN_STEPS ? p.t0 + ((k + 1) * PAN) / PAN_STEPS : Infinity };
}
export function scrollTo(core, W, H, w, h) {
  const c = (v, n) => (n < 0 ? Math.round(n / 2) : Math.max(0, Math.min(n, Math.round(v))));   // narrower than the view: centered
  return { x: c(core.x - W / 2, w - W), y: c(core.y - H / 2, h - H) };
}

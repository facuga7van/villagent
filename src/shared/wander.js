// Villager wandering (spec §4.5). Pure: the rng is injected, positions stay floats. A zone is either one walk rect
// (zone.walk, kept 10 px in from its edges) or a region (zone.rects, a union of rects, Task 48): then a leg is only
// taken when opts.inside(from, to) says the whole segment stays inside it.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MARGIN = 10;
const clamp = (n, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, n)));
const inWalk = (p, w) => ({ x: clamp(p.x, w.x + MARGIN, w.x + w.w - MARGIN), y: clamp(p.y, w.y + MARGIN, w.y + w.h - MARGIN) });

// keep a villager inside the zone after a resize (drops any leg in progress)
export function clampTo(v, zone) {
  const p = inWalk(v, zone.walk);
  return { ...v, ...p, tx: p.x, ty: p.y, walking: false };
}

// the point of a region nearest to p (on it, 1 px in from a rect's edge)
export function nearest(rects, p) {
  let best = null, bd = Infinity;
  for (const r of rects) {
    const q = { x: clamp(p.x, r.x + 1, r.x + r.w - 1), y: clamp(p.y, r.y + 1, r.y + r.h - 1) }, d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) { bd = d; best = q; }
  }
  return best ?? { x: p.x, y: p.y };
}
// a random point of a region: a rect picked by its area, then a point 1 px in from its edges
function anywhere(rects, rng) {
  const total = rects.reduce((a, r) => a + r.w * r.h, 0);
  let k = rng() * total;
  const r = rects.find((q) => (k -= q.w * q.h) < 0) ?? rects.at(-1);
  return { x: r.x + 1 + rng() * Math.max(0, r.w - 2), y: r.y + 1 + rng() * Math.max(0, r.h - 2) };
}

// random spot in the walk rect (or region) + random initial wait 0-12 s, so villagers start out of step
export function init(v, zone, rng) {
  if (zone.rects) {
    const p = zone.rects.length ? anywhere(zone.rects, rng) : { x: zone.x ?? 0, y: 0 };
    return { ...v, ...p, tx: p.x, ty: p.y, walking: false, wait: rng() * 12, facing: 'right' };
  }
  const w = zone.walk;
  const p = inWalk({ x: w.x + rng() * w.w, y: w.y + rng() * w.h }, w);
  return { ...v, ...p, tx: p.x, ty: p.y, walking: false, wait: rng() * 12, facing: 'right' };
}

export function step(v, dt, zone, rng, opts = {}) {
  dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const { speed = 24, frozen = false, avoid = [], avoidRadius = 14, inside = null } = opts;
  if (frozen) return { ...v, tx: v.x, ty: v.y, walking: false };
  if (!v.walking) {
    if (v.wait > 0) return { ...v, wait: Math.max(0, v.wait - dt) };
    for (let i = 0; i < 8; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = speed * (1 + rng()); // 1-2 s of walking
      const raw = { x: v.x + Math.cos(ang) * dist, y: v.y + Math.sin(ang) * dist }, t = zone.rects ? raw : inWalk(raw, zone.walk);
      if (inside && !inside(v, t)) continue;   // a leg that leaves the region
      if (avoid.some((a) => Math.hypot(a.x - t.x, a.y - t.y) < (a.r ?? avoidRadius))) continue;   // a.r: that one's own radius
      return { ...v, tx: t.x, ty: t.y, walking: true, facing: t.x < v.x ? 'left' : t.x > v.x ? 'right' : v.facing };
    }
    return { ...v, tx: v.x, ty: v.y, walking: false, wait: 1 }; // gave up: stay put, retry in 1 s
  }
  const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy), m = speed * dt;
  if (d <= m) return { ...v, x: v.tx, y: v.ty, walking: false, wait: 5 + rng() * 7 };
  return { ...v, x: v.x + (dx / d) * m, y: v.y + (dy / d) * m };
}

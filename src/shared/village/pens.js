// Pens (spec §6 rules 4-5): the only fences there are. A pen is closed, has exactly one gate, and its animals stand and
// hop inside its inner rect. There is no function that makes a loose fence run: one can't be written. Pure.
import { hit, place, rngFor } from './geom.js';

const ANIMALS = ['chicken', 'cow', 'pig', 'sheep', 'duck'];
const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// pen({ id, x, y, cols, rows, gate: { side: 'top' | 'bottom', col } }, measure) -> { id, rect, inner, gate, front, objects }:
// every border cell (corners, runs, sides, the gate) with its footprint; inner = 18 px in from the rails, 20 from the top
// and 10 from the bottom; front = the cell outside the gate, where its path comes in
export function pen(p, measure) {
  const { id, x, y, cols, rows, gate: g } = p, objects = [];
  if (cols < 3) throw new Error(`a pen needs 3 columns, not ${cols}`);
  const cell = (name, cx, cy) => objects.push(place(name, x + 16 * cx + 8, y + 16 * cy + 14, measure, { grp: id }));
  for (let cx = 0; cx < cols; cx++) for (const [cy, l, r] of [[0, 'tl', 'tr'], [rows - 1, 'bl', 'br']]) {
    const gate = cx === g.col && (g.side === 'top') === (cy === 0);
    cell(gate ? 'fence.gate' : cx === 0 ? `fence.${l}` : cx === cols - 1 ? `fence.${r}` : 'fence.run', cx, cy);
  }
  for (let cy = 1; cy < rows - 1; cy++) for (const cx of [0, cols - 1]) cell('fence.side', cx, cy);
  const gy = g.side === 'top' ? y : y + 16 * (rows - 1), gate = { x: x + 16 * g.col, y: gy, w: 16, h: 16 };
  return { id, rect: { x, y, w: 16 * cols, h: 16 * rows }, inner: { x: x + 18, y: y + 20, w: 16 * cols - 36, h: 16 * rows - 30 },
    gate, front: { ...gate, y: gy + (g.side === 'top' ? -16 : 16) }, objects };
}

// what an animal needs to turn around (organic town spec §11 F7), and a pen's room: the ground between its rails'
// footprints (the runs' 6 px at the top and bottom, the sides' 6 px, 5 px in): 26x26 for a 3x3 pen, 26x10 for a 3x2
export const NEED = { cow: 300, pig: 300, sheep: 300, chicken: 120, duck: 120 };
export const interior = (rect) => ({ x: rect.x + 11, y: rect.y + 14, w: rect.w - 22, h: rect.h - 22 });
export const room = (rect) => { const r = interior(rect); return Math.max(0, r.w) * Math.max(0, r.h); };
// the animals a pen holds, in order: a big one that doesn't fit becomes a chicken; one that still doesn't is left out
export function fit(animals, space) {
  const out = [];
  let used = 0;
  for (const a of animals) {
    const k = used + NEED[a] <= space ? a : used + NEED.chicken <= space ? 'chicken' : null;
    if (k) { out.push(k); used += NEED[k]; }
  }
  return out;
}

// what an animal's art covers on screen: its frame minus the manifest's pad. Two never overlap (lint F11)
export function body(o, measure) {
  const s = measure.size(o.name), [t, r, b, l] = s.pad ?? [0, 0, 0, 0];
  return { x: o.x - (s.w >> 1) + l, y: o.y - s.foot + t, w: s.w - l - r, h: s.h - t - b };
}
// a foot is free when its footprint keeps off the rails and its body off the other animals' bodies
const free = (pn, o, others) => !pn.objects.some((f) => hit(f.footprint, o.footprint)) && !others.some((r) => hit(r, o.body));

// stock(pen, animals?, seed, measure) -> animal objects at seeded feet inside inner: the ones listed, else one per 600 px²
// of inner (1-4) of a seeded kind, never more than its room holds (fit). One that finds no free foot in 24 draws (its body
// clear of the others': a 3x3 pen has room for one big animal, or two ducks one above the other) is left out
export function stock(pn, animals, seed, measure) {
  const n = animals?.length ?? Math.max(1, Math.min(4, Math.round((pn.inner.w * pn.inner.h) / 600)));
  const out = [], space = room(pn.rect);
  let used = 0;
  for (let k = 0; k < n; k++) {
    const r = rngFor(seed, pn.id, 'stock', k), drawn = animals?.[k] ?? ANIMALS[Math.floor(r() * ANIMALS.length)];
    const [kind] = fit([drawn], space - used);
    if (!kind) break;
    for (let t = 0; t < 24; t++) {
      const o = place(`animal.${kind}`, pn.inner.x + Math.floor(r() * pn.inner.w), pn.inner.y + Math.floor(r() * pn.inner.h), measure, { pen: pn.id });
      if (free(pn, { ...o, body: body(o, measure) }, out.map((a) => body(a, measure)))) { out.push(o); used += NEED[kind]; break; }
    }
  }
  return out;
}

// the animal's next foot: 4-10 px away, inside inner, its footprint off the rails and its body (a.body) off `others`
// (the other animals' bodies); else it stays
export function hop(pn, a, rng, others = []) {
  for (let t = 0; t < 8; t++) {
    const ang = rng() * 2 * Math.PI, d = 4 + rng() * 6, x = Math.round(a.x + d * Math.cos(ang)), y = Math.round(a.y + d * Math.sin(ang));
    const dist = Math.hypot(x - a.x, y - a.y);
    if (dist < 4 || dist > 10 || !inside(pn.inner, x, y)) continue;
    const mv = (r) => r && { ...r, x: r.x + x - a.x, y: r.y + y - a.y }, b = { ...a, x, y, footprint: mv(a.footprint), body: mv(a.body ?? a.footprint) };
    if (free(pn, b, others)) return b;
  }
  return a;
}

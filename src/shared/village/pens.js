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

// a foot is free when its footprint keeps off the rails and off the other animals
const free = (pn, o, others) => !pn.objects.some((f) => hit(f.footprint, o.footprint)) && !others.some((r) => hit(r, o.footprint));

// stock(pen, animals?, seed, measure) -> animal objects at seeded feet inside inner: the ones listed, else one per 600 px²
// of inner (1-4) of a seeded kind. One that finds no free foot in 24 draws is left out
export function stock(pn, animals, seed, measure) {
  const n = animals?.length ?? Math.max(1, Math.min(4, Math.round((pn.inner.w * pn.inner.h) / 600)));
  const out = [];
  for (let k = 0; k < n; k++) {
    const r = rngFor(seed, pn.id, 'stock', k), kind = animals?.[k] ?? ANIMALS[Math.floor(r() * ANIMALS.length)];
    for (let t = 0; t < 24; t++) {
      const o = place(`animal.${kind}`, pn.inner.x + Math.floor(r() * pn.inner.w), pn.inner.y + Math.floor(r() * pn.inner.h), measure, { pen: pn.id });
      if (free(pn, o, out.map((a) => a.footprint))) { out.push(o); break; }
    }
  }
  return out;
}

// the animal's next foot: 4-10 px away, inside inner and free of rails and of `others` (footprints); else it stays
export function hop(pn, a, rng, others = []) {
  for (let t = 0; t < 8; t++) {
    const ang = rng() * 2 * Math.PI, d = 4 + rng() * 6, x = Math.round(a.x + d * Math.cos(ang)), y = Math.round(a.y + d * Math.sin(ang));
    const dist = Math.hypot(x - a.x, y - a.y);
    if (dist < 4 || dist > 10 || !inside(pn.inner, x, y)) continue;
    const fp = a.footprint && { ...a.footprint, x: a.footprint.x + x - a.x, y: a.footprint.y + y - a.y }, b = { ...a, x, y, footprint: fp };
    if (free(pn, b, others)) return b;
  }
  return a;
}

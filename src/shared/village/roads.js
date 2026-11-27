// The town's road graph (organic town spec §2-3): the plaza ring (its top side, id 'plaza', is the network's root), the
// east-west street, the vertical streets, the cross streets of the diagonal sites in use, and the plots' own stubs, spurs
// and gate links. A street runs from the plaza (a cross street: from the east-west street) to the last door, gate or cross
// street it serves, never past it: growth only extends its far end. Every road declares that end as invariants.js rule 3
// reads it. Pure.
//
// roads(town) -> [{ id, x, y, w, h, far, end: null (the root) | { kind: 'door' | 'gate' | 'path', ref? } }]
// town: town.js town(); a site with no plots has no street.

// the well's footprint is 18 px wide: the ring's side cells leave it the middle 18 px
const RING = [
  { id: 'plaza', x: -24, y: -24, w: 48, h: 16, far: 'top', end: null },
  { id: 'plaza.s', x: -24, y: 8, w: 48, h: 16, far: 'bottom', end: { kind: 'path' } },
  { id: 'plaza.w', x: -24, y: -8, w: 15, h: 16, far: 'left', end: { kind: 'path' } },
  { id: 'plaza.e', x: 9, y: -8, w: 15, h: 16, far: 'right', end: { kind: 'path' } },
];

export function roads(town) {
  const used = town.groups.filter((g) => g.plots.length), out = RING.map((r) => ({ ...r }));
  const own = (g) => [...g.plots.map((p) => p.path), ...(g.closing?.path ? [g.closing.path] : [])];
  // the east-west street, each side out to its farthest stub or link, and to the cross streets of its diagonals in use
  for (const [d, sx] of [['E', 1], ['W', -1]]) {
    const far = Math.max(24, ...used.filter((g) => g.dir === d).flatMap(own).map((r) => (sx > 0 ? r.x + r.w : -r.x)),
      ...used.filter((g) => g.cross && g.dir[1] === d).map((g) => g.cross + 16));
    if (far > 24) out.push({ id: `street.${d}`, x: sx > 0 ? 24 : -far, y: -8, w: far - 24, h: 16, far: sx > 0 ? 'right' : 'left', end: { kind: 'path' } });
  }
  // a vertical street out to its last spur, or to its pen's gate (it closes the street)
  for (const g of used.filter((q) => q.axis === 'v')) {
    const north = g.sy < 0, from = g.cross ? 8 : 24, pen = g.closing?.kind === 'pen' ? g.closing.pen : null;
    const to = Math.max(...g.plots.map((p) => (north ? -p.path.y : p.path.y + p.path.h)), ...(pen ? [north ? -(pen.y + 16 * pen.rows) : pen.y] : []));
    out.push({ id: `street.${g.dir}`, x: g.x - 8, y: north ? -to : from, w: 16, h: to - from, far: north ? 'top' : 'bottom', end: pen ? { kind: 'gate', ref: pen.id } : { kind: 'path' } });
  }
  return [...out, ...used.flatMap(own)];
}

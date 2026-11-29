// Sizes by name (Task 48): what the generator measures and what sprites.js draws come from the same function.
// sizer(manifest)(name) -> { w, h, foot, footprint, faces?, kind?, pad? } | undefined (faces: 'down' | 'any', which way a sign or
// a bench looks; kind: 'sign' | 'bench' | 'cart', what the realism lint treats it as). A manifest sprite or strip has its rect; a building
// recipe (bld.<recipe>.<roof>: hut, hut-door, mill = the hut's body, flat-NxR) its computed size; anything else is
// unknown (the caller picks a fallback). A world theme's own props (src/shared/themes/*-props.js) measure from their pixel rows. pad: [top, right, bottom, left] clear px around the art in its frame. footprint: the sprite's own, else its kind's default, relative to the foot.
import { propSize } from '../themes/dark-fantasy-props.js';

export function sizer(M) {
  const B = M.buildings, F = M.footprints;
  function recipe(name) {
    const [, id, roof, extra] = name.split('.');
    if (extra !== undefined || !(roof in B.y0)) return undefined;
    if (id === 'hut' || id === 'hut-door' || id === 'mill') return { w: B.hut.w, h: B.hut.h };
    const m = /^flat-(\d)x(\d)$/.exec(id ?? ''), f = B.flat;
    if (!m || +m[1] < 1 || +m[1] > 4 || +m[2] < 2 || +m[2] > 3) return undefined;
    return { w: f.cols.left[1] + +m[1] * f.cols.mid[1] + f.cols.right[1], h: f.ridge.h + 16 * +m[2] + 16 };
  }
  function footprint(name, s) {
    if (name in F.sprites) return F.sprites[name];
    const k = F.kinds[name.split('.')[0]];
    if (!k) return null;
    if (k.inset === undefined) return k;
    const h = k.h ?? Math.min(s.h, k.maxH);
    return { dx: -(s.w >> 1) + k.inset, dy: s.h - s.foot - h, w: s.w - 2 * k.inset, h };
  }
  return (name) => {
    const s = M.sprites[name] ?? M.strips[name] ?? propSize(name);
    const base = s ? { w: s.w, h: s.h, foot: s.foot ?? s.h, ...(s.faces && { faces: s.faces }), ...(s.kind && { kind: s.kind }), ...(s.pad && { pad: s.pad }) } : name.startsWith('bld.') ? recipe(name) : undefined;
    if (!base) return undefined;
    base.foot ??= base.h;
    return { ...base, footprint: footprint(name, base) };
  };
}

// the hearth is away from the entrance (spec §8 rule 9): the plain ('p') wall column farthest from the door; none -> no
// chimney. A back view passes the hidden door's column. A tie keeps the leftmost
export function chimneyCol(wall, doorCol) {
  const plain = [...wall].map((c, i) => (c === 'p' ? i : -1)).filter((i) => i >= 0 && i !== doorCol);
  return plain.length ? plain.reduce((a, b) => (Math.abs(b - doorCol) > Math.abs(a - doorCol) ? b : a)) : null;
}
// what is wrong with a chimney at x on building b (spec §8 rule 9) -> null, or { col, door, best, faults }: 'nowall' (a
// house with no wall columns), 'off' (past its wall), 'door' (over a door), 'window', 'nearer' (a plain column farther from
// the door exists). Rule 9 (invariants.js) is any fault; lint H2 is 'window', H1 the rest
export function chimneyFault(b, x, measure) {
  if (!b?.wall || !b.door) return { faults: ['nowall'] };
  const { w } = measure.size(b.name), n = b.wall.length, col = wallCol(b.x, w, n, x), door = wallCol(b.x, w, n, b.door.x), best = chimneyCol(b.wall, door);
  const faults = col < 0 || col >= n ? ['off'] : [
    ...(col === door || b.wall[col] === 'd' ? ['door'] : []), ...(b.wall[col] === 'w' ? ['window'] : []),
    ...(best !== null && Math.abs(col - door) < Math.abs(best - door) ? ['nearer'] : []),
  ];
  return faults.length ? { col, door, best, faults } : null;
}
// a flat house's wall column under x (its center x0, w px wide, n columns between two equal beams); -1 / n = off the wall
export const wallCol = (x0, w, n, x) => Math.floor((x - (x0 - (w >> 1)) - (w - 16 * n) / 2) / 16);
export const colX = (x0, w, n, i) => x0 - (w >> 1) + (w - 16 * n) / 2 + 16 * i + 8;

// What sprites.js draws for a recipe (Task 49): blueprint(M, name, { wall, cross, doorX }) -> { w, h, tiles: [{ sx, sy,
// w, h, dx, dy }] (tileset rect -> place in the building), doors: [rect] (where the kit's red door is), windows: [rect] (their glass) } | null.
// flat-NxR (houses.py in the mockups): the ridge (8 px), one flat row (plain, or the cross in the `cross` columns), R-1
// rows of tiles, the wall (one char per column: p plain, w window, d door). A door rect is the wall tile's bottom 11 rows: the red kit's eaves above it are reds too. With no `wall`: windows, and the door in the
// column of doorX (door.x relative to the building's center).
export function blueprint(M, name, { wall, cross = [], doorX = 0 } = {}) {
  const B = M.buildings, [, id, roof, extra] = name.split('.'), y0 = B.y0[roof];
  if (extra !== undefined || y0 === undefined) return null;
  if (id === 'hut' || id === 'hut-door' || id === 'mill') {
    const tiles = [{ sx: B.hut.x, sy: y0 + B.hut.dy, w: B.hut.w, h: B.hut.h, dx: 0, dy: 0 }], doors = [];
    if (id !== 'hut') {
      const p = B['hut-door'].paste;
      tiles.push({ sx: p.x, sy: y0 + p.dy, w: p.w, h: p.h, dx: p.at[0], dy: p.at[1] });
      doors.push({ x: p.at[0], y: p.at[1], w: p.w, h: p.h });
    }
    return { w: B.hut.w, h: B.hut.h, tiles, doors, windows: [] };
  }
  const m = /^flat-([1-4])x([23])$/.exec(id ?? '');
  if (!m) return null;
  const f = B.flat, n = +m[1], R = +m[2], [lx, lw] = f.cols.left, [mx, mw] = f.cols.mid, [rx, rw] = f.cols.right;
  const w = lw + n * mw + rw, h = f.ridge.h + 16 * R + 16, tiles = [], doors = [];
  if (!wall) { const k = Math.max(0, Math.min(n - 1, Math.floor((doorX + (w >> 1) - lw) / mw))); wall = Array.from({ length: n }, (_, i) => (i === k ? 'd' : 'w')).join(''); }
  // one row: its two beams from row `dy` of the kit, its middles from mid(i) -> [sx, sy]
  const row = (y, dy, rh, mid) => {
    tiles.push({ sx: lx, sy: y0 + dy, w: lw, h: rh, dx: 0, dy: y });
    for (let i = 0; i < n; i++) { const [sx, sy] = mid(i); tiles.push({ sx, sy, w: mw, h: rh, dx: lw + mw * i, dy: y }); }
    tiles.push({ sx: rx, sy: y0 + dy, w: rw, h: rh, dx: lw + mw * n, dy: y });
  };
  row(0, f.ridge.dy, f.ridge.h, () => [mx, y0 + f.ridge.dy]);
  row(f.ridge.h, f.roof.flat, 16, (i) => (cross.includes(i) ? [f.cross[0], y0 + f.cross[1]] : [f.plain[0], y0 + f.plain[1]]));
  for (let r = 1; r < R; r++) row(f.ridge.h + 16 * r, f.roof.tiles, 16, () => [mx, y0 + f.roof.tiles]);
  row(h - 16, f.wall.p, 16, (i) => [mx, y0 + (f.wall[wall[i]] ?? f.wall.p)]);
  [...wall].forEach((c, i) => { if (c === 'd') doors.push({ x: lw + mw * i, y: h - 11, w: mw, h: 11 }); });
  // the glass of each window (the wall tile's 8x4 at 4, 6): what a lamp lights at night (Task 52)
  const windows = [...wall].flatMap((c, i) => (c === 'w' ? [{ x: lw + mw * i + 4, y: h - 10, w: 8, h: 4 }] : []));
  return { w, h, tiles, doors, windows };
}

// the palette swaps of a building: its group color's roof swap (manifest roofs) and its door color's ramp over the kit's
// red door ('kit' or an unknown color: none). The door map applies only inside blueprint().doors
export function paints(M, color, doorColor) {
  const ramp = M.doors.ramps[doorColor];
  return { roof: M.roofs[color]?.swap ?? {}, door: ramp ? Object.fromEntries(M.doors.kit.map((k, i) => [k, ramp[i]])) : {} };
}

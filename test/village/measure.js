// The `measure` the village tests use, computed from assets/manifest.json at import: no generated table to drift.
// size(name) -> { w, h, foot, footprint } (footprint relative to the foot, or null); text(s) -> px;
// roof(color) -> the roof kit of a group color (manifest roofs), what a stamp's `{roof}` resolves to.
import fs from 'node:fs';

const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));
const B = M.buildings, F = M.footprints;

// bld.<recipe>.<roof>: hut, hut-door, mill (the hut's body: its blades are their own object) and flat-NxR
function recipe(name) {
  const [, id, roof, extra] = name.split('.');
  if (extra !== undefined || !(roof in B.y0)) return undefined;
  if (id === 'hut' || id === 'hut-door' || id === 'mill') return { w: B.hut.w, h: B.hut.h };
  const m = /^flat-(\d)x(\d)$/.exec(id ?? ''), f = B.flat;
  if (!m || +m[1] < 1 || +m[1] > 4 || +m[2] < 2 || +m[2] > 3) return undefined;
  return { w: f.cols.left[1] + +m[1] * f.cols.mid[1] + f.cols.right[1], h: f.ridge.h + 16 * +m[2] + 16 };
}

// a sprite's own footprint, else its kind's default (the kind is the name's prefix)
function footprint(name, s) {
  if (name in F.sprites) return F.sprites[name];
  const k = F.kinds[name.split('.')[0]];
  if (!k) return null;
  if (k.inset === undefined) return k;
  const h = k.h ?? Math.min(s.h, k.maxH);
  return { dx: -(s.w >> 1) + k.inset, dy: s.h - s.foot - h, w: s.w - 2 * k.inset, h };
}

export const measure = {
  size(name) {
    const s = M.sprites[name] ?? M.strips[name];
    const base = s ? { w: s.w, h: s.h, foot: s.foot ?? s.h } : name.startsWith('bld.') ? recipe(name) : undefined;
    if (!base) return undefined;
    base.foot ??= base.h;
    return { ...base, footprint: footprint(name, base) };
  },
  text: (s) => 6 * s.length + 17,
  roof: (color) => M.roofs[color]?.roof,
};

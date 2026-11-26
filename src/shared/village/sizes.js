// Sizes by name (Task 48): what the generator measures and what sprites.js draws come from the same function.
// sizer(manifest)(name) -> { w, h, foot, footprint } | undefined. A manifest sprite or strip has its rect; a building
// recipe (bld.<recipe>.<roof>: hut, hut-door, mill = the hut's body, flat-NxR) its computed size; anything else is
// unknown (the caller picks a fallback). footprint: the sprite's own, else its kind's default, relative to the foot.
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
    const s = M.sprites[name] ?? M.strips[name];
    const base = s ? { w: s.w, h: s.h, foot: s.foot ?? s.h } : name.startsWith('bld.') ? recipe(name) : undefined;
    if (!base) return undefined;
    base.foot ??= base.h;
    return { ...base, footprint: footprint(name, base) };
  };
}

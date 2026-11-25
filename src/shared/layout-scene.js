// Scene geometry in logical px (spec §4.5). Pure.

// integer device-pixel scale (the backing store is in device px): as big as the width allows (360 logical px across),
// capped so minH logical px fit in the height. 0 = not even 1x fits (the scene hides, only the strip shows)
export function scale(cssWidth, dpr = 1, cssHeight = Infinity, minH = 1) {
  const fitH = Math.floor((cssHeight * dpr) / minH);
  return fitH < 1 ? 0 : Math.max(1, Math.min(Math.floor((cssWidth * dpr) / 360), fitH));
}

// counts: { [groupId]: n }. Widths ~ max(2, count), floor minZone; the leftover goes to the last flexible zone.
export function zones(groups, counts = {}, widthLogical, heightLogical, opts = {}) {
  widthLogical = Math.floor(widthLogical);
  const { minZone = 64, street = 0, building = { w: 48, h: 40 } } = opts;
  const weights = groups.map((g) => Math.max(2, counts[g.id] ?? 0));
  const widths = new Array(groups.length).fill(minZone);
  const fixed = new Set();
  for (;;) { // water-filling: pin zones whose share falls under the minimum
    const free = weights.map((_, i) => i).filter((i) => !fixed.has(i));
    const rest = widthLogical - fixed.size * minZone;
    const sum = free.reduce((s, i) => s + weights[i], 0);
    const low = rest > 0 ? free.find((i) => (rest * weights[i]) / sum < minZone) : undefined;
    if (low !== undefined) { fixed.add(low); continue; }
    if (rest > 0) {
      let used = 0;
      free.forEach((i, k) => {
        widths[i] = k === free.length - 1 ? rest - used : Math.floor((rest * weights[i]) / sum);
        used += widths[i];
      });
    }
    break;
  }
  let x = 0;
  const out = groups.map((g, i) => {
    const w = widths[i];
    const b = { x: x + Math.floor((w - building.w) / 2), y: 0, w: building.w, h: building.h };
    const wy = b.h + street;
    const z = { id: g.id, x, y: 0, w, h: heightLogical, building: b, walk: { x, y: wy, w, h: Math.max(0, heightLogical - wy) } };
    x += w;
    return z;
  });
  return { zones: out, scrollWidth: Math.max(widthLogical, x) };
}

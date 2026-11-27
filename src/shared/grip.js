// The panel's grips (overlay spec §7, Task 26b), pure: what a drag at client point (x, y) would make the panel. g = main's
// geometry (panel = the chosen rect, panelMax = the biggest, both relative to the window; side, over). grip:
//   'far'          the edge away from the island (the inner edge when over): the height; over a landscape island (a right
//                  column) or beside it on the left (Task 27a's corner boxes) it's the left edge, beside it on the right
//                  the right edge: the width
//   'left' 'right' the side edges of a panel beside a landscape island: the width, symmetric (the panel stays centered)
// -> { axis: 'h' | 'w', size, frac, line }: size in px (PANEL_MIN..max), frac = size / max for setPlace (3 decimals),
// line = where the guide goes (the y of the moving edge for 'h', the x for 'w')
const PANEL_MIN = 160; // = placement.js

export function gripSize(g, grip, x, y) {
  const p = g.panel, max = g.panelMax, top = p.y, bottom = p.y + p.height, right = p.x + p.width;
  const fit = (n, hi) => Math.round(Math.max(Math.min(PANEL_MIN, hi), Math.min(hi, n)));
  const out = (axis, size, line) => ({ axis, size, frac: Math.round((size / (axis === 'h' ? max.height : max.width)) * 1000) / 1000, line });
  if (grip === 'left' || grip === 'right') {
    const cx = p.x + p.width / 2, size = fit(2 * Math.abs(x - cx), max.width);
    return out('w', size, Math.round(grip === 'left' ? cx - size / 2 : cx + size / 2));
  }
  if (g.side === 'left' || (g.over && g.side === 'right')) { const size = fit(right - x, max.width); return out('w', size, right - size); }
  if (g.side === 'right') { const size = fit(x - p.x, max.width); return out('w', size, p.x + size); }
  // the fixed edge: the island's side beside it; over it, the anchored edge (up = anchored at the top)
  const fixedTop = g.over ? g.side === 'up' : g.side === 'down';
  const size = fit(fixedTop ? y - top : bottom - y, max.height);
  return out('h', size, fixedTop ? top + size : bottom - size);
}

// a double click on a grip: to the maximum, or back to the last size chosen below it (null = nothing to go back to)
export function toggleFrac(cur, last) {
  if (cur < 0.999) return { to: 1, last: cur };
  return last && last < 0.999 ? { to: last, last } : { to: null, last };
}

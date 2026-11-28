// The panel's grips (overlay spec §7, Task 26b), pure: what a drag at client point (x, y) would make the panel. g = main's
// geometry (panel = the chosen rect, panelMax = the biggest, both relative to the window; side, over). grip:
//   'far'          the edge away from the island (the inner edge when over): the height; over a landscape island (a right
//                  column) or beside it on the left (Task 27a's corner boxes) it's the left edge, beside it on the right
//                  the right edge: the width
//   'left' 'right' the side edges of a panel beside a landscape island: the width, symmetric (the panel stays centered)
// -> { axis: 'h' | 'w', size, frac, line }: size in px (PANEL_MIN..max), frac = size / max for setPlace (3 decimals),
// line = where the guide goes (the y of the moving edge for 'h', the x for 'w'). The height always reaches max (stream v:
// the terminal wins, even over the town); within SNAP px of g.panelFit (the auto height that keeps the town whole, below
// the max) it snaps there: fit true, frac 1 (placement.panelRect's auto). The caller writes fit false with any other height
const PANEL_MIN = 160; // = placement.js
const SNAP = 12; // = the size frame's guides (placement.snapGuide)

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
  const at = (size) => (fixedTop ? top + size : bottom - size);
  const size = fit(fixedTop ? y - top : bottom - y, max.height), auto = g.panelFit?.height;
  if (auto && size < max.height && Math.abs(size - auto) <= SNAP) return { axis: 'h', size: auto, frac: 1, line: at(auto), fit: true };
  return out('h', size, at(size));
}

// the panel's rect for a gripSize() result s (the live grip, spec §5.4: the edge follows the pointer): the moving edge at
// s.line, the fixed one where it was; a side grip keeps the panel centered
export function gripRect(g, grip, s) {
  const p = g.panel;
  if (s.axis === 'h') return { x: p.x, width: p.width, y: (g.over ? g.side === 'up' : g.side === 'down') ? p.y : s.line, height: s.size };
  const x = grip === 'right' ? s.line - s.size : grip === 'left' || g.side === 'left' || g.over ? s.line : p.x;
  return { x, width: s.size, y: p.y, height: p.height };
}

// a double click on a grip: to the maximum, or back to the last size chosen below it (null = nothing to go back to).
// auto = the panel is at its auto height (geometry.panelAuto): back to it is 'fit' (the town whole again), not a fraction
export function toggleFrac(cur, last, auto = false) {
  if (cur < 0.999) return { to: 1, last: auto ? 'fit' : cur };
  return last === 'fit' || (last && last < 0.999) ? { to: last, last } : { to: null, last };
}

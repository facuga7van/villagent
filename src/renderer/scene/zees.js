// A sleeper's z's (spec §4.3): 3 of them rising in a short staircase over its head, each fading through 3 shades
// (3 frames a shade) until it's gone. At the sprite's 8 fps, 12 frames a cycle (1.5 s), out of step between sleepers
// (f already carries the sleeper's own offset). Reduced motion: one still z. Pure.
// They stay over the sleeper's own head, inside its body's width: drifting away from it they read as nobody's (a back
// view's sleeper below the street sent them over the road, one by a hall over its roof).
//   zees(X, Y, flip, f, still) -> [{ k, x, y, shade }]: z k (size 5 - k) at its top-left; X, Y = the feet
export const SHADES = ['#ffffff', '#c0cbdc', '#8b9bb4'];
const STEP = [[0, 0], [3, -5], [6, -9]];   // where each z starts, from the first one: up and a little away from the house

export function zees(X, Y, flip, f, still) {
  const dir = flip ? 1 : -1, hx = X + (dir > 0 ? -1 : -4), hy = Y - 27;   // over the head, on the side it faces away from
  if (still) return [{ k: 0, x: hx, y: hy, shade: SHADES[0] }];
  const out = [];
  for (let k = 0; k < 3; k++) {
    const age = (f - k * 4 + 12) % 12;
    if (age > 8) continue;
    const [dx, dy] = STEP[k], size = 5 - k;
    out.push({ k, x: hx + dir * dx - (dir < 0 ? size - 5 : 0), y: hy + dy - Math.floor((age * 2) / 3), shade: SHADES[Math.floor(age / 3)] });
  }
  return out;
}

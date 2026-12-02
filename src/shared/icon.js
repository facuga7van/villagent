// The app icon and the tray's faces: the icon is build/icon/*.svg, rasterized by Chromium (tools/icon.mjs); its pixels
// at 16, 20, 24 and 32 px live in icon-art.js (generated) and are the base of the four tray faces. trayGrid() stamps the
// overlays on it (pending dot, mute mark, update arrow), each ringed in ink so it separates from the orange body. Pure
// (no DOM), so node:test checks every pixel.
import { ART, BARE } from './icon-art.js';

const INK = '#181425', ATTN = '#feae34', BLUE = '#0099db'; // the pack's ink, --attn (the pending dot), the update arrow

// a size's pixels: rows of hex colors, null = transparent ('#rrggbb' opaque, '#rrggbbaa' on the antialiased edge).
// bare: without the `_` cursor (a badge takes its corner; a sliver of it beside the count read as a minus)
export const rows = (n, bare = false) => (bare ? BARE : ART)[n].map((r) => r.match(/.{8}/g).map((p) => (p.endsWith('00') ? null : `#${p.endsWith('ff') ? p.slice(0, 6) : p}`)));

// muted: the icon greyed out, its luma kept with a cool tint, alpha kept
const hex2 = (v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
function grey(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), l = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  return `#${hex2(l - 8)}${hex2(l - 2)}${hex2(l + 12)}${hex.slice(7)}`;
}

// the update arrow (fill only; the painter rings it in ink)
const ARROW = {
  5: ['..#..', '.###.', '#####', '..#..', '..#..'],
  7: ['...#...', '..###..', '.#####.', '#######', '..###..', '..###..', '..###..'],
  9: ['....#....', '...###...', '..#####..', '.#######.', '#########', '...###...', '...###...', '...###...', '...###...'],
};

// the muted mark: a speaker (s, white) and an x (x, red) (fill only; the painter rings it in ink like the arrow)
const MUTE = {
  5: ['..s....', 'sss.x.x', 'sss..x.', 'sss.x.x', '..s....'],
  7: ['...s......', '..ss.x...x', 'ssss..x.x.', 'ssss...x..', 'ssss..x.x.', '..ss.x...x', '...s......'],
  9: ['....s........', '...ss.x.....x', 'sssss..x...x.', 'sssss...x.x..', 'sssss....x...', 'sssss...x.x..', 'sssss..x...x.', '...ss.x.....x', '....s........'],
};
const MUTE_PAL = { s: '#ffffff', x: '#e43b44' };

// per tray size: the pending dot's diameter (its ink ring included), the arrow and the muted mark with their whole scales
export const TRAY = {
  16: { dot: 7, arrow: 5, ak: 1, mute: 5, mk: 1 },
  20: { dot: 8, arrow: 7, ak: 1, mute: 7, mk: 1 },
  24: { dot: 9, arrow: 7, ak: 1, mute: 7, mk: 1 },
  32: { dot: 12, arrow: 9, ak: 1, mute: 9, mk: 1 },
};
export const TRAY_SIZES = [16, 20, 24, 32];

// a disc of diameter d: is pixel x, y (0..d-1) in it
export const inDot = (d, x, y) => x >= 0 && y >= 0 && x < d && y < d && (x - (d - 1) / 2) ** 2 + (y - (d - 1) / 2) ** 2 <= (d / 2) ** 2;

// the tray face `face` (normal, count, muted, update) at `size` px (n pending: the same dot for any n): rows of hex colors, null = transparent
export function trayGrid(face, size, n = 0) {
  const { arrow, ak, mute, mk } = TRAY[size];
  const g = rows(size, face !== 'normal').map((r) => r.map((c) => (c && face === 'muted' ? grey(c) : c)));
  const set = (x, y, c) => { if (y >= 0 && y < size && x >= 0 && x < size) g[y][x] = c; };
  if (face === 'count') {
    // someone waiting: a plain attn dot in the bottom-right corner, ringed in ink, no count (the number was a nag)
    const d = TRAY[size].dot, x0 = size - d, y0 = size - d;
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      if (!inDot(d, x, y)) continue;
      const inner = inDot(d, x - 1, y) && inDot(d, x + 1, y) && inDot(d, x, y - 1) && inDot(d, x, y + 1);
      set(x0 + x, y0 + y, inner ? ATTN : INK);
    }
  } else if (face === 'muted') {
    // the speaker with an x in the badge's corner, ringed in ink (4-neighbours): muted, not "the app is off"
    const m = MUTE[mute], mw = m[0].length * mk, mh = m.length * mk, x0 = size - mw - 1, y0 = size - mh - 1;
    const at = (x, y) => (x >= 0 && y >= 0 && x < mw && y < mh ? m[Math.floor(y / mk)][Math.floor(x / mk)] : '.');
    for (let y = -1; y <= mh; y++) for (let x = -1; x <= mw; x++) {
      if (at(x, y) !== '.') set(x0 + x, y0 + y, MUTE_PAL[at(x, y)]);
      else if ([at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((c) => c !== '.')) set(x0 + x, y0 + y, INK);
    }
  } else if (face === 'update') {
    // the arrow in the badge's corner (bottom-right: the chimney stays whole), ringed in ink (4-neighbours: the stairs
    // stay one pixel)
    const m = ARROW[arrow], s = m.length * ak, x0 = size - s - 1, y0 = size - s - 1;
    const on = (x, y) => m[Math.floor(y / ak)]?.[Math.floor(x / ak)] === '#' && x >= 0 && y >= 0 && x < s && y < s;
    for (let y = -1; y <= s; y++) for (let x = -1; x <= s; x++) {
      if (on(x, y)) set(x0 + x, y0 + y, BLUE);
      else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) set(x0 + x, y0 + y, INK);
    }
  }
  return g;
}

// The app icon and the tray's faces: the icon is build/icon/*.svg, rasterized by Chromium (tools/icon.mjs); its pixels
// at 16, 20, 24 and 32 px live in icon-art.js (generated) and are the base of the four tray faces. trayGrid() stamps the
// overlays on it (count pill, mute mark, update arrow), each ringed in ink so it separates from the orange body. Pure
// (no DOM), so node:test checks every pixel.
import { ART, BARE } from './icon-art.js';

const INK = '#181425', ATTN = '#feae34', BLUE = '#0099db'; // the pack's ink, --attn (the count pill), the update arrow

// a size's pixels: rows of hex colors, null = transparent ('#rrggbb' opaque, '#rrggbbaa' on the antialiased edge).
// bare: without the `_` cursor (a badge takes its corner; a sliver of it beside the count read as a minus)
export const rows = (n, bare = false) => (bare ? BARE : ART)[n].map((r) => r.match(/.{8}/g).map((p) => (p.endsWith('00') ? null : `#${p.endsWith('ff') ? p.slice(0, 6) : p}`)));

// muted: the icon greyed out, its luma kept with a cool tint, alpha kept
const hex2 = (v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
function grey(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), l = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  return `#${hex2(l - 8)}${hex2(l - 2)}${hex2(l + 12)}${hex.slice(7)}`;
}

// pixel digits: 3x5 (Task 28b's set, drawn whole at 16, 20 and 2x at 32) and 5x7 with 1 px strokes (24, where 3x5 would
// be two thirds of the 16 px one's physical size and 2x would not fit "9+")
export const DIGITS = {
  3: {
    0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'],
    2: ['###', '..#', '###', '#..', '###'], 3: ['###', '..#', '.##', '..#', '###'],
    4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
    6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '..#', '.#.', '.#.'],
    8: ['###', '#.#', '###', '#.#', '###'], 9: ['###', '#.#', '###', '..#', '###'],
    '+': ['...', '.#.', '###', '.#.', '...'],
  },
  5: {
    0: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], 1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'], 3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
    4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'], 5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
    6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'], 7: ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
    8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'], 9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
    '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  },
};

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

// per tray size: the digit set and its whole scale, the arrow and its whole scale, the muted mark and its whole scale.
// tight: a two-character badge ("9+") as ink with attn digits and no padding (at 16 the attn pill covered half the icon)
export const TRAY = {
  16: { digits: 3, k: 1, arrow: 5, ak: 1, mute: 5, mk: 1, tight: true },
  20: { digits: 3, k: 1, arrow: 7, ak: 1, mute: 7, mk: 1 },
  24: { digits: 5, k: 1, arrow: 7, ak: 1, mute: 7, mk: 1 },
  32: { digits: 3, k: 2, arrow: 9, ak: 1, mute: 9, mk: 1 },
};

// a badge's box at `size` for `chars` characters: { w, h, pad (ring + attn around the digits), fill, ink }
export function badgeBox(size, chars) {
  const { digits, k, tight } = TRAY[size], t = tight && chars > 1, pad = t ? 1 : 2;
  const gw = digits * k, gh = DIGITS[digits][0].length * k;
  return { w: 2 * pad + chars * gw + (chars - 1) * k, h: 2 * pad + gh, pad, gw, gh, fill: t ? INK : ATTN, ink: t ? ATTN : INK };
}
export const TRAY_SIZES = [16, 20, 24, 32];

// what the badge says: 1-9, then 9+
export const badgeText = (n) => (n > 9 ? '9+' : String(n));

// the tray face `face` (normal, count, muted, update) at `size` px, n pending: rows of hex colors, null = transparent
export function trayGrid(face, size, n = 0) {
  const { digits, k, arrow, ak, mute, mk } = TRAY[size];
  const g = rows(size, face !== 'normal').map((r) => r.map((c) => (c && face === 'muted' ? grey(c) : c)));
  const set = (x, y, c) => { if (y >= 0 && y < size && x >= 0 && x < size) g[y][x] = c; };
  if (face === 'count') {
    // a pill in the bottom-right corner: ink ring, 1 px of attn around the ink digits. A corner is cut only where the
    // icon has nothing (over the body a cut corner would show a stray pixel of it)
    const glyphs = [...badgeText(n)].map((ch) => DIGITS[digits][ch]);
    const { w, h, pad, gw, fill, ink } = badgeBox(size, glyphs.length), x0 = size - w, y0 = size - h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1, corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
      if (!corner || g[y0 + y][x0 + x]) set(x0 + x, y0 + y, edge ? INK : fill);
    }
    glyphs.forEach((rs, i) => rs.forEach((r, y) => [...r].forEach((c, x) => {
      if (c === '#') for (let j = 0; j < k; j++) for (let q = 0; q < k; q++) set(x0 + pad + i * (gw + k) + x * k + q, y0 + pad + y * k + j, ink);
    })));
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

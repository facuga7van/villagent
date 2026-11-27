// The app icon and the tray's faces (plan Task 36): a cottage on a floating island, drawn by hand on four grids (16, 20,
// 24 and 32 px) in the pack's palette (ENDESGA 32, visual-direction §4.1). tools/icon.mjs builds build/icon.ico from the
// grids; trayGrid() paints the four tray faces from the same grids, pure (no DOM), so node:test checks every pixel.
// Every outer pixel is the ink 'o': the shape reads on the light taskbar by its outline, on the dark one by its fills.

export const PAL = {
  '.': null,
  o: '#181425', // outline (the pack's ink)
  Y: '#feae34', R: '#f77622', D: '#be4a2f', // roof: light, mid, shadow (Y is also --attn: the count badge's fill)
  w: '#ead4aa', W: '#e4a672', // walls, wall shade
  d: '#733e39', b: '#3e2731', // door, door shadow
  l: '#fee761', // lit window
  s: '#8b9bb4', S: '#5a6988', // chimney stone
  g: '#63c74d', G: '#3e8948', // grass, grass edge
  e: '#b86f50', E: '#733e39', // island dirt, dirt shadow
  u: '#0099db', // the update arrow
};

export const ART = {
  16: `
..........oo....
......oo..oso...
.....oYYo.oSo...
....oYYRRooSo...
...oYYRRRRRDo...
..oYYRRRRRRRDo..
.oooooooooooooo.
..oooowwwwwwWo..
..oddowwwllwWo..
..oddowwwllwWo..
..obdowwwwwwWo..
.oggggggggggggo.
oGgggggggggggGGo
.oGGeeeeeeeeGGo.
..ooEeeeeeeEoo..
....ooEEEEoo....`,
  20: `
....................
.............ooo....
........oo...oso....
.......oYYo..oso....
......oYYRRo.oSo....
.....oYYRRRRooSo....
....oYYDDDDDDDDo....
...oYYRRRRRRRRRDo...
.oooooooooooooooooo.
..oWWWWWWWWWWWWWWo..
..owoooowwwwooooWo..
..owoddowwwwolloWo..
..owoddowwwwolloWo..
..owobdowwwwooooWo..
..owobdowwwwwwwwWo..
.oggggggggggggggggo.
oGggggggggggggggggGo
.oGGeeeeeeeeeeeeGGo.
..ooEEEeeeeeeEEEoo..
....oooooooooooo....`,
  24: `
........................
...............ooo......
.........oo....oso......
........oYYo...oso......
.......oYYYRo..oSo......
......oYYRRRRo.oSo......
.....oYYRRRRRRooSo......
....oYYDDDDDDDDDDo......
...oYYRRRRRRRRRRRDo.....
..oYYRRRRRRRRRRRRRDo....
.ooooooooooooooooooooo..
...oWWWWWWWWWWWWWWWo....
...owoooowwwwwooooWo....
...owoddowwwwwolloWo....
...owoddowwwwwolloWo....
...owobdowwwwwooooWo....
...owobdowwwwwwwwwWo....
..ogggggggggggggggggo...
.oGgggggggggggggggggGo..
.oGGgggggggggggggggGGo..
..ooGGeeeeeeeeeeeGGoo...
....ooEeeeeeeeeeeEoo....
......ooEEeeeeEEoo......
........ooooooooo.......`,
  32: `
................................
................................
....................oooo........
.............oo.....osso........
............oYYo....osSo........
...........oYYYRo...osSo........
..........oYYYRRRo..osSo........
.........oYYYRRRRRo.osSo........
........oYYYRRRRRRRoosSo........
.......oYYYDDDDDDDDDDoSo........
......oYYYRRRRRRRRRRRRRo........
.....oYYYRRRRRRRRRRRRRRRo.......
....oYYYDDDDDDDDDDDDDDDDDo......
...oYYYRRRRRRRRRRRRRRRRRRDo.....
..oooooooooooooooooooooooooo....
....oWWWWWWWWWWWWWWWWWWWWo......
....owwwwwwwwwwwwwwwwwwwWo......
....owooooowwwwwoooooowwWo......
....owodddowwwwwollllowwWo......
....owodddowwwwwollllowwWo......
....owodddowwwwwoooooowwWo......
....owobddowwwwwwwwwwwwwWo......
...oowobddowwwwwwwwwwwwwWoo.....
..oggggggggggggggggggggggggoo...
.oGgggggggggggggggggggggggggGo..
.oGGggggggggggggggggggggggGGGo..
..ooGGGeeeeeeeeeeeeeeeeeGGGoo...
....ooEEeeeeeeeeeeeeeeeEEoo.....
......ooEEEeeeeeeeeeeEEEoo......
........ooEEEEeeeeEEEEoo........
..........oooEEEEEEooo..........
.............oooooo.............`,
};

// a grid as rows of palette keys; throws on a wrong size or an unknown key
export function rows(n) {
  const r = ART[n].trim().split('\n');
  if (r.length !== n || r.some((x) => x.length !== n)) throw new Error(`grid ${n}: ${r.length} rows, widths ${[...new Set(r.map((x) => x.length))]}`);
  r.forEach((x, y) => [...x].forEach((c, i) => { if (!(c in PAL)) throw new Error(`grid ${n}: unknown key "${c}" at ${i},${y}`); }));
  return r;
}

// muted: the same cottage at dusk, lights off: every key to a cool grey of the same palette, the ink kept
const MUTED = { Y: '#c0cbdc', R: '#8b9bb4', D: '#5a6988', w: '#c0cbdc', W: '#8b9bb4', d: '#3a4466', b: '#262b44', l: '#3a4466',
  s: '#8b9bb4', S: '#5a6988', g: '#8b9bb4', G: '#5a6988', e: '#5a6988', E: '#3a4466' };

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
// tight: a two-character badge ("9+") as ink with attn digits and no padding (at 16 the attn pill covered half the cottage)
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
  return { w: 2 * pad + chars * gw + (chars - 1) * k, h: 2 * pad + gh, pad, gw, gh, fill: t ? PAL.o : PAL.Y, ink: t ? PAL.Y : PAL.o };
}
export const TRAY_SIZES = [16, 20, 24, 32];

// what the badge says: 1-9, then 9+
export const badgeText = (n) => (n > 9 ? '9+' : String(n));

// the tray face `face` (normal, count, muted, update) at `size` px, n pending: rows of hex colors, null = transparent
export function trayGrid(face, size, n = 0) {
  const { digits, k, arrow, ak, mute, mk } = TRAY[size];
  const g = rows(size).map((r) => [...r].map((c) => (face === 'muted' && MUTED[c]) || PAL[c]));
  const set = (x, y, c) => { if (y >= 0 && y < size && x >= 0 && x < size) g[y][x] = c; };
  if (face === 'count') {
    // a pill in the bottom-right corner: ink ring, 1 px of attn around the ink digits. A corner is cut only where the
    // cottage has nothing (over the walls a cut corner would show a stray pixel of them)
    const glyphs = [...badgeText(n)].map((ch) => DIGITS[digits][ch]);
    const { w, h, pad, gw, fill, ink } = badgeBox(size, glyphs.length), x0 = size - w, y0 = size - h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1, corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
      if (!corner || g[y0 + y][x0 + x]) set(x0 + x, y0 + y, edge ? PAL.o : fill);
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
      else if ([at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((c) => c !== '.')) set(x0 + x, y0 + y, PAL.o);
    }
  } else if (face === 'update') {
    // the arrow in the badge's corner (bottom-right: the chimney stays whole), ringed in ink (4-neighbours: the stairs
    // stay one pixel)
    const m = ARROW[arrow], s = m.length * ak, x0 = size - s - 1, y0 = size - s - 1;
    const on = (x, y) => m[Math.floor(y / ak)]?.[Math.floor(x / ak)] === '#' && x >= 0 && y >= 0 && x < s && y < s;
    for (let y = -1; y <= s; y++) for (let x = -1; x <= s; x++) {
      if (on(x, y)) set(x0 + x, y0 + y, PAL.u);
      else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) set(x0 + x, y0 + y, PAL.o);
    }
  }
  return g;
}

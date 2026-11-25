// Taskbar overlay badge (spec §4.3): a 16x16 pixel-art disc with the pending count, every pixel placed by hand
// with fillRect on whole coordinates (no fillText, no arc: nothing gets smoothed). Colors from theme.css.

// the disc; its border pixels (a 4-neighbour outside) become the darker outline
const DISC = [
  '.....######.....', '...##########...', '..############..', '.##############.',
  '.##############.', '################', '################', '################',
  '################', '################', '################', '.##############.',
  '.##############.', '..############..', '...##########...', '.....######.....',
];
// 3x5 digits, drawn at 2x (6x10): chunky enough to read at 16 px
const GLYPH = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['###', '..#', '###', '#..', '###'], 3: ['###', '..#', '.##', '..#', '###'],
  4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '..#', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'], 9: ['###', '#.#', '###', '..#', '###'],
  '+': ['.#.', '###', '.#.'],
};
const on = (x, y) => DISC[y]?.[x] === '#';

let canvas = null, last = null, lastN = 0;

// dataUrl of the badge for n, or null for 0
export function render(n) {
  if (!n) return null;
  canvas ??= Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
  const g = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  g.clearRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!on(x, y)) continue;
    g.fillStyle = on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? color('--attn') : color('--attn-lo');
    g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = color('--bg');
  const glyph = (rows, x0, y0) => rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && g.fillRect(x0 + 2 * x, y0 + 2 * y, 2, 2)));
  if (n > 9) { glyph(GLYPH[9], 2, 3); glyph(GLYPH['+'], 9, 5); } // the + sits centred on the 9
  else glyph(GLYPH[n], 5, 3);
  return canvas.toDataURL('image/png');
}

// sends only when the count changes; the last dataUrl stays readable for the driver
export function update(api, n) {
  if (n === lastN) return;
  lastN = n;
  last = render(n);
  api.send('badge', last);
}
export const lastBadge = () => last;

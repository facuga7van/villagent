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

let canvas = null, last = null, lastN = 0, lastKey = '';

// the tray's faces (Task 28b; provisional until Task 36 draws the real icon): the same disc. count = the badge; normal
// = --listo; muted = --muted with an x; update = --listo with a +. Fill and 1 px outline
const FACE = { count: ['--attn', '--attn-lo'], normal: ['--listo', '--bg'], muted: ['--muted', '--bg'], update: ['--listo', '--bg'] };
const X = ['#.#', '#.#', '.#.', '#.#', '#.#'];

// a face at `size` px (16, 20, 24, 32): the 16-pixel disc at the biggest whole scale that fits, centred (never a
// fractional scale: 20 and 24 get a margin instead of a blur)
function draw(n, size, face = 'count') {
  const k = Math.max(1, Math.floor(size / 16)), o = (size - 16 * k) >> 1;
  canvas ??= document.createElement('canvas');
  canvas.width = canvas.height = size; // resizing also clears it
  const g = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  const px = (x, y, w = 1, h = 1) => g.fillRect(o + x * k, o + y * k, w * k, h * k);
  const [fill, line] = FACE[face];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!on(x, y)) continue;
    g.fillStyle = on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? color(fill) : color(line);
    px(x, y);
  }
  g.fillStyle = color('--bg');
  const glyph = (rows, x0, y0) => rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && px(x0 + 2 * x, y0 + 2 * y, 2, 2)));
  if (face === 'muted') glyph(X, 5, 3);
  else if (face === 'update') glyph(GLYPH['+'], 5, 5);
  else if (face === 'count') { if (n > 9) { glyph(GLYPH[9], 2, 3); glyph(GLYPH['+'], 9, 5); } else glyph(GLYPH[n], 5, 3); } // the + sits centred on the 9
  return canvas.toDataURL('image/png');
}

// the tray face for n pending (muted when nothing is): { face, images: { 16, 20, 24, 32 } }
export function trayFace(n, muted, update = false) {
  const face = n ? 'count' : update ? 'update' : muted ? 'muted' : 'normal'; // pending first: the update waits
  return { face, images: Object.fromEntries([16, 20, 24, 32].map((s) => [s, draw(n, s, face)])) };
}

// [1x dataUrl, 2x dataUrl] of the badge for n, or null for 0
export const render = (n) => (n ? [draw(n, 16), draw(n, 32)] : null);

// sends only when the count or the sound changes; the last pair stays readable for the driver. The tray's face rides along
export function update(api, n, muted = false, upd = false) {
  const key = `${n}|${!n && muted}|${!n && upd}`;
  if (key === lastKey) return;
  lastKey = key;
  if (n !== lastN || !last) { lastN = n; last = render(n); }
  api.send('badge', last?.[0] ?? null, last?.[1] ?? null, trayFace(n, muted, upd));
}
export const lastBadge = () => last;

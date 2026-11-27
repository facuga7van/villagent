// Taskbar overlay badge (spec §4.3): a 16x16 pixel-art disc with the pending count, every pixel placed by hand
// with fillRect on whole coordinates (no fillText, no arc: nothing gets smoothed). Colors from theme.css. The tray's
// faces are the icon's cottage (src/shared/icon.js), drawn here into PNGs for main.
import { trayGrid, TRAY_SIZES, DIGITS } from '../shared/icon.js';

// the disc; its border pixels (a 4-neighbour outside) become the darker outline
const DISC = [
  '.....######.....', '...##########...', '..############..', '.##############.',
  '.##############.', '################', '################', '################',
  '################', '################', '################', '.##############.',
  '.##############.', '..############..', '...##########...', '.....######.....',
];
const GLYPH = DIGITS[3]; // 3x5 digits, drawn at 2x (6x10): chunky enough to read at 16 px
const on = (x, y) => DISC[y]?.[x] === '#';

let canvas = null, last = null, lastN = 0, lastKey = '';

// the overlay badge for n at `size` px (16, 32): the 16-pixel disc at a whole scale
function draw(n, size) {
  const k = size / 16;
  canvas ??= document.createElement('canvas');
  canvas.width = canvas.height = size; // resizing also clears it
  const g = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  const px = (x, y, w = 1, h = 1) => g.fillRect(x * k, y * k, w * k, h * k);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!on(x, y)) continue;
    g.fillStyle = on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? color('--attn') : color('--attn-lo');
    px(x, y);
  }
  g.fillStyle = color('--bg');
  const glyph = (rows, x0, y0) => rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && px(x0 + 2 * x, y0 + 2 * y, 2, 2)));
  if (n > 9) { glyph(GLYPH[9], 2, 3); glyph(GLYPH['+'], 9, 3); } else glyph(GLYPH[n], 5, 3); // the + sits centred on the 9
  return canvas.toDataURL('image/png');
}

// a tray face (Task 36): src/shared/icon.js's grid for it, one fillRect per pixel
function drawFace(face, size, n) {
  canvas ??= document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  trayGrid(face, size, n).forEach((r, y) => r.forEach((hex, x) => { if (hex) { g.fillStyle = hex; g.fillRect(x, y, 1, 1); } }));
  return canvas.toDataURL('image/png');
}

// the tray face for n pending: { face, images: { 16, 20, 24, 32 } }
export function trayFace(n, muted, update = false) {
  const face = n ? 'count' : update ? 'update' : muted ? 'muted' : 'normal'; // pending first: the update waits
  return { face, images: Object.fromEntries(TRAY_SIZES.map((s) => [s, drawFace(face, s, n)])) };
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

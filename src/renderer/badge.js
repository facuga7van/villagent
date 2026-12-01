// Taskbar overlay badge (spec §4.3): a plain dot, no count (the number on the taskbar button was a nag; the tray and
// the title still carry it). An 8x8 pixel-art dot in the 16x16 overlay's bottom-right corner, every pixel placed by hand
// with fillRect on whole coordinates (no arc: nothing gets smoothed), the ink outline so it reads on a light taskbar too.
// Colors from theme.css. The tray's faces are the icon's cottage (src/shared/icon.js), drawn here into PNGs for main.
import { trayGrid, TRAY_SIZES } from '../shared/icon.js';

// the dot; its border pixels (a 4-neighbour outside) become the ink outline
const DOT = ['..####..', '.######.', '########', '########', '########', '########', '.######.', '..####..'];
const on = (x, y) => DOT[y]?.[x] === '#';

let canvas = null, last = null, lastKey = '';

// the overlay badge at `size` px (16, 32): the 16-pixel canvas at a whole scale, the dot in its corner
function draw(size) {
  const k = size / 16;
  canvas ??= document.createElement('canvas');
  canvas.width = canvas.height = size; // resizing also clears it
  const g = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if (!on(x, y)) continue;
    g.fillStyle = on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? color('--attn') : color('--bg');
    g.fillRect((8 + x) * k, (8 + y) * k, k, k);
  }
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

// [1x dataUrl, 2x dataUrl] of the badge for n (the same dot for any n > 0), or null for 0
export const render = (n) => (n ? [draw(16), draw(32)] : null);

// sends only when the count or the sound changes; the last pair stays readable for the driver. The tray's face rides along
export function update(api, n, muted = false, upd = false) {
  const key = `${n}|${!n && muted}|${!n && upd}`;
  if (key === lastKey) return;
  lastKey = key;
  if (!!n !== !!last) last = render(n);
  api.send('badge', last?.[0] ?? null, last?.[1] ?? null, trayFace(n, muted, upd));
}
export const lastBadge = () => last;

// The app icon (plan Task 36): the cottage grids of src/shared/icon.js (16, 20, 24 and 32 px, the pack's palette).
// Every size in the .ico is one of them at a WHOLE scale, never resampled: 16, 20, 24, 32, 48 = 24 x2, 64 = 32 x2,
// 128 = 32 x4, 256 = 32 x8. No dependencies (zlib only).
//   node tools/icon.mjs            -> build/icon.ico
//   node tools/icon.mjs <dir>      -> also <dir>/icon-<size>.png, a contact sheet and the tray faces' sheet, for review
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PAL, rows, trayGrid, TRAY_SIZES } from '../src/shared/icon.js';

const rgba = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];

// a cottage grid at a whole scale -> { w, h, px: RGBA bytes }
const render = (n, k) => paint(rows(n).map((r) => [...r].map((c) => PAL[c])), k);

// rows of hex colors (null = transparent) at a whole scale -> { w, h, px: RGBA bytes }
function paint(grid, k) {
  const n = grid.length, w = n * k, px = Buffer.alloc(w * w * 4);
  grid.forEach((r, y) => r.forEach((hex, x) => {
    if (!hex) return;
    const v = rgba(hex);
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) v.forEach((b, o) => { px[((y * k + j) * w + x * k + i) * 4 + o] = b; });
  }));
  return { w, h: w, px };
}

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
function png({ w, h, px }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); // filter 0 per row
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// an .ico of PNG entries (Windows Vista and later read PNG at every size)
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let off = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head[e] = size % 256; head[e + 1] = size % 256; // 0 = 256
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

export const SIZES = { 16: [16, 1], 20: [20, 1], 24: [24, 1], 32: [32, 1], 48: [24, 2], 64: [32, 2], 128: [32, 4], 256: [32, 8] };

// a review sheet: every size on the dark --bg and on white, at 4x (whole pixels), side by side
function sheet(imgs) {
  const k = 2, gap = 8, W = imgs.reduce((n, i) => n + i.w * k + gap, gap), H = (256 * k + gap) * 2 + gap;
  const px = Buffer.alloc(W * H * 4);
  const fill = (y0, y1, c) => { for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) c.forEach((b, o) => { px[(y * W + x) * 4 + o] = b; }); };
  fill(0, H / 2, rgba('#181425')); fill(H / 2, H, rgba('#ffffff'));
  for (const [band, y0] of [[0, gap], [1, H / 2 + gap]]) {
    let x0 = gap;
    for (const i of imgs) {
      for (let y = 0; y < i.h * k; y++) for (let x = 0; x < i.w * k; x++) {
        const s = ((y / k | 0) * i.w + (x / k | 0)) * 4;
        if (i.px[s + 3]) for (let o = 0; o < 4; o++) px[((y0 + y) * W + x0 + x) * 4 + o] = i.px[s + o];
      }
      x0 += i.w * k + gap;
    }
    void band;
  }
  return { w: W, h: H, px };
}

// the tray faces' sheet: two bands side by side, the dark taskbar (#1f1f1f) and the light one (#f3f3f3). A row per face
// (normal, 1, 7 and 10 pending, muted, update): its 16, 20, 24 and 32 px at x8, then the same at 1:1. Below, 1-9 and 10
// pending at every size at x2 and 1:1
const TRAY_ROWS = [['normal', 0], ['count', 1], ['count', 7], ['count', 10], ['muted', 0], ['update', 0]];
function traySheet() {
  const gap = 16, M = 8, sum = TRAY_SIZES.reduce((a, s) => a + s, 0);
  const big = Math.max(...TRAY_SIZES), digitsW = gap + 10 * (big * 3 + 8) + gap * 2;
  const bandW = Math.max(gap + sum * M + TRAY_SIZES.length * gap + gap * 2 + sum + TRAY_SIZES.length * gap, digitsW);
  const digitsH = TRAY_SIZES.reduce((a, s) => a + s * 2 + gap, 0);
  const W = bandW * 2, H = gap + TRAY_ROWS.length * (32 * M + gap) + digitsH + gap;
  const px = Buffer.alloc(W * H * 4);
  const fill = (x0, x1, c) => { for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) c.forEach((b, o) => { px[(y * W + x) * 4 + o] = b; }); };
  const blit = (img, x0, y0) => { for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const s = (y * img.w + x) * 4; if (img.px[s + 3]) img.px.copy(px, ((y0 + y) * W + x0 + x) * 4, s, s + 4); } };
  fill(0, bandW, rgba('#1f1f1f')); fill(bandW, W, rgba('#f3f3f3'));
  for (const bx of [0, bandW]) {
    let y = gap;
    for (const [face, n] of TRAY_ROWS) {
      let x = bx + gap;
      for (const s of TRAY_SIZES) { blit(paint(trayGrid(face, s, n), M), x, y + (32 - s) * M); x += s * M + gap; }
      x += gap;
      for (const s of TRAY_SIZES) { blit(paint(trayGrid(face, s, n), 1), x, y + 32 * M - s); x += s + gap; }
      y += 32 * M + gap;
    }
    for (const s of TRAY_SIZES) {
      let x = bx + gap;
      for (let n = 1; n <= 10; n++) { blit(paint(trayGrid('count', s, n), 2), x, y); x += s * 2 + 4; }
      x = bx + gap + 10 * (big * 2 + 4) + gap;
      x += gap;
      for (let n = 1; n <= 10; n++) { blit(paint(trayGrid('count', s, n), 1), x, y + s); x += big + 4; }
      y += s * 2 + gap;
    }
  }
  return { w: W, h: H, px };
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imgs = Object.entries(SIZES).map(([size, [n, k]]) => ({ size: +size, ...render(n, k) }));
fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico(imgs.map((i) => ({ size: i.size, data: png(i) }))));
const out = process.argv[2];
if (out) {
  fs.mkdirSync(out, { recursive: true });
  for (const i of imgs) fs.writeFileSync(path.join(out, `icon-${i.size}.png`), png(i));
  fs.writeFileSync(path.join(out, 'icon-sheet.png'), png(sheet(imgs)));
  fs.writeFileSync(path.join(out, 'tray-sheet.png'), png(traySheet()));
}
console.log(`icon: ${imgs.map((i) => i.size).join(', ')} -> build/icon.ico${out ? ` + ${out}` : ''}`);

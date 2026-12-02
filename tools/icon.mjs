// The app icon: build/icon/*.svg (16, 20, 24 and 32.svg pixel-snapped on their own grids, full.svg on a 48 grid for
// 48 px and up), rasterized once by Chromium (tools/icon-render.cjs, through the repo's Electron), every size natively.
// From those pixels: build/icon.ico (PNG entries), src/shared/icon-art.js (the tray faces' base at 16, 20, 24 and 32),
// site/public/icon-{16,24,32,256}.png and docs/screens/brand-icon.png. PNG/ICO writer: zlib only.
//   node tools/icon.mjs            -> all of the above
//   node tools/icon.mjs <dir>      -> also <dir>/sheet.png: the tray faces and the .ico sizes, for review
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import electron from 'electron'; // in node: the path to the binary

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p);

// '#rrggbb' or '#rrggbbaa' -> [r, g, b, a]
const rgba = (hex) => [1, 3, 5, 7].map((i) => (hex.length > i ? parseInt(hex.slice(i, i + 2), 16) : 255));

// rows of hex colors (null = transparent) -> { w, h, px: RGBA bytes }
function paint(grid) {
  const w = grid.length, px = Buffer.alloc(w * w * 4);
  grid.forEach((r, y) => r.forEach((hex, x) => { if (hex) px.set(rgba(hex), (y * w + x) * 4); }));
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

// sheets: an opaque canvas, images alpha-blended onto it at a whole scale (nearest)
const canvas = (w, h) => ({ w, h, px: Buffer.alloc(w * h * 4) });
const fill = (c, x0, y0, w, h, hex) => { const v = rgba(hex); for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) c.px.set(v, (y * c.w + x) * 4); };
function blit(c, img, x0, y0, k = 1) {
  for (let y = 0; y < img.h * k; y++) for (let x = 0; x < img.w * k; x++) {
    const s = ((y / k | 0) * img.w + (x / k | 0)) * 4, a = img.px[s + 3] / 255, d = ((y0 + y) * c.w + x0 + x) * 4;
    if (a) for (let o = 0; o < 3; o++) c.px[d + o] = Math.round(img.px[s + o] * a + c.px[d + o] * (1 - a));
  }
}
const BANDS = ['#202020', '#f3f3f3'], GAP = 16;
// a row of images, bottom-aligned on `base`, at scale k; returns the x after it
const row = (c, imgs, x, base, k = 1) => { for (const i of imgs) { blit(c, i, x, base - i.h * k, k); x += i.w * k + GAP; } return x; };

// 1. rasterize
const tmp = path.join(os.tmpdir(), `villagent-icon-${process.pid}.json`);
execFileSync(electron, [at('tools', 'icon-render.cjs'), tmp], { stdio: 'inherit' });
const raw = JSON.parse(fs.readFileSync(tmp, 'utf8'));
fs.rmSync(tmp);
const bySize = Object.fromEntries(Object.entries(raw).map(([key, px]) => { const s = parseInt(key, 10); return [key, { size: s, w: s, h: s, px: Buffer.from(px) }]; }));
const imgs = Object.entries(bySize).filter(([key]) => !key.endsWith('b')).map(([, i]) => i).sort((a, b) => a.size - b.size);

// 2. the .ico, the site's icons
fs.writeFileSync(at('build', 'icon.ico'), ico(imgs.map((i) => ({ size: i.size, data: png(i) }))));
for (const s of [16, 24, 32, 256]) fs.writeFileSync(at('site', 'public', `icon-${s}.png`), png(bySize[s]));

// 3. the tray faces' base: per row, 8 hex digits (rrggbbaa) per pixel
const hexRows = ({ w, px }) => Array.from({ length: w }, (_, y) => Array.from({ length: w }, (_, x) => {
  const p = px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4);
  return p[3] ? Buffer.from(p).toString('hex') : '00000000';
}).join(''));
fs.writeFileSync(at('src', 'shared', 'icon-art.js'), `// GENERATED by tools/icon.mjs from build/icon/*.svg (Chromium's rasterization): do not edit, regenerate.
// The icon's pixels at the tray sizes: per row, 8 hex digits (rrggbbaa) per pixel, 00000000 = transparent. BARE: the
// same without the \`_\` cursor, for the faces with a badge in its corner.
${['ART', 'BARE'].map((name) => `export const ${name} = {
${[16, 20, 24, 32].map((s) => `  ${s}: [\n${hexRows(bySize[name === 'BARE' ? `${s}b` : s]).map((r) => `    '${r}',`).join('\n')}\n  ],`).join('\n')}
};
`).join('')}`);

// 4. the brand sheet (docs): every .ico size natively, on the dark and the light taskbar
const icoW = imgs.reduce((n, i) => n + i.w + GAP, GAP), icoH = 256 + 2 * GAP;
const brand = canvas(icoW, icoH * 2);
BANDS.forEach((bg, b) => { fill(brand, 0, b * icoH, icoW, icoH, bg); row(brand, imgs, GAP, b * icoH + GAP + 256); });
fs.writeFileSync(at('docs', 'screens', 'brand-icon.png'), png(brand));

// 5. the review sheet: per band (dark, light) a row per tray face at 4x and natively, then the .ico sizes
const out = process.argv[2];
if (out) {
  const { trayGrid, TRAY_SIZES } = await import('../src/shared/icon.js'); // after step 3: the fresh base
  const FACES = [['normal', 0], ['count', 1], ['count', 7], ['count', 10], ['muted', 0], ['update', 0]];
  const B = icoW + GAP, H = GAP + FACES.length * (32 * 4 + GAP) + icoH, sheet = canvas(B * 2, H);
  BANDS.forEach((bg, b) => {
    const x0 = b * B;
    fill(sheet, x0, 0, B, H, bg);
    let y = GAP;
    for (const [face, n] of FACES) {
      const faces = TRAY_SIZES.map((s) => paint(trayGrid(face, s, n)));
      row(sheet, faces, row(sheet, faces, x0 + GAP, y + 128, 4) + GAP, y + 128);
      y += 128 + GAP;
    }
    row(sheet, imgs, x0 + GAP, y + 256);
  });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'sheet.png'), png(sheet));
}
console.log(`icon: ${imgs.map((i) => i.size).join(', ')} -> build/icon.ico, src/shared/icon-art.js, site/public, docs/screens/brand-icon.png${out ? ` + ${out}/sheet.png` : ''}`);

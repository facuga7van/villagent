// regenerates public/shots/tray-faces.webp from the app's real tray faces (normal, waiting dot, update) at 32 px, 2x nearest.
// usage: node tools/tray-faces.mjs  (needs ImageMagick `magick`)
import zlib from 'node:zlib';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { trayGrid } from '../../src/shared/icon.js';

const K = 2, S = 32, GAP = 16, faces = ['normal', 'count', 'update'];
const W = faces.length * S * K + (faces.length - 1) * GAP, H = S * K;
const px = Buffer.alloc(W * H * 4);
faces.forEach((f, i) => trayGrid(f, S).forEach((r, y) => r.forEach((hex, x) => {
  if (!hex) return;
  const v = [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16)); v.push(hex.length > 7 ? parseInt(hex.slice(7, 9), 16) : 255);
  for (let dy = 0; dy < K; dy++) for (let dx = 0; dx < K; dx++) px.set(v, ((y * K + dy) * W + i * (S * K + GAP) + x * K + dx) * 4);
})));
const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) px.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
const tmp = new URL('./.tray-faces.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
fs.writeFileSync(tmp, png);
execFileSync('magick', [tmp, '-define', 'webp:lossless=true', new URL('../public/shots/tray-faces.webp', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')]);
fs.unlinkSync(tmp);
console.log(`${W}x${H}`);

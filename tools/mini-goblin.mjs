// Task 70: the apprentice's strips. tools/mini-goblin.json is a hand-drawn pixel map (a small goblin, a reinterpretation of
// the pack's); this paints it with colors it takes from the pack's own goblin sheets (each palette color must be one the
// pack uses) and writes idle/walk/doing strips of 96x64 frames, the pack's frame and anchor, next to the pack:
// <pack folder>/derived/mini-goblin/ (gitignored like the pack: a derivative of Sunnyside never goes in git).
//   node tools/mini-goblin.mjs   writes into assets/sunnyside (when the pack is there) and ALDEA_PACK_DIR (when set);
//   tools/stage-pack.js and a dev start run refresh() (the scene falls back to a plain block without the strips)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packPath } from '../src/shared/sheets.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DATA = JSON.parse(fs.readFileSync(path.join(HERE, 'mini-goblin.json'), 'utf8'));

// data -> { anim: [frame] }, a frame = rows of palette keys ('.' = clear), frame.w x frame.h, the figure at `at`
export function build(d = DATA) {
  const out = {};
  for (const [anim, list] of Object.entries(d.anims)) {
    out[anim] = list.map(([body, headDy, dy]) => {
      const f = Array.from({ length: d.frame.h }, () => Array(d.frame.w).fill('.'));
      const paint = (rows, y0) => rows.forEach((r, j) => [...r].forEach((k, i) => { if (k !== '.') f[d.at.y + dy + y0 + j][d.at.x + i] = k; }));
      paint(d.body[body], d.head.length);   // the body first: a head that bobs down covers the shoulders
      paint(d.head, headDy);
      return f.map((r) => r.join(''));
    });
  }
  return out;
}

// ---- PNG in/out (8-bit RGBA, filter 0 out; palette/RGB/RGBA in), no dependency ----
export function readPng(file) {
  const b = fs.readFileSync(file); let o = 8, w, h, ct, pal, trns; const idat = [];
  while (o < b.length) {
    const n = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; }
    if (t === 'PLTE') pal = d; if (t === 'tRNS') trns = d; if (t === 'IDAT') idat.push(d);
    o += 12 + n;
  }
  const bpp = { 6: 4, 2: 3, 3: 1 }[ct], raw = zlib.inflateSync(Buffer.concat(idat)), st = w * bpp, px = new Set();
  let prev = Buffer.alloc(st);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (st + 1)], cur = Buffer.from(raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1)));
    for (let i = 0; i < st; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      cur[i] = (cur[i] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][ft]) & 255;
    }
    for (let x = 0; x < w; x++) {
      const [r, g, bl, al] = ct === 6 ? cur.subarray(x * 4, x * 4 + 4) : ct === 3 ? [...pal.subarray(cur[x] * 3, cur[x] * 3 + 3), trns && cur[x] < trns.length ? trns[cur[x]] : 255] : [...cur.subarray(x * 3, x * 3 + 3), 255];
      if (al) px.add('#' + [r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join(''));
    }
    prev = cur;
  }
  return px;
}
function writePng(file, w, h, rgba) {
  const T = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t, 'latin1'), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), rgba.subarray(y * w * 4, (y + 1) * w * 4)])));
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

// the strips into `dir`, painted with the pack goblin's colors found under `packRoot` -> the files written
export function writeStrips(packRoot, dir, d = DATA) {
  const used = new Set();
  for (const f of ['idle_strip9', 'walk_strip8', 'doing_strip8']) for (const c of readPng(path.join(packRoot, `Characters/Goblin/PNG/spr_${f}.png`))) used.add(c);
  for (const [k, c] of Object.entries(d.palette)) if (!used.has(c)) throw new Error(`palette ${k} = ${c}: not a color of the pack's goblin`);
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const [anim, frames] of Object.entries(build(d))) {
    const W = d.frame.w * frames.length, H = d.frame.h, rgba = Buffer.alloc(W * H * 4);
    frames.forEach((rows, k) => rows.forEach((r, y) => [...r].forEach((key, x) => {
      if (key === '.') return;
      const hex = d.palette[key];
      rgba.set([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255), (y * W + k * d.frame.w + x) * 4);
    })));
    const file = path.join(dir, `spr_${anim}_strip${frames.length}.png`);
    writePng(file, W, H, rgba);
    out.push(file);
  }
  return out;
}

// the strips into a pack folder (assets/sunnyside or ALDEA_PACK_DIR's layout), from that folder's goblin
export function intoPack(dir) {
  const M = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'assets', 'manifest.json'), 'utf8'));
  return writeStrips(path.join(dir, packPath(M.root)), path.join(dir, packPath(M.goblin.root)));
}

// intoPack only when a strip is missing or older than the pixel map (a redrawn goblin reaches a pack that already has
// strips) -> the files written, [] when they were current. tools/stage-pack.js and a dev start (main.js) call it
export function refresh(dir) {
  const M = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'assets', 'manifest.json'), 'utf8'));
  const map = fs.statSync(path.join(HERE, 'mini-goblin.json')).mtimeMs, out = path.join(dir, packPath(M.goblin.root));
  const stale = Object.values(M.goblin.anims).some((a) => { try { return fs.statSync(path.join(out, a.path)).mtimeMs < map; } catch { return true; } });
  return stale ? intoPack(dir) : [];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const local = path.join(HERE, '..', 'assets', 'sunnyside'), dirs = new Set();
  if (fs.existsSync(local)) dirs.add(path.resolve(local));
  if (process.env.ALDEA_PACK_DIR) dirs.add(path.resolve(process.env.ALDEA_PACK_DIR));
  if (!dirs.size) { console.error('mini-goblin: no pack (assets/sunnyside or ALDEA_PACK_DIR)'); process.exit(1); }
  for (const d of dirs) for (const f of intoPack(d)) console.log(f);
}

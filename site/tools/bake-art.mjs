// Packs every art file the village scene loads (src/shared/sheets.js filesOf: the same list the app's build stages)
// into an atlas for the site: site/public/art/atlas.png + atlas.json ({ file: [x, y, w, h] | "own.png" }, file relative
// to assets/ as sprites.js asks for it). Two requests instead of ~130: the big tileset stays its own (palette) PNG, which
// is far smaller than its pixels in the RGBA atlas.
// Needs the local Sunnyside World pack (assets/sunnyside, or ALDEA_PACK_DIR), like `npm run dist`. Run: npm run art
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { filesOf, packPath } from '../../src/shared/sheets.js';
import { refresh } from '../../tools/mini-goblin.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..', '..');
const M = JSON.parse(fs.readFileSync(path.join(repo, 'assets', 'manifest.json'), 'utf8'));
const pack = path.resolve(process.env.ALDEA_PACK_DIR || path.join(repo, 'assets', 'sunnyside'));
const out = path.join(here, '..', 'public', 'art');

refresh(pack); // the apprentice strips are generated from the pack (tools/mini-goblin.mjs)
const files = filesOf(M).map((e) => e.file);
const missing = files.filter((f) => !fs.existsSync(path.join(pack, packPath(f))));
if (missing.length) { console.error(`bake-art: ${missing.length} files missing in ${pack}:\n  ${missing.join('\n  ')}`); process.exit(1); }

const BIG = 64 * 1024;
const own = files.filter((f) => fs.statSync(path.join(pack, packPath(f))).size > BIG);
const imgs = files.filter((f) => !own.includes(f)).map((f) => ({ f, png: PNG.sync.read(fs.readFileSync(path.join(pack, packPath(f)))) }));
// shelf packing, tallest first, 1 px gap (no bleed between neighbours: the scene never samples outside a rect anyway)
const W = Math.max(1024, ...imgs.map((i) => i.png.width));
imgs.sort((a, b) => b.png.height - a.png.height || b.png.width - a.png.width);
let x = 0, y = 0, row = 0;
const map = {};
for (const i of imgs) {
  if (x + i.png.width > W) { x = 0; y += row + 1; row = 0; }
  map[i.f] = [x, y, i.png.width, i.png.height];
  x += i.png.width + 1; row = Math.max(row, i.png.height);
}
const H = y + row;
const atlas = new PNG({ width: W, height: H });
for (const i of imgs) { const [ax, ay] = map[i.f]; PNG.bitblt(i.png, atlas, 0, 0, i.png.width, i.png.height, ax, ay); }
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const [i, f] of own.entries()) { map[f] = `own-${i}.png`; fs.copyFileSync(path.join(pack, packPath(f)), path.join(out, map[f])); }
fs.writeFileSync(path.join(out, 'atlas.png'), PNG.sync.write(atlas, { deflateLevel: 9 }));
map['@atlas'] = 'atlas.png';
// lossless WebP is ~5x smaller for this art (Pillow, when there is a Python with it; else the PNGs stay)
const pngs = ['atlas.png', ...own.map((f) => map[f])];
try {
  execFileSync('python', ['-c', `import sys
from PIL import Image
for p in sys.argv[1:]: Image.open(p).save(p[:-4] + '.webp', 'WEBP', lossless=True, quality=100, method=6)`, ...pngs.map((n) => path.join(out, n))]);
  for (const n of pngs) fs.rmSync(path.join(out, n));
  for (const k of Object.keys(map)) if (typeof map[k] === 'string') map[k] = map[k].replace(/\.png$/, '.webp');
} catch { console.warn('bake-art: no Python with Pillow, the atlas stays PNG'); }
fs.writeFileSync(path.join(out, 'atlas.json'), JSON.stringify(map));
const kb = fs.readdirSync(out).reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0) / 1024;
console.log(`bake-art: ${files.length} files -> ${W}x${H} atlas, ${kb.toFixed(0)} KB in ${path.relative(process.cwd(), out)}`);

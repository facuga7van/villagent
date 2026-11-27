// Stages the art for a build (plan Task 18): copies ONLY the files the manifest loads (sheetsOf) from the local pack
// (ALDEA_PACK_DIR, else assets/sunnyside) into build/pack/, which electron-builder ships as assets/sunnyside. The pack
// never enters git. Any missing file fails the build, listing them all: a release never ships placeholder art.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sheetsOf, packPath } from '../src/shared/sheets.js';
import { intoPack } from './mini-goblin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const M = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'manifest.json'), 'utf8'));
const src = path.resolve(process.env.ALDEA_PACK_DIR || path.join(root, 'assets', 'sunnyside'));
const out = path.join(root, 'build', 'pack');

// Task 70: the apprentice's strips are generated from the pack, not unpacked with it: made here when missing
if (Object.values(M.goblin.anims).some((a) => !fs.existsSync(path.join(src, packPath(M.goblin.root), a.path)))) {
  try { console.log(`stage-pack: generated ${intoPack(src).length} apprentice strips`); } catch (e) { console.error(`stage-pack: mini-goblin: ${e.message}`); }
}
const files = sheetsOf(M).map(packPath);
const missing = files.filter((f) => !fs.existsSync(path.join(src, f)));
if (missing.length) {
  console.error(`stage-pack: ${missing.length} of ${files.length} files missing in ${src}:\n${missing.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
fs.rmSync(out, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  const to = path.join(out, f);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(src, f), to);
  bytes += fs.statSync(to).size;
}
console.log(`stage-pack: ${files.length} files, ${(bytes / 1024).toFixed(0)} KB, ${src} -> ${out}`);

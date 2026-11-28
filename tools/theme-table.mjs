// Writes each world theme's exact color table (src/shared/themes/<id>.json `table`): every opaque color of every file
// the scene loads (src/shared/sheets.js filesOf, the same list the build stages), every color the manifest swaps in
// (roofs, doors) and ENDESGA 32 -> src/shared/themes.js tableColor (the mockups' formula). Needs the local pack
// (assets/sunnyside or ALDEA_PACK_DIR); colors only, no art: the pack never enters git. Colors already in a table stay.
//   node tools/theme-table.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filesOf, packPath } from '../src/shared/sheets.js';
import { tableColor, EDG32 } from '../src/shared/themes.js';
import { readPng } from './mini-goblin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const M = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'manifest.json'), 'utf8'));
const pack = path.resolve(process.env.ALDEA_PACK_DIR || path.join(root, 'assets', 'sunnyside'));
const colors = new Set(EDG32);
let read = 0;
for (const { file } of filesOf(M)) {
  const f = path.join(pack, packPath(file));
  if (!fs.existsSync(f)) continue;
  for (const c of readPng(f)) colors.add(c.toLowerCase());
  read++;
}
if (!read) { console.error(`theme-table: no pack in ${pack}`); process.exit(1); }
const swaps = [...Object.values(M.roofs).flatMap((r) => Object.entries(r.swap ?? {}).flat()), ...M.doors.kit, ...Object.values(M.doors.ramps).flat()];
for (const c of swaps) colors.add(c.toLowerCase());
const dir = path.join(root, 'src', 'shared', 'themes');
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
  const file = path.join(dir, f), t = JSON.parse(fs.readFileSync(file, 'utf8'));
  const all = [...new Set([...colors, ...Object.keys(t.table ?? {})])].sort();
  t.table = Object.fromEntries(all.map((c) => [c, tableColor(t.map32, c, t.mix)]));
  fs.writeFileSync(file, `${JSON.stringify(t, null, 1)}\n`);
  console.log(`theme-table: ${f}: ${all.length} colors from ${read} files`);
}

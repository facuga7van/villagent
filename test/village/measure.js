// The `measure` the village tests use, computed from assets/manifest.json at import: no generated table to drift.
import fs from 'node:fs';

const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));

// ponytail: placeholder sizes for names Task 39 adds to the manifest (fences, animals, crops, mill blades). The manifest
// wins over this table; delete each entry once the manifest has it (building recipes also land in Task 39).
const PENDING = {
  'fence.gate': { w: 16, h: 16, foot: 14 }, 'fence.run': { w: 16, h: 16, foot: 14 },
  'animal.cow': { w: 16, h: 16, foot: 15 }, 'crop.wheat': { w: 16, h: 16, foot: 14 },
  'mill.blades': { w: 96, h: 96, foot: 96 },
};

const table = { ...PENDING };
for (const [k, s] of [...Object.entries(M.sprites), ...Object.entries(M.strips)]) table[k] = { w: s.w, h: s.h, foot: s.foot ?? s.h };

export const measure = {
  size: (name) => table[name],
  text: (s) => 6 * s.length + 17,
};

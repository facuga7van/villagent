// The `measure` the village tests use, from assets/manifest.json at import (src/shared/village/sizes.js, the same sizes
// sprites.js draws): size(name) -> { w, h, foot, footprint }; text(s) -> a label's width (6 px a letter + 17);
// roof(color) -> the roof kit of a group color (manifest roofs), what a stamp's `{roof}` resolves to.
import fs from 'node:fs';
import { sizer } from '../../src/shared/village/sizes.js';

export const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));

export const measure = { size: sizer(M), text: (s) => 6 * s.length + 17, roof: (color) => M.roofs[color]?.roof };

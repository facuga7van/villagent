// Shared fixtures for the village tests: the stamp catalog, the author's 4 groups (sceneSeed() in src/main/auto.js, which imports
// electron and can't load here), and village() = generate() with the test measure and the real catalog.
import fs from 'node:fs';
import { load } from '../../src/shared/village/stamps.js';
import { generate } from '../../src/shared/village/generate.js';
import { layout } from '../../src/shared/village.js';
import { check, reach } from '../../src/shared/village/invariants.js';
import { lint } from '../../src/shared/village/lint.js';
import { BUILDINGS, PALETTE } from '../../src/shared/palette.js';
import { measure } from './measure.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));

export const FACU = {
  groups: [['g1', 'Personal', '#E69F00', 'granja'], ['g2', 'Colmena', '#56B4E9', 'deposito'], ['g3', 'horno', '#009E73', 'forja'], ['g4', 'campanas', '#F0E442', 'correo']]
    .map(([id, name, color, building], order) => ({ id, name, color, building, order })),
  counts: { g1: 5, g2: 1, g3: 2, g4: 1 },
};

// the organic town for these groups (a site each, by order) and counts (plots 0..n-1); w, h are the old generator's and
// are ignored: the town has its own size (need)
export const terminalsOf = (groups, counts) => groups.flatMap((g) => Array.from({ length: counts[g.id] ?? 0 }, (_, plot) => ({ id: `${g.id}.t${plot}`, group: g.id, plot })));
export const village = (groups, counts, w, h, seed = 7) => generate(groups.map((g, i) => ({ site: i, ...g })), terminalsOf(groups, counts), seed, measure, catalog);
export const checkAll = (L) => check(L, measure);

// the scene's layout (village.js: the town fitted to a box, in window space). BOX: the author's town fits it at 2x
export const BOX = { boxW: 1080, boxH: 1000, scaleFactor: 1, figureH: 18, size: 'normal' };
export const sceneMeasure = { ...measure, catalog: JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')) };
export const windowLayout = (groups, counts, box = BOX, seed = 7, opts = {}) =>
  layout(groups.map((g, i) => ({ site: i, ...g })), terminalsOf(groups, counts), box, seed, sceneMeasure, opts);

// the town's own input: [[site, [plots]]] -> generate's groups and terminals; faults = every invariant, lint and reach message
export const NAMES = ['Personal', 'Colmena', 'horno', 'campanas', 'blog', 'tesis', 'infra', 'juegos'];
const group = (site) => ({ id: `g${site}`, name: NAMES[site], site, building: BUILDINGS[site], color: PALETTE[site] });
export const input = (spec) => ({ groups: spec.map(([s]) => group(s)), terminals: spec.flatMap(([s, plots]) => plots.map((plot) => ({ id: `t${s}.${plot}`, group: `g${s}`, plot }))) });
export const faults = (G) => [...check(G, measure).map((v) => v.msg), ...lint(G, measure, catalog).map((v) => `${v.id} ${v.msg}`), ...reach(G).map((v) => v.msg)];

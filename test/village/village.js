// Shared fixtures for the village tests: the stamp catalog, Facu's 4 groups (sceneSeed() in src/main/auto.js, which imports
// electron and can't load here), and village() = generate() with the test measure and the real catalog.
import fs from 'node:fs';
import { load } from '../../src/shared/village/stamps.js';
import { generate } from '../../src/shared/village/generate.js';
import { check } from '../../src/shared/village/invariants.js';
import { measure } from './measure.js';

export const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));

export const FACU = {
  groups: [['g1', 'Personal', '#E69F00', 'granja'], ['g2', 'Westock', '#56B4E9', 'deposito'], ['g3', 'dardo', '#009E73', 'forja'], ['g4', 'whatsnap', '#F0E442', 'correo']]
    .map(([id, name, color, building], order) => ({ id, name, color, building, order })),
  counts: { g1: 5, g2: 1, g3: 2, g4: 1 },
};

export const village = (groups, counts, w, h, seed = 7, opts) => generate(groups, counts, w, h, seed, measure, catalog, opts);
export const checkAll = (L) => check(L, measure);

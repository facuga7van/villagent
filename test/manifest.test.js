// assets/manifest.json is data the scene trusts blindly: every name it points at must exist in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PALETTE } from '../src/shared/palette.js';
import { measure } from './village/measure.js';

const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));

test('every group color has a roof, and every roof a house and a cap', () => {
  for (const c of PALETTE) {
    const r = M.roofs[c];
    assert.ok(r, `no roof for ${c}`);
    assert.ok(M.sprites[`house.${r.roof}`] && M.sprites[`cap.${r.roof}`], `missing art for roof ${r.roof}`);
  }
});

test('every tool maps to a known animation and prop, with a fallback', () => {
  assert.ok(M.tools['*']);
  for (const [tool, t] of Object.entries(M.tools)) {
    assert.ok(M.human.anims[t.anim], `${tool}: no anim ${t.anim}`);
    assert.ok(M.sprites[t.prop] || M.strips[t.prop], `${tool}: no prop ${t.prop}`); // Agent/Task: the table; its subagents are apprentices (Task 70)
  }
});

test('strips point at sheets, sprites at the tileset, frames fit the anchor and hitbox', () => {
  for (const s of Object.values(M.strips)) assert.ok(M.sheets[s.sheet]);
  for (const [k, s] of Object.entries(M.sprites)) assert.ok(M.sheets[s.sheet] && s.w > 0 && s.h > 0, k);
  const { frame: f, anchor: a, hitbox: h } = M.human;
  assert.ok(a.x < f.w && a.y < f.h && h.x + h.w <= f.w && h.y + h.h <= f.h);
  for (const a2 of Object.values(M.human.anims)) assert.ok(a2.path.includes('{layer}') && a2.frames >= 4, a2.path); // walk cycles: 4+ frames
});

test('human.figureH is the drawn villager height the scale uses, inside the padded hitbox', () => {
  assert.equal(M.human.figureH, 18);
  assert.ok(M.human.figureH <= M.human.hitbox.h);
});

// ---- the village generator's part of the manifest (Task 39)
const EDG32 = ['#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633', '#e43b44', '#f77622', '#feae34', '#fee761',
  '#63c74d', '#3e8948', '#265c42', '#193c3e', '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
  '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569'];
// the pack files other than the 1024x1024 tileset, measured once from the pack (a strip is frames x frame size)
const SHEET = {
  bird: [64, 16], smoke: [450, 37], 'smoke.2': [300, 30], 'smoke.3': [540, 21], 'smoke.4': [600, 32], 'smoke.5': [720, 19],
  'animal.chicken': [128, 32], 'animal.cow': [128, 32], 'animal.pig': [128, 32], 'animal.sheep': [128, 32], 'animal.duck': [64, 16],
  'tree.oak': [128, 34], 'tree.fir': [112, 43], 'mill.blades': [1008, 112], 'fire.1': [20, 10], 'fire.2': [32, 12], glint: [42, 7], eyes: [192, 16], 'crop.beetroot.2': [8, 6], 'crop.beetroot.3': [8, 11], 'crop.beetroot.4': [12, 14], 'crop.cabbage.2': [8, 7], 'crop.cabbage.3': [12, 10], 'crop.cabbage.4': [16, 13], 'crop.carrot.2': [6, 7], 'crop.carrot.3': [8, 10], 'crop.carrot.4': [10, 13], 'crop.cauliflower.2': [8, 8], 'crop.cauliflower.3': [10, 11], 'crop.cauliflower.4': [12, 12], 'crop.kale.2': [6, 8], 'crop.kale.3': [10, 9], 'crop.kale.4': [14, 11], 'crop.parsnip.2': [8, 7], 'crop.parsnip.3': [8, 8], 'crop.parsnip.4': [10, 14], 'crop.potato.2': [8, 8], 'crop.potato.3': [8, 11], 'crop.potato.4': [11, 15], 'crop.pumpkin.2': [9, 9], 'crop.pumpkin.3': [12, 11], 'crop.pumpkin.4': [12, 14], 'crop.radish.2': [8, 7], 'crop.radish.3': [8, 10], 'crop.radish.4': [12, 15], 'crop.sunflower.2': [11, 9], 'crop.sunflower.3': [11, 13], 'crop.sunflower.4': [13, 19], 'crop.wheat.2': [11, 10], 'crop.wheat.3': [13, 14], 'crop.wheat.4': [13, 16],
  'flat.mushroomBlue1': [64, 16], 'flat.mushroomBlue2': [64, 16], 'flat.mushroomBlue3': [64, 16], 'flat.mushroomRed': [64, 16],
  'crop.beetroot.5': [16, 16], 'crop.cabbage.5': [12, 11], 'crop.carrot.5': [12, 12], 'crop.cauliflower.5': [12, 12], 'crop.kale.5': [14, 11],
  'crop.parsnip.5': [14, 14], 'crop.potato.5': [10, 10], 'crop.pumpkin.5': [12, 14], 'crop.radish.5': [12, 15], 'crop.sunflower.5': [13, 16],
  'crop.wheat.5': [13, 13], 'decal.soil0': [16, 12], 'decal.soil1': [16, 12], 'decal.soil3': [16, 12], 'decal.soil4': [16, 12], 'prop.log': [11, 11],
};

test('every sprite and strip fits inside its sheet, and so does every recipe tile', () => {
  for (const [k, s] of Object.entries(M.sprites)) {
    const [w, h] = s.sheet === 'tiles' ? [1024, 1024] : SHEET[s.sheet] ?? assert.fail(`${k}: no size for sheet ${s.sheet}`);
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= w && s.y + s.h <= h && (s.foot ?? s.h) <= s.h, k);
  }
  for (const [k, s] of Object.entries(M.strips)) assert.deepEqual(SHEET[s.sheet], [s.w * s.frames, s.h], k);
  const B = M.buildings, f = B.flat;
  for (const y0 of Object.values(B.y0)) {
    assert.ok(B.hut.x + B.hut.w <= 1024 && y0 + B.hut.dy + B.hut.h <= 1024);
    for (const [x, w] of Object.values(f.cols)) for (const dy of [f.ridge.dy, ...Object.values(f.roof), ...Object.values(f.wall)]) assert.ok(x + w <= 1024 && y0 + dy + 16 <= 1024);
  }
});

test('the island, path and fence tiles are all there, and the cliff rows per profile', () => {
  for (const c of ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br', 'cliff1.l', 'cliff1.m', 'cliff1.r', 'cliff2.l', 'cliff2.m', 'cliff2.r', 'grass', 'grass1', 'grass2', 'grass3', 'sea']) assert.ok(M.sprites[`island.${c}`], c);
  for (const c of ['dirt1', 'dirt2', 'dirt3', 'dirt4', 'dirt5', 'dirt6', 'top', 'bottom', 'left', 'right']) assert.ok(M.sprites[`path.${c}`], c);
  for (const c of ['gate', 'run', 'side', 'tl', 'tr', 'bl', 'br']) assert.ok(M.sprites[`fence.${c}`] && measure.size(`fence.${c}`).footprint, c);
  assert.deepEqual(M.island.cliffRows, { deep: 2, shallow: 1 });
});

test('every building recipe yields its documented size, in every roof color', () => {
  for (const roof of Object.keys(M.buildings.y0)) {
    for (const b of ['hut', 'hut-door', 'mill']) { const s = measure.size(`bld.${b}.${roof}`); assert.deepEqual([s.w, s.h], [32, 56], b); }
    for (let n = 1; n <= 4; n++) for (let r = 2; r <= 3; r++) {
      const s = measure.size(`bld.flat-${n}x${r}.${roof}`);
      assert.deepEqual([s.w, s.h, s.foot], [16 + 16 * n, 24 + 16 * r, 24 + 16 * r], `flat-${n}x${r}`);
    }
  }
  assert.equal(measure.size('bld.flat-5x2.orange'), undefined);
  assert.equal(measure.size('bld.gable.orange'), undefined);
  assert.equal(M.buildings.mill.blades.name, 'mill.blades'); assert.ok(M.strips['mill.blades']);
});

test('door ramps: the kit has its 3 reds, and every group color a ramp of 3 EDG32 colors', () => {
  assert.deepEqual(M.doors.kit, ['#f6757a', '#e43b44', '#a22633']);
  for (const c of PALETTE) {
    const r = M.doors.ramps[c];
    assert.ok(r && r.length === 3 && r.every((x) => EDG32.includes(x)), `door ramp of ${c}`);
  }
  assert.equal(M.roofs['#56B4E9'].swap['#32dce8'], '#12a2d5');
});

test('the recolored blue roofs (#0072B2, #BBBBBB) land on EDG32 only, and keep 4 tones like the hut (Task 49)', () => {
  for (const c of ['#0072B2', '#BBBBBB']) {
    const out = Object.values(M.roofs[c].swap);
    assert.ok(out.every((x) => EDG32.includes(x)), c);
    assert.equal(new Set(out).size, 4, c);
  }
});

test('footprints: buildings their width x 12, props their base, flats and blades none', () => {
  assert.deepEqual(measure.size('bld.hut.orange').footprint, { dx: -15, dy: -12, w: 30, h: 12 });
  assert.deepEqual(measure.size('prop.crates3').footprint, { dx: -15, dy: -7, w: 30, h: 7 });
  assert.deepEqual(measure.size('tree.oak').footprint, { dx: -5, dy: -6, w: 10, h: 5 });
  assert.deepEqual(measure.size('animal.cow').footprint, { dx: -6, dy: -4, w: 12, h: 4 });
  assert.deepEqual(measure.size('crop.wheat.5').footprint, { dx: -3, dy: -3, w: 6, h: 3 });
  assert.deepEqual(measure.size('fence.side').footprint, { dx: -3, dy: -14, w: 6, h: 16 });
  assert.equal(measure.size('flat.daisy').footprint, null);
  assert.equal(measure.size('mill.blades').footprint, null);
  for (const k of [...Object.keys(M.sprites), ...Object.keys(M.strips)]) {
    if (['prop', 'tree', 'crop', 'animal', 'fence'].includes(k.split('.')[0])) assert.ok(measure.size(k).footprint, k);
  }
});

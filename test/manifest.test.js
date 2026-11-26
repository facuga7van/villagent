// assets/manifest.json is data the scene trusts blindly: every name it points at must exist in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PALETTE } from '../src/shared/palette.js';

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
    assert.ok(t.prop === 'apprentice' || M.sprites[t.prop] || M.strips[t.prop], `${tool}: no prop ${t.prop}`);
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

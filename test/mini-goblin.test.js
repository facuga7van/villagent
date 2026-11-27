// Task 70: the apprentice's pixel map (tools/mini-goblin.json) and what tools/mini-goblin.mjs builds from it. No pack
// pixels needed: the strips themselves are generated next to the pack (gitignored).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DATA, build } from '../tools/mini-goblin.mjs';
import { SPRITE } from '../src/shared/apprentices.js';

const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));

test('the map: every row the same width, every key in the palette, palette colors are hex', () => {
  const rows = [...DATA.head, ...Object.values(DATA.body).flat()], w = DATA.head[0].length;
  for (const r of rows) {
    assert.equal(r.length, w, r);
    for (const k of r) assert.ok(k === '.' || k in DATA.palette, `${k} in ${r}`);
  }
  for (const c of Object.values(DATA.palette)) assert.match(c, /^#[0-9a-f]{6}$/);
});

test('idle, walk and doing at the villager\'s frame counts (same timing), and the manifest says so', () => {
  const f = build();
  for (const a of ['idle', 'walk', 'doing']) {
    assert.equal(f[a].length, M.human.anims[a].frames, a);
    assert.equal(M.goblin.anims[a].frames, f[a].length, a);
    assert.equal(M.goblin.anims[a].path, `spr_${a}_strip${f[a].length}.png`, a);
  }
  assert.deepEqual([M.goblin.frame, M.goblin.anchor], [DATA.frame, DATA.anchor]);
  assert.ok(M.goblin.root && !M.goblin.root.startsWith(M.root), 'its own root, outside the pack');
});

test('about 2/3 of the villager or less, and SPRITE covers every pixel of every frame (the hit and the placement box)', () => {
  const box = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
  for (const frames of Object.values(build())) for (const rows of frames) {
    assert.equal(rows.length, DATA.frame.h); assert.equal(rows[0].length, DATA.frame.w);
    rows.forEach((r, y) => [...r].forEach((k, x) => { if (k !== '.') Object.assign(box, { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) }); }));
  }
  const h = DATA.head.length + DATA.body.idle.length;
  assert.ok(h >= 10 && h <= Math.round((M.human.figureH * 2) / 3), `height ${h} vs villager ${M.human.figureH}`);
  const a = DATA.anchor;
  assert.ok(box.x0 - a.x >= SPRITE.dx && box.x1 - a.x < SPRITE.dx + SPRITE.w, `x ${box.x0 - a.x}..${box.x1 - a.x}`);
  // the walk's 1 px rise may stick out of the top: a box for the standing figure
  assert.ok(box.y0 - a.y >= SPRITE.dy - 1 && box.y1 - a.y < SPRITE.dy + SPRITE.h, `y ${box.y0 - a.y}..${box.y1 - a.y}`);
  assert.equal(box.y1, a.y - 1, 'the feet on the row above the anchor, like the pack');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPRITES, stateWord, markTitle, pathOf } from '../src/renderer/glyphs.js';
import { GLYPH } from '../src/shared/palette.js';

test('one grid: every state has a 7x7 sprite, every sprite is rectangular', () => {
  for (const k of Object.keys(GLYPH)) assert.ok(SPRITES[k], k);
  for (const [k, rows] of Object.entries(SPRITES)) {
    assert.equal(rows.length, 7, k);
    assert.ok(rows.every((r) => r.length === rows[0].length && /^[.#]+$/.test(r)), k);
  }
  assert.ok(Object.keys(GLYPH).every((k) => SPRITES[k][0].length === 7));
});

test('pathOf: one rect per run', () => {
  assert.equal(pathOf(['.##', '#.#']), 'M1 0h2v1h-2zM0 1h1v1h-1zM2 1h1v1h-1z');
});

test('state words: never color alone', () => {
  assert.equal(stateWord(undefined), 'dormido');
  assert.equal(stateWord({ state: 'working', tool: 'Bash' }), 'trabajando Bash');
  assert.equal(stateWord({ state: 'working', tool: null }), 'trabajando');
  assert.equal(markTitle('Personal', 'aldea', { state: 'error', error: 'exit 1' }), 'Personal · aldea · error: claude se cerró con un error (código 1)'); // stream l: in words
  assert.equal(markTitle('Personal', 'aldea', { state: 'attn' }), 'Personal · aldea · te necesita');
});

test('title-bar buttons: menu (≡) and close (×) on the same 7x7 grid; the × is not the error glyph', () => {
  for (const k of ['menu', 'close']) {
    assert.equal(SPRITES[k]?.length, 7, k);
    assert.ok(SPRITES[k].every((r) => r.length === 7), k);
  }
  assert.deepEqual(SPRITES.menu.filter((r) => r.includes('#')).length, 3); // three bars
  assert.notDeepEqual(SPRITES.close, SPRITES.error);
  assert.ok(SPRITES.close.every((r, y) => r[y] === '#' && r[6 - y] === '#'), 'both full diagonals');
});

test("Task 50: the '!' is an own 6x14 edit (ink outline, white inside), symmetric; its bubble fills BUBBLE", async () => {
  const { BANG, BANG_BUBBLE } = await import('../src/renderer/glyphs.js');
  const { BUBBLE } = await import('../src/shared/village/geom.js');
  assert.equal(BANG.length, 14);
  assert.ok(BANG.every((r) => r.length === 6 && /^[.ow]+$/.test(r) && r === [...r].reverse().join('')), BANG.join('\n'));
  assert.ok(BANG.join('').includes('w') && BANG.join('').includes('o'));
  // every white pixel is enclosed by ink: no white touches the outside or a clear pixel
  BANG.forEach((r, y) => [...r].forEach((c, x) => {
    if (c !== 'w') return;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok((BANG[y + dy]?.[x + dx] ?? '.') !== '.', `${x},${y}`);
  }));
  // 16x20 box + a 1 px white rim = 18 x 22, + the tail: as wide as BUBBLE, never taller
  assert.equal(BANG_BUBBLE.w, BUBBLE.w);
  assert.ok(BANG_BUBBLE.h <= BUBBLE.h && BANG_BUBBLE.h >= 22);
});

test('Opciones: the toggle box off and on, 7x7, the on one is the off one plus a core', () => {
  const { boxOff, boxOn } = SPRITES;
  assert.ok([boxOff, boxOn].every((g) => g.length === 7 && g.every((r) => r.length === 7)));
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (boxOff[y][x] === '#') assert.equal(boxOn[y][x], '#');
  assert.notDeepEqual(boxOff, boxOn);
});

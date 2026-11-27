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
  assert.equal(markTitle('Personal', 'aldea', { state: 'error', error: 'exit 1' }), 'Personal · aldea · error: exit 1');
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

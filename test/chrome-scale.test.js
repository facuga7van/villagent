import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaleMetrics } from '../src/shared/chrome-scale.js';

// device px at each Windows scale: the art pixel, the letter's, the 7x7 glyph's, the caps' band, the line pitch
test('scale metrics: whole device px at 100/125/150/175/200/300 %', () => {
  const at = (d) => { const m = scaleMetrics(d); return [m.art, m.letter, m.glyph, m.capIn, m.capOut, m.line, m.glyphTop, m.glyphBottom]; };
  assert.deepEqual(at(1), [2, 1, 1, 2, 3, 16, 3, 4]);     // 14 px band, 9 px caps
  assert.deepEqual(at(1.25), [3, 1, 1, 6, 6, 15, 7, 7]);  // 21 px band; a 7 px glyph in 21 rows of art
  assert.deepEqual(at(1.5), [3, 1, 1, 6, 6, 15, 7, 7]);
  assert.deepEqual(at(1.75), [4, 1, 1, 9, 10, 16, 10, 11]);
  assert.deepEqual(at(2), [4, 2, 2, 5, 5, 32, 7, 7]);     // the letter follows the scale: 18 px caps, never 4.5 CSS px
  assert.deepEqual(at(3), [6, 3, 3, 7, 8, 48, 10, 11]);
});

test('scale metrics: the glyph pixel can be a multiple of the letter pixel', () => {
  const m = scaleMetrics(1.25, 2);
  assert.equal(m.glyph, 2);
  assert.equal(m.glyphTop + m.glyphBottom, 7 * (3 - 2));
  assert.deepEqual([scaleMetrics(1, 2).glyphTop, scaleMetrics(1, 2).glyphBottom], [0, 0]); // 100 %: the art pixel itself
});

test('scale metrics: every band sums back to the 7 art rows it replaces', () => {
  for (const d of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]) {
    const m = scaleMetrics(d);
    assert.equal(m.capIn + 9 * m.letter + m.capOut, 7 * m.art, `caps at ${d}`);
    assert.equal(m.glyphTop + 7 * m.glyph + m.glyphBottom, 7 * m.art, `glyph at ${d}`);
    assert.ok(m.line % m.art === 0 && m.line >= 15 * m.letter, `line at ${d}`);
    assert.ok(m.capIn >= 0 && m.glyphTop >= 0, `non-negative at ${d}`);
  }
});

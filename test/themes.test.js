// World themes (stream x): the graded theme (an OKLab step per color), what is never recolored, the theme x moment
// composition and the UI palette. Pure (src/shared/themes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, THEME_IDS, themeOf, nearest32, sceneColor, graded, recolors, uiVars, EDG32 } from '../src/shared/themes.js';

const DF = themeOf('dark-fantasy'), C = themeOf('classic');
const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
const NIGHT = M.ambience.moments.night;
const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
const lum = (h) => 0.2126 * ch(h, 0) + 0.7152 * ch(h, 1) + 0.0722 * ch(h, 2);
const sat = (h) => { const c = [0, 1, 2].map((i) => ch(h, i)); return Math.max(...c) - Math.min(...c); };
const hue = (h) => { const [r, g, b] = [0, 1, 2].map((i) => ch(h, i)); return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b); };
const MOMENTS = ['morning', 'day', 'dusk', 'night'];
const GRASS = '#63c74d', WOOD = '#e4a672', ROOF = '#ef9734', INK = '#181425';

test('only implemented themes are listed, classic first; an unknown id is classic', () => {
  assert.deepEqual(THEME_IDS, ['classic', 'dark-fantasy']);
  assert.equal(themeOf('cyberpunk'), THEMES.classic);
  assert.equal(themeOf(undefined), THEMES.classic);
});

test('nearest32: an ENDESGA 32 color is itself, a pack off-tone snaps to its nearest', () => {
  assert.equal(EDG32.length, 32);
  for (const e of EDG32) assert.equal(nearest32(e), e);
  assert.equal(nearest32('#64c84e'), '#63c74d');
  assert.equal(nearest32('#e8ac7d'), '#e4a672');
});

test('classic composition is today\'s remap: the season\'s crowns, then the moment, on the nearest ENDESGA 32', () => {
  assert.equal(sceneColor(C, '#63c74d', {}), '#63c74d');
  assert.equal(sceneColor(C, '#64c84e', {}), '#64c84e');                       // day: the pack untouched
  assert.equal(sceneColor(C, '#64c84e', { light: NIGHT }), NIGHT['#63c74d']);   // night: flattened, as before
  const autumn = M.ambience.seasons.autumn.crowns;
  assert.equal(sceneColor(C, '#63c74d', { crowns: autumn }), '#f77622');
  assert.equal(sceneColor(C, '#63c74d', { crowns: autumn, light: NIGHT }), NIGHT['#f77622']);
});

test('dark fantasy: the world darker but with color (wood and roofs never grey), the pack\'s shading kept', () => {
  for (const h of [GRASS, WOOD, ROOF]) assert.ok(lum(graded(DF, h)) < lum(h) * 0.7, `${h} darker: ${graded(DF, h)}`);
  for (const h of [WOOD, ROOF]) assert.ok(sat(graded(DF, h)) >= 20, `${h} keeps its color: ${graded(DF, h)}`);
  assert.ok(sat(graded(DF, ROOF)) / sat(ROOF) < sat(graded(DF, WOOD)) / sat(WOOD), 'the loud roof gives more than the wood');
  assert.notEqual(graded(DF, '#58b044'), graded(DF, GRASS));   // two greens stay two shades
  assert.equal(sceneColor(DF, GRASS, { moment: 'dusk' }), graded(DF, GRASS, 'dusk'));
  const autumn = M.ambience.seasons.autumn.crowns;
  assert.equal(sceneColor(DF, GRASS, { crowns: autumn, moment: 'night' }), graded(DF, '#f77622', 'night'));
});

test('dark fantasy at night: moonlit blue-violet, darker than day, the ground still above the ink', () => {
  for (const h of [GRASS, WOOD]) {
    const d = graded(DF, h), n = graded(DF, h, 'night');
    assert.ok(lum(n) < lum(d), `${h} night darker`);
    assert.ok(ch(n, 2) - ch(n, 1) > ch(d, 2) - ch(d, 1), `${h} night bluer: ${d} -> ${n}`);
  }
  for (const m of MOMENTS) assert.ok(lum(graded(DF, GRASS, m)) - lum(graded(DF, INK, m)) >= 24, `${m}: the ground reads against the ink`);
  const g = graded(DF, GRASS, 'night'), w = graded(DF, WOOD, 'night');
  assert.ok(ch(g, 2) > ch(g, 1) && ch(g, 0) > ch(g, 1), `the ground violet: ${g}`);
  assert.ok(ch(w, 0) > ch(w, 2) + 16, `the wood a warm brown, not mauve: ${w}`);
});

test('characters and animals: the ambient light only, their hue kept; red hair stays red; glows toned down', () => {
  for (const h of ['#e8b796', '#e43b44', '#0099db']) {
    const c = graded(DF, h, 'day', 'char');
    assert.ok(Math.abs(hue(c) - hue(h)) < 0.3, `${h} -> ${c}`);   // by day the hue is theirs; the moon tints them like the world
    for (const m of MOMENTS) assert.ok(lum(graded(DF, h, m, 'char')) < lum(h), `${m} ${h} darker`);
  }
  const red = graded(DF, '#e43b44', 'day', 'char');
  assert.ok(ch(red, 0) > 1.8 * ch(red, 1), `red hair reads red: ${red}`);
  assert.ok(sat(graded(DF, '#fee761', 'day', 'animal')) < sat(graded(DF, '#fee761', 'day', 'char')), 'a duck a touch quieter');
  assert.ok(sat(graded(DF, '#7fd8bc', 'night', 'glow')) < sat('#7fd8bc'), 'glow toned');
});

test('never recolored: the "!" bubble and the attention orange in every theme; scene and characters only when graded', () => {
  for (const id of THEME_IDS) {
    const t = themeOf(id);
    assert.equal(recolors(t, 'bang'), false);
    assert.equal(recolors(t, 'attn'), false);
    assert.equal(recolors(t, 'scene'), id !== 'classic');
    assert.equal(recolors(t, 'character'), id !== 'classic');
  }
});

test('UI palette: the theme.css roles a theme swaps, never --attn; classic is theme.css itself', () => {
  const css = fs.readFileSync(new URL('../src/renderer/theme.css', import.meta.url), 'utf8');
  const v = uiVars(C);
  assert.deepEqual(Object.keys(v), ['--bg', '--surface', '--border', '--dim', '--muted', '--text', '--text-strong']);
  for (const [k, c] of Object.entries(v)) assert.match(css, new RegExp(`${k}:\\s*${c}`), k);
  const d = uiVars(DF);
  assert.deepEqual(Object.keys(d), Object.keys(v));
  assert.ok(!Object.keys(d).some((k) => k.startsWith('--attn')));
  assert.notEqual(d['--bg'], v['--bg']);
});

test('dark fantasy: windows always lit in ember, a lit color for each window tone', () => {
  assert.equal(DF.allLit, true);
  assert.deepEqual(Object.keys(DF.lit), ['#fee761', '#feae34', '#f77622']);
  assert.ok(!C.allLit);
});

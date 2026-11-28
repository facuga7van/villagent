// World themes (stream x): the table remap with its fallback, what is never recolored, the theme x moment composition
// and the UI palette. Pure (src/shared/themes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, THEME_IDS, themeOf, nearest32, anchor, base, sceneColor, recolors, uiVars, tableColor, EDG32 } from '../src/shared/themes.js';

const DF = themeOf('dark-fantasy'), C = themeOf('classic');
const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
const NIGHT = M.ambience.moments.night, DUSK = M.ambience.moments.dusk, MORNING = M.ambience.moments.morning;
const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
const lum = (h) => 0.2126 * ch(h, 0) + 0.7152 * ch(h, 1) + 0.0722 * ch(h, 2);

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

test('table remap: an exact key takes its value; any other color the theme color of its nearest ENDESGA 32', () => {
  const [k, v] = Object.entries(DF.table)[0];
  assert.equal(base(DF, k), v);
  const off = '#010203';   // in no table: nearest is the ink
  assert.equal(DF.table[off], undefined);
  assert.equal(base(DF, off), DF.map32['#181425']);
  // the pack's shading survives: two greens with one anchor keep two different theme colors
  const greens = Object.keys(DF.table).filter((h) => nearest32(h) === '#63c74d');
  assert.ok(greens.length > 1 && new Set(greens.map((h) => base(DF, h))).size > 1, 'grass shades flattened');
  // classic has no table: every color is itself
  assert.equal(base(C, '#64c84e'), '#64c84e');
});

test('the committed table is the formula (the mockup\'s OKLab anchor + light offset) for every color it holds', () => {
  const bad = Object.entries(DF.table).filter(([k, v]) => tableColor(DF.map32, k) !== v);
  assert.deepEqual(bad.slice(0, 5), []);
  assert.ok(Object.keys(DF.table).length > 400, 'the table covers the pack');
});

test('classic composition is today\'s remap: the season\'s crowns, then the moment, on the nearest ENDESGA 32', () => {
  assert.equal(sceneColor(C, '#63c74d', {}), '#63c74d');
  assert.equal(sceneColor(C, '#64c84e', {}), '#64c84e');                       // day: the pack untouched
  assert.equal(sceneColor(C, '#64c84e', { light: NIGHT }), NIGHT['#63c74d']);   // night: flattened, as before
  const autumn = M.ambience.seasons.autumn.crowns;
  assert.equal(sceneColor(C, '#63c74d', { crowns: autumn }), '#f77622');
  assert.equal(sceneColor(C, '#63c74d', { crowns: autumn, light: NIGHT }), NIGHT['#f77622']);
});

test('themed composition: the theme table first, then the moment as the same step inside the theme\'s 32', () => {
  const s = Object.keys(DF.table).find((h) => anchor(h) === '#63c74d');
  assert.equal(sceneColor(DF, s, {}), DF.table[s]);   // day = the table
  // night moves #63c74d to #265c42: the theme color moves by map32[#265c42] - map32[#63c74d]
  const d = [0, 1, 2].map((i) => ch(DF.map32['#265c42'], i) - ch(DF.map32['#63c74d'], i));
  const want = '#' + [0, 1, 2].map((i) => Math.max(0, Math.min(255, ch(DF.table[s], i) + d[i])).toString(16).padStart(2, '0')).join('');
  assert.equal(sceneColor(DF, s, { light: NIGHT }), want);
  // shading survives the night too
  const greens = Object.keys(DF.table).filter((h) => anchor(h) === '#63c74d');
  assert.ok(new Set(greens.map((h) => sceneColor(DF, h, { light: NIGHT }))).size > 1);
  // a color the moment leaves alone stays the table's
  const kept = Object.keys(DF.table).find((h) => !(anchor(h) in DUSK));
  assert.equal(sceneColor(DF, kept, { light: DUSK }), DF.table[kept]);
});

test('the moment step comes from the row the table used: the roof orange #e5a74c stays a grey at night, never a teal', () => {
  assert.equal(anchor('#e5a74c'), '#e4a672');           // OKLab: a path tone, though its RGB nearest is #feae34
  const n = sceneColor(DF, '#e5a74c', { light: NIGHT }), [r, g, b] = [0, 1, 2].map((i) => ch(n, i));
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 24, `${n} is no grey`);
});

test('dark fantasy stays readable at every moment: its night ground never falls to the ink', () => {
  const ground = Object.keys(DF.table).filter((h) => ['#63c74d', '#3e8948', '#e4a672', '#c28569'].includes(nearest32(h)));
  for (const [name, light] of [['morning', MORNING], ['day', {}], ['dusk', DUSK], ['night', NIGHT]]) {
    const mean = ground.reduce((s, h) => s + lum(sceneColor(DF, h, { light, ...(DF.moments?.[name] && { light: DF.moments[name] }) })), 0) / ground.length;
    assert.ok(mean - lum(DF.map32['#181425']) >= 24, `${name}: ground ${mean.toFixed(1)} against the ink`);
  }
});

test('never recolored: the "!" bubble and the attention orange in every theme; characters only with recolorCharacters', () => {
  for (const id of THEME_IDS) {
    const t = themeOf(id);
    assert.equal(recolors(t, 'bang'), false);
    assert.equal(recolors(t, 'attn'), false);
    assert.equal(recolors(t, 'scene'), id !== 'classic');
    assert.equal(recolors(t, 'character'), !!t.recolorCharacters);
  }
  assert.equal(DF.recolorCharacters, false);
  const sepia = { ...DF, recolorCharacters: true };
  assert.equal(recolors(sepia, 'character'), true);
  assert.equal(recolors(sepia, 'bang'), false);
  assert.equal(recolors(sepia, 'attn'), false);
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

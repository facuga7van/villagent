// World themes (stream x; winter and halloween: stream b-themes): the graded theme (an OKLab step per color), what is never recolored, the theme x moment
// composition and the UI palette. Pure (src/shared/themes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { THEMES, THEME_IDS, themeOf, nearest32, sceneColor, graded, recolors, uiVars, EDG32 } from '../src/shared/themes.js';

const DF = themeOf('dark-fantasy'), C = themeOf('classic'), WI = themeOf('winter'), HW = themeOf('halloween');
const M = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
const NIGHT = M.ambience.moments.night;
const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
const lum = (h) => 0.2126 * ch(h, 0) + 0.7152 * ch(h, 1) + 0.0722 * ch(h, 2);
const sat = (h) => { const c = [0, 1, 2].map((i) => ch(h, i)); return Math.max(...c) - Math.min(...c); };
const hue = (h) => { const [r, g, b] = [0, 1, 2].map((i) => ch(h, i)); return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b); };
const MOMENTS = ['morning', 'day', 'dusk', 'night'];
const GRASS = '#63c74d', WOOD = '#e4a672', ROOF = '#ef9734', INK = '#181425';

test('only implemented themes are listed, classic first; an unknown id is classic', () => {
  assert.deepEqual(THEME_IDS, ['classic', 'dark-fantasy', 'winter', 'halloween']);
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
  assert.ok(ch(w, 0) > ch(w, 2) + 14, `the wood a warm brown, not mauve: ${w}`);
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

// ---- stream b-themes ----
const PINE = '#2e6635', GREEN_ROOF = '#61904b', PUMPKIN = '#f77622';
const chroma = (h) => { const c = [0, 1, 2].map((i) => ch(h, i)); return Math.max(...c) - Math.min(...c); };

test('winter: the grass is snow (light, near neutral, a touch blue), the shaded crowns stay evergreen, a green roof stays green', () => {
  for (const m of ['morning', 'day']) {
    const g = graded(WI, GRASS, m);
    assert.ok(lum(g) > 170 && chroma(g) <= 24, `${m} snow: ${g}`);   // a soft overcast white: the "!" stays the most salient
  }
  const day = graded(WI, GRASS);
  assert.ok(ch(day, 2) >= ch(day, 0), `day snow cool: ${day}`);
  const pine = graded(WI, PINE);
  assert.ok(lum(pine) < 90 && ch(pine, 1) > ch(pine, 0), `evergreen: ${pine}`);
  const roof = graded(WI, GREEN_ROOF, 'day', 'building');
  assert.ok(lum(roof) < 140 && ch(roof, 1) > ch(roof, 0) && ch(roof, 1) > ch(roof, 2), `the green roof a quiet green, not snow: ${roof}`);
  assert.notEqual(graded(WI, '#51ac69'), graded(WI, GRASS));   // two snow shades stay two
  assert.equal(WI.season, 'winter');
  assert.equal(WI.crowns, false);
  assert.equal(WI.roofSnow, true);
});

test('winter at night: moonlit blue snow, darker than day, still the lightest ground; warm accents never neon', () => {
  const d = graded(WI, GRASS), n = graded(WI, GRASS, 'night');
  assert.ok(lum(n) < lum(d) * 0.6 && ch(n, 2) > ch(n, 0) + 30, `blue night snow: ${n}`);
  for (const m of MOMENTS) assert.ok(lum(graded(WI, GRASS, m)) - lum(graded(WI, WOOD, m)) > 10, `${m}: snow above the trodden paths`);
  for (const m of MOMENTS) assert.ok(chroma(graded(WI, PUMPKIN, m)) < 110, `${m}: an orange quiet in the snow`);
  const dusk = graded(WI, GRASS, 'dusk');
  assert.ok(ch(dusk, 0) > ch(dusk, 2) - 6, `dusk snow takes the warm light: ${dusk}`);
});

test('halloween: a sickly green ground, orange that reads orange, violet darks, a darker night', () => {
  const g = graded(HW, GRASS);
  assert.ok(ch(g, 1) > ch(g, 0) && ch(g, 1) > ch(g, 2) && lum(g) < 110, `sickly green ground: ${g}`);
  const p = graded(HW, PUMPKIN);
  assert.ok(ch(p, 0) > ch(p, 1) * 1.4 && ch(p, 1) > ch(p, 2) * 1.2, `a pumpkin orange, not brick: ${p}`);
  const ink = graded(HW, INK);
  assert.ok(ch(ink, 2) > ch(ink, 1) + 20, `violet darks: ${ink}`);
  const n = graded(HW, GRASS, 'night');
  assert.ok(lum(n) < lum(g), `the night ground darker: ${n}`);
  assert.ok(chroma(graded(HW, ROOF, 'day', 'building')) < chroma(graded(HW, PUMPKIN)), 'a roof quieter than a pumpkin');
  assert.equal(HW.season, 'autumn');
});

test('every graded theme: lit windows (dark fantasy always; v2 winter and halloween at dusk and night only), its UI roles set', () => {
  for (const t of [DF, WI, HW]) {
    assert.equal(t.allLit, true);
    assert.deepEqual(Object.keys(t.lit), ['#fee761', '#feae34', '#f77622']);
    assert.deepEqual(Object.keys(uiVars(t)), Object.keys(uiVars(C)));
  }
  assert.equal(DF.litAt, undefined);
  for (const t of [WI, HW]) assert.deepEqual(t.litAt, ['dusk', 'night']);
});

// ---- v2: the art director's colors (grade.anchors) ----
test('v2 anchors: the art director colors land exactly; a moment without anchors keeps the steps', () => {
  assert.equal(graded(WI, GRASS, 'day'), '#e6eef4');
  assert.equal(graded(WI, GRASS, 'morning'), '#e2e6f0');
  assert.equal(graded(WI, GRASS, 'dusk'), '#e3bfae');
  assert.equal(graded(WI, '#ac674d', 'day'), '#7d6c74');
  assert.equal(graded(WI, WOOD, 'day'), '#b8a692');
  assert.equal(graded(WI, '#fbfdff', 'night', 'building'), '#8fa6c4');   // the roof snow catches the moon
  assert.notEqual(graded(WI, '#fbfdff', 'night'), '#8fa6c4');             // only on a roof
  for (const [m, g] of [['morning', '#5f7468'], ['day', '#3f5a48'], ['dusk', '#4a3038'], ['night', '#1c3440']]) assert.equal(graded(HW, GRASS, m), g, m);
  assert.equal(graded(HW, '#ac674d', 'dusk'), '#5a3a38');
  assert.equal(graded(HW, '#ac674d', 'night'), '#2a2a35');
  const bare = { ...WI, grade: { ...WI.grade, anchors: {} } };            // the same theme with no anchors at all
  assert.equal(graded(WI, GRASS, 'night'), graded(bare, GRASS, 'night'));  // the night's ground has none: the steps
  assert.notEqual(graded(bare, GRASS, 'day'), '#e6eef4');                  // the day's has: they decide
});

// stream b-themes review: what shipped stays as it was. Dark fantasy's grade (every who and moment over the pack's colors,
// and its buildings, drawn with its world step: it has no grade.building) and classic's remap, pinned to mvp's output
const COLS = ['#63c74d', '#54b263', '#87cf5e', '#3e8948', '#265c42', '#193c3e', '#2e6635', '#53a641', '#e4a672', '#c28569', '#b86f50', '#733e39', '#3e2731', '#9d573f', '#ac674d',
  '#c58a63', '#5a3737', '#b27760', '#d1b392', '#e1ccca', '#61904b', '#df6a28', '#e23a43', '#9e477e', '#008bc7', '#125b95', '#265532', '#97432a', '#a42633', '#ef9734', '#e5a74c', '#be4a2f',
  '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425', '#fee761', '#feae34', '#f77622', '#e8b796', '#0099db', '#2ce8f5', '#7fd8bc', '#ffe4a8'];
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
test('golden: dark fantasy (its buildings too) and classic draw exactly as on mvp', () => {
  const table = (who) => Object.fromEntries(MOMENTS.map((m) => [`${who}:${m}`, COLS.map((c) => graded(DF, c, m, who))]));
  const df = Object.fromEntries(['world', 'char', 'animal', 'glow'].flatMap((who) => Object.entries(table(who))));
  assert.equal(sha(df), '91f03b809c4da3f3');
  assert.deepEqual(Object.values(table('building')), Object.values(table('world')));
  assert.equal(graded(DF, GRASS, 'day', 'building'), '#354119');
  const classic = MOMENTS.map((m) => COLS.map((c) => sceneColor(C, c, { light: M.ambience.moments[m] ?? {}, crowns: M.ambience.seasons.autumn.crowns, moment: m })));
  assert.equal(sha(classic), '1b822ffa59a2eebf');
});

test('v2 winter: the snow is never a neutral grey and its shadows are blue (morning, day); the night as shipped', () => {
  for (const m of ['morning', 'day']) for (const h of ['#4ea647', '#51ac69', '#54b263']) {
    const c = graded(WI, h, m);
    assert.ok(ch(c, 2) - ch(c, 0) >= 12, `${m} ${h} blue shadow: ${c}`);
  }
  assert.equal(graded(WI, GRASS, 'night'), '#42586f');
});

test('v2 halloween: nothing warm in the world brighter than the pumpkin; at night slate-cyan (not violet, not emerald); roofs plum-umber', () => {
  for (const m of MOMENTS) {
    const P = lum(graded(HW, PUMPKIN, m));
    for (const h of ['#f77622', '#feae34', '#d77643', '#be4a2f', '#e4a672', '#c28569', '#b86f50', '#ef9734']) {
      const c = graded(HW, h, m);   // a saturated warm (red well over blue): never brighter than that moment's pumpkin
      if (ch(c, 0) > ch(c, 2) + 60) assert.ok(lum(c) <= P + 2, `${h} ${m}: ${c} brighter than the pumpkin`);
    }
  }
  const n = graded(HW, GRASS, 'night'), d = graded(DF, GRASS, 'night'), c = sceneColor(C, GRASS, { light: NIGHT });
  assert.ok(ch(n, 1) > ch(n, 0) + 20 && ch(d, 0) > ch(d, 1), `teal ${n} vs dark fantasy violet ${d}`);
  assert.ok(ch(n, 2) >= ch(n, 1) && ch(c, 1) > ch(c, 2) + 15, `v3 slate-cyan ${n} vs classic's emerald ${c}`);
  for (const m of MOMENTS) for (const h of ['#df6a28', '#be4a2f', '#e23a43', '#c58a63']) {
    const r = graded(HW, h, m, 'building');   // v3: plum-umber, never pink or magenta
    assert.ok(ch(r, 0) >= ch(r, 2) - 6 && ch(r, 1) >= ch(r, 2) - 14, `${h} ${m}: ${r}`);
  }
});

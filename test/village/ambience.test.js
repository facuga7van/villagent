// Time of day and seasons (src/shared/village/ambience.js, plan Task 52). Local time, as the system clock gives it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { moment, season, nextChange, hemisphereOf, ambienceOf, MOMENTS } from '../../src/shared/village/ambience.js';

const at = (s) => new Date(s);   // no zone: local time

test('moment: morning 6-10, day 10-18, dusk 18-21, night 21-6, at the boundaries and across midnight', () => {
  const cases = [['05:59', 'night'], ['06:00', 'morning'], ['09:59', 'morning'], ['10:00', 'day'], ['17:59', 'day'], ['18:00', 'dusk'], ['20:59', 'dusk'], ['21:00', 'night'], ['23:59', 'night'], ['00:00', 'night']];
  for (const [hm, want] of cases) assert.equal(moment(at(`2026-07-01T${hm}:00`)), want, hm);
});

test('season by month: south Dec-Feb summer, Mar-May autumn, Jun-Aug winter, Sep-Nov spring; north the other way; across New Year', () => {
  const south = ['summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter', 'winter', 'winter', 'spring', 'spring', 'spring', 'summer'];
  const flip = { summer: 'winter', winter: 'summer', autumn: 'spring', spring: 'autumn' };
  for (let m = 0; m < 12; m++) {
    const d = new Date(2026, m, 15, 12);
    assert.equal(season(d, 'south'), south[m], `${m}`);
    assert.equal(season(d, 'north'), flip[south[m]], `${m}`);
  }
  assert.equal(season(at('2026-12-31T23:59:59'), 'south'), 'summer');
  assert.equal(season(at('2027-01-01T00:00:00'), 'north'), 'winter');
  assert.equal(season(at('2026-03-01T00:00:00'), 'south'), 'autumn');
  assert.equal(season(at('2026-02-28T23:59:59'), 'south'), 'summer');
});

test('nextChange: ms to the next moment boundary or the next month, whichever comes first', () => {
  assert.equal(nextChange(at('2026-07-01T09:59:00')), 60 * 1000);
  assert.equal(nextChange(at('2026-07-01T21:00:00')), 9 * 3600 * 1000);
  assert.equal(nextChange(at('2026-07-31T22:00:00')), 2 * 3600 * 1000);   // midnight starts August
  assert.equal(nextChange(at('2026-12-31T23:30:00')), 30 * 60 * 1000);   // New Year
  for (let h = 0; h < 48; h++) { const d = new Date(2026, 5, 30, h % 24, 17); assert.ok(nextChange(d) > 0 && nextChange(d) <= 9 * 3600 * 1000); }
});

test("hemisphereOf: a January UTC offset larger than July's, or a southern zone's name, is south", () => {
  assert.equal(hemisphereOf('America/Argentina/Buenos_Aires', -180, -180), 'south');
  assert.equal(hemisphereOf('America/Sao_Paulo', -180, -180), 'south');
  assert.equal(hemisphereOf('America/Buenos_Aires', -180, -180), 'south', 'the legacy name this PC reports');
  assert.equal(hemisphereOf('Australia/Sydney', 660, 600), 'south');
  assert.equal(hemisphereOf('America/Santiago', -180, -240), 'south');   // DST in January
  assert.equal(hemisphereOf('Europe/Madrid', 60, 120), 'north');
  assert.equal(hemisphereOf('UTC', 0, 0), 'north');
});

test("ambienceOf: off is always day and summer; on, the clock's moment and the hemisphere's season", () => {
  const d = at('2026-07-01T22:00:00');
  assert.deepEqual(ambienceOf(d, { ambience: false, hemisphere: 'south' }), { moment: 'day', season: 'summer' });
  assert.deepEqual(ambienceOf(d, { ambience: true, hemisphere: 'south' }), { moment: 'night', season: 'winter' });
  assert.deepEqual(ambienceOf(d, { ambience: true, hemisphere: 'north' }), { moment: 'night', season: 'summer' });
  assert.equal(ambienceOf(d, {}).moment, 'night', 'on by default');
});

test('manifest ambience: maps inside ENDESGA 32; day changes nothing; autumn turns the oaks', () => {
  const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')), A = M.ambience;
  assert.deepEqual(Object.keys(A.moments).sort(), [...MOMENTS].sort());
  assert.deepEqual(A.moments.day, {});
  for (const m of MOMENTS) for (const [a, b] of Object.entries(A.moments[m])) assert.ok(EDG32.includes(a) && EDG32.includes(b), `${m}: ${a} -> ${b}`);
  for (const [s, v] of Object.entries(A.seasons)) for (const [a, b] of Object.entries(v.crowns ?? {})) assert.ok(EDG32.includes(a) && EDG32.includes(b), `${s}: ${a} -> ${b}`);
  assert.deepEqual(A.seasons.autumn.crowns, { '#63c74d': '#f77622', '#3e8948': '#d77643', '#265c42': '#be4a2f' });
});

// the light of each moment, measured on the palette (relative luminance, chroma = max - min, warmth = red - blue)
const EDG32 = ['#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633', '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
  '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], chroma = (c) => Math.max(...c) - Math.min(...c), warmth = (c) => c[0] - c[2];
const LIGHT = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')).ambience.moments;
const lit = (m, h) => rgb(LIGHT[m][h] ?? h);
// the dirt of the paths, the walls and cliffs, and the orange roof kit
const PATHS_ROOFS = ['#ead4aa', '#e8b796', '#e4a672', '#c28569', '#b86f50', '#733e39', '#feae34', '#f77622', '#d77643', '#be4a2f'];

test('night is darker and cooler: never brighter, and a warm color (paths, roofs, cliffs) never more saturated nor warmer than by day', () => {
  for (const h of EDG32) {
    const d = rgb(h), n = lit('night', h);
    assert.ok(lum(n) <= lum(d) + 1e-9, `${h}: brighter at night`);
    if (warmth(d) > 0) assert.ok(chroma(n) <= chroma(d) + 1e-9 && warmth(n) <= warmth(d) + 1e-9, `${h} -> ${LIGHT.night[h]}: more saturated or warmer`);
  }
  for (const h of PATHS_ROOFS) assert.ok(lum(lit('night', h)) < lum(rgb(h)) && chroma(lit('night', h)) < chroma(rgb(h)), `${h}: not darker and greyer at night`);
  // the only bright warm pixels at night are the lamps, the fire and the eyes (drawn raw): any warm color the night map
  // leaves is far below a lit window
  for (const h of EDG32) { const n = lit('night', h); if (warmth(n) > 0.05) assert.ok(lum(n) <= lum(rgb('#fee761')) - 0.25, `${h}: a bright warm pixel at night`); }
});

test('dusk is the warm one and night the cool one: clearly apart; morning a gentle step from day', () => {
  const dist = (a, b) => EDG32.reduce((s, h) => { const p = lit(a, h), q = lit(b, h); return s + Math.abs(lum(p) - lum(q)) + Math.abs(warmth(p) - warmth(q)); }, 0) / EDG32.length;
  const mean = (m, f) => EDG32.reduce((s, h) => s + f(lit(m, h)), 0) / EDG32.length;
  assert.ok(dist('dusk', 'night') >= 0.25, `dusk-night ${dist('dusk', 'night')}`);
  assert.ok(mean('dusk', warmth) > mean('day', warmth) && mean('night', warmth) < mean('day', warmth), 'dusk warmer, night cooler than day');
  assert.ok(mean('night', lum) < mean('dusk', lum) && mean('dusk', lum) < mean('day', lum), 'darker toward night');
  const m = dist('morning', 'day');
  assert.ok(m >= 0.05 && m < dist('dusk', 'day'), `morning-day ${m}`);
});

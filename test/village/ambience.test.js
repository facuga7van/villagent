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

test('manifest ambience: every moment map moves a color one step along an ENDESGA 32 ramp; day changes nothing; crowns stay in the palette', () => {
  const M = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8'));
  const RAMPS = [
    ['#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425'], ['#e8b796', '#e4a672', '#c28569', '#b86f50', '#733e39', '#3e2731', '#181425'],
    ['#ead4aa', '#e4a672', '#d77643', '#be4a2f', '#733e39'], ['#fee761', '#feae34', '#f77622', '#be4a2f', '#733e39'], ['#f6757a', '#e43b44', '#a22633', '#3e2731'],
    ['#ff0044', '#a22633'], ['#b55088', '#68386c', '#3e2731'], ['#2ce8f5', '#0099db', '#124e89', '#262b44'], ['#63c74d', '#3e8948', '#265c42', '#193c3e', '#181425']];
  const step = new Set(RAMPS.flatMap((r) => r.slice(0, -1).map((c, i) => `${c}>${r[i + 1]}`))), pal = new Set(RAMPS.flat());
  const A = M.ambience;
  assert.deepEqual(Object.keys(A.moments).sort(), [...MOMENTS].sort());
  assert.deepEqual(A.moments.day, {});
  for (const m of MOMENTS) for (const [a, b] of Object.entries(A.moments[m])) assert.ok(step.has(`${a}>${b}`), `${m}: ${a} -> ${b}`);
  assert.ok(Object.keys(A.moments.night).length >= Object.keys(A.moments.dusk).length);
  for (const [s, v] of Object.entries(A.seasons)) for (const [a, b] of Object.entries(v.crowns ?? {})) assert.ok(pal.has(a) && pal.has(b), `${s}: ${a} -> ${b}`);
  assert.deepEqual(A.seasons.autumn.crowns, { '#63c74d': '#f77622', '#3e8948': '#d77643', '#265c42': '#be4a2f' });
});

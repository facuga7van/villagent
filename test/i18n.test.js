import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setLang, t, has, resolveLang, TABLE } from '../src/shared/i18n.js';
import { build } from '../src/main/menus.js';
import { PALETTE, GLYPH } from '../src/shared/palette.js';
import { RESUME_FAILED } from '../src/shared/reducer.js';

test('placeholders, plural pair, missing key returns the input', () => {
  setLang('es');
  assert.equal(t('err.noTerm', 't9'), 'no existe: t9');
  assert.equal(t('pending.count', 1), '1 pendiente');
  assert.equal(t('pending.count', 3), '3 pendientes');
  assert.equal(t('no such key'), 'no such key');
  assert.equal(t('toString'), 'toString'); // never a prototype key
  setLang('en');
  assert.equal(t('err.noTerm', 't9'), 'no such terminal: t9');
  assert.equal(t('pending.count', 1), '1 pending');
  setLang('xx'); // unknown: unchanged
  assert.equal(t('menu.close'), 'Close');
  setLang('es');
});

test('resolveLang: auto follows the system, a setting wins', () => {
  assert.equal(resolveLang('auto', 'es-AR'), 'es');
  assert.equal(resolveLang('auto', 'de-DE'), 'en');
  assert.equal(resolveLang('en', 'es-AR'), 'en');
  assert.equal(resolveLang('es', 'en-US'), 'es');
  assert.equal(resolveLang(undefined, 'es'), 'es');
  assert.equal(resolveLang('auto', ''), 'en');
});

test('every key of es exists in en and the reverse, same shape', () => {
  assert.deepEqual(Object.keys(TABLE.es).sort(), Object.keys(TABLE.en).sort());
  for (const k of Object.keys(TABLE.es)) assert.equal(Array.isArray(TABLE.es[k]), Array.isArray(TABLE.en[k]), k);
});

// every literal t('key') / tr('key') in src/, every state word and the resume-failed code are keys in both languages
// (replaces any grep for accents)
test('every key used in src/ exists in both languages', () => {
  const files = fs.readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js'));
  const used = new Set(files.flatMap((f) => [...fs.readFileSync(path.join('src', f), 'utf8').matchAll(/\btr?\(\s*'([^']+)'/g)].map((m) => m[1])));
  for (const s of Object.keys(GLYPH)) used.add(`state.${s}`);
  used.add(RESUME_FAILED); // a code shown as t(error), never a literal call
  assert.ok(used.size > 30, `only ${used.size} keys found`);
  for (const k of used) assert.ok(has(k, 'es') && has(k, 'en'), k);
});

test('every menus.build label is a table key in both languages (data labels aside)', () => {
  const data = (o = {}) => ({
    groups: [{ id: 'g1', name: 'Personal', color: PALETTE[0], order: 0 }, { id: 'g2', name: 'A&B', color: PALETTE[1], order: 1 }],
    terminals: [{ id: 't1', group: 'g1', order: 0, cwd: 'C:/work/x' }, { id: 't2', group: null, order: 0, cwd: 'D:/r&d' }],
    layout: { village: 'bottom' }, ui: { muted: false, projects: {} }, ...o,
  });
  const DATA = new Set(['A&&B', 'Personal', 'D:/r&&d']); // group names and cwds: data, never translated
  const screens = { list: [{ id: 1, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, scaleFactor: 1.25, bounds: { x: 1920, y: 0, width: 864, height: 1536 } }], primary: 1, current: '2' };
  const eight = data({ groups: PALETTE.map((c, i) => ({ id: `g${i + 1}`, name: 'Personal', color: c, order: i, site: i })) });
  const cases = [['island', null, data(), screens], ['island', null, data({ layout: { village: 'top' }, ui: { muted: true, projects: {} } })],
    ['group', 'g1', data()], ['group', 'g2', data()], ['terminal', 't1', data()], ['terminal', 't2', data()], ['plaza', null, data()],
    ['island', null, eight], ['terminal', 't1', eight], ['plaza', null, eight]];
  for (const lang of ['es', 'en']) {
    setLang(lang);
    const walk = (items) => {
      for (const it of items) {
        if (it.type === 'separator') continue;
        if (it.key) { assert.ok(has(it.key, 'es') && has(it.key, 'en'), it.key); assert.equal(it.label, t(it.key, ...(it.args ?? []))); }
        else assert.ok(DATA.has(it.label), `hardcoded label: ${it.label}`);
        if (it.submenu) walk(it.submenu);
      }
    };
    for (const [target, id, d, sc] of cases) walk(build(target, id, d, 'C:/Users/me', sc));
  }
  setLang('en');
  assert.equal(build('island', null, data(), '')[0].label, 'New group');
  setLang('es');
});

// the first-time tips fit ONE line of the default island (the author's vertical 1080 px at 125 %: about 56 m5x7 characters
// across the plate, ~6 px each), so they clear the town there; with the default hotkey, in both languages. The first
// phase's tips-fit measures the real plates
// (two plate lines; first-hide may take three: it says the three ways back, audit first item 12)
test('tips: two lines of 56 characters with Ctrl+Shift+Space, first-hide three (84)', () => {
  for (const l of ['es', 'en']) {
    setLang(l);
    for (const [k, ...a] of [['tip.terminal'], ['tip.terminal.key', 'Ctrl+Shift+Space'], ['tip.attn', 'Ctrl+Shift+Space'], ['tip.attn.nokey'], ['tip.hide'], ['tip.hide.key', 'Ctrl+Shift+Space'], ['tip.drag']]) {
      const s = t(k, ...a);
      const max = k.startsWith('tip.hide') ? 84 : 56;
      assert.ok(s.length <= max, `${l} ${k}: ${s.length} > ${max}: ${s}`);
    }
  }
  setLang('es');
});

// audit first item 17: the Spanish table is neutral. Voseo (podés, tocá, elegí...) and regionalisms (acá, bajar, pulsar,
// achicar...) fail here; the few words that end like a voseo verb and aren't one are listed
test('the es table has no voseo and no regionalisms (neutral Spanish)', () => {
  const OK = new Set(['más', 'después', 'atrás', 'además', 'quizás', 'jamás', 'demás', 'través', 'inglés', 'país', 'interés', 'detrás', 'ahí', 'aquí', 'allí', 'está', 'así', 'aún', 'mié']);
  const REGIONAL = /^(acá|allá|vos|sos|che|dale|bajar|baja|bajando|bajá|pulsar|pulsa|pulsando|achicar|achica|agrandar|arman?|armar|tocar|toca|tocá|fijate|mirá|ordenador|móvil|vale)$/;
  const bad = [];
  for (const [k, v] of Object.entries(TABLE.es)) {
    for (const s of [v].flat()) for (const w of s.toLowerCase().match(/\p{L}+/gu) ?? []) {
      if (REGIONAL.test(w) || (/(ás|és|ís|á|é|í)$/.test(w) && !OK.has(w))) bad.push(`${k}: ${w}`);
    }
  }
  assert.deepEqual(bad, []);
});

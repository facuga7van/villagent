import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SHIFTED, OTHER, accelFor, shortcutRows, markdown } from '../src/shared/shortcuts.js';
import { aldeaKey } from '../src/renderer/keys.js';
import { has } from '../src/shared/i18n.js';

// b1: one table for every key: keys.js reads it, the native menus show it, Opciones' Atajos page lists it
const k = (code) => aldeaKey({ code, ctrlKey: true, shiftKey: true, altKey: false, metaKey: false });

test('keys.js takes exactly the table\'s Ctrl+Shift keys, each to its action', () => {
  for (const s of SHIFTED) assert.deepEqual(k(s.code), [s.action], s.code);
  assert.deepEqual(new Set(SHIFTED.map((s) => s.code)).size, SHIFTED.length); // one action per key
  assert.deepEqual(k('KeyP'), ['switcher']); // a1
  assert.deepEqual(k('KeyI'), ['islandMenu']); // b5
});

test('accelFor: a menu action -> its Electron accelerator; none -> undefined', () => {
  assert.equal(accelFor('close'), 'Ctrl+Shift+W');
  assert.equal(accelFor('reopen'), 'Ctrl+Shift+T');
  assert.equal(accelFor('settings'), 'Ctrl+Shift+,');
  assert.equal(accelFor('mute'), 'Ctrl+Shift+M');
  assert.equal(accelFor('mini'), undefined); // Ctrl+Shift+H is gone
  assert.equal(accelFor('newPick'), 'Ctrl+Shift+O');
  assert.equal(accelFor('rename'), undefined);
  assert.equal(accelFor(undefined), undefined);
});

test('the Atajos page: every table key, then the two global hotkeys as set (busy ones say so); all labels translated', () => {
  const ui = { hotkey: 'Ctrl+Shift+Space', hotkeyNew: 'Super+Shift+N' };
  const r = shortcutRows(ui, { hotkey: { ok: true }, hotkeyNew: { ok: false } });
  assert.equal(r.length, SHIFTED.length + OTHER.length + 2);
  assert.ok(r.every((x) => x.kind === 'key' && has(x.label, 'es') && has(x.label, 'en')));
  assert.deepEqual(r.find((x) => x.id === 'k-close').value, 'Ctrl+Shift+W');
  assert.deepEqual(r.find((x) => x.id === 'k-last').value, 'Ctrl+9');
  const g = r.slice(-2);
  assert.deepEqual(g.map((x) => [x.id, x.value, !!x.warn]), [['g-hotkey', 'Ctrl+Shift+Space', false], ['g-hotkeyNew', 'Win+Shift+N', true]]);
  assert.equal(g[1].note, 'set.hotkey.busy');
});

test('the README tables are the ones the table writes (node tools/shortcuts-md.mjs)', () => {
  const readme = fs.readFileSync('README.md', 'utf8').replaceAll('\r\n', '\n'); // a CRLF checkout (core.autocrlf) reads the same
  for (const lang of ['en', 'es']) {
    const m = new RegExp(`<!-- shortcuts:${lang} -->\\n([\\s\\S]*?)<!-- /shortcuts:${lang} -->`).exec(readme);
    assert.ok(m, lang);
    assert.equal(m[1], markdown(lang), lang);
  }
});

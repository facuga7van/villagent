import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, rows, stepValue, nextStop, volumeAt } from '../src/shared/settings.js';
import { has } from '../src/shared/i18n.js';

const UI = { language: 'auto', hotkey: 'Ctrl+Shift+Space', closeOnBlur: false, notify: true, windowMode: false, muted: false, volume: 100, muteFullscreen: false,
  motion: true, villagerSize: 'normal', hideFullscreen: true, fontSize: 14, updates: true };
const INFO = { login: { available: true, on: false }, hotkey: { accel: 'Ctrl+Shift+Space', ok: true } };
const by = (tab, ui = UI, info = INFO) => Object.fromEntries(rows(tab, ui, info).map((r) => [r.id, r]));

test('four tabs; General and Sonido have their rows, with the values from ui and main', () => {
  assert.deepEqual(TABS, ['general', 'island', 'sound', 'about']);
  assert.deepEqual(rows('general', UI, INFO).map((r) => r.id), ['language', 'hotkey', 'login', 'closeOnBlur', 'notify', 'windowMode']);
  assert.deepEqual(rows('sound', UI, INFO).map((r) => r.id), ['muted', 'volume', 'muteFullscreen']);
  const g = by('general', { ...UI, language: 'en', closeOnBlur: true, windowMode: true }, { ...INFO, login: { available: true, on: true } });
  assert.deepEqual([g.language.value, g.closeOnBlur.value, g.notify.value, g.windowMode.value, g.login.value], ['en', true, true, true, true]);
  assert.deepEqual(g.language.options.map((o) => o.value), ['auto', 'es', 'en']);
  assert.equal(g.windowMode.note, 'set.windowMode.help');
  assert.deepEqual(by('sound', { ...UI, volume: 35 }).volume.value, 35);
});

test('Iniciar con Windows: greyed out with its reason when main says it is unavailable (dev, portable)', () => {
  const g = by('general', UI, { ...INFO, login: { available: false, on: false } });
  assert.deepEqual([g.login.disabled, g.login.note], [true, 'set.login.off']);
  assert.equal(by('general').login.disabled, false);
});

test('the hotkey row says when another program holds the combination', () => {
  assert.equal(by('general').hotkey.note, null);
  const busy = by('general', UI, { ...INFO, hotkey: { accel: 'Ctrl+Shift+Space', ok: false } }).hotkey;
  assert.deepEqual([busy.value, busy.note, busy.warn], ['Ctrl+Shift+Space', 'set.hotkey.busy', true]);
});

test('every label, option and note is an i18n key in both languages', () => {
  for (const tab of TABS) for (const r of rows(tab, UI, INFO)) {
    for (const k of [r.label, r.note, ...(r.options ?? []).map((o) => o.label)].filter(Boolean)) assert.ok(has(k, 'es') && has(k, 'en'), k);
    assert.ok(has(`set.tab.${tab}`, 'es') && has(`set.tab.${tab}`, 'en'));
  }
});

test('stepValue: arrows move a choice (wrapping) and the volume (5 a step, clamped); Home/End; other keys are not theirs', () => {
  const lang = by('general').language;
  assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Home', 'End'].map((k) => stepValue(lang, k)), ['es', 'en', 'auto', 'en']);
  assert.equal(stepValue({ ...lang, value: 'en' }, 'ArrowRight'), 'auto');
  const vol = (value) => ({ ...by('sound').volume, value });
  assert.deepEqual([stepValue(vol(50), 'ArrowRight'), stepValue(vol(50), 'ArrowLeft'), stepValue(vol(98), 'ArrowRight'), stepValue(vol(3), 'ArrowLeft')], [55, 45, 100, 0]);
  assert.deepEqual([stepValue(vol(50), 'Home'), stepValue(vol(50), 'End')], [0, 100]);
  assert.equal(stepValue(vol(50), 'ArrowUp'), undefined); // Up/Down walk the rows
  assert.equal(stepValue(by('general').notify, 'ArrowRight'), undefined); // a toggle is Space / Enter
});

test('nextStop: Up/Down walk the rows without wrapping, Home/End jump', () => {
  assert.deepEqual(['ArrowDown', 'ArrowUp', 'Home', 'End', 'x'].map((k) => nextStop(2, 5, k)), [3, 1, 0, 4, null]);
  assert.deepEqual([nextStop(4, 5, 'ArrowDown'), nextStop(0, 5, 'ArrowUp')], [4, 0]);
});

test('volumeAt: a point on the track -> 0..100 in steps of 5, clamped', () => {
  assert.deepEqual([volumeAt(0, 200), volumeAt(200, 200), volumeAt(101, 200), volumeAt(-9, 200), volumeAt(999, 200), volumeAt(7, 200)], [0, 100, 50, 0, 100, 5]);
});

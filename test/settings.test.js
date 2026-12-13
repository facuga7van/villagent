import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, rows, stepValue, nextStop, volumeAt } from '../src/shared/settings.js';
import { has } from '../src/shared/i18n.js';

const UI = { language: 'auto', hotkey: 'Ctrl+Shift+Space', hotkeyNew: 'Super+Shift+N', closeOnBlur: 'auto', notify: true, windowMode: false, muted: false, volume: 100, muteFullscreen: false,
  motion: true, villagerSize: 'normal', hideFullscreen: true, fontSize: 14, updates: true };
const INFO = { login: { available: true, on: false }, hotkey: { accel: 'Ctrl+Shift+Space', ok: true }, hotkeyNew: { accel: 'Super+Shift+N', ok: true } };
const by = (tab, ui = UI, info = INFO) => Object.fromEntries(rows(tab, ui, info).map((r) => [r.id, r]));

const INFO_B = { ...INFO, version: '0.3.0', preset: 'normal', fullscreen: true, updates: { off: null, status: 'idle', version: null, percent: 0, error: null, checked: false, notes: null } };
const ids = (tab, ui = UI, info = INFO_B) => rows(tab, ui, info).map((r) => r.id);
const row = (tab, id, ui = UI, info = INFO_B) => rows(tab, ui, info).find((r) => r.id === id);

test('seven tabs; General and Sonido have their rows, with the values from ui and main', () => {
  assert.deepEqual(TABS, ['general', 'island', 'terminal', 'routines', 'sound', 'keys', 'about']);
  // both hotkeys together; stream l's two rows, then the summon choice (r1)
  assert.deepEqual(rows('general', UI, INFO).map((r) => r.id), ['language', 'hotkey', 'hotkeyNew', 'login', 'closeOnBlur', 'notify', 'town', 'islandOnTop', 'windowMode', 'videoCompat', 'autoSleep', 'pasteWarn', 'summonTo']);
  assert.deepEqual(rows('sound', UI, INFO).map((r) => r.id), ['muted', 'volume', 'muteFullscreen', 'soundOn']);
  const g = by('general', { ...UI, language: 'en', closeOnBlur: 'always', windowMode: true }, { ...INFO, login: { available: true, on: true } });
  assert.deepEqual([g.language.value, g.closeOnBlur.value, g.notify.value, g.windowMode.value, g.login.value], ['en', 'always', true, true, true]);
  // stream w: closeOnBlur is a choice, auto first (closes on a landscape monitor); anything else reads as auto
  assert.deepEqual([g.closeOnBlur.kind, g.closeOnBlur.options.map((o) => o.value), by('general', { ...UI, closeOnBlur: undefined }).closeOnBlur.value], ['choice', ['auto', 'always', 'never'], 'auto']);
  for (const o of g.closeOnBlur.options) assert.ok(has(o.label), o.label);
  assert.deepEqual(g.language.options.map((o) => o.value), ['auto', 'es', 'en']);
  assert.equal(g.windowMode.note, 'set.windowMode.help');
  assert.deepEqual([g.pasteWarn.value, by('general', { ...UI, pasteWarn: false }).pasteWarn.value], [true, false]); // unset = on
  assert.deepEqual(by('sound', { ...UI, volume: 35 }).volume.value, 35);
});

// ---- Task 33b ----
test('Isla: island size (the preset main reads, none chosen when custom), villager size, hide on fullscreen, world theme, reduce motion, aging', () => {
  assert.deepEqual(ids('island'), ['islandSize', 'villagerSize', 'ambience', 'hemisphere', 'theme', 'hideFullscreen', 'motion', 'aging']);
  // the aging feature: on by default (a missing key too), a plain ui toggle
  assert.deepEqual([row('island', 'aging').value, row('island', 'aging', { ...UI, aging: false }).value, row('island', 'aging').ui], [true, false, 'aging']);
  const size = row('island', 'islandSize');
  assert.deepEqual([size.value, size.op, size.options.map((o) => o.value)], ['normal', 'preset', ['chica', 'normal', 'grande', 'full']]);
  assert.equal(row('island', 'islandSize', UI, { ...INFO_B, preset: null }).value, null);
  assert.deepEqual(row('island', 'villagerSize', { ...UI, villagerSize: 'chico' }).options.map((o) => o.value), ['chico', 'normal', 'grande']);
  assert.equal(row('island', 'villagerSize', { ...UI, villagerSize: 'chico' }).value, 'chico');
  // "Reducir movimiento" on = motion off
  const motion = row('island', 'motion', { ...UI, motion: false });
  assert.deepEqual([motion.value, motion.invert, motion.ui], [true, true, 'motion']);
  assert.equal(row('island', 'motion').value, false);
  const fs = row('island', 'hideFullscreen', UI, { ...INFO_B, fullscreen: false });
  assert.deepEqual([fs.disabled, fs.note], [true, 'set.hideFullscreen.off']);
  assert.equal(row('island', 'hideFullscreen').disabled, false);
  const font = row('terminal', 'fontSize', { ...UI, fontSize: 31 }); // the terminal's font size lives in Terminal now
  assert.deepEqual([font.kind, font.value, stepValue(font, 'ArrowRight'), stepValue({ ...font, value: 32 }, 'ArrowRight'), stepValue({ ...font, value: 8 }, 'ArrowLeft')], ['stepper', 31, 32, 32, 8]);
});

// Task 52's two settings (stream G): ui.ambience (time of day and seasons; off = always day and summer) and
// ui.hemisphere ('auto' | 'south' | 'north': which months are which season), greyed out while ambience is off
test('Isla: time of day and seasons, and the hemisphere its seasons follow', () => {
  const amb = row('island', 'ambience', { ...UI, ambience: true, hemisphere: 'auto' });
  assert.deepEqual([amb.kind, amb.ui, amb.value, amb.note], ['toggle', 'ambience', true, 'set.ambience.help']);
  assert.equal(row('island', 'ambience', { ...UI, ambience: false }).value, false);
  const hemi = row('island', 'hemisphere', { ...UI, ambience: true, hemisphere: 'south' });
  assert.deepEqual([hemi.kind, hemi.ui, hemi.value, hemi.options.map((o) => o.value), hemi.disabled], ['choice', 'hemisphere', 'south', ['auto', 'south', 'north'], false]);
  assert.equal(stepValue(hemi, 'ArrowRight'), 'north');
  assert.equal(row('island', 'hemisphere', { ...UI, ambience: false, hemisphere: 'north' }).disabled, true);
});

// stream x: the world theme (ui.theme), only the implemented ones; none stored = Clásico
test('Isla: the town\'s theme, Clásico or Dark fantasy, applied live (a patch of ui.theme)', () => {
  const t = row('island', 'theme', { ...UI, theme: 'dark-fantasy' });
  assert.deepEqual([t.kind, t.ui, t.value, t.label, t.options.map((o) => o.value), t.disabled], ['choice', 'theme', 'dark-fantasy', 'set.theme', ['classic', 'dark-fantasy', 'winter'], false]);
  assert.deepEqual(t.options.map((o) => o.label), ['set.theme.classic', 'set.theme.dark-fantasy', 'set.theme.winter']);
  assert.equal(row('island', 'theme', UI).value, 'classic');
  assert.equal(row('island', 'theme', { ...UI, theme: 'cyberpunk' }).value, 'classic');
  assert.equal(stepValue(t, 'ArrowRight'), 'winter');
  assert.equal(stepValue(row('island', 'theme', { ...UI, theme: 'winter' }), 'ArrowRight'), 'classic');   // the last wraps to the first
});

test('the hotkey row: recording, then what main answered (taken: which one stays; a refused combination: why)', () => {
  const rec = row('general', 'hotkey', UI, { ...INFO_B, recording: true });
  assert.deepEqual([rec.recording, rec.note, rec.warn], [true, 'set.hotkey.recording', false]);
  const taken = row('general', 'hotkey', UI, { ...INFO_B, hotkeyNote: { key: 'set.hotkey.taken', args: ['Ctrl+Shift+J', 'Ctrl+Shift+Space'] } });
  assert.deepEqual([taken.note, taken.noteArgs, taken.warn], ['set.hotkey.taken', ['Ctrl+Shift+J', 'Ctrl+Shift+Space'], true]);
  assert.equal(row('general', 'hotkey', UI, { ...INFO_B, hotkey: { ok: false } }).note, 'set.hotkey.busy');
});

test('the new-terminal hotkey row (groups design 4.A): its own capture and its own answers, read as Win+Shift+N', () => {
  const idle = row('general', 'hotkeyNew');
  assert.deepEqual([idle.kind, idle.label, idle.value, idle.accel, idle.note, idle.warn], ['hotkey', 'set.hotkeyNew', 'Win+Shift+N', 'Super+Shift+N', 'set.hotkeyNew.hint', false]);
  const rec = { ...INFO_B, recording: 'hotkeyNew' };
  assert.deepEqual([row('general', 'hotkeyNew', UI, rec).recording, row('general', 'hotkey', UI, rec).recording], [true, false]);
  const note = { ...INFO_B, hotkeyNote: { row: 'hotkeyNew', key: 'set.hotkey.taken', args: ['Super+Shift+N', 'Super+Shift+N'] } };
  assert.deepEqual([row('general', 'hotkeyNew', UI, note).note, row('general', 'hotkey', UI, note).note], ['set.hotkey.taken', 'set.hotkey.hint']);
  assert.equal(row('general', 'hotkeyNew', UI, { ...INFO_B, hotkeyNew: { ok: false } }).note, 'set.hotkey.busy');
  assert.equal(row('general', 'hotkey', UI, { ...INFO_B, hotkeyNew: { ok: false } }).note, 'set.hotkey.hint');
});

test('Acerca de: version, the update row by state, the opt-out, data folder, tips, credits, the non-affiliation line', () => {
  assert.deepEqual(ids('about'), ['version', 'update', 'updates', 'data', 'tips', 'feedback', 'creditArt', 'creditFont', 'affiliation']);
  assert.deepEqual([row('about', 'feedback').kind, row('about', 'feedback').go], ['button', 'feedback']); // opens the feedback page
  assert.deepEqual(row('about', 'version').labelArgs, ['0.3.0']);
  const upd = (u) => row('about', 'update', UI, { ...INFO_B, updates: { ...INFO_B.updates, ...u } });
  assert.deepEqual([upd({}).label, upd({}).op, upd({}).disabled], ['set.upd.idle', 'check', false]);
  assert.equal(upd({ checked: true }).label, 'set.upd.none');
  assert.deepEqual([upd({ status: 'available', version: '0.4.0' }).label, upd({ status: 'available', version: '0.4.0' }).labelArgs, upd({ status: 'available' }).op], ['set.upd.available', ['0.4.0'], 'download']);
  assert.deepEqual([upd({ status: 'downloading', version: '0.4.0', percent: 40 }).labelArgs, upd({ status: 'downloading' }).disabled], [['0.4.0', 40], true]);
  assert.deepEqual([upd({ status: 'downloaded' }).op, upd({ status: 'downloaded' }).button], ['install', 'set.upd.restart']);
  assert.deepEqual([upd({ status: 'available', error: 'net' }).note, upd({ status: 'available', error: 'net' }).noteArgs], ['set.upd.error', ['net']]);
  for (const off of ['dev', 'auto']) assert.deepEqual([upd({ off }).label, upd({ off }).disabled], ['set.upd.dev', true]);
  assert.deepEqual([upd({ off: 'opted-out' }).label, upd({ off: 'opted-out' }).disabled], ['set.upd.off', true]);
  // the portable build: the releases page instead of a check, and no opt-out (it never checks)
  const portable = { ...INFO_B, updates: { ...INFO_B.updates, off: 'portable' } };
  assert.deepEqual([row('about', 'update', UI, portable).op, row('about', 'update', UI, portable).label], ['releases', 'set.upd.portable']);
  assert.ok(!ids('about', UI, portable).includes('updates'));
  assert.equal(row('about', 'updates', UI, { ...INFO_B, updates: { ...INFO_B.updates, off: 'dev' } }).disabled, true);
  assert.equal(row('about', 'updates', { ...UI, updates: false }).value, false);
  // tips: nothing to show again = greyed out; else the button empties the list
  assert.equal(row('about', 'tips', { ...UI, tipsSeen: [] }).disabled, true);
  assert.deepEqual(row('about', 'tips', { ...UI, tipsSeen: ['first-attn'] }).put, { tipsSeen: [] });
  // the release notes of an available version, as they come (data, never translated)
  assert.equal(rows('about', UI, { ...INFO_B, updates: { ...INFO_B.updates, status: 'available', version: '0.4.0', notes: 'Fixes' } }).find((r) => r.id === 'notes')?.text, 'Fixes');
});

test('Iniciar con Windows: greyed out with its reason when main says it is unavailable (dev, portable)', () => {
  const g = by('general', UI, { ...INFO, login: { available: false, on: false } });
  assert.deepEqual([g.login.disabled, g.login.note], [true, 'set.login.off']);
  assert.equal(by('general').login.disabled, false);
});

test('the hotkey row says when another program holds the combination', () => {
  const idle = by('general').hotkey; // idle: the hint (from any app, a click changes it), not a warning
  assert.deepEqual([idle.note, idle.warn], ['set.hotkey.hint', false]);
  const busy = by('general', UI, { ...INFO, hotkey: { accel: 'Ctrl+Shift+Space', ok: false } }).hotkey;
  assert.deepEqual([busy.value, busy.note, busy.warn], ['Ctrl+Shift+Space', 'set.hotkey.busy', true]);
});

test('every label, option and note is an i18n key in both languages', () => {
  for (const tab of TABS) for (const info of [INFO_B, { ...INFO_B, recording: true }, { ...INFO_B, updates: { ...INFO_B.updates, status: 'downloaded' } }, { ...INFO_B, updates: { ...INFO_B.updates, off: 'portable' } }]) for (const r of rows(tab, { ...UI, tipsSeen: [] }, info)) {
    for (const k of [r.label, r.note, r.button, ...(r.rawOptions ? [] : (r.options ?? []).map((o) => o.label))].filter(Boolean)) assert.ok(has(k, 'es') && has(k, 'en'), k);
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

// the feedback page (Acerca de's button, the tray's item): not a tab of its own (the bar keeps Acerca de marked). The
// text boxes carry no value in their rows (typing must never redraw); the kind does, and the send row says how it went
test('feedback: kind, message, email, what is sent and the send row by state', () => {
  assert.ok(!TABS.includes('feedback'));
  const ui = (feedback) => ({ ...UI, feedback });
  assert.deepEqual(ids('feedback', ui({ kind: 'idea', message: 'x', email: '' })), ['fbTitle', 'fbKind', 'fbMessage', 'fbEmail', 'fbSend']);
  const kind = row('feedback', 'fbKind', ui({ kind: 'idea', message: '', email: '' }));
  assert.deepEqual([kind.kind, kind.value, kind.draft, kind.options.map((o) => o.value)], ['choice', 'idea', 'kind', ['bug', 'idea', 'other']]);
  assert.equal(stepValue(kind, 'ArrowRight'), 'other');
  assert.equal(row('feedback', 'fbKind', ui(undefined)).value, 'bug'); // no draft yet (or a broken one): the empty one
  assert.equal(row('feedback', 'fbKind', ui({ kind: 'zzz' })).value, 'bug');
  const msg = row('feedback', 'fbMessage'), mail = row('feedback', 'fbEmail');
  assert.deepEqual([msg.kind, msg.draft, msg.max, Object.hasOwn(msg, 'value')], ['textarea', 'message', 4000, false]);
  assert.deepEqual([mail.kind, mail.draft, Object.hasOwn(mail, 'value')], ['input', 'email', false]);
  const sendRow = (feedback) => row('feedback', 'fbSend', UI, { ...INFO_B, feedback });
  assert.deepEqual([sendRow(null).label, sendRow(null).button, sendRow(null).send, sendRow(null).note, sendRow(null).warn], ['fb.privacy', 'fb.send', true, null, false]);
  assert.deepEqual([sendRow('sending').note, sendRow('sending').warn, sendRow('sent').note, sendRow('sent').warn], ['fb.sending', false, 'fb.sent', false]);
  assert.deepEqual([sendRow('sent').ok, sendRow('offline').ok, sendRow(null).ok], [true, false, false]);
  for (const r of ['offline', 'rate_limited', 'invalid', 'server']) assert.deepEqual([sendRow(r).note, sendRow(r).warn], [`fb.${r}`, true]);
  for (const s of [null, 'sending', 'sent', 'offline', 'rate_limited', 'invalid', 'server']) for (const r of rows('feedback', UI, { ...INFO_B, feedback: s })) {
    for (const k of [r.label, r.note, r.button, ...(r.options ?? []).map((o) => o.label)].filter(Boolean)) assert.ok(has(k, 'es') && has(k, 'en'), k);
  }
});

test('stream l: the auto-sleep row, nunca by default, its four choices; the arrows step through them', () => {
  const r = rows('general', UI, INFO).find((x) => x.id === 'autoSleep');
  assert.equal(r.value, 0);
  assert.deepEqual(r.options.map((o) => [o.value, o.label]), [[0, 'set.sleep.0'], [30, 'set.sleep.30'], [60, 'set.sleep.60'], [120, 'set.sleep.120']]);
  assert.equal(r.ui, 'autoSleep');
  assert.equal(stepValue(r, 'ArrowRight'), 30);
  assert.equal(stepValue({ ...r, value: 120 }, 'ArrowRight'), 0);
});

// r1: what the summon hotkey may prefer over the last terminal; default "salvo una que espera"
test('General: the summon choice, attn by default', () => {
  const r = by('general').summonTo;
  assert.deepEqual([r.kind, r.ui, r.value, r.options.map((o) => o.value)], ['choice', 'summonTo', 'attn', ['attn', 'last']]);
  assert.equal(by('general', { ...UI, summonTo: 'last' }).summonTo.value, 'last');
  assert.equal(by('general', { ...UI, summonTo: 'junk' }).summonTo.value, 'attn');
});

// b1: the Atajos page lists the one table (shared/shortcuts.js), read-only
test('Atajos: one key row per shortcut, the global hotkeys last', () => {
  const r = rows('keys', UI, INFO);
  assert.ok(r.length > 15 && r.every((x) => x.kind === 'key'));
  assert.deepEqual(r.slice(-2).map((x) => x.value), ['Ctrl+Shift+Space', 'Win+Shift+N']);
});

// audit power item 18: Opciones > Terminal
test('Terminal: font (the ones found), size, cursor, blink, scrollback, copy on select, shell (the detected ones), claude arguments', () => {
  const info = { ...INFO_B, fonts: ['Cascadia Mono', 'Consolas'], shells: ['powershell', 'cmd', 'gitbash'] };
  assert.deepEqual(ids('terminal', UI, info), ['termFont', 'fontSize', 'cursorStyle', 'cursorBlink', 'scrollback', 'copyOnSelect', 'shell', 'claudeArgs']);
  const r = (id, ui = UI) => row('terminal', id, ui, info);
  assert.deepEqual([r('termFont').value, r('termFont').options.map((o) => o.value), r('termFont').rawOptions], ['Cascadia Mono', ['Cascadia Mono', 'Consolas'], true]);
  assert.equal(r('termFont', { ...UI, termFont: 'Consolas' }).value, 'Consolas');
  assert.deepEqual([r('cursorStyle').value, r('cursorStyle').options.map((o) => o.value)], ['block', ['block', 'bar', 'underline']]);
  assert.deepEqual([r('cursorBlink').value, r('copyOnSelect').value], [false, false]);
  assert.deepEqual([r('scrollback').value, r('scrollback').options.map((o) => o.value), stepValue(r('scrollback'), 'ArrowRight')], [5000, [1000, 5000, 10000, 50000], 10000]);
  // the shells: auto plus what this PC has; a saved one it doesn't have reads as auto
  assert.deepEqual(r('shell').options.map((o) => o.value), ['auto', 'powershell', 'cmd', 'gitbash']);
  assert.deepEqual([r('shell', { ...UI, shell: 'cmd' }).value, r('shell', { ...UI, shell: 'wsl' }).value], ['cmd', 'auto']);
  const a = r('claudeArgs');
  assert.deepEqual([a.kind, a.ui, a.value, a.max, a.note], ['input', 'claudeArgs', undefined, 500, 'set.claudeArgs.help']);
  // no info yet (main's answer on its way): Cascadia Mono and auto only
  assert.deepEqual(rows('terminal', UI, INFO_B).find((x) => x.id === 'shell').options.map((o) => o.value), ['auto']);
});

test('Sonido: "Sonar por" solo cuando espera (the default) or también cuando termina', () => {
  const s = row('sound', 'soundOn');
  assert.deepEqual([s.kind, s.ui, s.value, s.options.map((o) => o.value)], ['choice', 'soundOn', 'attn', ['attn', 'both']]);
  assert.equal(row('sound', 'soundOn', { ...UI, soundOn: 'both' }).value, 'both');
  assert.equal(row('general', 'notify').note, 'set.notify.note');
});

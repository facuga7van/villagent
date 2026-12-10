import { test } from 'node:test';
import assert from 'node:assert/strict';
import { due, nextDue, dayKey, normalTime, minutesOf, promptError, clean, check, runArgs, previous, whenOf, WHEN, scheduleOf } from '../src/shared/routines.js';

const at = (s) => new Date(s); // local time: no Z
const r0 = (o = {}) => ({ id: 'r1', name: 'Qué hay hoy', cwd: 'D:\\code\\dardo', group: null, prompt: '/que-hacemos', days: WHEN.weekdays, time: '09:00', on: true, mode: 'claude', lastKey: null, last: null, ...o });

test('due: on, one of its days, its time has come, not run that day', () => {
  assert.equal(due(r0(), at('2026-12-10T08:59')), false); // Thursday, a minute early
  assert.equal(due(r0(), at('2026-12-10T09:00')), true);
  assert.equal(due(r0(), at('2026-12-10T10:30')), true); // the PC was off at 9: still today
  assert.equal(due(r0({ lastKey: '2026-12-10' }), at('2026-12-10T10:30')), false); // ran today
  assert.equal(due(r0({ lastKey: '2026-12-09' }), at('2026-12-10T09:00')), true); // ran yesterday
  assert.equal(due(r0(), at('2026-12-12T09:30')), false); // Saturday: not a weekday
  assert.equal(due(r0({ on: false }), at('2026-12-10T09:30')), false);
  assert.equal(due(r0({ days: [] }), at('2026-12-10T09:30')), false); // manual: never by itself
  assert.equal(due(r0({ days: WHEN.daily }), at('2026-12-12T09:30')), true);
});

test('due: a missed day is never made up, midnight starts a new day', () => {
  const r = r0({ lastKey: '2026-12-08' }); // Tuesday's run; Wednesday the PC was off
  assert.equal(due(r, at('2026-12-10T00:30')), false); // Thursday, before its time: nothing for Wednesday
  assert.equal(due(r, at('2026-12-10T09:00')), true); // Thursday's own run, once
  assert.equal(due(r0({ time: '23:59', lastKey: '2026-12-09' }), at('2026-12-10T00:00')), false);
});

test('nextDue: one per tick, the earliest time first', () => {
  const a = r0({ id: 'a', time: '09:30' }), b = r0({ id: 'b', time: '09:00' }), c = r0({ id: 'c', time: '11:00' });
  assert.equal(nextDue([a, b, c], at('2026-12-10T10:00')).id, 'b');
  assert.equal(nextDue([a, { ...b, lastKey: '2026-12-10' }, c], at('2026-12-10T10:00')).id, 'a');
  assert.equal(nextDue([c], at('2026-12-10T10:00')), null);
});

test('dayKey and times', () => {
  assert.equal(dayKey(at('2026-01-05T23:59')), '2026-01-05');
  assert.equal(minutesOf('09:05'), 545);
  assert.equal(minutesOf('24:00'), null);
  assert.equal(minutesOf('9:05'), null);
  for (const [s, v] of [['9', '09:00'], ['9:05', '09:05'], ['0905', '09:05'], ['21.30', '21:30'], ['21h30', '21:30'], [' 7:00 ', '07:00'], ['25', null], ['9:75', null], ['', null], ['abc', null]]) assert.equal(normalTime(s), v, s);
});

test('promptError: one line, no leading dash, no enclosing quote', () => {
  for (const p of ['', '/que-hacemos', 'revisá los PR abiertos y decime cuál mirar', 'say "hi" please', '/skill arg-1']) assert.equal(promptError(p), null, p);
  assert.equal(promptError('a\nb'), 'rt.err.promptLine');
  assert.equal(promptError('a\x1bb'), 'rt.err.promptLine');
  assert.equal(promptError('--dangerously-skip-permissions'), 'rt.err.promptStart');
  assert.equal(promptError(' -p hola'), 'rt.err.promptStart');
  assert.equal(promptError('"hola mundo"'), 'rt.err.promptStart');
  assert.equal(promptError('dijo "hola"'), 'rt.err.promptStart');
  assert.equal(promptError('x'.repeat(2001)), 'rt.err.prompt');
  assert.equal(promptError(null), 'rt.err.prompt');
});

test('clean: a stored routine as it must be, or null', () => {
  assert.deepEqual(clean(r0()), { ...r0(), days: [1, 2, 3, 4, 5] });
  assert.equal(clean({ ...r0(), id: 'R-1' }), null);
  assert.equal(clean({ ...r0(), name: ' ' }), null);
  assert.equal(clean({ ...r0(), time: '9' }), null);
  assert.equal(clean({ ...r0(), days: [1, 1] }), null);
  assert.equal(clean({ ...r0(), prompt: '-x' }), null);
  assert.equal(clean({ ...r0(), mode: 'yolo' }).mode, 'claude');
  assert.equal(clean({ ...r0(), last: { at: 'x', result: 'done' } }).last, null);
  assert.deepEqual(clean({ ...r0(), last: { at: 5, result: 'done', junk: 1 } }).last, { at: 5, result: 'done' });
  assert.equal(clean({ ...r0(), lastKey: 'ayer' }).lastKey, null);
  assert.equal(clean(null), null);
});

test('check: what a person typed -> the fields a save writes', () => {
  const groups = [{ id: 'g1' }];
  const ok = check({ name: ' Hoy ', cwd: 'D:\\x', group: 'g1', prompt: ' /que-hacemos ', when: 'weekdays', time: '9', mode: 'mine' }, groups);
  assert.deepEqual(ok.routine, { name: 'Hoy', cwd: 'D:\\x', group: 'g1', prompt: '/que-hacemos', days: [1, 2, 3, 4, 5], time: '09:00', on: true, mode: 'mine' });
  assert.equal(check({ name: 'x', cwd: 'D:\\x', group: 'gone', when: 'manual' }, groups).routine.group, null); // a deleted group: sin grupo
  assert.equal(check({ name: 'x', cwd: 'D:\\x', when: 'manual', time: '' }).routine.time, '09:00'); // manual needs no time
  assert.equal(check({ name: '', cwd: 'D:\\x', when: 'manual' }).error, 'rt.err.name');
  assert.equal(check({ name: 'x', cwd: '', when: 'manual' }).error, 'rt.err.cwd');
  assert.equal(check({ name: '-p', cwd: 'D:/x', when: 'manual' }).error, 'rt.err.nameStart'); // -n -p: an option
  assert.equal(check({ name: '"Hoy"', cwd: 'D:/x', when: 'manual' }).error, 'rt.err.nameStart');
  assert.equal(clean({ ...r0(), name: '--x' }), null);
  assert.equal(check({ name: 'x', cwd: 'D:\\x', when: 'daily', time: '25:00' }).error, 'rt.err.time');
  assert.equal(check({ name: 'x', cwd: 'D:\\x', when: 'often' }).error, 'rt.err.when');
  assert.equal(check({ name: 'x', cwd: 'D:\\x', when: 'manual', prompt: '-p' }).error, 'rt.err.promptStart');
});

test('runArgs: the user arguments (no --permission-mode unless mine), the name, the prompt last', () => {
  const user = ['--model', 'opus', '--permission-mode', 'bypassPermissions', '--verbose'];
  assert.deepEqual(runArgs(r0(), user), ['--model', 'opus', '--verbose', '-n', 'Qué hay hoy', '/que-hacemos']);
  assert.deepEqual(runArgs(r0({ mode: 'mine' }), user), [...user, '-n', 'Qué hay hoy', '/que-hacemos']);
  assert.deepEqual(runArgs(r0({ prompt: '' }), []), ['-n', 'Qué hay hoy']);
  assert.deepEqual(runArgs(r0({ mode: 'auto' }), user), ['--model', 'opus', '--verbose', '--permission-mode', 'auto', '-n', 'Qué hay hoy', '/que-hacemos']);
});

test('previous: the last run\'s terminal when a new run starts', () => {
  for (const s of ['listo', 'idle', 'dormido', 'error']) assert.equal(previous({ routine: { id: 'r1' } }, s, false), 'close', s);
  assert.equal(previous({ routine: { id: 'r1' } }, 'working', false), 'skip');
  assert.equal(previous({ routine: { id: 'r1' } }, 'attn', false), 'skip');
  assert.equal(previous({ routine: { id: 'r1' } }, 'attn', true), 'jump');
  assert.equal(previous({ routine: { id: 'r1', touched: true } }, 'working', false), 'keep');
  assert.equal(previous({ routine: { id: 'r1', touched: true } }, 'listo', false), 'keep');
});

test('whenOf and scheduleOf', () => {
  assert.equal(whenOf([]), 'manual');
  assert.equal(whenOf([5, 4, 3, 2, 1]), 'weekdays');
  assert.equal(whenOf([0, 1, 2, 3, 4, 5, 6]), 'daily');
  assert.equal(whenOf([1, 3]), 'custom');
  const tr = (k) => ({ 'rt.when.weekdays': 'Lun a vie', 'rt.when.manual': 'Manual' })[k];
  assert.equal(scheduleOf(r0(), tr), 'Lun a vie 09:00');
  assert.equal(scheduleOf(r0({ days: [] }), tr), 'Manual');
});

test('Opciones > Rutinas: one row per routine with its when and last run, then Crear; the page by draft', async () => {
  const { rows, lastOf } = await import('../src/shared/settings.js');
  const { setLang } = await import('../src/shared/i18n.js');
  setLang('es');
  const now = new Date('2026-12-10T12:00').getTime();
  const list = rows('routines', {}, { now, routines: [r0({ last: { at: new Date('2026-12-10T09:01').getTime(), result: 'done' } }), r0({ id: 'r2', name: 'Pausada', on: false })] });
  assert.deepEqual(list.map((r) => r.id), ['rtIntro', 'rt-r1', 'rt-r2', 'rtNew', 'rtOpen']);
  assert.equal(list[1].edit, 'r1');
  assert.deepEqual(list[1].noteArgs, ['Lun a vie 09:00', 'última: hoy 09:01, terminó']);
  assert.equal(list[2].note, 'rt.rowOff');
  assert.equal(list[2].muted, true);
  assert.equal(lastOf({ at: new Date('2026-12-08T21:05').getTime(), result: 'error' }, now), 'última: 08/12 21:05, falló');
  assert.equal(lastOf(null, now), 'todavía no corrió');
  const full = rows('routines', {}, { now, routines: Array.from({ length: 20 }, (_, i) => r0({ id: `r${i}` })) });
  assert.equal(full.find((r) => r.id === 'rtNew').disabled, true);
  const draft = { name: 'x', cwd: '', group: 'g9', prompt: '', when: 'manual', mode: 'mine', on: true };
  const page = rows('routine', {}, { routine: draft, groups: [{ id: 'g1', name: 'Dardo' }] });
  const by = Object.fromEntries(page.map((r) => [r.id, r]));
  assert.equal(by.rtGroup.value, null); // a group that's gone: sin grupo
  assert.deepEqual(by.rtGroup.options.map((o) => o.label), ['rt.noGroup', 'Dardo']);
  assert.equal(by.rtTime.disabled, true); // manual: no time
  assert.equal(by.rtMode.warn, true);
  assert.equal(by.rtCwd.note, 'rt.cwd.none');
  assert.ok(!by.rtRun && !by.rtDelete); // not saved yet
  const saved = rows('routine', {}, { routine: { ...draft, id: 'r1', when: 'weekdays', cwd: 'D:/x' }, groups: [], routineNote: { row: 'rtDelete', key: 'rt.deleteAsk', warn: true } });
  const s2 = Object.fromEntries(saved.map((r) => [r.id, r]));
  assert.ok(s2.rtRun && s2.rtSkip);
  assert.equal(s2.rtDelete.button, 'rt.deleteSure');
  assert.equal(s2.rtDelete.note, 'rt.deleteAsk');
  assert.equal(s2.rtCwd.text, 'D:/x');
});

test('Correr rutina: the tray and the island menu list the routines, one gesture each', async () => {
  const { trayMenu } = await import('../src/main/tray.js');
  const { build } = await import('../src/main/menus.js');
  const { setLang } = await import('../src/shared/i18n.js');
  setLang('es');
  assert.ok(!trayMenu({}).some((i) => i.key === 'menu.runRoutine')); // none: no entry
  const t = trayMenu({ routines: [{ id: 'r1', name: 'A&B' }] }).find((i) => i.key === 'menu.runRoutine');
  assert.deepEqual(t.submenu, [{ label: 'A&&B', action: 'routine:r1' }]);
  const data = { groups: [], terminals: [], closed: [], ui: {}, routines: [r0()] };
  const m = build('island', null, data, '', null).find((i) => i.key === 'menu.runRoutine');
  assert.deepEqual(m.submenu.map((i) => [i.label, i.action, i.value]), [['Qué hay hoy', 'runRoutine', 'r1']]);
  assert.ok(!build('island', null, { ...data, routines: [] }, '', null).some((i) => i.key === 'menu.runRoutine'));
});

test('review fixes: the active terminal is the person\'s, a passed time, claude subcommands', async () => {
  const { passedKey } = await import('../src/shared/routines.js');
  assert.equal(previous({ routine: { id: 'r1' } }, 'listo', false, true), 'keep'); // the one on screen is never closed
  assert.equal(passedKey(r0(), at('2026-12-10T10:00')), '2026-12-10'); // switched on after 9:00: not right away
  assert.equal(passedKey(r0({ lastKey: '2026-12-01' }), at('2026-12-10T08:00')), '2026-12-01'); // before: today still runs
  for (const p of ['update', 'Doctor', ' mcp ']) assert.equal(promptError(p), 'rt.err.promptCommand', p);
  assert.equal(promptError('update the README'), null);
  assert.equal(check({ name: 'x', cwd: 'D:/x', when: 'toString' }).error, 'rt.err.when');
});

test('lineOf: the reply in one line for the toast and the row', async () => {
  const { lineOf, LINE_MAX } = await import('../src/shared/routines.js');
  assert.equal(lineOf('PONG-SKILL-OK'), 'PONG-SKILL-OK');
  assert.equal(lineOf('\n\n## **Urgente**\n- MANA-162'), 'Urgente');
  assert.equal(lineOf('---\n| Issue | Estado |\n'), 'Issue Estado');
  assert.equal(lineOf('> `Linear` no está conectado'), 'Linear no está conectado');
  assert.equal(lineOf('1. Arrancá por DRC-19'), 'Arrancá por DRC-19');
  assert.equal(lineOf('x'.repeat(300)).length, LINE_MAX);
  assert.ok(lineOf('x'.repeat(300)).endsWith('…'));
  assert.equal(lineOf(''), '');
  assert.equal(lineOf(undefined), '');
  assert.deepEqual(clean({ ...r0(), last: { at: 1, result: 'done', line: '## Hoy' } }).last, { at: 1, result: 'done', line: 'Hoy' });
});

test('some days: the page shows the week, a save needs one day, the row lists them', async () => {
  const { rows } = await import('../src/shared/settings.js');
  const { setLang, t } = await import('../src/shared/i18n.js');
  setLang('es');
  const page = rows('routine', {}, { routine: { name: 'x', cwd: 'D:/x', when: 'custom', days: [1, 3], time: '09:00', mode: 'claude', on: true }, groups: [] });
  const d = page.find((r) => r.id === 'rtDays');
  assert.deepEqual(d.options.map((o) => o.value), [1, 2, 3, 4, 5, 6, 0]); // Monday first
  assert.deepEqual(d.value, [1, 3]);
  assert.ok(!rows('routine', {}, { routine: { when: 'weekdays' }, groups: [] }).some((r) => r.id === 'rtDays'));
  assert.equal(check({ name: 'x', cwd: 'D:/x', when: 'custom', days: [], time: '9' }).error, 'rt.err.days');
  assert.deepEqual(check({ name: 'x', cwd: 'D:/x', when: 'custom', days: [3, 1], time: '9' }).routine.days, [1, 3]);
  assert.equal(scheduleOf(r0({ days: [0, 3, 1] }), t), 'Lun, Mié, Dom 09:00');
  assert.equal(scheduleOf(r0({ days: [1, 2, 3, 4, 5] }), t), 'Lun a vie 09:00'); // the preset's name when they match
});

test('the switcher: routines only once something is typed, by name or folder', async () => {
  const { routineRows } = await import('../src/shared/switcher.js');
  const list = [r0(), r0({ id: 'r2', name: 'Revisar PRs', cwd: 'D:/code/whatsnap' })];
  assert.deepEqual(routineRows(list, ''), []);
  assert.deepEqual(routineRows(list, '  '), []);
  const a = routineRows(list, 'prs');
  assert.deepEqual(a.map((r) => [r.id, r.kind]), [['r2', 'routine']]);
  assert.ok(a[0].hits.length > 0);
  assert.deepEqual(routineRows(list, 'whatsnap').map((r) => r.id), ['r2']); // its folder
  assert.deepEqual(routineRows(list, 'zzz'), []);
});

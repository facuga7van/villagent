import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAsk, pushClosed, CLOSED_MAX, sleepDue, AUTO_SLEEP, errorText, deadKind, validCount } from '../src/shared/life.js';
import { setLang } from '../src/shared/i18n.js';

test('closeAsk: working and attn ask, a busy shell asks, the rest closes straight', () => {
  assert.equal(closeAsk({ state: 'working', kind: 'claude' }), 'confirm.close');
  assert.equal(closeAsk({ state: 'attn', kind: 'claude' }), 'confirm.closeAttn');
  for (const state of ['idle', 'listo', 'dormido', 'error', undefined]) assert.equal(closeAsk({ state, kind: 'claude' }), null, state);
  assert.equal(closeAsk({ state: 'idle', kind: 'shell', busy: true }), 'confirm.closeShell');
  assert.equal(closeAsk({ state: 'idle', kind: 'shell', busy: false }), null);
  assert.equal(closeAsk({ state: 'dormido', kind: 'shell', busy: true }), null); // a dead shell runs nothing
  assert.equal(closeAsk({ state: 'idle', kind: 'claude', busy: true }), null); // busy is a shell's only
});

test('pushClosed: newest first, only what a reopen needs, capped at 10', () => {
  const t = (n) => ({ id: `t${n}`, group: 'g1', order: n, plot: n, kind: 'claude', cwd: `C:/w/${n}`, label: n ? null : 'api', sessionId: `s${n}` });
  let list = pushClosed([], t(0));
  assert.deepEqual(list, [{ cwd: 'C:/w/0', group: 'g1', label: 'api', kind: 'claude', sessionId: 's0' }]);
  for (let n = 1; n <= 12; n++) list = pushClosed(list, t(n));
  assert.equal(list.length, CLOSED_MAX);
  assert.equal(CLOSED_MAX, 10);
  assert.equal(list[0].cwd, 'C:/w/12');
  assert.equal(list.at(-1).cwd, 'C:/w/3');
  assert.deepEqual(pushClosed(undefined, t(1)).length, 1); // a file from before the list
});

test('sleepDue: idle long enough, never working / waiting on you (the queue) / the active one / an already dead one / one a wake cannot give back, never with "nunca"', () => {
  const H = 3600e3, r = (state, alive = true) => ({ id: 't1', state, alive });
  assert.equal(sleepDue(r('idle'), { active: 't2', idleMs: H, minutes: 30, resumable: false }), false);
  assert.deepEqual(AUTO_SLEEP, [0, 30, 60, 120]);
  assert.equal(sleepDue(r('idle'), { active: 't2', idleMs: H, minutes: 30, resumable: true }), true);
  // the attention queue: a ✓ not read, an error not seen never sleep (they'd leave the queue in silence); a seen error does
  assert.equal(sleepDue(r('listo'), { active: 't2', idleMs: H, minutes: 60, resumable: true }), false);
  assert.equal(sleepDue(r('error'), { active: 't2', idleMs: H, minutes: 60, resumable: true }), false);
  assert.equal(sleepDue({ ...r('error'), seen: true }, { active: 't2', idleMs: H, minutes: 60, resumable: true }), true); // StopFailure: a live claude
  assert.equal(sleepDue(r('idle'), { active: 't2', idleMs: H - 1, minutes: 60, resumable: true }), false);
  for (const state of ['working', 'attn']) assert.equal(sleepDue(r(state), { active: 't2', idleMs: 10 * H, minutes: 30, resumable: true }), false, state);
  assert.equal(sleepDue(r('idle'), { active: 't1', idleMs: 10 * H, minutes: 30, resumable: true }), false);
  assert.equal(sleepDue(r('idle', false), { active: 't2', idleMs: 10 * H, minutes: 30, resumable: true }), false);
  assert.equal(sleepDue(r('idle'), { active: 't2', idleMs: 10 * H, minutes: 0, resumable: true }), false);
  assert.equal(sleepDue(r('idle'), { active: 't2', idleMs: NaN, minutes: 30, resumable: true }), false);
  // F19: a claude with background shells running (a dev server, a watcher) keeps them only while it lives
  assert.equal(sleepDue({ ...r('idle'), shells: 2 }, { active: 't2', idleMs: 10 * H, minutes: 30, resumable: true }), false);
});

test('errorText: exit codes in words, the common Windows ones named, anything else through t()', () => {
  setLang('es');
  assert.equal(errorText('exit 1'), 'claude se cerró con un error (código 1)');
  assert.equal(errorText('exit 3221225786'), 'claude se cerró con Ctrl+C');
  assert.equal(errorText('exit -1073741510'), 'claude se cerró con Ctrl+C'); // the same NTSTATUS, signed
  assert.equal(errorText('exit 3221225477'), 'claude se cayó (código 3221225477)');
  assert.equal(errorText('exit 3221226505'), 'claude se cayó (código 3221226505)');
  assert.equal(errorText('resume-failed'), 'no se pudo retomar la sesión');
  assert.equal(errorText('boom'), 'boom');
  setLang('en');
  assert.equal(errorText('exit 2'), 'claude closed with an error (code 2)');
  assert.equal(errorText('exit 3221225786'), 'claude was closed with Ctrl+C');
  setLang('es');
});

test('deadKind: which line a dead active terminal gets (null = alive or still waking)', () => {
  assert.equal(deadKind({ state: 'dormido', alive: false }, { exited: true }), 'ended');
  assert.equal(deadKind({ state: 'dormido', alive: false }, { exited: false }), 'asleep');
  assert.equal(deadKind({ state: 'error', alive: false }, {}), 'error');
  assert.equal(deadKind({ state: 'error', alive: true }, {}), null); // StopFailure: claude still runs
  assert.equal(deadKind({ state: 'idle', alive: true }, {}), null);
  assert.equal(deadKind({ state: 'dormido', alive: false }, { waking: true }), null);
  assert.equal(deadKind(undefined, {}), null);
});

test('quitAsk: Salir asks when a terminal works or waits on you (attn), else quits straight', async () => {
  const { quitAsk } = await import('../src/shared/life.js');
  const r = (...s) => s.map((state) => ({ state }));
  assert.equal(quitAsk(r('idle', 'working', 'attn')), 'close.busy');
  assert.equal(quitAsk(r('idle', 'attn', 'listo')), 'close.busyAttn');
  assert.equal(quitAsk(r('idle', 'listo', 'dormido', 'error')), null);
  assert.equal(quitAsk([]), null);
});

test('the aging feature: a closed terminal keeps its compaction count for Ctrl+Shift+T; validCount takes only positive integers', () => {
  const [c] = pushClosed([], { cwd: 'D:/x', group: null, label: null, kind: 'claude', sessionId: 's', compactions: 2 });
  assert.equal(c.compactions, 2);
  assert.equal(pushClosed([], { cwd: 'D:/x', kind: 'shell' })[0].compactions, undefined);
  assert.deepEqual([validCount(3), validCount(0), validCount(-2), validCount(1.5), validCount('2')], [3, undefined, undefined, undefined, undefined]);
});

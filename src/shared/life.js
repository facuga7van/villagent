// "No perder trabajo" (stream l): the close rule, the reopen list, the auto-sleep rule and the words for a dead terminal.
// Pure: main and the renderer both use it.
import { t as tr } from './i18n.js';
import { needs } from './order.js';

// Ctrl+Shift+W / "Cerrar" asks first when work would be lost: a working claude, one waiting on you (attn), a shell with a
// command running (busy: main's prompt marks, pty.js). -> the confirm's i18n key, or null = close straight
export function closeAsk({ state, kind, busy }) {
  if (state === 'working') return 'confirm.close';
  if (state === 'attn') return 'confirm.closeAttn';
  if (kind === 'shell' && busy && state !== 'dormido' && state !== 'error') return 'confirm.closeShell';
  return null;
}

// the last closed terminals, newest first: what "Reabrir la última cerrada" (Ctrl+Shift+T) recreates
export const CLOSED_MAX = 10;
// compactions (the aging feature): its feathers come back with it
export const pushClosed = (list, t) => [{ cwd: t.cwd, group: t.group, label: t.label ?? null, kind: t.kind, sessionId: t.sessionId ?? null, ...(t.compactions ? { compactions: t.compactions } : {}) }, ...(list ?? [])].slice(0, CLOSED_MAX);
// a saved compaction count as it may be used: a positive integer, else none (a hand-edited file)
export const validCount = (v) => (Number.isInteger(v) && v > 0 ? v : undefined);

// Opciones > General "Dormir las terminales sin uso después de": minutes, 0 = nunca (the default)
export const AUTO_SLEEP = [0, 30, 60, 120];
// a live terminal with no input and no output for `minutes` sleeps; never one working or waiting on you, never the active
// one, and only one a wake gives back (resumable: a claude with its sessionId; a shell's process can't come back, and a
// quiet dev server is still work; F19: so is a claude's background shell, which dies with it)
export function sleepDue(r, { active, idleMs, minutes, resumable }) {
  // never one that works or waits on you (the attention queue: a ✓ not read yet, an error not seen): asleep, it would
  // leave the queue in silence
  if (!minutes || !resumable || !r?.alive || r.id === active || r.state === 'working' || needs(r) != null || r.shells) return false;
  return idleMs >= minutes * 60e3;
}

// an error as a person reads it: the reducer's raw `exit N` (claude died with N) in words, the common Windows NTSTATUS
// codes named; anything else (a spawn error, resume-failed) through t()
const CTRL_C = 0xC000013A, CRASH = new Set([0xC0000005, 0xC0000409, 0xC00000FD, 0xC0000374]); // access violation, fail fast, stack overflow, heap
export function errorText(error) {
  const m = /^exit (-?\d+)$/.exec(error ?? '');
  if (!m) return tr(error);
  const code = Number(m[1]) >>> 0;
  if (code === CTRL_C) return tr('err.exitCtrlC');
  return tr(CRASH.has(code) ? 'err.exitCrash' : 'err.exit', String(code));
}

// the active terminal has no process: which line the panel shows. ended = it exited (claude /exit, a shell's exit),
// asleep = never woken or put to sleep (Dormir), error = a spawn error or a crash. null = alive, or waking right now
export function deadKind(s, { exited, waking } = {}) {
  if (!s || s.alive || waking) return null;
  if (s.state === 'error') return 'error';
  if (s.state === 'dormido') return exited ? 'ended' : 'asleep';
  return null;
}

// Salir (the tray, the island menu, Alt+F4) asks when work would be lost: a working terminal, or one waiting on you
// (attn: a question mid-task). -> the confirm's i18n key, or null = quit straight
export function quitAsk(records) {
  const st = [...records].map((r) => r?.state);
  return st.includes('working') ? 'close.busy' : st.includes('attn') ? 'close.busyAttn' : null;
}

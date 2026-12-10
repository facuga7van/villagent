// Routines (spec 2026-12-10-routines, Orca's "automations" cut to Villagent's size): a saved claude launch (a folder, a
// group, a prompt that may be a /skill) that runs by itself on some days at a time, or by hand. Pure: the record's shape,
// when one is due, the claude arguments of a run and what happens to the last run's terminal. main/main.js runs them.
export const NAME_MAX = 60, PROMPT_MAX = 2000, MAX = 20;
// the schedule a person picks (Opciones > Rutinas): manual = never by itself (a saved launch); days are Date#getDay()
export const WHEN = { manual: [], weekdays: [1, 2, 3, 4, 5], daily: [0, 1, 2, 3, 4, 5, 6] };
export const whenOf = (days) => Object.keys(WHEN).find((k) => WHEN[k].length === days.length && WHEN[k].every((d) => days.includes(d))) ?? 'custom';
// 'claude': Claude Code's own permission settings decide (the user's --permission-mode in Opciones > Terminal is dropped:
// nobody watches a scheduled run); 'auto': Claude Code's auto mode (its classifier approves the safe steps and stops the
// risky ones, so a routine can do the work without a person); 'mine': the user's claude arguments as they are
export const MODES = ['claude', 'auto', 'mine'];

const pad = (n) => String(n).padStart(2, '0');
// the local day a run belongs to: one run per routine per day
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
// 'HH:MM' -> minutes since midnight, else null. A lone 'H:MM' or 'HHMM' is a person's typing: normalTime fixes it first
export const minutesOf = (s) => { const m = TIME.exec(s ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export function normalTime(s) {
  const m = /^\s*(\d{1,2})[:.h]?(\d{2})?\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const t = `${pad(Number(m[1]))}:${m[2] ?? '00'}`;
  return minutesOf(t) === null ? null : t;
}

// What a run gives claude as its first message. One line: it goes on the command line (node-pty quotes it). Refused: control
// characters, a leading '-' (claude would read an option) and a leading or trailing '"' (node-pty takes such an argument
// as already quoted and would split it at its spaces)
export function promptError(p) {
  if (typeof p !== 'string' || p.length > PROMPT_MAX) return 'rt.err.prompt';
  if (/[\0-\x1f\x7f]/.test(p)) return 'rt.err.promptLine';
  const s = p.trim();
  if (s.startsWith('-') || s.startsWith('"') || s.endsWith('"')) return 'rt.err.promptStart';
  if (SUBCOMMANDS.has(s.toLowerCase())) return 'rt.err.promptCommand';
  return null;
}
// claude's subcommands (`claude --help`, 2.1.322): a prompt that is only one of them would run it instead of a session
const SUBCOMMANDS = new Set(['agents', 'attach', 'auth', 'auto-mode', 'doctor', 'gateway', 'import', 'install', 'logs', 'mcp', 'plugin', 'purge', 'respawn', 'rm', 'setup-token', 'stop', 'ultrareview', 'update']);

// the name goes on the command line too (-n <name>): the same refusals, and never empty
export const nameOk = (n) => typeof n === 'string' && !!n.trim() && n.trim().length <= NAME_MAX && !promptError(n);

const validDays = (d) => Array.isArray(d) && d.every((x) => Number.isInteger(x) && x >= 0 && x <= 6) && new Set(d).size === d.length;
const RESULTS = ['running', 'done', 'attn', 'error', 'skipped'];
// a stored routine as it must be (store.load, hand-edited files): the record or null. Ids match the hook server's [a-z0-9]+
export function clean(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[a-z0-9]{1,40}$/.test(r.id)) return null;
  if (!nameOk(r.name)) return null;
  if (typeof r.cwd !== 'string' || !r.cwd || r.cwd.length > 1000) return null;
  if (promptError(r.prompt ?? '') || !validDays(r.days ?? []) || minutesOf(r.time) === null) return null;
  const last = r.last && typeof r.last === 'object' && Number.isFinite(r.last.at) && RESULTS.includes(r.last.result)
    ? { at: r.last.at, result: r.last.result, ...(typeof r.last.line === 'string' && r.last.line ? { line: lineOf(r.last.line) } : {}) } : null;
  return {
    id: r.id, name: r.name.trim(), cwd: r.cwd, group: typeof r.group === 'string' ? r.group : null, prompt: (r.prompt ?? '').trim(),
    days: [...r.days].sort(), time: r.time, on: r.on !== false, mode: MODES.includes(r.mode) ? r.mode : 'claude',
    lastKey: typeof r.lastKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastKey) ? r.lastKey : null, last,
  };
}

// what a person typed (the routine page's draft) -> { routine } (the fields a save writes) or { error: an i18n key }
export function check(d, groups = []) {
  if (!d || typeof d !== 'object') return { error: 'rt.err.name' };
  const name = String(d.name ?? '').trim();
  if (!name || name.length > NAME_MAX) return { error: 'rt.err.name' };
  if (!nameOk(name)) return { error: 'rt.err.nameStart' };
  if (typeof d.cwd !== 'string' || !d.cwd) return { error: 'rt.err.cwd' };
  const pe = promptError(d.prompt ?? '');
  if (pe) return { error: pe };
  const days = (Object.hasOwn(WHEN, d.when) ? WHEN[d.when] : null) ?? (validDays(d.days) ? d.days : null);
  if (!days) return { error: 'rt.err.when' };
  if (d.when === 'custom' && !days.length) return { error: 'rt.err.days' }; // none ticked: never Manual in silence
  const time = normalTime(d.time);
  if (days.length && !time) return { error: 'rt.err.time' };
  return { routine: {
    name, cwd: d.cwd, group: groups.some((g) => g.id === d.group) ? d.group : null, prompt: String(d.prompt ?? '').trim(),
    days: [...days].sort(), time: time ?? '09:00', on: d.on !== false, mode: MODES.includes(d.mode) ? d.mode : 'claude',
  } };
}

// due now: switched on, today is one of its days, its time has come, and it hasn't run today. A day it never ran (the PC
// was off at 9, Villagent opened at 10:30) still runs once that day; an earlier day is never made up
export const due = (r, now) => !!r.on && r.days.includes(now.getDay()) && now.getHours() * 60 + now.getMinutes() >= minutesOf(r.time) && r.lastKey !== dayKey(now);
// the one to run on this tick (one per tick: three routines at 9:00 never start three claudes at once), earliest time first
export const nextDue = (routines, now) => routines.filter((r) => due(r, now)).sort((a, b) => minutesOf(a.time) - minutesOf(b.time))[0] ?? null;

// a run's claude arguments after --settings: the user's (minus --permission-mode in 'claude' mode), the session's name,
// and the prompt last (none: a plain claude, a saved launch)
export function runArgs(r, userArgs = []) {
  const a = [];
  for (let i = 0; i < userArgs.length; i++) {
    if (r.mode !== 'mine' && userArgs[i] === '--permission-mode') { i++; continue; }
    a.push(userArgs[i]);
  }
  if (r.mode === 'auto') a.push('--permission-mode', 'auto');
  return [...a, '-n', r.name, ...(r.prompt ? [r.prompt] : [])];
}

// the last run's terminal when a new run starts. touched: a person typed in it, or it's the terminal they're on (active):
// it's theirs now, it stays, no longer the routine's. Untouched: still working or waiting on a question -> this run is skipped (a scheduled one) or jumps to it
// (Correr ahora); otherwise it closes (Ctrl+Shift+T brings it back with its conversation) and the new run takes its place
export function previous(t, state, manual, active = false) {
  if (t.routine?.touched || active) return 'keep';
  if (state === 'working' || state === 'attn') return manual ? 'jump' : 'skip';
  return 'close';
}

// a save, or switching one on, after its time today never fires right away: today's slot counts as gone (Correr ahora is
// for that) -> the lastKey to store
export const passedKey = (r, now) => (now.getHours() * 60 + now.getMinutes() >= minutesOf(r.time) ? dayKey(now) : r.lastKey ?? null);

// a run's reply in one line (its toast, its row in Opciones): a ✓ alone can't tell "3 urgent issues" from "Linear isn't
// connected". The first line with words, markdown marks off, at most LINE_MAX
export const LINE_MAX = 120;
export function lineOf(text) {
  const l = String(text ?? '').split('\n').map((x) => x.replace(/^\s*(#+|>|[-*+]|\d+[.)]|\|)\s*/, '').replace(/[*_`|]+/g, '').replace(/\s+/g, ' ').trim()).find((x) => /[\p{L}\p{N}]/u.test(x)) ?? '';
  return l.length > LINE_MAX ? `${l.slice(0, LINE_MAX - 1).trimEnd()}…` : l;
}

// the routine row's short line: "Lun a vie 09:00" / "Manual" (labels: the caller's i18n)
// some days: their short names, Monday first ("Lun, Mié 09:00")
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export function scheduleOf(r, tr) {
  if (!r.days.length) return tr('rt.when.manual');
  const w = whenOf(r.days);
  return `${w === 'custom' ? WEEK.filter((d) => r.days.includes(d)).map((d) => tr(`rt.day.${d}`)).join(', ') : tr(`rt.when.${w}`)} ${r.time}`;
}

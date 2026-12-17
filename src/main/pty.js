// PtyManager: node-pty spawn/write/resize/kill with a clean env, batching and flow control. Ported from the spike.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import pty from 'node-pty';
import { t as tr } from '../shared/i18n.js';

// the reference terminal app terminals.ts:27-67: fresh PATH from the registry (the inherited one can be stale).
function regPath(key) {
  try {
    const out = execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'),
      ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(out);
    return m ? m[1].trim().replace(/%([^%]+)%/g, (a, n) => process.env[n] ?? a) : '';
  } catch { return ''; }
}
// cached 30 s: each read is two blocking reg.exe runs on main's thread, and a stall drops the island's mouse hook (F24).
// ponytail: a TTL, not a registry watch; a PATH changed by an installer shows up within 30 s
let pathCache = null, pathAt = 0;
export function freshPath(now = Date.now()) {
  if (pathCache == null || now - pathAt > 30_000) { pathCache = readPath(); pathAt = now; }
  return pathCache;
}
function readPath() {
  const seen = new Set();
  return [regPath('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), regPath('HKCU\\Environment'), process.env.Path || '']
    .join(';').split(';').map((s) => s.trim()).filter((s) => {
      const k = s.replace(/[\\/]+$/, '').toLowerCase();
      if (!s || seen.has(k)) return false; seen.add(k); return true;
    }).join(';');
}
function which(PATH, exe, exists = fs.existsSync) {
  for (const dir of PATH.split(';')) {
    if (!dir) continue;
    const f = path.win32.join(dir, exe);
    if (exists(f)) return f;
  }
  return null;
}

// Opciones > Terminal (audit power item 18): the shells this PC has -> { id: exe }, in SHELLS order. Git Bash: the usual
// install folders, else bin/bash.exe in the Git root above the git.exe on the PATH (Git's cmd folder)
export const SHELLS = ['powershell', 'pwsh', 'cmd', 'gitbash', 'wsl'];
export function detectShells(PATH, { exists = fs.existsSync, env = process.env } = {}) {
  const j = path.win32.join, sys = j(env.SystemRoot || 'C:\\Windows', 'System32'), at = (f) => (f && exists(f) ? f : null);
  const git = which(PATH, 'git.exe', exists);
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && j(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => j(d, 'Git'));
  const found = {
    powershell: at(j(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe')) ?? which(PATH, 'powershell.exe', exists),
    pwsh: which(PATH, 'pwsh.exe', exists),
    cmd: at(j(sys, 'cmd.exe')),
    gitbash: [...(git ? [path.win32.dirname(path.win32.dirname(git))] : []), ...roots].map((r) => at(j(r, 'bin', 'bash.exe'))).find(Boolean) ?? null,
    wsl: at(j(sys, 'wsl.exe')),
  };
  return Object.fromEntries(SHELLS.filter((k) => found[k]).map((k) => [k, found[k]]));
}
// ui.shell -> the id to spawn: the choice when this PC has it, else pwsh, else Windows PowerShell (always there)
export const resolveShell = (choice, found) => (choice !== 'auto' && found[choice] ? choice : found.pwsh ? 'pwsh' : 'powershell');
// how each shell starts, announcing its folder at every prompt with OSC 9;9 (scanCwd) where it can: PowerShell through
// PROMPT_HOOK, cmd through PROMPT, Git Bash through PROMPT_COMMAND (CHERE_INVOKING: its login profile stays in the start
// folder). WSL's paths are Linux ones: no mark, the start folder stands
export function shellSpawn(id, file) {
  if (id === 'cmd') return { file, args: [], env: { PROMPT: '$e]9;9;$P$e\\$P$G' } };
  if (id === 'gitbash') return { file, args: ['--login', '-i'], env: { CHERE_INVOKING: '1', PROMPT_COMMAND: `printf '\\033]9;9;%s\\007' "$(cygpath -w "$PWD")"` } };
  if (id === 'wsl') return { file, args: [], env: {} };
  return { file, args: ['-NoLogo', '-NoExit', '-Command', PROMPT_HOOK], env: {} };
}

// Task 34 (overlay spec §14.1): is Claude Code there? 'ok' = the native claude.exe (what spawn runs), 'cmd' = only npm's
// claude.cmd (node-pty can't run it as claude: `claude install` gets the native one), 'missing' = neither
export function detectClaude(PATH) {
  const exe = which(PATH, 'claude.exe');
  if (exe) return { status: 'ok', path: exe };
  const cmd = which(PATH, 'claude.cmd');
  return cmd ? { status: 'cmd', path: cmd } : { status: 'missing', path: null };
}

// The oldest Claude Code that reads our --settings file. `type: "http"` hooks came in 2.1.63, but the file also registers
// StopFailure, added in 2.1.78, and before 2.1.101 an unknown hook event name made the WHOLE settings file be ignored
// (no hook at all). So 2.1.78. Source: github.com/anthropics/claude-code CHANGELOG.md, "## 2.1.63" ("Added HTTP hooks,
// which can POST JSON to a URL..."), "## 2.1.78" ("Added `StopFailure` hook event"), "## 2.1.101" ("an unrecognized hook
// event name in `settings.json` no longer causes the entire file to be ignored"). Checked 2026-11-27.
export const MIN_CLAUDE = '2.1.78';
export const parseVersion = (out) => /(\d+\.\d+\.\d+)/.exec(out ?? '')?.[1] ?? null;
// unknown (null) is never old: a version we can't read must not scare anyone
export function isOld(v) {
  if (!v) return false;
  const a = v.split('.').map(Number), b = MIN_CLAUDE.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
// `claude --version` (3 s, never rejects): '2.1.322' or null
export const claudeVersion = (file) => new Promise((resolve) => {
  execFile(file, ['--version'], { timeout: 3000, windowsHide: true, encoding: 'utf8' }, (err, out) => resolve(err ? null : parseVersion(out)));
});

// Focus (ESC[I / ESC[O) and mouse (SGR ESC[<b;x;yM|m, X10 ESC[M + 3 bytes) reports: xterm sends them on focus()
// and scroll, they are not the user answering, so they must not clear attn.
const REPORT = /^(?:\x1b\[[IO]|\x1b\[<\d+;\d+;\d+[Mm]|\x1b\[M[\s\S]{3})+$/;
export const isReport = (data) => REPORT.test(data);

// stream l (f2): the shell's prompt says where it is. PowerShell gets a prompt wrapper that prefixes the prompt the user
// already has (their profile ran first) with OSC 9;9 <folder> (the Windows Terminal sequence; ConPTY passes it through).
// Main reads it from the output: the real folder for Ctrl+Shift+N and "Nueva shell", and when the last prompt showed
// (an Enter after it = a command still running: the close confirm). No double quotes: nothing to escape on the command line
export const PROMPT_HOOK = "$__vg=$function:prompt;function global:prompt{$p=& $__vg;-join([char]27,']9;9;',$PWD.ProviderPath,[char]7,$p)}";
const OSC_CWD = /\x1b\]9;9;"?([^\x07\x1b"]*)"?(?:\x07|\x1b\\)/g, MARK = '\x1b]9;9;';
// -> { cwd: the last folder announced in tail + chunk (null: none), tail: an unfinished mark to prepend to the next chunk }
export function scanCwd(tail, chunk) {
  const s = tail + chunk;
  let cwd = null, end = 0;
  for (const m of s.matchAll(OSC_CWD)) { cwd = m[1]; end = m.index + m[0].length; }
  const i = s.lastIndexOf('\x1b'), seg = i >= end ? s.slice(i) : '';
  const open = seg && seg.length <= 1024 && !seg.includes('\x07') && (seg.length < MARK.length ? MARK.startsWith(seg) : seg.startsWith(MARK));
  return { cwd, tail: open ? seg : '' };
}

const FLOW_HIGH = 512 * 1024, FLOW_LOW = 128 * 1024, FLUSH_MS = 8, FLUSH_MAX = 64 * 1024;
const KEEP_CLAUDE = /^CLAUDE_CODE_(NO_FLICKER|SCROLL_SPEED)$|^CLAUDE_CONFIG_DIR$/;
export const validSize = (cols, rows) => [cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 1000);

export function buildEnv(base, PATH, id) {
  const env = { ...base };
  // Git Bash leaves both PATH (stale) and Path: drop every casing, or the child may get the stale one
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k];
  Object.assign(env, { Path: PATH, TERM: 'xterm-256color', CLAUDE_CODE_NO_FLICKER: '1', CLAUDE_CODE_SCROLL_SPEED: '3', ALDEA_TERM_ID: id });
  delete env.ELECTRON_RUN_AS_NODE;
  for (const k of Object.keys(env)) if (/^CLAUDE/.test(k) && !KEEP_CLAUDE.test(k)) delete env[k]; // nested-session vars if launched from inside claude
  return env;
}

export function createPtyManager({ send, onExit, onInput, log }) {
  // ponytail: the record object IS the spawn generation; a callback whose record is no longer in the map is stale
  const terms = new Map(); // id -> { proc, cols, rows, pending, timer, unacked, paused }

  function flush(id, t) {
    clearTimeout(t.timer); t.timer = null;
    if (terms.get(id) !== t || !t.pending) return;
    const data = t.pending; t.pending = '';
    t.unacked += data.length;
    send('data', { id, data });
    if (!t.paused && t.unacked > FLOW_HIGH) { t.paused = true; t.proc.pause(); }
  }

  // extra: the user's claude arguments (main parsed them: term-opts.parseClaudeArgs), an argv array; shell: ui.shell
  function spawn(id, { kind, cwd, cols, rows, settingsPath, resumeId, extra = [], shell = 'auto' }) {
    if (terms.has(id)) return { error: tr('err.alive', id) };
    if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return { error: tr('err.noFolder', cwd) };
    if (!validSize(cols, rows)) { cols = 80; rows = 24; }
    const env = buildEnv(process.env, freshPath(), id);
    let file, args = [];
    if (kind === 'claude') {
      const c = detectClaude(env.Path);
      if (c.status !== 'ok') return { error: tr(c.status === 'cmd' ? 'err.claudeCmd' : 'err.noClaude') };
      file = c.path;
      args = ['--settings', settingsPath, ...(resumeId ? ['--resume', resumeId] : []), ...extra];
      // test-only extra args; {id} -> terminal id. Unset = --permission-mode default: the author's global defaultMode is
      // auto, which never asks, so the driver could never raise attn
      if (process.env.ALDEA_AUTO === '1') args.push(...(process.env.ALDEA_CLAUDE_ARGS ?? '--permission-mode default').replace(/\{id\}/g, id).split(' ').filter(Boolean));
    } else {
      const found = detectShells(env.Path), s = shellSpawn(resolveShell(shell, found), found[resolveShell(shell, found)] || 'powershell.exe');
      ({ file, args } = s);
      Object.assign(env, s.env);
    }
    let proc;
    try { proc = pty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env }); }
    catch (e) { log(`spawn-error ${id} ${e.message}`); return { error: e.message }; }
    log(`spawn ${id} ${kind} ${cols}x${rows}${resumeId ? ' resume' : ''} ${path.basename(file)}${extra.length ? ` argv ${JSON.stringify(extra)}` : ''}`);
    // last: the last byte in or out (auto-sleep); cwd / promptAt / ranAt: the shell's prompt marks (scanCwd)
    const t = { proc, cols, rows, pending: '', timer: null, unacked: 0, paused: false, kind, last: Date.now(), cwd: null, oscTail: '', promptAt: 0, ranAt: 0 };
    t.exited = new Promise((r) => proc.onExit(r)); // killAll waits on it, killed or not
    terms.set(id, t);
    proc.onData((d) => {
      if (terms.get(id) !== t) return;
      t.last = Date.now();
      if (kind === 'shell') {
        const r = scanCwd(t.oscTail, d);
        t.oscTail = r.tail;
        if (r.cwd !== null) { t.cwd = r.cwd; t.promptAt = t.last; log(`prompt ${id}`); } // the log: AUTO / ALDEA_LOG only
      }
      t.pending += d;
      if (t.pending.length >= FLUSH_MAX) flush(id, t);
      else if (!t.timer) t.timer = setTimeout(() => flush(id, t), FLUSH_MS);
    });
    proc.onExit(({ exitCode }) => {
      if (terms.get(id) !== t) return; // killed (or replaced by a restart): its exit means nothing
      flush(id, t);
      terms.delete(id);
      log(`exit ${id} ${exitCode}`);
      onExit(id, exitCode);
    });
    return { ok: true };
  }

  function write(id, data) {
    const t = terms.get(id);
    if (!t || typeof data !== 'string') return;
    log(`input ${id} ${JSON.stringify(data)}`);
    if (!isReport(data)) { onInput(id, data); t.last = Date.now(); if (data.includes('\r')) t.ranAt = t.last; } // before the write: main derives input/interrupt from it
    t.proc.write(data);
  }

  function resizeAll(cols, rows) {
    log(`resizeAll ${cols}x${rows}`);
    if (!validSize(cols, rows)) return;
    for (const t of terms.values()) {
      if (t.cols === cols && t.rows === rows) continue; // ConPTY repaints on every resize: no-op guard
      t.cols = cols; t.rows = rows;
      try { t.proc.resize(cols, rows); } catch {} // a PTY exiting right now
    }
  }

  // one PTY alone (a pane of the split, spec 2026-12-07-worktree-split: its own box); the rest keep the shared size
  function resize(id, cols, rows) {
    const t = terms.get(id);
    if (!t || !validSize(cols, rows) || (t.cols === cols && t.rows === rows)) return;
    log(`resize ${id} ${cols}x${rows}`);
    t.cols = cols; t.rows = rows;
    try { t.proc.resize(cols, rows); } catch {} // a PTY exiting right now
  }

  // a fresh xterm on a live PTY (after a renderer crash): a size change and back makes the program (Claude's TUI)
  // repaint into it. The size main keeps (t.cols) never changes
  function nudge(id) {
    const t = terms.get(id);
    if (!t || t.cols < 2) return;
    log(`nudge ${id}`);
    try { t.proc.resize(t.cols - 1, t.rows); } catch {}
    setTimeout(() => { if (terms.get(id) === t) try { t.proc.resize(t.cols, t.rows); } catch {} }, 100);
  }

  // the renderer died with data in flight: it will never ack it, so every PTY starts over (or a paused one stays paused)
  function resetFlow() {
    log('resetFlow');
    for (const t of terms.values()) {
      t.unacked = 0;
      if (t.paused) { t.paused = false; t.proc.resume(); }
    }
  }

  function ack(id, n) {
    const t = terms.get(id);
    if (!t || !(n > 0)) return;
    t.unacked = Math.max(0, t.unacked - n);
    if (t.paused && t.unacked < FLOW_LOW) { t.paused = false; t.proc.resume(); }
  }

  function kill(id) {
    const t = terms.get(id);
    if (!t) return;
    terms.delete(id); // synchronous: a respawn can start right away, the old onExit is ignored
    clearTimeout(t.timer);
    try { t.proc.kill(); } catch {}
  }

  // resolves when every PTY has really exited (~0.2 s, capped at `ms`), so an exit that follows never races node-pty's
  // kill. ponytail: its "AttachConsole failed" trace is node-pty's own race (the agent attaches after the console closed): noise
  function killAll(ms = 2000) {
    const done = [...terms.values()].map((t) => t.exited);
    [...terms.keys()].forEach(kill);
    let timer;
    return Promise.race([Promise.all(done), new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer));
  }

  // stream l: a live PTY's folder as its shell last said (null: never said, or not a shell), whether a command runs (an
  // Enter after the last prompt; a shell that never drew a prompt mark is never busy) and how long since the last byte
  function info(id) {
    const t = terms.get(id);
    if (!t) return null;
    return { cwd: t.cwd, busy: t.kind === 'shell' && t.promptAt > 0 && t.ranAt > t.promptAt, idleMs: Date.now() - t.last };
  }

  return { spawn, write, resizeAll, resize, nudge, resetFlow, ack, kill, killAll, info, has: (id) => terms.has(id), ids: () => [...terms.keys()] };
}

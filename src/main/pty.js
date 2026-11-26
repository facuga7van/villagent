// PtyManager: node-pty spawn/write/resize/kill with a clean env, batching and flow control. Ported from the spike.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import pty from 'node-pty';
import { t as tr } from '../shared/i18n.js';

// Consomni terminals.ts:27-67: fresh PATH from the registry (the inherited one can be stale).
function regPath(key) {
  try {
    const out = execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'),
      ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(out);
    return m ? m[1].trim().replace(/%([^%]+)%/g, (a, n) => process.env[n] ?? a) : '';
  } catch { return ''; }
}
function freshPath() {
  const seen = new Set();
  return [regPath('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), regPath('HKCU\\Environment'), process.env.Path || '']
    .join(';').split(';').map((s) => s.trim()).filter((s) => {
      const k = s.replace(/[\\/]+$/, '').toLowerCase();
      if (!s || seen.has(k)) return false; seen.add(k); return true;
    }).join(';');
}
function which(PATH, exe) {
  for (const dir of PATH.split(';')) {
    const f = path.join(dir, exe);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// Focus (ESC[I / ESC[O) and mouse (SGR ESC[<b;x;yM|m, X10 ESC[M + 3 bytes) reports: xterm sends them on focus()
// and scroll, they are not the user answering, so they must not clear attn.
const REPORT = /^(?:\x1b\[[IO]|\x1b\[<\d+;\d+;\d+[Mm]|\x1b\[M[\s\S]{3})+$/;
export const isReport = (data) => REPORT.test(data);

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

  function spawn(id, { kind, cwd, cols, rows, settingsPath, resumeId }) {
    if (terms.has(id)) return { error: tr('err.alive', id) };
    if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return { error: tr('err.noFolder', cwd) };
    if (!validSize(cols, rows)) { cols = 80; rows = 24; }
    const env = buildEnv(process.env, freshPath(), id);
    let file, args = [];
    if (kind === 'claude') {
      file = which(env.Path, 'claude.exe');
      if (!file) return { error: which(env.Path, 'claude.cmd') ? tr('err.claudeCmd') : tr('err.noClaude') };
      args = ['--settings', settingsPath, ...(resumeId ? ['--resume', resumeId] : [])];
      // test-only extra args; {id} -> terminal id. Unset = --permission-mode default: Facu's global defaultMode is
      // auto, which never asks, so the driver could never raise attn
      if (process.env.ALDEA_AUTO === '1') args.push(...(process.env.ALDEA_CLAUDE_ARGS ?? '--permission-mode default').replace(/\{id\}/g, id).split(' ').filter(Boolean));
    } else {
      file = which(env.Path, 'pwsh.exe') || which(env.Path, 'powershell.exe') || 'powershell.exe';
    }
    let proc;
    try { proc = pty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env }); }
    catch (e) { log(`spawn-error ${id} ${e.message}`); return { error: e.message }; }
    log(`spawn ${id} ${kind} ${cols}x${rows}`);
    const t = { proc, cols, rows, pending: '', timer: null, unacked: 0, paused: false };
    t.exited = new Promise((r) => proc.onExit(r)); // killAll waits on it, killed or not
    terms.set(id, t);
    proc.onData((d) => {
      if (terms.get(id) !== t) return;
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
    if (!isReport(data)) onInput(id, data); // before the write: main derives input/interrupt from it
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

  return { spawn, write, resizeAll, nudge, resetFlow, ack, kill, killAll, has: (id) => terms.has(id) };
}

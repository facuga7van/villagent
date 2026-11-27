// Aldea spike (Electron). Throwaway: one file for main, no architecture.
const { app, BrowserWindow, ipcMain, clipboard } = require('electron');
const pty = require('node-pty');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const CWD = process.env.ALDEA_CWD || 'C:\\tmp\\aldea-spikes\\sandbox';
const LOGDIR = process.env.ALDEA_LOGDIR || app.getPath('userData');
fs.mkdirSync(LOGDIR, { recursive: true });
const LOG = path.join(LOGDIR, 'events.log');
const log = (s) => fs.appendFileSync(LOG, `${Date.now()} ${s}\n`);
log(`boot pid=${process.pid}`);

if (process.env.ALDEA_AUTO) {
  // ponytail: test-mode only, so an occluded window keeps painting for capturePage.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
}

// the reference terminal app terminals.ts:27-67: fresh PATH from the registry (inherited one can be stale).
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
function resolveClaude(PATH) {
  for (const dir of PATH.split(';')) {
    const f = path.join(dir, 'claude.exe');
    if (fs.existsSync(f)) return f;
  }
  throw new Error('claude.exe not in PATH');
}

// ---- state + hooks ----
const terms = new Map(); // id -> {proc, cols, rows, pending, timer, unacked, paused, state, tool, sawPrompt}
let win, hookPort;
const send = (ch, p) => win && !win.isDestroyed() && win.webContents.send(ch, p);

function setState(id, state, tool = null) {
  const t = terms.get(id);
  if (!t || (t.state === state && t.tool === tool)) return;
  t.state = state; t.tool = tool;
  log(`state ${id} ${state}${tool ? '(' + tool + ')' : ''}`);
  send('state', { id, state, tool });
}

const ATTN_NOTIF = new Set(['permission_prompt', 'agent_needs_input', 'elicitation_dialog']);
function onHook(id, ev, p) {
  const t = terms.get(id);
  log(`hook ${id} ${ev} ${p.tool_name || p.notification_type || ''} ${ev === 'UserPromptSubmit' ? JSON.stringify(p.prompt) : ''}`);
  if (!t) return;
  t.sawPrompt = false;
  switch (ev) {
    case 'SessionStart': return setState(id, 'idle');
    case 'UserPromptSubmit': return setState(id, 'working');
    case 'PreToolUse': return setState(id, /^(AskUserQuestion|ExitPlanMode)$/.test(p.tool_name) ? 'attn' : 'working', p.tool_name);
    case 'PermissionRequest': return setState(id, 'attn', p.tool_name);
    case 'PostToolUse': case 'PostToolUseFailure': return setState(id, 'working');
    case 'Notification': return ATTN_NOTIF.has(p.notification_type) && setState(id, 'attn', t.tool);
    case 'Stop': return setState(id, 'idle');
    case 'SessionEnd': return setState(id, 'closed');
  }
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.writeHead(200); res.end(); // empty 2xx = no decision, Claude carries on
    const m = /^\/h\/(\w+)\/(\w+)$/.exec(req.url);
    let p = {}; try { p = JSON.parse(body); } catch {}
    if (m) onHook(m[1], m[2], p);
  });
});

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Notification', 'Stop', 'SessionEnd'];
function hookSettings(id) {
  const hooks = {};
  for (const ev of EVENTS) hooks[ev] = [{ hooks: [{ type: 'http', url: `http://127.0.0.1:${hookPort}/h/${id}/${ev}`, timeout: 2 }] }];
  // SessionStart only accepts command/mcp_tool hooks (docs): one curl per session start
  hooks.SessionStart = [{ hooks: [{ type: 'command', command: `curl -s -m 2 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:${hookPort}/h/${id}/SessionStart`, timeout: 5 }] }];
  const f = path.join(app.getPath('userData'), 'hooks', `${id}.json`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ hooks }, null, 1));
  return f;
}

// ---- PTY (the reference terminal app terminals.ts:119-150 batching + flow control) ----
const FLOW_HIGH = 512 * 1024, FLOW_LOW = 128 * 1024, FLUSH_MS = 8, FLUSH_MAX = 64 * 1024;
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b./g, '');
function flush(id) {
  const t = terms.get(id);
  if (!t) return;
  clearTimeout(t.timer); t.timer = null;
  if (!t.pending) return;
  const data = t.pending; t.pending = '';
  t.unacked += data.length;
  send('data', { id, data });
  if (!t.paused && t.unacked > FLOW_HIGH) { t.paused = true; t.proc.pause(); }
}

function createTerm(id, cols, rows) {
  const env = { ...process.env, Path: freshPath(), TERM: 'xterm-256color', CLAUDE_CODE_NO_FLICKER: '1', CLAUDE_CODE_SCROLL_SPEED: '3', ALDEA_TERM_ID: id };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const k of Object.keys(env)) if (/^CLAUDE/.test(k) && !/^CLAUDE_CODE_(NO_FLICKER|SCROLL_SPEED)$|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k]; // nested-session vars if launched from inside claude
  const bin = resolveClaude(env.Path);
  const args = ['--settings', hookSettings(id), ...(process.env.ALDEA_CLAUDE_ARGS || '').replace(/\{id\}/g, id).split(' ').filter(Boolean)];
  fs.mkdirSync(CWD, { recursive: true });
  log(`spawn ${id} ${bin} ${args.join(' ')} ${cols}x${rows}`);
  let proc;
  try { proc = pty.spawn(bin, args, { name: 'xterm-256color', cols, rows, cwd: CWD, env }); }
  catch (e) { log(`spawn-error ${id} ${e.message}`); return { error: e.message }; }
  const t = { proc, cols, rows, pending: '', timer: null, unacked: 0, paused: false, state: 'idle', tool: null, sawPrompt: false, first: true };
  terms.set(id, t);
  proc.onData((d) => {
    if (t.first) { t.first = false; log(`ptyfirst ${id}`); }
    // latency probe: when does the permission dialog become visible in the PTY stream?
    if (!t.sawPrompt && /proceed\?/.test(strip(d))) { t.sawPrompt = true; log(`ptyprompt ${id}`); }
    if (t.echoAt) { log(`echo ${id} ${Date.now() - t.echoAt}`); t.echoAt = 0; }
    t.pending += d;
    if (t.pending.length >= FLUSH_MAX) flush(id);
    else if (!t.timer) t.timer = setTimeout(() => flush(id), FLUSH_MS);
  });
  proc.onExit(({ exitCode }) => { flush(id); log(`exit ${id} ${exitCode}`); setState(id, 'closed'); send('exit', { id }); });
  return { ok: true };
}

ipcMain.handle('create', (_e, { id, cols, rows }) => createTerm(id, cols, rows));
ipcMain.on('write', (_e, { id, data }) => {
  const t = terms.get(id);
  if (!t) return;
  log(`input ${id} ${JSON.stringify(data)}`);
  if (t.state === 'attn') setState(id, 'working', t.tool); // scope rule 2: typing clears attn
  // a user interrupt fires no Stop hook: bare Esc / Ctrl+C while working -> idle (a later hook corrects it)
  else if (t.state === 'working' && (data === '\x1b' || data === '\x03')) setState(id, 'idle');
  if (data.length === 1 && data >= ' ') t.echoAt = Date.now(); // latency probe: keystroke -> next PTY output
  t.proc.write(data);
});
ipcMain.on('resize', (_e, { id, cols, rows }) => {
  const t = terms.get(id);
  if (!t || !(cols > 0) || !(rows > 0) || (t.cols === cols && t.rows === rows)) return; // ConPTY repaints on every resize: no-op guard
  t.cols = cols; t.rows = rows; t.proc.resize(cols, rows);
  log(`resize ${id} ${cols}x${rows}`);
});
ipcMain.on('ack', (_e, { id, n }) => {
  const t = terms.get(id);
  if (!t) return;
  t.unacked = Math.max(0, t.unacked - n);
  if (t.paused && t.unacked < FLOW_LOW) { t.paused = false; t.proc.resume(); }
});
ipcMain.on('info', (e) => { e.returnValue = { build: Number(os.release().split('.')[2]) || 0 }; });
ipcMain.handle('clip-read', () => clipboard.readText());
ipcMain.on('clip-write', (_e, s) => clipboard.writeText(s));
ipcMain.on('mark', (_e, s) => log(s));

process.on('uncaughtException', (e) => log(`uncaught ${e.stack}`));

app.whenReady().then(() => {
  server.listen(0, '127.0.0.1', () => {
    hookPort = server.address().port;
    log(`hookport ${hookPort}`);
    win = new BrowserWindow({
      width: 1000, height: 760, show: false, backgroundColor: '#1b1b22',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
    });
    win.removeMenu();
    win.once('ready-to-show', () => { log('ready-to-show'); win.showInactive(); });
    win.loadFile('index.html');
    if (process.env.ALDEA_AUTO) require('./auto.js')(win, log, LOGDIR);
  });
});
app.on('window-all-closed', () => { for (const t of terms.values()) try { t.proc.kill(); } catch {} app.quit(); });

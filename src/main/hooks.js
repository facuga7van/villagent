// Per-terminal Claude Code hook settings (passed with --settings) + localhost hook server. No Electron imports.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// SessionEnd is NOT registered: it fires on /clear too and never changes state (spec).
const HTTP_EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure'];
const MAX_BODY = 1024 * 1024;

export function writeHookSettings(dir, id, port) {
  const hooks = {};
  for (const ev of HTTP_EVENTS) hooks[ev] = [{ hooks: [{ type: 'http', url: `http://127.0.0.1:${port}/h/${id}/${ev}`, timeout: 2 }] }];
  // SessionStart only accepts command/mcp_tool hooks (spike gotcha 1): one curl per session start
  hooks.SessionStart = [{ hooks: [{ type: 'command', command: `curl -s -m 2 -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:${port}/h/${id}/SessionStart`, timeout: 5 }] }];
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${id}.json`);
  fs.writeFileSync(f, JSON.stringify({ hooks }, null, 1));
  return f;
}

export function startHookServer(onEvent) {
  const server = http.createServer((req, res) => {
    const m = req.method === 'POST' ? /^\/h\/(\w+)\/(\w+)$/.exec(req.url) : null;
    if (!m) { res.writeHead(404); res.end(); req.resume(); return; }
    let body = '', size = 0, dead = false;
    req.on('data', (c) => {
      if (dead) return;
      size += c.length;
      if (size > MAX_BODY) { dead = true; res.writeHead(413, { Connection: 'close' }); res.end(); return; }
      body += c;
    });
    req.on('end', () => {
      if (dead) return;
      res.writeHead(200); res.end(); // empty 2xx = no decision, Claude carries on
      let p = {}; try { p = JSON.parse(body); } catch {}
      onEvent(m[1], m[2], p);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port,
      close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }),
    }));
  });
}

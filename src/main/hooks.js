// Per-terminal Claude Code hook settings (passed with --settings) + localhost hook server. No Electron imports.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// SessionEnd is NOT registered: it fires on /clear too and never changes state (spec).
// PreCompact/PostCompact (the aging feature): http is supported on both; our empty 2xx never blocks a compaction nor adds
// instructions to its summary (code.claude.com/docs/en/hooks "PreCompact output")
const HTTP_EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact'];
const MAX_BODY = 1024 * 1024;

// nonce = this spawn's generation ([a-z0-9]+): hooks from a killed process (restart) carry an old one and are ignored
export function writeHookSettings(dir, id, port, nonce) {
  const hooks = {};
  for (const ev of HTTP_EVENTS) hooks[ev] = [{ hooks: [{ type: 'http', url: `http://127.0.0.1:${port}/h/${id}/${ev}?g=${nonce}`, timeout: 2 }] }];
  // SessionStart only accepts command/mcp_tool hooks (spike gotcha 1): one curl per session start. URL quoted: '?' is a shell glob
  hooks.SessionStart = [{ hooks: [{ type: 'command', command: `curl -s -m 2 -H "Content-Type: application/json" --data-binary @- "http://127.0.0.1:${port}/h/${id}/SessionStart?g=${nonce}"`, timeout: 5 }] }];
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${id}.json`);
  fs.writeFileSync(f, JSON.stringify({ hooks }, null, 1));
  return f;
}

export function startHookServer(onEvent) {
  const server = http.createServer((req, res) => {
    // Origin = a browser page; Claude Code and curl never send it
    const m = req.method === 'POST' && !req.headers.origin ? /^\/h\/([a-z0-9]+)\/([A-Za-z]+)(?:\?g=([a-z0-9]+))?$/.exec(req.url) : null;
    if (!m) { res.writeHead(404); res.end(); req.resume(); return; }
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
    req.on('end', () => {
      res.writeHead(200); res.end(); // empty 2xx = no decision, Claude carries on
      let p = {};
      // ponytail: over the cap the body is dropped, the event (in the URL) is kept
      if (size <= MAX_BODY) try { p = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
      if (!p || typeof p !== 'object') p = {};
      try { onEvent(m[1], m[2], p, m[3] ?? null); } catch (e) { console.error('hook', m[1], m[2], e); }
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

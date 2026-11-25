import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeHookSettings, startHookServer } from '../src/main/hooks.js';

test('settings file: 8 http events + command SessionStart, no SessionEnd', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-h-'));
  const f = writeHookSettings(dir, 't1', 4242);
  assert.equal(f, path.join(dir, 't1.json'));
  const { hooks } = JSON.parse(fs.readFileSync(f, 'utf8'));
  const http = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure'];
  for (const ev of http) {
    const h = hooks[ev][0].hooks[0];
    assert.equal(h.type, 'http'); assert.equal(h.url, `http://127.0.0.1:4242/h/t1/${ev}`); assert.equal(h.timeout, 2);
  }
  const s = hooks.SessionStart[0].hooks[0];
  assert.equal(s.type, 'command'); assert.match(s.command, /^curl .*http:\/\/127\.0\.0\.1:4242\/h\/t1\/SessionStart$/); assert.equal(s.timeout, 5);
  assert.equal(hooks.SessionEnd, undefined);
  assert.equal(Object.keys(hooks).length, 9);
});

async function withServer(fn) {
  const calls = [];
  const srv = await startHookServer((...a) => calls.push(a));
  try { await fn(`http://127.0.0.1:${srv.port}`, calls); } finally { await srv.close(); }
}

test('POST /h/<id>/<Event> calls onEvent and answers 200 empty', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: '{"a":1}' });
  assert.equal(r.status, 200); assert.equal(await r.text(), '');
  assert.deepEqual(calls, [['t1', 'Stop', { a: 1 }]]);
}));

test('GET -> 404, no event', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`);
  assert.equal(r.status, 404); assert.equal(calls.length, 0);
}));

test('bad JSON -> payload {}', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: 'nope{' });
  assert.equal(r.status, 200); assert.deepEqual(calls, [['t1', 'Stop', {}]]);
}));

test('bad path -> 404; body over 1 MB -> 413', () => withServer(async (base, calls) => {
  assert.equal((await fetch(`${base}/x`, { method: 'POST', body: '{}' })).status, 404);
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: 'x'.repeat(1024 * 1024 + 1) }).catch(() => null);
  if (r) assert.equal(r.status, 413); // connection may be reset instead of a clean 413
  assert.equal(calls.length, 0);
}));

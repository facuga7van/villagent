import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeHookSettings, startHookServer } from '../src/main/hooks.js';

test('settings file: 12 http events (Task 70: the subagent pair; the aging feature: the compaction pair) + command SessionStart, no SessionEnd', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-h-'));
  const f = writeHookSettings(dir, 't1', 4242, 'n7');
  assert.equal(f, path.join(dir, 't1.json'));
  const { hooks } = JSON.parse(fs.readFileSync(f, 'utf8'));
  const http = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact'];
  for (const ev of http) {
    const h = hooks[ev][0].hooks[0];
    assert.equal(h.type, 'http'); assert.equal(h.url, `http://127.0.0.1:4242/h/t1/${ev}?g=n7`); assert.equal(h.timeout, 2);
  }
  const s = hooks.SessionStart[0].hooks[0];
  assert.equal(s.type, 'command'); assert.match(s.command, /^curl .*"http:\/\/127\.0\.0\.1:4242\/h\/t1\/SessionStart\?g=n7"$/); assert.equal(s.timeout, 5);
  assert.equal(hooks.SessionEnd, undefined);
  assert.equal(Object.keys(hooks).length, 13);
});

async function withServer(fn) {
  const calls = [];
  const srv = await startHookServer((...a) => calls.push(a));
  try { await fn(`http://127.0.0.1:${srv.port}`, calls); } finally { await srv.close(); }
}

test('POST /h/<id>/<Event> calls onEvent and answers 200 empty', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: '{"a":1}' });
  assert.equal(r.status, 200); assert.equal(await r.text(), '');
  assert.deepEqual(calls, [['t1', 'Stop', { a: 1 }, null]]);
}));

test('nonce in the query is passed through; a malformed query is a 404', () => withServer(async (base, calls) => {
  assert.equal((await fetch(`${base}/h/t1/Stop?g=ab12`, { method: 'POST', body: '{}' })).status, 200);
  assert.equal((await fetch(`${base}/h/t1/Stop?g=A-1`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/h/t1/Stop?x=1`, { method: 'POST', body: '{}' })).status, 404);
  assert.deepEqual(calls, [['t1', 'Stop', {}, 'ab12']]);
}));

test('GET -> 404, no event', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`);
  assert.equal(r.status, 404); assert.equal(calls.length, 0);
}));

test('bad JSON -> payload {}', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: 'nope{' });
  assert.equal(r.status, 200); assert.deepEqual(calls, [['t1', 'Stop', {}, null]]);
}));

test('bad path -> 404', () => withServer(async (base, calls) => {
  assert.equal((await fetch(`${base}/x`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/h/T-1/Stop`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal(calls.length, 0);
}));

test('body over 1 MB is dropped but the event is delivered with {} (200)', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: 'x'.repeat(1024 * 1024 + 1) });
  assert.equal(r.status, 200); assert.deepEqual(calls, [['t1', 'Stop', {}, null]]);
}));

test('JSON null payload becomes {}', () => withServer(async (base, calls) => {
  await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: 'null' });
  assert.deepEqual(calls, [['t1', 'Stop', {}, null]]);
}));

test('multibyte UTF-8 is decoded once', () => withServer(async (base, calls) => {
  await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: JSON.stringify({ s: 'x' + 'é'.repeat(50000) }) });
  assert.equal(calls[0][2].s.length, 50001); // odd offset: chunks split a 2-byte char
}));

test('request with an Origin header -> 404', () => withServer(async (base, calls) => {
  const r = await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: '{}', headers: { Origin: 'http://evil.example' } });
  assert.equal(r.status, 404); assert.equal(calls.length, 0);
}));

test('onEvent throwing does not break the server', async () => {
  let n = 0;
  const srv = await startHookServer(() => { if (n++ === 0) throw new Error('boom'); });
  const origErr = console.error; console.error = () => {};
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    assert.equal((await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: '{}' })).status, 200);
    assert.equal((await fetch(`${base}/h/t1/Stop`, { method: 'POST', body: '{}' })).status, 200);
    assert.equal(n, 2);
  } finally { console.error = origErr; await srv.close(); }
});

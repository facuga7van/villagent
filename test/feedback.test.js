import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEEDBACK_URL, KINDS, MAX, emptyDraft, isDraft, payload, result, send } from '../src/shared/feedback.js';

const CTX = { lang: 'es', appVersion: '0.1.0', os: 'Windows 10.0.26100' };

test('payload: exactly the seven fields, the text and the email trimmed', () => {
  const p = payload({ kind: 'idea', message: '  hola \n', email: ' a@b.co ' }, CTX);
  assert.deepEqual(p, { message: 'hola', email: 'a@b.co', kind: 'idea', source: 'app', lang: 'es', appVersion: '0.1.0', os: 'Windows 10.0.26100' });
  assert.deepEqual(Object.keys(p), ['message', 'email', 'kind', 'source', 'lang', 'appVersion', 'os']);
  assert.equal(payload({ kind: 'bug', message: 'x', email: '' }, { ...CTX, lang: 'en' }).lang, 'en');
  assert.equal(payload({ kind: 'bug', message: 'x', email: '' }, { ...CTX, lang: 'de' }).lang, 'es'); // only es / en
  // extra keys in the draft never leave the PC
  assert.deepEqual(Object.keys(payload({ kind: 'bug', message: 'x', email: '', path: 'C:/secret', log: 'y' }, CTX)), ['message', 'email', 'kind', 'source', 'lang', 'appVersion', 'os']);
});

test('payload: null when the draft cannot go', () => {
  const ok = { kind: 'other', message: 'x', email: '' };
  assert.ok(payload(ok, CTX));
  assert.ok(payload({ ...ok, message: 'y'.repeat(MAX) }, CTX));
  assert.ok(payload({ ...ok, message: `  ${'y'.repeat(MAX)}  ` }, CTX)); // the limit counts after the trim
  for (const bad of [null, 'x', {}, { ...ok, message: '' }, { ...ok, message: '  \n ' }, { ...ok, message: 'y'.repeat(MAX + 1) }, { ...ok, message: 5 },
    { ...ok, kind: 'rant' }, { ...ok, kind: undefined }, { ...ok, email: 'nope' }, { ...ok, email: 'a@b' }, { ...ok, email: 'a b@c.d' }, { ...ok, email: `${'a'.repeat(250)}@b.co` }, { ...ok, email: 3 }]) {
    assert.equal(payload(bad, CTX), null, JSON.stringify(bad)?.slice(0, 60));
  }
});

test('result: the server answer as what the form says', () => {
  assert.deepEqual(result(201), { ok: true });
  assert.deepEqual(result(429), { ok: false, reason: 'rate_limited' });
  for (const s of [400, 413, 415]) assert.deepEqual(result(s), { ok: false, reason: 'invalid' }, String(s));
  for (const s of [403, 404, 500, 502, 302]) assert.deepEqual(result(s), { ok: false, reason: 'server' }, String(s));
});

test('send: one JSON POST with a timeout; offline when fetch throws; invalid never fetches', async () => {
  const calls = [];
  const fetch = async (url, o) => { calls.push({ url, ...o }); return { status: 201 }; };
  assert.deepEqual(await send({ kind: 'bug', message: ' roto ', email: '' }, CTX, { url: 'http://x/api', fetch }), { ok: true });
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.deepEqual([c.url, c.method, c.headers], ['http://x/api', 'POST', { 'Content-Type': 'application/json' }]);
  assert.deepEqual(JSON.parse(c.body), { message: 'roto', email: '', kind: 'bug', source: 'app', lang: 'es', appVersion: '0.1.0', os: 'Windows 10.0.26100' });
  assert.ok(c.signal instanceof AbortSignal);
  assert.deepEqual(await send({ kind: 'bug', message: 'x', email: '' }, CTX, { fetch: async () => { throw new TypeError('fetch failed'); } }), { ok: false, reason: 'offline' });
  assert.deepEqual(await send({ kind: 'bug', message: 'x', email: '' }, CTX, { fetch: async () => ({ status: 429 }) }), { ok: false, reason: 'rate_limited' });
  assert.deepEqual(await send({ kind: 'bug', message: '', email: '' }, CTX, { fetch }), { ok: false, reason: 'invalid' });
  assert.equal(calls.length, 1);
  assert.equal(FEEDBACK_URL, 'https://villagent-feedback.wampaland.com.ar/api/feedback');
});

test('the stored draft (ui.feedback): kind, message, email, as typed, nothing else', () => {
  assert.deepEqual(KINDS, ['bug', 'idea', 'other']);
  assert.ok(isDraft(emptyDraft()));
  assert.ok(isDraft({ kind: 'idea', message: '  a  ', email: 'x' })); // untrimmed and half typed: it's a draft
  for (const bad of [null, [], { kind: 'idea', message: '' }, { kind: 'x', message: '', email: '' }, { kind: 'bug', message: 'y'.repeat(MAX + 1), email: '' },
    { kind: 'bug', message: '', email: 'e'.repeat(255) }, { kind: 'bug', message: '', email: '', extra: 1 }]) assert.equal(isDraft(bad), false, JSON.stringify(bad)?.slice(0, 60));
});

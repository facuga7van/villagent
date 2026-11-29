import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { windowOf, tokensOf, parseTail, contextOf, stageOf, greyHair, stoop, cane, feathers, W200, W1M } from '../src/shared/aging.js';
import { readContext } from '../src/main/context.js';

const FIX = new URL('./fixtures/', import.meta.url);
const fixture = (n) => fs.readFileSync(new URL(n, FIX), 'utf8');

test('windowOf: native 1M models, 200K otherwise, [1m], the env switch and the tokens bump', () => {
  for (const m of ['claude-opus-5-5', 'claude-fable-5-2', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-5-5', 'claude-opus-4-7', 'claude-opus-4-8']) assert.equal(windowOf(m), W1M, m);
  for (const m of ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5-20251001', 'claude-haiku-4-5', 'claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022', 'my-gateway-alias', null]) assert.equal(windowOf(m), W200, String(m));
  assert.equal(windowOf('claude-opus-4-6[1m]'), W1M);
  assert.equal(windowOf('claude-opus-5-5', 0, { CLAUDE_CODE_DISABLE_1M_CONTEXT: '1' }), W200);
  assert.equal(windowOf('claude-sonnet-4-6', 250_000), W1M); // over 200K: it can only be the [1m] variant
});

test('tokensOf: plain, k, M, the 100K floor, the flag reads 100..1000 as thousands', () => {
  assert.equal(tokensOf('200000'), 200_000);
  assert.equal(tokensOf('500k'), 500_000);
  assert.equal(tokensOf('1M'), 1_000_000);
  assert.equal(tokensOf('200'), 100_000); // the env var: 200 tokens, raised to the minimum
  assert.equal(tokensOf('200', 'thousands'), 200_000); // --autocompact 200
  assert.equal(tokensOf('nope'), null);
  assert.equal(tokensOf(undefined), null);
});

test('parseTail 1M fixture: the last main-conversation reply (sidechain, synthetic and meta lines skipped)', () => {
  const r = parseTail(fixture('transcript-1m.jsonl'));
  assert.deepEqual(r, { tokens: 2 + 351 + 639483, model: 'claude-opus-5-5', compacted: false });
  const c = contextOf(r);
  assert.equal(c.window, W1M); assert.equal(c.pct, 64);
  assert.equal(stageOf(c.pct), 1);
});

test('parseTail: a boundary after the last reply = just compacted (postTokens, or nothing to say yet)', () => {
  const lines = fixture('transcript-1m.jsonl').split('\n');
  const upToBoundary = lines.slice(0, 3).join('\n'); // ...reply at 966K, then the boundary with postTokens 36551
  const r = parseTail(upToBoundary);
  assert.deepEqual(r, { tokens: 36551, model: 'claude-opus-5-5', compacted: true });
  assert.equal(contextOf(r).pct, 4);
  const old = parseTail(fixture('transcript-200k.jsonl')); // a boundary with no postTokens (older Claude Code)
  assert.deepEqual(old, { tokens: null, model: 'claude-sonnet-4-6', compacted: true });
  assert.deepEqual(contextOf(old), { pct: null, tokens: null, window: null, compacted: true });
});

test('parseTail 200K: the same tokens are 4x older on a 200K window; a cut first line is skipped', () => {
  const lines = fixture('transcript-200k.jsonl').split('\n').slice(0, 4).join('\n');
  const c = contextOf(parseTail(lines));
  assert.equal(c.window, W200); assert.equal(c.pct, 82); assert.equal(stageOf(c.pct), 2);
  const broken = '{"type":"assist' + fixture('transcript-200k.jsonl').split('\n').slice(1, 4).join('\n').slice(0); // a partial line first
  assert.equal(parseTail(broken, true).tokens, 3 + 1000 + 163000);
});

test('contextOf: the auto-compact window, from the env or the claude arguments, is the 100 %', () => {
  const r = { tokens: 150_000, model: 'claude-opus-5-5', compacted: false };
  assert.equal(contextOf(r).pct, 15);
  assert.equal(contextOf(r, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }).pct, 75);
  assert.equal(contextOf(r, {}, { compactAt: 300_000 }).pct, 50);
  assert.equal(contextOf({ tokens: 150_000, model: 'claude-opus-4-6', compacted: false }, {}, { hint: 'opus[1m]' }).window, W1M);
  assert.equal(contextOf({ tokens: 400_000, model: 'claude-opus-4-6', compacted: false }, {}, { compactAt: 300_000 }).pct, 100); // capped
});

test('stageOf: <50 young, 50 greying, 70 slower, 85 cane; null young', () => {
  assert.deepEqual([null, 0, 49, 50, 69, 70, 84, 85, 100].map(stageOf), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
});

test('readContext: the tail of a real-size file, and null for a missing one', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-ctx-')), f = path.join(d, 's.jsonl');
  // a reply, then 600 KB of other lines: the first 256 KB read finds nothing, the next one does
  const pad = Array.from({ length: 3000 }, (_, i) => JSON.stringify({ type: 'user', message: { role: 'user', content: 'x'.repeat(180) }, uuid: `p${i}` })).join('\n');
  fs.writeFileSync(f, fixture('transcript-1m.jsonl') + pad + '\n');
  const c = await readContext(f, {});
  assert.equal(c.pct, 64); assert.equal(c.window, W1M);
  assert.equal(await readContext(path.join(d, 'none.jsonl'), {}), null);
  fs.writeFileSync(f, '');
  assert.equal((await readContext(f, {})).pct, null);
});

// ---- the pixel ops, on a tiny strip: 2 frames of 8x10, feet at (4, 9)
const img = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
const set = (m, x, y, c) => { const k = (y * m.width + x) * 4; m.data.set([...c, 255], k); };
const get = (m, x, y) => { const k = (y * m.width + x) * 4; return [...m.data.slice(k, k + 4)]; };

test('greyHair: the hair colors ranked onto the stage greys, the ink kept, stage 0 untouched', () => {
  const m = img(4, 1);
  set(m, 0, 0, [0x18, 0x14, 0x25]); set(m, 1, 0, [0x3e, 0x27, 0x31]); set(m, 2, 0, [0x3f, 0x27, 0x31]); set(m, 3, 0, [0x5d, 0x3b, 0x4a]);
  const before = [...m.data];
  greyHair(m, 0);
  assert.deepEqual([...m.data], before);
  greyHair(m, 3);
  assert.deepEqual(get(m, 0, 0), [0x18, 0x14, 0x25, 255]);           // ink
  assert.deepEqual(get(m, 1, 0), get(m, 2, 0));                       // the off-by-one twins: one grey
  assert.deepEqual(get(m, 1, 0), [0x8b, 0x9b, 0xb4, 255]);           // darkest -> darkest of the white ramp
  assert.deepEqual(get(m, 3, 0), [0xff, 0xff, 0xff, 255]);           // lightest -> white
});

test('stoop: the head rows one px down and forward, inside their own frame', () => {
  const m = img(16, 10);
  set(m, 3, 2, [1, 2, 3]); set(m, 7, 3, [4, 5, 6]); set(m, 3, 8, [7, 8, 9]); set(m, 11, 1, [9, 9, 9]);
  stoop(m, 8, 9); // cut = 3
  assert.equal(get(m, 3, 2)[3], 0); assert.deepEqual(get(m, 4, 3), [1, 2, 3, 255]);
  assert.equal(get(m, 8, 4)[3], 0);                                   // the frame's last column never spills into the next
  assert.deepEqual(get(m, 3, 8), [7, 8, 9, 255]);                     // the body stays
  assert.deepEqual(get(m, 12, 2), [9, 9, 9, 255]);                    // frame 2 too
});

test('cane: one stick per frame on the feet line, ahead of the anchor', () => {
  const m = img(32, 12);
  cane(m, 16, 4, 11);
  for (const x0 of [0, 16]) { assert.deepEqual(get(m, x0 + 11, 10), [0x73, 0x3e, 0x39, 255]); assert.equal(get(m, x0 + 11, 11)[3], 0); }
});

test('feathers: n feathers (blue quill, white tip) on the figure top, 3 at most, none on an empty frame', () => {
  const m = img(16, 10);
  for (let x = 2; x < 8; x++) for (let y = 4; y < 9; y++) set(m, x, y, [0x3e, 0x27, 0x31]);
  const white = (q) => { let n = 0; for (let i = 0; i < q.data.length; i += 4) if (q.data[i] === 255 && q.data[i + 1] === 255 && q.data[i + 2] === 255) n++; return n; };
  const a = img(16, 10); a.data.set(m.data); feathers(a, 16, 1);
  const c = img(16, 10); c.data.set(m.data); feathers(c, 16, 7);
  assert.equal(white(a), 1); assert.equal(white(c), 3);
  assert.deepEqual(get(a, 4, 4), [0x00, 0x99, 0xdb, 255]); assert.deepEqual(get(a, 3, 2), [255, 255, 255, 255]);
  const e = img(16, 10); feathers(e, 16, 2); assert.equal(white(e), 0);
});

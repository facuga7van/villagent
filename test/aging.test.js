import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { windowOf, tokensOf, parseTail, contextOf, stageOf, greyHair, hairColors, shadowOf, autocompactOf, settingsWindow, stoop, cane, feathers, W200, W1M, OLD, SLOW } from '../src/shared/aging.js';
import { readContext, burst, settingsCompactAt, clearSettingsCache } from '../src/main/context.js';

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
  assert.equal(stageOf(c.pct), 2);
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
  assert.equal(c.window, W200); assert.equal(c.pct, 82); assert.equal(stageOf(c.pct), 3);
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

test('stageOf: <25 young, 25 highlights, 50 grey, 75 light grey, 85 the old one (cane); null young; slower as it goes', () => {
  assert.deepEqual([null, 0, 24, 25, 49, 50, 74, 75, 84, 85, 100].map(stageOf), [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(OLD, 4);
  assert.ok(SLOW.every((x, i) => i === 0 || x <= SLOW[i - 1]) && SLOW[OLD] < SLOW[3]);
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
  greyHair(m, OLD);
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

// ---- review fixes
test('autocompactOf: "--autocompact 200", "--autocompact=500k", absent', () => {
  assert.equal(autocompactOf(['--model', 'opus', '--autocompact', '200']), 200_000);
  assert.equal(autocompactOf(['--autocompact=500k']), 500_000);
  assert.equal(autocompactOf(['--autocompact=300']), 300_000);
  assert.equal(autocompactOf(['--verbose']), null);
});

test('contextOf: with no model in the tail (just compacted, only the boundary), the last known model sizes the window', () => {
  const r = { tokens: 12476, model: null, compacted: true };
  assert.equal(contextOf(r).window, W200);                                        // the bug: a 1M session read against 200K
  assert.deepEqual([contextOf(r, {}, { model: 'claude-opus-5-5' }).window, contextOf(r, {}, { model: 'claude-opus-5-5' }).pct], [W1M, 1]);
  assert.equal(contextOf(r, {}, { hint: 'claude-opus-5-5' }).window, W1M);       // SessionStart compact carries the model too
  assert.equal(contextOf({ tokens: 10, model: 'claude-sonnet-4-6', compacted: false }, {}, { model: 'claude-opus-5-5' }).window, W200); // the tail's own wins
});

test('readContext: an unchanged file is not read again; the size and the model come back; 4 MB at most', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-ctx2-')), f = path.join(d, 's.jsonl');
  fs.writeFileSync(f, fixture('transcript-1m.jsonl'));
  const a = await readContext(f, {});
  assert.equal(a.size, fs.statSync(f).size); assert.equal(a.model, 'claude-opus-5-5');
  assert.deepEqual(await readContext(f, {}, { size: a.size }), { same: true, size: a.size });
  // a boundary-only tail behind 5 MB of other lines: no reply in the 4 MB read, the last known model sizes it
  const pad = Array.from({ length: 26000 }, (_, i) => JSON.stringify({ type: 'user', message: { content: 'y'.repeat(180) }, uuid: `q${i}` })).join('\n');
  fs.writeFileSync(f, fixture('transcript-1m.jsonl').split('\n').slice(0, 2).join('\n') + '\n' + pad + '\n');
  const b = await readContext(f, {}, { model: 'claude-opus-5-5' });
  assert.equal(b.pct, null); assert.equal(b.model, 'claude-opus-5-5');            // gave up at 4 MB, kept the known model
});

test('burst: one run per window; a kick while pending or running runs once more after it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let runs = 0, release;
  const k = burst(() => { runs++; return new Promise((r) => { release = r; }); }, 1500);
  k(); k(); k();
  t.mock.timers.tick(1500); await Promise.resolve();
  assert.equal(runs, 1);                                                          // three kicks, one run
  k();                                                                            // while running
  release(); await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(1500); await Promise.resolve();
  assert.equal(runs, 2);                                                          // the late one is not lost
  release(); await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(5000); await Promise.resolve();
  assert.equal(runs, 2);                                                          // and nothing more
});

test('greyHair with the style palette: a strip missing a color greys the rest as the full strip does', () => {
  const strip = (cols) => { const m = img(cols.length, 1); cols.forEach((c, i) => set(m, i, 0, c)); return m; };
  const dark = [0x3e, 0x27, 0x31], mid = [0x5d, 0x3b, 0x4a], light = [0x94, 0x55, 0x42];
  const idle = strip([dark, mid, light]), walk = strip([dark, mid]), pal = hairColors([idle, walk]);
  greyHair(idle, 2, pal); greyHair(walk, 2, pal);
  assert.deepEqual(get(walk, 1, 0), get(idle, 1, 0));                             // mid greys the same in both
  const alone = strip([dark, mid]); greyHair(alone, 2);
  assert.notDeepEqual(get(alone, 1, 0), get(idle, 1, 0));                         // ranked alone it wouldn't
});

// ---- v2 (the owner's review)
test('shadowOf: the skin the hair paints right over the face is kept (and what joins it); a skin-toned crown highlight greys', () => {
  // a 6x5 head: hair rows 0-2, the shadow row 2 over the face rows 3-4 (base skin); a skin-toned highlight at the crown (row 0)
  const W = 6, hair = img(W, 5), base = img(W, 5), HAIR = [0x75, 0x3d, 0x3a], SH = [0xc8, 0x7f, 0x5b], SH2 = [0xc5, 0x81, 0x58], CROWN = [0xbb, 0x6d, 0x53], FACE = [0xe8, 0xad, 0x7d];
  for (let x = 0; x < W; x++) { set(hair, x, 0, HAIR); set(hair, x, 1, HAIR); set(hair, x, 2, HAIR); set(base, x, 3, FACE); set(base, x, 4, FACE); }
  set(hair, 4, 0, CROWN);                          // crown highlight: hair below it, not joined to the shadow
  set(hair, 1, 2, SH); set(hair, 2, 2, SH); set(hair, 3, 2, SH2);   // the row over the eyes
  set(hair, 2, 1, SH2);                            // a wedge joined to it
  const keep = shadowOf(hair, base);
  assert.deepEqual([keep[2 * W + 1], keep[2 * W + 2], keep[2 * W + 3], keep[1 * W + 2], keep[4]], [1, 1, 1, 1, 0]);
  const pal = hairColors({ img: hair, keep });
  assert.ok(pal.every((c) => !(c[0] === 0xc8 && c[1] === 0x7f)), 'the shadow never enters the palette');
  greyHair(hair, OLD, pal, keep);
  assert.deepEqual([get(hair, 1, 2).slice(0, 3), get(hair, 3, 2).slice(0, 3), get(hair, 2, 1).slice(0, 3)], [SH, SH2, SH2]);   // kept: skin
  assert.notDeepEqual(get(hair, 4, 0).slice(0, 3), CROWN);                                                                    // the crown greys
  assert.notDeepEqual(get(hair, 0, 0).slice(0, 3), HAIR);
});

test('greyHair stage 1 is salt and pepper: highlights light grey, the mid tone streaked grey, the dark kept; stage 2 keeps a warm dark', () => {
  const W = 4, cols = [[0x3e, 0x27, 0x31], [0x5d, 0x3b, 0x4a], [0x94, 0x55, 0x42]];
  const m1 = img(W, 3), m2 = img(W, 3);
  for (let x = 0; x < W; x++) cols.forEach((c, y) => { set(m1, x, y, c); set(m2, x, y, c); });
  greyHair(m1, 1); greyHair(m2, 2);
  const row = (m, y) => Array.from({ length: W }, (_, x) => get(m, x, y).slice(0, 3));
  assert.deepEqual(row(m1, 0), Array(W).fill(cols[0]));                                                   // dark kept
  assert.deepEqual(row(m1, 1), [[0x8b, 0x9b, 0xb4], cols[1], [0x8b, 0x9b, 0xb4], cols[1]]);              // mid: every other column
  assert.deepEqual(row(m1, 2), Array(W).fill([0xc0, 0xcb, 0xdc]));                                        // highlights light grey
  assert.deepEqual([row(m2, 0)[0], row(m2, 1)[0], row(m2, 2)[0]], [[0x3e, 0x27, 0x31], [0x5a, 0x69, 0x88], [0x8b, 0x9b, 0xb4]]);
});

test('settingsWindow: the first file that sets it decides; a model entry beats the top level in its file; "auto" is none', () => {
  const user = { autoCompactWindow: 500000, modelSettings: { 'claude-opus-5-5': { effortLevel: 'high', autoCompactWindow: 300000 } } };
  assert.equal(settingsWindow([null, {}, user], 'claude-opus-5-5'), 300000);
  assert.equal(settingsWindow([null, {}, user], 'claude-opus-5-5[1m]'), 300000);
  assert.equal(settingsWindow([user], 'claude-sonnet-5-5'), 500000);
  assert.equal(settingsWindow([{ autoCompactWindow: 'auto' }, user], 'claude-opus-5-5'), null);       // the project says auto
  assert.equal(settingsWindow([{ autoCompactWindow: 200000 }, user], 'claude-opus-5-5'), 200000);     // the project wins
  assert.equal(settingsWindow([{ modelSettings: { 'claude-haiku-4-5': { autoCompactWindow: '400k' } } }], 'claude-haiku-4-5-20251001'), 400000);
  assert.equal(settingsWindow([{ autoCompactWindow: 50 }], 'x'), null);
  assert.equal(settingsWindow([{ modelSettings: { 'claude-opus-5-5': { effortLevel: 'high' } } }], 'claude-opus-5-5'), null); // the author's own file
});

test('settingsCompactAt: the fixture files READ ONLY and asynchronously (local, project, the config dir), broken = unset, a BOM is fine', async () => {
  clearSettingsCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-cfg-')), cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-proj-'));
  fs.mkdirSync(path.join(cwd, '.claude'));
  const userFile = path.join(dir, 'settings.json');   // CLAUDE_CONFIG_DIR's settings.json (e.g. ~/.claude-max), not ~/.claude
  fs.writeFileSync(userFile, '\uFEFF' + JSON.stringify({ autoCompactWindow: 500000 }));   // saved by Notepad: a BOM
  fs.writeFileSync(path.join(cwd, '.claude', 'settings.json'), '{ not json');
  const before = fs.statSync(userFile).mtimeMs;
  assert.equal((await settingsCompactAt(cwd, dir))('claude-opus-5-5'), 500000);
  fs.writeFileSync(path.join(cwd, '.claude', 'settings.local.json'), JSON.stringify({ modelSettings: { 'claude-opus-5-5': { autoCompactWindow: 250000 } } }));
  assert.equal((await settingsCompactAt(cwd, dir))('claude-opus-5-5'), 500000);   // cached 30 s: the new file isn't read yet
  clearSettingsCache();
  assert.equal((await settingsCompactAt(cwd, dir))('claude-opus-5-5'), 250000);
  assert.equal((await settingsCompactAt(null, dir))('claude-opus-5-5'), 500000);
  assert.equal(fs.statSync(userFile).mtimeMs, before);   // never written
  // readContext reads them only when neither the env var nor the flag decides
  const f = path.join(cwd, 's.jsonl');
  fs.writeFileSync(f, JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage: { input_tokens: 150000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } }) + '\n');
  assert.equal((await readContext(f, {}, { settings: { cwd, dir } })).pct, 60);                              // 150K of a 250K point
  assert.equal((await readContext(f, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000' }, { settings: { cwd, dir } })).pct, 50);   // the env wins
  assert.equal((await readContext(f, {}, { settings: { cwd, dir }, compactAt: 200000 })).pct, 75);         // the flag wins
});

test('burst: kicks while the timer waits join that run; only a kick during the run runs it again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let runs = 0;
  const k = burst(async () => { runs++; }, 1500);
  k(); t.mock.timers.tick(500); k(); t.mock.timers.tick(1000); await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(5000); await new Promise((r) => setImmediate(r));
  assert.equal(runs, 1);   // the second kick came while it waited: no double run
});

test('contextOf: a stale "[1m]" hint gives way when the tail shows another model (a /model mid-session)', () => {
  const r = (model) => ({ tokens: 150000, model, compacted: false });
  assert.equal(contextOf(r('claude-opus-4-6'), {}, { hint: 'claude-opus-4-6[1m]' }).window, W1M);   // still that model: 1M
  assert.equal(contextOf(r('claude-opus-4-6'), {}, { hint: 'opus[1m]' }).window, W1M);              // the alias form
  assert.equal(contextOf(r('claude-sonnet-4-6'), {}, { hint: 'claude-opus-4-6[1m]' }).window, W200); // switched: its own 200K
  assert.equal(contextOf({ tokens: 10, model: null, compacted: true }, {}, { hint: 'claude-opus-4-6[1m]' }).window, W1M);
});

test('settingsWindow: under the 100K minimum is unusable for a number and a string alike', () => {
  assert.equal(settingsWindow([{ autoCompactWindow: 50000 }], 'x'), null);
  assert.equal(settingsWindow([{ autoCompactWindow: '50k' }], 'x'), null);
  assert.equal(settingsWindow([{ autoCompactWindow: '150k' }], 'x'), 150000);
});

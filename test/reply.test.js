import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReply } from '../src/shared/reply.js';

// lines shaped like Claude Code's transcript: one line per content block, tool results as user lines
const L = (o) => JSON.stringify(o);
const prompt = (uuid, text) => L({ type: 'user', uuid, message: { role: 'user', content: text } });
const say = (uuid, text, o = {}) => L({ type: 'assistant', uuid, message: { model: 'claude-opus-4-7', role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 3 } }, ...o });
const tool = (uuid) => L({ type: 'assistant', uuid, message: { model: 'claude-opus-4-7', content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'ls' } }] } });
const think = (uuid) => L({ type: 'assistant', uuid, message: { model: 'claude-opus-4-7', content: [{ type: 'thinking', thinking: 'secret plan' }] } });
const result = (uuid) => L({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'a.txt' }] } });

test('the last turn: its text blocks joined, tool_use / thinking / tool results skipped', () => {
  const t = [prompt('p0', 'old'), say('a0', 'old answer'), prompt('p1', 'how?'), think('a1'), say('a2', 'Let me look.'), tool('a3'), result('r1'),
    L({ type: 'assistant', uuid: 'a4', message: { model: 'm', content: [{ type: 'text', text: 'Step 1' }, { type: 'tool_use', name: 'X' }, { type: 'text', text: 'Step 2' }] } }), ''].join('\n');
  assert.deepEqual(parseReply(t), { text: 'Let me look.\n\nStep 1\n\nStep 2', key: 'p1', complete: true });
});

test('a new prompt with no reply yet keeps the previous reply', () => {
  const t = [prompt('p1', 'q'), say('a1', 'answer one'), prompt('p2', 'next?')].join('\n');
  assert.deepEqual(parseReply(t), { text: 'answer one', key: 'p1', complete: true });
});

test('sidechain, synthetic and meta lines never count; a meta user line is not a prompt', () => {
  const t = [prompt('p1', 'q'), say('a1', 'real'), say('s1', 'subagent text', { isSidechain: true }), L({ type: 'user', uuid: 's2', isSidechain: true, message: { content: 'sub prompt' } }),
    L({ type: 'assistant', uuid: 'x', message: { model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } }),
    L({ type: 'user', uuid: 'm1', isMeta: true, message: { content: 'Caveat: ...' } })].join('\n');
  assert.deepEqual(parseReply(t), { text: 'real', key: 'p1', complete: true });
});

test('a compaction starts a turn (boundary and summary)', () => {
  const t = [prompt('p1', 'q'), say('a1', 'before'), L({ type: 'system', subtype: 'compact_boundary', uuid: 'b1' }),
    L({ type: 'user', uuid: 'c1', isCompactSummary: true, message: { content: 'This session is being continued...' } }), say('a2', 'after')].join('\n');
  assert.deepEqual(parseReply(t), { text: 'after', key: 'c1', complete: true });
  // just compacted, nothing said since: the reply before it
  const u = [prompt('p1', 'q'), say('a1', 'before'), L({ type: 'system', subtype: 'compact_boundary', uuid: 'b1' })].join('\n');
  assert.equal(parseReply(u).text, 'before');
});

test('a partial last line and a cut first line are skipped; a turn whose start was cut is incomplete', () => {
  const t = [`ext":"half a line"}]}}`, say('a1', 'one'), say('a2', 'two'), '{"type":"assistant","uuid":"a3","message":{"content":[{"type":"te'].join('\n');
  assert.deepEqual(parseReply(t, true), { text: 'one\n\ntwo', key: 'a1', complete: false });
});

test('nothing said: null; a prompt with an image is a prompt; blank text blocks dropped', () => {
  assert.equal(parseReply(''), null);
  assert.equal(parseReply([prompt('p1', 'q'), tool('a1')].join('\n')), null);
  const img = L({ type: 'user', uuid: 'p2', message: { content: [{ type: 'image', source: {} }, { type: 'text', text: 'this?' }] } });
  assert.deepEqual(parseReply([prompt('p1', 'q'), say('a1', 'x'), img, say('a2', '  '), say('a3', 'y')].join('\n')), { text: 'y', key: 'p2', complete: true });
});

test('readContext with reply: reads on past 256 KB until the turn starts; without it, no reply key', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { readContext } = await import('../src/main/context.js');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-reply-')), f = path.join(d, 's.jsonl');
  // the prompt, a first text, 400 KB of tool results, then the last text (which has usage: the context stops at 256 KB)
  const big = Array.from({ length: 2000 }, (_, i) => result(`r${i}`).replace('a.txt', 'y'.repeat(200))).join('\n');
  fs.writeFileSync(f, [prompt('p0', 'old'), say('a0', 'old'), prompt('p1', 'q'), say('a1', 'First.'), big, say('a2', 'Last.'), ''].join('\n'));
  const r = await readContext(f, {}, { reply: true });
  assert.deepEqual(r.reply, { text: 'First.\n\nLast.', key: 'p1' });
  assert.equal('reply' in (await readContext(f, {})), false);
  fs.rmSync(d, { recursive: true, force: true });
});

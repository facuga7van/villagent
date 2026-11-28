import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce } from '../src/shared/reducer.js';

const T = (state, extra = {}) => ({ id: 't1', kind: 'claude', state, tool: null, since: 0, error: null, ...extra });
const ctx = { now: 100, isActive: false, windowFocused: true };
const hook = (name, payload = {}) => ({ type: 'hook', name, payload });

test('UserPromptSubmit -> working, tool cleared', () => {
  const r = reduce(T('idle', { tool: 'Bash' }), hook('UserPromptSubmit'), ctx);
  assert.equal(r.state, 'working'); assert.equal(r.tool, null); assert.equal(r.since, 100);
});
test('PreToolUse sets tool; AskUserQuestion/ExitPlanMode -> attn', () => {
  assert.deepEqual([reduce(T('working'), hook('PreToolUse', { tool_name: 'Edit' }), ctx)].map((r) => [r.state, r.tool]), [['working', 'Edit']]);
  assert.equal(reduce(T('working'), hook('PreToolUse', { tool_name: 'AskUserQuestion' }), ctx).state, 'attn');
  assert.equal(reduce(T('working'), hook('PreToolUse', { tool_name: 'ExitPlanMode' }), ctx).state, 'attn');
});
test('PreToolUse with a new tool keeps since', () => {
  const r = reduce(T('working', { tool: 'Edit', since: 50 }), hook('PreToolUse', { tool_name: 'Bash' }), ctx);
  assert.equal(r.tool, 'Bash'); assert.equal(r.since, 50);
});
test('PermissionRequest -> attn keeps tool', () => {
  const r = reduce(T('working', { tool: 'Bash' }), hook('PermissionRequest', { tool_name: 'Bash' }), ctx);
  assert.equal(r.state, 'attn'); assert.equal(r.tool, 'Bash');
});
test('Notification: only agent_needs_input / elicitation_dialog -> attn', () => {
  assert.equal(reduce(T('working'), hook('Notification', { notification_type: 'elicitation_dialog' }), ctx).state, 'attn');
  assert.equal(reduce(T('working'), hook('Notification', { notification_type: 'agent_needs_input' }), ctx).state, 'attn');
  const same = T('working');
  assert.equal(reduce(same, hook('Notification', { notification_type: 'permission_prompt' }), ctx), same); // arrives ~6 s late: ignore
});
test('PostToolUse clears attn -> working', () => {
  assert.equal(reduce(T('attn', { tool: 'Bash' }), hook('PostToolUse', { tool_name: 'Bash' }), ctx).state, 'working');
});
test('Stop -> idle when active+focused, else listo', () => {
  assert.equal(reduce(T('working'), hook('Stop'), { ...ctx, isActive: true, windowFocused: true }).state, 'idle');
  assert.equal(reduce(T('working'), hook('Stop'), { ...ctx, isActive: true, windowFocused: false }).state, 'listo');
  assert.equal(reduce(T('working'), hook('Stop'), { ...ctx, isActive: false }).state, 'listo');
});
test('focus clears listo only, not attn', () => {
  assert.equal(reduce(T('listo'), { type: 'focus' }, ctx).state, 'idle');
  const a = T('attn'); assert.equal(reduce(a, { type: 'focus' }, ctx), a);
});
test('input clears attn -> working; interrupt in working -> idle', () => {
  assert.equal(reduce(T('attn', { tool: 'Bash' }), { type: 'input' }, ctx).state, 'working');
  assert.equal(reduce(T('working'), { type: 'interrupt' }, ctx).state, 'idle');
  const i = T('idle'); assert.equal(reduce(i, { type: 'interrupt' }, ctx), i);
});
test('StopFailure -> error; next UserPromptSubmit recovers', () => {
  const e = reduce(T('working'), hook('StopFailure'), ctx);
  assert.equal(e.state, 'error');
  assert.equal(reduce(e, hook('UserPromptSubmit'), ctx).state, 'working');
});
test('SessionEnd and SessionStart do not change state', () => {
  const w = T('working');
  assert.equal(reduce(w, hook('SessionEnd'), ctx), w);
  assert.equal(reduce(w, hook('SessionStart'), ctx), w);
});
test('exit: claude 0 -> dormido, claude !=0 -> error, shell any -> dormido', () => {
  assert.equal(reduce(T('idle'), { type: 'exit', code: 0 }, ctx).state, 'dormido');
  assert.equal(reduce(T('idle'), { type: 'exit', code: 1 }, ctx).state, 'error');
  assert.equal(reduce(T('idle', { kind: 'shell' }), { type: 'exit', code: 1 }, ctx).state, 'dormido');
});
test('despertar -> idle; spawnError -> error with message', () => {
  assert.equal(reduce(T('dormido'), { type: 'despertar' }, ctx).state, 'idle');
  const r = reduce(T('dormido'), { type: 'spawnError', message: 'boom' }, ctx);
  assert.equal(r.state, 'error'); assert.equal(r.error, 'boom');
});
test('shell ignores hooks', () => {
  const s = T('idle', { kind: 'shell' });
  assert.equal(reduce(s, hook('UserPromptSubmit'), ctx), s);
});
test('hooks are ignored while dormido', () => {
  const d = T('dormido');
  for (const n of ['UserPromptSubmit', 'PreToolUse', 'Stop', 'PermissionRequest']) assert.equal(reduce(d, hook(n, { tool_name: 'X' }), ctx), d);
});
test('late hooks after a crash do not hide the exit error', () => {
  const e = T('error', { error: 'exit 1' });
  assert.equal(reduce(e, hook('Stop'), ctx), e);
  assert.equal(reduce(e, hook('UserPromptSubmit'), ctx), e);
  assert.equal(reduce(T('error', { error: 'StopFailure' }), hook('UserPromptSubmit'), ctx).state, 'working');
});

// ---- Task 70: apprentices (the terminal's live subagents). Payloads as Claude Code 2.1.322 sent them (probe in the
// plan's Task 70 notes): PreToolUse Agent -> SubagentStart -> PostToolUse Agent async_launched -> ... -> SubagentStop;
// agent_id = tool_response.agentId = background_tasks[].id
const pre = (id, desc = `job ${id}`) => hook('PreToolUse', { tool_name: 'Agent', tool_use_id: id, tool_input: { description: desc, prompt: 'p' } });
const start = (agent) => hook('SubagentStart', { agent_id: agent, agent_type: 'general-purpose' });
const post = (id, agent, status = 'async_launched') => hook('PostToolUse', { tool_name: 'Agent', tool_use_id: id, tool_response: { status, agentId: agent } });
const stop = (agent) => hook('SubagentStop', { agent_id: agent, agent_type: 'general-purpose' });
const run = (t, ...evs) => evs.reduce((s, [e, now = 100]) => reduce(s, e, { ...ctx, now }), t);
const ids = (t) => (t.apprentices ?? []).map((a) => a.id);
const bg = (id, type = 'subagent', status = 'running', description = `job ${id}`) => ({ id, type, status, description });

test('Task 70: PreToolUse Agent (or the old Task) adds an apprentice with its description; a repeat is ignored', () => {
  const t = run(T('working'), [pre('u1', 'Find API endpoints')], [hook('PreToolUse', { tool_name: 'Task', tool_use_id: 'u2', tool_input: { description: 'old name' } })], [pre('u1')]);
  assert.deepEqual(t.apprentices, [{ id: 'u1', desc: 'Find API endpoints', since: 100 }, { id: 'u2', desc: 'old name', since: 100 }]);
  assert.equal(reduce(T('working'), hook('PreToolUse', { tool_name: 'Bash', tool_use_id: 'x' }), ctx).apprentices, undefined);
});

test('Task 70: two background subagents, as probed: launched, both outlive the parent Stop, each SubagentStop removes its own', () => {
  let t = run(T('idle'), [hook('UserPromptSubmit')], [pre('u1', 'probe one')], [pre('u2', 'probe two')], [start('a1')], [post('u1', 'a1')], [start('a2')], [post('u2', 'a2')]);
  assert.deepEqual(t.apprentices.map((a) => [a.id, a.agent, a.desc]), [['u1', 'a1', 'probe one'], ['u2', 'a2', 'probe two']]);
  t = run(t, [hook('Stop', { background_tasks: [bg('a1'), bg('a2')] })]);
  assert.deepEqual(ids(t), ['u1', 'u2']);
  assert.equal(t.state, 'listo');
  t = run(t, [stop('a2')]);
  assert.deepEqual(ids(t), ['u1']);
  t = run(t, [stop('a1')]);
  assert.deepEqual(ids(t), []);
});

test('Task 70: a foreground subagent ends with SubagentStop or with its completed (or failed) PostToolUse', () => {
  assert.deepEqual(ids(run(T('working'), [pre('u1')], [start('a1')], [stop('a1')])), []);
  assert.deepEqual(ids(run(T('working'), [pre('u1')], [post('u1', 'a1', 'completed')])), []);
  assert.deepEqual(ids(run(T('working'), [pre('u1')], [hook('PostToolUseFailure', { tool_name: 'Agent', tool_use_id: 'u1' })])), []);
});

test('Task 70: the PostToolUse agentId wins over the order SubagentStart was matched in', () => {
  const t = run(T('working'), [pre('u1')], [pre('u2')], [start('a2')], [start('a1')], [post('u1', 'a1')], [post('u2', 'a2')], [stop('a1')]);
  assert.deepEqual(ids(t), ['u2']);
});

test('Task 70: a SubagentStart nobody launched (a resumed subagent) is an apprentice too; an unknown SubagentStop changes nothing', () => {
  const t = run(T('listo'), [start('a9')]);
  assert.deepEqual(t.apprentices, [{ id: 'a9', agent: 'a9', desc: 'general-purpose', since: 100 }]);
  assert.equal(run(T('idle'), [stop('zz')]).apprentices, undefined);
});

test('Task 70: Stop reconciles with background_tasks: ended ones go, unknown running subagents come, shells are not apprentices', () => {
  const t0 = run(T('working'), [pre('u1')], [start('a1')], [post('u1', 'a1')], [pre('u2')]); // u2 never started (a missed end)
  const t = run(t0, [hook('Stop', { background_tasks: [bg('a7', 'subagent', 'running', 'from before'), bg('s1', 'shell'), bg('a8', 'subagent', 'completed')] })]);
  assert.deepEqual(t.apprentices, [{ id: 'a7', agent: 'a7', desc: 'from before', since: 100 }]);
  // a known one keeps its record (its description, its since)
  assert.deepEqual(run(t0, [hook('Stop', { background_tasks: [bg('a1', 'subagent', 'running', 'other text')] }), 500]).apprentices, [t0.apprentices[0]]);
  // no background_tasks (registry unreachable): only the background ones stay
  assert.deepEqual(ids(run(t0, [hook('Stop')])), ['u1']);
});

test('Task 70: exit, a spawn error and a wake clear them; a stale one is dropped after 2 h; the list is capped', () => {
  const t = run(T('working'), [pre('u1')], [start('a1')], [post('u1', 'a1')]);
  assert.deepEqual(ids(reduce(t, { type: 'exit', code: 0 }, ctx)), []);
  assert.deepEqual(ids(reduce(t, { type: 'exit', code: 1 }, ctx)), []);
  assert.deepEqual(ids(reduce(t, { type: 'spawnError', message: 'x' }, ctx)), []);
  assert.deepEqual(ids(reduce(t, { type: 'despertar' }, ctx)), []);
  assert.deepEqual(ids(run(t, [pre('u2'), 100 + 2 * 3600e3])), ['u2']);
  const many = run(T('working'), ...Array.from({ length: 40 }, (_, i) => [pre(`u${i}`)]));
  assert.equal(many.apprentices.length, 32);
  assert.equal(many.apprentices[0].id, 'u8'); // the oldest go first
});

test('Task 70: a subagent own tool hooks never move the parent (they run past its Stop); its permission prompt does', () => {
  const t = T('listo', { tool: null });
  const sub = { agent_id: 'a1', agent_type: 'general-purpose' };
  assert.equal(reduce(t, hook('PreToolUse', { ...sub, tool_name: 'Bash', tool_use_id: 'x' }), ctx), t);
  assert.equal(reduce(t, hook('PostToolUse', { ...sub, tool_name: 'SubagentHandback', tool_use_id: 'y' }), ctx), t);
  assert.equal(reduce(t, hook('PermissionRequest', { ...sub, tool_name: 'Bash' }), ctx).state, 'attn');
});

test('Task 70: nothing changed = the same object (no apprentices field added by an unrelated hook)', () => {
  const t = T('working', { tool: 'Edit' });
  assert.equal(reduce(t, hook('PreToolUse', { tool_name: 'Edit', tool_use_id: 'z' }), ctx), t);
  const w = run(T('working'), [pre('u1')]);
  assert.equal(reduce(w, hook('SubagentStop', { agent_id: 'nope' }), ctx), w);
  assert.equal(reduce(w, hook('Stop', { background_tasks: [] }), { ...ctx, isActive: false }).apprentices.length, 0);
});

test('stream l: sleep (Dormir, auto-sleep) -> dormido from any state, its apprentices gone; a dormido one is untouched', () => {
  for (const st of ['idle', 'listo', 'working', 'attn', 'error']) assert.equal(reduce(T(st), { type: 'sleep' }, ctx).state, 'dormido', st);
  const crew = T('working', { apprentices: [{ id: 'a', since: 0 }] });
  assert.deepEqual(reduce(crew, { type: 'sleep' }, ctx).apprentices, []);
  const d = T('dormido');
  assert.equal(reduce(d, { type: 'sleep' }, ctx), d);
});

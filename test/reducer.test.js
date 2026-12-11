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
  assert.equal(t.state, 'working'); // F18: its subagents still work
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

test('F19: Stop / SubagentStop count the running background tasks that are not subagents (shells, monitors); a fresh process has none', () => {
  const t = run(T('working'), [hook('Stop', { background_tasks: [bg('s1', 'shell'), bg('m1', 'monitor'), bg('s2', 'shell', 'completed'), bg('a1')] })]);
  assert.equal(t.shells, 2);
  assert.equal(t.state, 'working'); // a1 is an apprentice (F18)
  // no array (registry unreachable): what it knew stays
  assert.equal(run(t, [hook('UserPromptSubmit')], [hook('Stop')]).shells, 2);
  // the subagent's end brings the parent's list
  assert.equal(run(t, [hook('SubagentStop', { agent_id: 'a1', background_tasks: [bg('s1', 'shell')] })]).shells, 1);
  const none = run(t, [hook('Stop', { background_tasks: [] })]);
  assert.equal(none.shells, undefined);
  assert.equal(reduce(none, hook('Stop', { background_tasks: [] }), ctx), none); // no change, same object
  for (const ev of [{ type: 'exit', code: 0 }, { type: 'sleep' }, { type: 'despertar' }, { type: 'spawnError', message: 'x' }]) assert.equal(reduce(t, ev, ctx).shells, undefined, ev.type);
  for (const source of ['startup', 'resume', 'clear']) assert.equal(run(t, [hook('SessionStart', { source })]).shells, undefined, source);
  assert.equal(run(t, [hook('SessionStart', { source: 'compact' })]).shells, 2);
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

// ---- F18: a terminal with subagents still running shows working, not listo/idle; one notice when it is really done
const launched = (n = 1) => run(T('idle'), [hook('UserPromptSubmit')], ...Array.from({ length: n }, (_, i) => [[pre(`u${i}`)], [start(`a${i}`)], [post(`u${i}`, `a${i}`)]]).flat());
const states = (t, evs) => { const out = []; for (const [e, now = 100, c = ctx] of evs) { t = reduce(t, e, { ...c, now }); out.push(t.state); } return { t, out }; };

test('F18: a background subagent outliving the Stop keeps the terminal working (counted nowhere as pending)', () => {
  const t = run(launched(), [hook('Stop', { background_tasks: [bg('a0')] })]);
  assert.equal(t.state, 'working'); assert.equal(t.held, true);
  // no background_tasks: the background ones stay, so does working
  assert.equal(run(launched(), [hook('Stop')]).state, 'working');
  // active and focused it would be idle: still working
  assert.equal(reduce(launched(), hook('Stop', { background_tasks: [bg('a0')] }), { ...ctx, isActive: true }).state, 'working');
  // its own tool hooks after the Stop change nothing
  assert.equal(reduce(t, hook('PreToolUse', { agent_id: 'a0', tool_name: 'Bash', tool_use_id: 'x' }), ctx), t);
  // Esc with the main turn over stops nothing
  assert.equal(reduce(t, { type: 'interrupt' }, ctx), t);
});

test('F18: the last SubagentStop waits for the parent wake; its Stop says listo once (two sounds never)', () => {
  const t0 = run(launched(2), [hook('Stop', { background_tasks: [bg('a0'), bg('a1')] })]);
  // as probed: SubagentStop a1, SubagentStop a0, the parent wakes (report-back prompt) and Stops
  const { t, out } = states(t0, [[stop('a1'), 200], [stop('a0'), 300], [hook('UserPromptSubmit'), 310], [hook('Stop', { background_tasks: [] }), 400]]);
  assert.deepEqual(out, ['working', 'working', 'working', 'listo']);
  assert.equal(t.held, undefined); assert.equal(t.since, 400);
  // without the report-back prompt (claude -p): the Stop alone settles it
  assert.deepEqual(states(t0, [[stop('a1')], [stop('a0')], [hook('Stop', { background_tasks: [] })]]).out, ['working', 'working', 'listo']);
  // the wake while one is still out: held again, working until that one ends
  const w = states(t0, [[stop('a1')], [hook('UserPromptSubmit')], [hook('Stop', { background_tasks: [bg('a0')] })]]);
  assert.deepEqual(w.out, ['working', 'working', 'working']); assert.equal(w.t.held, true);
});

test('F18: a wake that never comes: the minute tick settles it after GRACE, listo or idle as the Stop would', () => {
  const t = run(launched(), [hook('Stop', { background_tasks: [bg('a0')] })], [stop('a0'), 1000]);
  assert.equal(t.state, 'working'); assert.equal(t.held, 1000);
  assert.equal(reduce(t, { type: 'tick' }, { ...ctx, now: 1000 + 60e3 }), t);
  const r = reduce(t, { type: 'tick' }, { ...ctx, now: 1000 + 120e3 });
  assert.equal(r.state, 'listo'); assert.equal(r.held, undefined);
  assert.equal(reduce(t, { type: 'tick' }, { ...ctx, isActive: true, now: 1000 + 120e3 }).state, 'idle');
  // a tick with nothing held changes nothing
  const i = T('idle'); assert.equal(reduce(i, { type: 'tick' }, ctx), i);
});

test('F18: attention wins over working; answered, it works on, and listo comes when everything ended', () => {
  const t = run(launched(), [hook('Stop', { background_tasks: [bg('a0')] })]);
  const { out } = states(t, [[hook('PermissionRequest', { agent_id: 'a0', tool_name: 'Bash' })], [{ type: 'input' }], [stop('a0')], [hook('Stop', { background_tasks: [] })]]);
  assert.deepEqual(out, ['attn', 'working', 'working', 'listo']);
  // the subagent asks right as the parent stops: still attn
  const a = run(launched(), [hook('PermissionRequest', { agent_id: 'a0', tool_name: 'Bash' })], [hook('Stop', { background_tasks: [bg('a0')] })]);
  assert.equal(a.state, 'attn'); assert.equal(a.held, true);
  // the main session's own question while subagents run: attn too
  assert.equal(reduce(launched(), hook('PreToolUse', { tool_name: 'AskUserQuestion' }), ctx).state, 'attn');
});

test('F18: a lost SubagentStop never hangs it: SessionStart startup/clear/resume clears them and settles; compact keeps them', () => {
  const t = run(launched(), [hook('Stop', { background_tasks: [bg('a0')] })]);
  for (const source of ['startup', 'clear', 'resume']) {
    const r = reduce(t, hook('SessionStart', { source, session_id: 's' }), ctx);
    assert.deepEqual([r.state, ids(r), r.held], ['listo', [], undefined], source);
  }
  const c = reduce(t, hook('SessionStart', { source: 'compact' }), ctx);
  assert.deepEqual([c.state, ids(c), c.held], ['working', ['u0'], true]);
  // nothing held: a fresh start only drops a stale crew, the state stays
  const s = reduce(launched(), hook('SessionStart', { source: 'clear' }), ctx);
  assert.deepEqual([s.state, ids(s)], ['working', []]);
  // no SessionStart either: the 2 h CREW_AGE ages it out on the tick, and it settles at once
  const old = reduce(t, { type: 'tick' }, { ...ctx, now: 100 + 2 * 3600e3 });
  assert.deepEqual([old.state, ids(old), old.held], ['listo', [], undefined]);
  // the process went away: nothing held
  assert.equal(reduce(t, { type: 'exit', code: 0 }, ctx).held, undefined);
  assert.equal(reduce(t, { type: 'sleep' }, ctx).held, undefined);
});

test('stream l: sleep (Dormir, auto-sleep) -> dormido from any state, its apprentices gone; a dormido one is untouched', () => {
  for (const st of ['idle', 'listo', 'working', 'attn', 'error']) assert.equal(reduce(T(st), { type: 'sleep' }, ctx).state, 'dormido', st);
  const crew = T('working', { apprentices: [{ id: 'a', since: 0 }] });
  assert.deepEqual(reduce(crew, { type: 'sleep' }, ctx).apprentices, []);
  const d = T('dormido');
  assert.equal(reduce(d, { type: 'sleep' }, ctx), d);
});

// ---- the aging feature: compactions and the context %
test('PreCompact -> compacting; PostCompact counts it once (SessionStart compact after it does nothing) and drops ctx', () => {
  let r = reduce(T('working', { ctx: 91 }), hook('PreCompact', { trigger: 'auto' }), ctx);
  assert.equal(r.compacting, true); assert.equal(r.state, 'working'); assert.equal(r.ctx, 91);
  r = reduce(r, hook('PostCompact', { trigger: 'auto', compact_summary: 's' }), ctx);
  assert.deepEqual([r.compacting, r.compactions, r.ctx], [false, 1, null]);
  assert.equal(reduce(r, hook('SessionStart', { source: 'compact' }), ctx), r);
  r = reduce(reduce(r, hook('PreCompact', { trigger: 'manual' }), ctx), hook('SessionStart', { source: 'compact' }), ctx); // the other order
  assert.deepEqual([r.compacting, r.compactions], [false, 2]);
  assert.equal(reduce(r, hook('PostCompact'), ctx), r);
});
test('a compaction that fails (Stop with no PostCompact) ends uncounted and keeps ctx; a late PostCompact still counts it', () => {
  const a = reduce(reduce(T('working', { ctx: 97 }), hook('PreCompact'), ctx), hook('StopFailure', { error: 'invalid_request' }), ctx);
  assert.deepEqual([a.compacting, a.compactions ?? 0, a.ctx, a.state], [false, 0, 97, 'error']);
  const b = reduce(reduce(reduce(T('working'), hook('PreCompact'), ctx), hook('Stop'), ctx), hook('PostCompact'), ctx);
  assert.equal(b.compactions, 1);
});
test('compactEnd (main timer), exit, sleep and a respawn end a compaction; startup and clear reset the count', () => {
  const c = reduce(T('working'), hook('PreCompact'), ctx);
  assert.equal(reduce(c, { type: 'compactEnd' }, ctx).compacting, false);
  assert.equal(reduce(c, { type: 'exit', code: 0 }, ctx).compacting, false);
  assert.equal(reduce(c, { type: 'sleep' }, ctx).compacting, false);
  assert.equal(reduce(c, { type: 'despertar' }, ctx).compacting, false);
  const old = T('idle', { ctx: 80, compactions: 3 });
  for (const source of ['startup', 'clear']) { const r = reduce(old, hook('SessionStart', { source }), ctx); assert.deepEqual([r.ctx, r.compactions], [null, 0]); }
  assert.equal(reduce(old, hook('SessionStart', { source: 'resume' }), ctx), old);
});
test('context: a new % is stored, the same one returns the same record; a subagent\'s PreCompact never moves the parent', () => {
  const t = T('idle');
  const a = reduce(t, { type: 'context', pct: 42 }, ctx);
  assert.equal(a.ctx, 42); assert.equal(reduce(a, { type: 'context', pct: 42 }, ctx), a);
  assert.equal(reduce(t, { type: 'context', pct: null }, ctx), t);
  assert.equal(reduce(T('working'), hook('PreCompact', { agent_id: 'sub1' }), ctx).compacting, undefined);
});
test('a /compact cancelled with Esc ends: Esc (interrupt), or the next prompt or tool of the main session; uncounted', () => {
  const c = reduce(T('idle', { ctx: 90 }), hook('PreCompact', { trigger: 'manual' }), ctx);
  const esc = reduce(c, { type: 'interrupt' }, ctx);
  assert.deepEqual([esc.compacting, esc.compactions ?? 0, esc.ctx, esc.state], [false, 0, 90, 'idle']);
  assert.equal(reduce(c, hook('UserPromptSubmit', { prompt: 'hola' }), ctx).compacting, false);
  assert.equal(reduce(c, hook('PreToolUse', { tool_name: 'Bash' }), ctx).compacting, false);
  assert.equal(reduce(c, hook('PreToolUse', { tool_name: 'Bash', agent_id: 'a1' }), ctx).compacting, true); // a subagent's tool: not the main session
  const w = reduce(reduce(T('working'), hook('PreCompact', { trigger: 'auto' }), ctx), { type: 'interrupt' }, ctx);
  assert.deepEqual([w.compacting, w.state], [false, 'idle']);
});
test('a /resume to another conversation starts its count at zero; a resume of the same one, a compaction or a fork keep it', () => {
  const t = T('idle', { ctx: 70, compactions: 2, sid: 'aaa' });
  const same = reduce(t, hook('SessionStart', { source: 'resume', session_id: 'aaa' }), ctx);
  assert.deepEqual([same.compactions, same.ctx], [2, 70]);
  const other = reduce(t, hook('SessionStart', { source: 'resume', session_id: 'bbb' }), ctx);
  assert.deepEqual([other.compactions, other.ctx, other.sid], [0, null, 'bbb']);
  assert.equal(reduce(t, hook('SessionStart', { source: 'fork', session_id: 'ccc' }), ctx).compactions, 2);
  assert.equal(reduce(t, hook('SessionStart', { source: 'compact', session_id: 'aaa' }), ctx).compactions, 2);
  const first = reduce(T('idle', { compactions: 3 }), hook('SessionStart', { source: 'resume', session_id: 'zzz' }), ctx);   // no sid known yet
  assert.deepEqual([first.compactions, first.sid], [3, 'zzz']);
});

// the attention queue (spec 2026-12-11-attention): say and seen
const nf = { ...ctx, windowFocused: false };
test('say: what a "!" asks (a permission\'s tool and command, a question, a notification), one line', () => {
  assert.equal(reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test\n  --watch' } }), ctx).say, 'Bash: npm test');
  assert.equal(reduce(T('working'), hook('PermissionRequest', { tool_name: 'Edit', tool_input: { file_path: 'src/app.js' } }), ctx).say, 'Edit: src/app.js');
  assert.equal(reduce(T('working'), hook('PermissionRequest', { tool_name: 'mcp__x__y' }), ctx).say, 'mcp__x__y');
  assert.equal(reduce(T('working'), hook('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: '¿Qué base uso?' }] } }), ctx).say, '¿Qué base uso?');
  assert.equal(reduce(T('working'), hook('PreToolUse', { tool_name: 'ExitPlanMode', tool_input: {} }), ctx).say, undefined);
  assert.equal(reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'x'.repeat(5000) } }), ctx).say.length, 120);
  assert.equal(reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'rm *.log __init__.py' } }), ctx).say, 'Bash: rm *.log __init__.py');
  // a notification's words only when nothing more precise came first
  assert.equal(reduce(T('working'), hook('Notification', { notification_type: 'agent_needs_input', message: 'Claude needs your input' }), ctx).say, 'Claude needs your input');
  const p = reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }), ctx);
  const n = reduce(p, hook('Notification', { notification_type: 'agent_needs_input', message: 'Claude needs your permission' }), { ...ctx, now: 200 });
  assert.equal(n, p); // same state, same say: nothing changes
});
test('say: another permission while waiting changes it and keeps since; answering drops it', () => {
  const a = reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }), ctx);
  const b = reduce(a, hook('PermissionRequest', { tool_name: 'Edit', tool_input: { file_path: 'a.js' } }), { ...ctx, now: 300 });
  assert.equal(b.say, 'Edit: a.js'); assert.equal(b.since, 100);
  for (const ev of [{ type: 'input' }, hook('PostToolUse', { tool_name: 'Edit' }), hook('Stop', {})]) assert.equal(reduce(b, ev, nf).say, undefined);
});
test('say: a ✓ says its reply\'s first line (Stop\'s last_assistant_message); an error the API\'s text', () => {
  const d = reduce(T('working'), hook('Stop', { last_assistant_message: '## Listo\n\nCambié 3 archivos.' }), nf);
  assert.equal(d.state, 'listo'); assert.equal(d.say, 'Listo');
  assert.equal(reduce(T('working'), hook('Stop', {}), nf).say, undefined);
  const e = reduce(T('working'), hook('StopFailure', { error: 'rate_limit', last_assistant_message: 'API Error: Rate limit reached' }), nf);
  assert.equal(e.state, 'error'); assert.equal(e.say, 'API Error: Rate limit reached');
  assert.equal(reduce(d, { type: 'focus' }, ctx).say, undefined); // read: idle, nothing to say
});
test('seen: looking at an error takes it out of the queue, still an error; a new error clears it; a "!" is never seen', () => {
  const e = reduce(T('working'), hook('StopFailure', { error: 'rate_limit' }), nf);
  const s = reduce(e, { type: 'focus' }, ctx);
  assert.equal(s.state, 'error'); assert.equal(s.seen, true);
  assert.equal(reduce(s, { type: 'focus' }, ctx), s);
  const again = reduce(reduce(s, hook('UserPromptSubmit'), ctx), hook('StopFailure', { error: 'overloaded' }), nf);
  assert.equal(again.state, 'error'); assert.equal(again.seen, undefined);
  const a = reduce(T('working'), hook('PermissionRequest', { tool_name: 'Bash' }), ctx);
  assert.equal(reduce(a, { type: 'focus' }, ctx), a);
});
test('an error you are looking at as it happens is seen already; a question\'s permission keeps the question; a held Stop keeps its reply', () => {
  const look = { ...ctx, isActive: true, windowFocused: true };
  assert.equal(reduce(T('working'), hook('StopFailure', { error: 'rate_limit' }), look).seen, true);
  assert.equal(reduce(T('working', { alive: true }), { type: 'exit', code: 1 }, look).seen, true);
  assert.equal(reduce(T('working'), hook('StopFailure', { error: 'rate_limit' }), nf).seen, undefined);
  const q = reduce(T('working'), hook('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: '¿Cuál?' }] } }), ctx);
  assert.equal(reduce(q, hook('PermissionRequest', { tool_name: 'AskUserQuestion', tool_input: {} }), ctx).say, '¿Cuál?');
  const plan = reduce(T('working'), hook('PermissionRequest', { tool_name: 'ExitPlanMode', tool_input: { plan: 'x' } }), ctx);
  assert.equal(plan.state, 'attn'); assert.equal(plan.say, undefined);
  const pre = reduce(T('working'), hook('PreToolUse', { tool_name: 'Agent', tool_use_id: 'u1', tool_input: { description: 'd' } }), ctx);
  const out = reduce(pre, hook('PostToolUse', { tool_name: 'Agent', tool_use_id: 'u1', tool_response: { status: 'async_launched', agentId: 'ag1' } }), ctx);
  const held = reduce(out, hook('Stop', { last_assistant_message: 'Lancé un agente' }), nf);
  assert.equal(held.held, true); assert.equal(held.heldSay, 'Lancé un agente');
  const ended = reduce(held, hook('SubagentStop', { agent_id: 'ag1' }), nf); // the last one ended: the wait for the parent's wake starts
  const settled = reduce(ended, { type: 'tick' }, { ...nf, now: 100 + 3 * 60e3 }); // it never came: GRACE ran out
  assert.equal(settled.state, 'listo'); assert.equal(settled.say, 'Lancé un agente'); assert.equal(settled.heldSay, undefined);
});

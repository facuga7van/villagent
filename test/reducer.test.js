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

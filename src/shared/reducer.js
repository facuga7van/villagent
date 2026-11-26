// Pure villager state machine. Spec §5 "Reducer". Returns the same object when nothing changes.
// the spawnError code for a --resume that died before any SessionStart (main sets it, the renderer and driver compare
// it by identity; the chrome shows t(error), so it's also the i18n key)
export const RESUME_FAILED = 'resume-failed';

const ATTN_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);
const ATTN_NOTIF = new Set(['agent_needs_input', 'elicitation_dialog']);

function to(t, state, ctx, tool = t.tool, error = null) {
  if (t.state === state && t.tool === tool && t.error === error) return t;
  return { ...t, state, tool, error, since: t.state === state ? t.since : ctx.now };
}

function onHook(t, name, p, ctx) {
  switch (name) {
    case 'UserPromptSubmit': return to(t, 'working', ctx, null);
    case 'PreToolUse': return to(t, ATTN_TOOLS.has(p.tool_name) ? 'attn' : 'working', ctx, p.tool_name ?? t.tool);
    case 'PermissionRequest': return to(t, 'attn', ctx, p.tool_name ?? t.tool);
    case 'PostToolUse': case 'PostToolUseFailure': return to(t, 'working', ctx, p.tool_name ?? t.tool);
    case 'Notification': return ATTN_NOTIF.has(p.notification_type) ? to(t, 'attn', ctx) : t;
    case 'Stop': return to(t, ctx.isActive && ctx.windowFocused ? 'idle' : 'listo', ctx, null);
    case 'StopFailure': return to(t, 'error', ctx, null, p.error ?? 'StopFailure');
    default: return t; // SessionStart, SessionEnd (fires on /clear too), unknown
  }
}

export function reduce(t, ev, ctx) {
  switch (ev.type) {
    // shell: no hooks; dormido / crashed (error 'exit N'): no live claude, so late hooks are stale
    case 'hook': return t.kind === 'shell' || t.state === 'dormido' || (t.state === 'error' && t.error?.startsWith('exit ')) ? t : onHook(t, ev.name, ev.payload ?? {}, ctx);
    case 'despertar': return to(t, 'idle', ctx, null);
    case 'focus': return t.state === 'listo' ? to(t, 'idle', ctx, null) : t;
    case 'input': return t.state === 'attn' ? to(t, 'working', ctx) : t;
    case 'interrupt': return t.state === 'working' ? to(t, 'idle', ctx, null) : t;
    case 'exit': return t.kind === 'shell' || ev.code === 0 ? to(t, 'dormido', ctx, null) : to(t, 'error', ctx, null, `exit ${ev.code}`);
    case 'spawnError': return to(t, 'error', ctx, null, ev.message);
    default: return t;
  }
}

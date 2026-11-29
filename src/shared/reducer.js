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

// Task 70: apprentices = the terminal's live subagents, [{ id, desc, since, agent?, bg? }]. Correlation (probed on Claude
// Code 2.1.322, plan Task 70 notes): PreToolUse Agent adds one by tool_use_id; SubagentStart gives the oldest one without
// an agent its agent_id; PostToolUse Agent ends a foreground one, or (status async_launched) marks it background with the
// authoritative agentId; SubagentStop ends it by agent_id; Stop's background_tasks is the truth for what still runs.
const AGENT_TOOLS = new Set(['Agent', 'Task']);
const NONE = Object.freeze([]);
const CREW_AGE = 2 * 3600e3, CREW_MAX = 32; // ponytail: a missed end lives 2 h at most; the cap only guards memory
const DONE = /complet|fail|kill|stop|cancel|done|error/i; // background_tasks status words aren't documented
const str = (v) => (typeof v === 'string' ? v.slice(0, 200) : '');

function crew(a, name, p, now) {
  let n = a;
  const at = (k, v) => a.findIndex((x) => x[k] === v);
  if (name === 'PreToolUse' && AGENT_TOOLS.has(p.tool_name) && p.tool_use_id && at('id', p.tool_use_id) < 0) {
    n = [...a, { id: p.tool_use_id, desc: str(p.tool_input?.description), since: now }];
  } else if (name === 'SubagentStart' && p.agent_id && at('agent', p.agent_id) < 0) {
    const i = a.findIndex((x) => !x.agent);
    n = i >= 0 ? a.with(i, { ...a[i], agent: p.agent_id }) : [...a, { id: p.agent_id, agent: p.agent_id, desc: str(p.agent_type), since: now }];
  } else if ((name === 'PostToolUse' || name === 'PostToolUseFailure') && AGENT_TOOLS.has(p.tool_name) && at('id', p.tool_use_id) >= 0) {
    const i = at('id', p.tool_use_id), r = p.tool_response;
    if (name === 'PostToolUse' && r?.status === 'async_launched') {
      // the launch's agentId is the truth: one SubagentStart may have been matched to the wrong launch (swap them)
      const agent = typeof r.agentId === 'string' ? r.agentId : a[i].agent, j = agent ? at('agent', agent) : -1;
      n = a.map((x, k) => (k === i ? { ...x, agent, bg: true } : k === j ? { ...x, agent: a[i].agent } : x));
    } else n = a.filter((_, k) => k !== i);
  } else if (name === 'SubagentStop' && p.agent_id && at('agent', p.agent_id) >= 0) {
    n = a.filter((x) => x.agent !== p.agent_id);
  } else if (name === 'Stop') {
    n = Array.isArray(p.background_tasks)
      ? p.background_tasks.filter((b) => b?.type === 'subagent' && typeof b.id === 'string' && !DONE.test(b.status ?? ''))
        .map((b) => a.find((x) => x.agent === b.id) ?? { id: b.id, agent: b.id, desc: str(b.description), since: now })
      : a.filter((x) => x.bg); // a foreground one always ends before its parent's Stop
  }
  if (n.some((x) => now - x.since >= CREW_AGE)) n = n.filter((x) => now - x.since < CREW_AGE);
  if (n.length > CREW_MAX) n = n.slice(-CREW_MAX);
  return n.length === a.length && n.every((x, k) => x === a[k]) ? a : n;
}
const noCrew = (t) => (t.apprentices?.length ? { ...t, apprentices: NONE } : t);
// the PTY went away (exit, sleep, a respawn): no compaction runs any more
const rest = (t) => { const n = noCrew(t); return n.compacting ? { ...n, compacting: false } : n; };

// the aging feature (shared/aging.js): ctx = the context % (main's 'context' event, read from the transcript; null = not
// known), compacting while a compaction runs, compactions = how many this conversation went through. PreCompact opens a
// compaction (pending: it may still be counted); PostCompact or SessionStart "compact" (whichever comes first) counts it and
// drops ctx (the next read says how young it came out); a Stop/StopFailure in between ends it uncounted (it failed: ctx
// stays, the villager comes out still old) unless a late PostCompact still counts it. A new conversation starts at zero
function compaction(t, name, p) {
  if (name === 'PreCompact') return t.compacting && t.pending ? t : { ...t, compacting: true, pending: true };
  if (name === 'PostCompact' || (name === 'SessionStart' && p.source === 'compact')) {
    return t.pending ? { ...t, compacting: false, pending: false, compactions: (t.compactions ?? 0) + 1, ctx: null } : t.compacting ? { ...t, compacting: false } : t;
  }
  // a /compact cancelled with Esc says nothing: the next prompt or tool of the main session ends it (Esc itself: 'interrupt')
  if ((name === 'Stop' || name === 'StopFailure' || name === 'UserPromptSubmit' || name === 'PreToolUse') && t.compacting) return { ...t, compacting: false };
  if (name === 'SessionStart') {
    // a new conversation starts young with no feathers: startup, /clear, or a /resume to ANOTHER conversation (its session
    // id differs from the one this terminal had). A --resume of the same one keeps its id (seen with a real Claude Code
    // 2.1.326: startup and resume carry the same session_id), as does a compaction; a fork copies the history, it keeps
    // the count. sid = the conversation's id (main seeds it from the terminal's saved sessionId)
    const sid = typeof p.session_id === 'string' ? p.session_id : t.sid;
    const other = p.source === 'resume' && t.sid && sid && sid !== t.sid;
    const n = sid !== t.sid ? { ...t, sid } : t;
    if ((p.source === 'startup' || p.source === 'clear' || other) && (n.ctx != null || n.compactions || n.compacting || n.pending)) return { ...n, ctx: null, compactions: 0, compacting: false, pending: false };
    return n;
  }
  return t;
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
    case 'hook': {
      if (t.kind === 'shell' || t.state === 'dormido' || (t.state === 'error' && t.error?.startsWith('exit '))) return t;
      const p = ev.payload ?? {}, a = t.apprentices ?? NONE, n = crew(a, ev.name, p, ctx.now), c = n === a ? t : { ...t, apprentices: n };
      // a subagent's own hooks (agent_id) run past the parent's Stop: they never move it, but its permission prompt
      // surfaces in the main session (attn)
      if (p.agent_id) return ev.name !== 'PermissionRequest' && ev.name !== 'Notification' ? c : onHook(c, ev.name, p, ctx);
      return onHook(compaction(c, ev.name, p), ev.name, p, ctx);
    }
    case 'despertar': return to(rest(t), 'idle', ctx, null);
    // main read the transcript (pct: a number, or null); compactEnd: a compaction that never said it ended (main's timer)
    case 'context': return t.ctx === ev.pct || (t.ctx == null && ev.pct == null) ? t : { ...t, ctx: ev.pct };
    case 'compactEnd': return t.compacting ? { ...t, compacting: false } : t;
    case 'focus': return t.state === 'listo' ? to(t, 'idle', ctx, null) : t;
    case 'input': return t.state === 'attn' ? to(t, 'working', ctx) : t;
    case 'interrupt': { const n = t.compacting ? { ...t, compacting: false } : t; return n.state === 'working' ? to(n, 'idle', ctx, null) : n; } // Esc also cancels a compaction
    case 'exit': return t.kind === 'shell' || ev.code === 0 ? to(rest(t), 'dormido', ctx, null) : to(rest(t), 'error', ctx, null, `exit ${ev.code}`);
    case 'spawnError': return to(rest(t), 'error', ctx, null, ev.message);
    case 'sleep': return to(rest(t), 'dormido', ctx, null); // Dormir / auto-sleep (stream l): main killed the PTY, the record stays
    default: return t;
  }
}

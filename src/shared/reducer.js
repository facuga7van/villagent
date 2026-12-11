// Pure villager state machine. Spec §5 "Reducer". Returns the same object when nothing changes.
// the spawnError code for a --resume that died before any SessionStart (main sets it, the renderer and driver compare
// it by identity; the chrome shows t(error), so it's also the i18n key)
export const RESUME_FAILED = 'resume-failed';
import { lineOf } from './routines.js';

const ATTN_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);
const ATTN_NOTIF = new Set(['agent_needs_input', 'elicitation_dialog']);

// the attention queue (spec 2026-12-11-attention): say = what a terminal that waits on you tells you, one line: attn = what
// it asks (a permission's tool and command, a question, a notification), listo = its reply's first line (Stop's
// last_assistant_message), error = the API's error text. seen = an error you already looked at: still drawn, out of the
// queue. A change of state drops both (say: unless given); the same state keeps its say
function to(t, state, ctx, tool = t.tool, error = null, say) {
  const s = (say !== undefined ? say : t.state === state ? t.say : '') || undefined;
  if (t.state === state && t.tool === tool && t.error === error && t.say === s) return t;
  const { say: _s, seen: _n, ...r } = t;
  return { ...r, state, tool, error, ...(s && { say: s }), since: t.state === state ? t.since : ctx.now };
}
// what a permission asks: the tool and what it runs on ("Bash: npm test", "Edit: src/app.js"), one line
function asks(p) {
  const i = p.tool_input ?? {}, on = [i.command, i.file_path, i.url, i.pattern, i.path].find((x) => typeof x === 'string' && x);
  return plain(`${typeof p.tool_name === 'string' ? p.tool_name : ''}${on ? `: ${on}` : ''}`);
}
// a command or a path as it is (lineOf would take a glob's * or a name's _ for markdown): its first line, at most 120
const plain = (x) => { const l = x.split('\n').map((y) => y.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''; return l.length > 120 ? `${l.slice(0, 119).trimEnd()}…` : l; };
const question = (p) => lineOf(p.tool_input?.questions?.[0]?.question);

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
// F19: shells = how many background tasks that are not subagents still run (Bash run_in_background, Monitor): they live
// only as long as this claude, so auto-sleep leaves it awake. Stop and SubagentStop bring the session's list; a shell that
// ends says nothing until the next of those. ponytail: a stale count only keeps it awake (RAM), never kills work
function shells(t, p) {
  if (!Array.isArray(p.background_tasks)) return t;
  const n = p.background_tasks.filter((b) => b && b.type !== 'subagent' && !DONE.test(b.status ?? '')).length;
  return n === (t.shells ?? 0) ? t : n ? { ...t, shells: n } : noShells(t);
}
const noShells = (t) => { if (t.shells === undefined) return t; const { shells: _, ...r } = t; return r; };
// the PTY went away (exit, sleep, a respawn): no compaction runs any more, no subagent or background shell either
const rest = (t) => { const n = noShells(unheld(noCrew(t))); return n.compacting ? { ...n, compacting: false } : n; };

// F18: a terminal whose subagents still run is working, not done. held = its main turn ended (Stop) with apprentices out:
// true while they run; once the last one ends, the time it did. The parent then wakes to read their reports (docs
// sub-agents: "A background subagent's results reach Claude as a completion notification in a later turn"), so that
// turn's own Stop says listo, ONE notice. GRACE: that wake never came (a stopped subagent, a lost hook): main's minute
// tick settles it. ponytail: 2 min covers a report-back turn that answers in text alone; a longer one just says listo twice
const GRACE = 120e3;
const FRESH = new Set(['startup', 'resume', 'clear']); // a SessionStart whose old subagents are gone (not compact, fork)
const MOVES = new Set(['UserPromptSubmit', 'PreToolUse', 'Stop', 'StopFailure']); // the main turn runs (or ended) again
const unheld = (t) => { if (t.held === undefined && t.heldSay === undefined) return t; const { held, heldSay, ...r } = t; return r; };
const done = (t, ctx, say = '') => to(t, ctx.isActive && ctx.windowFocused ? 'idle' : 'listo', ctx, null, null, say);
// an error you're looking at as it happens (its terminal shown, the window focused) is seen already: never in the queue
function fail(t, ctx, error, say) {
  const e = to(t, 'error', ctx, null, error, say);
  return e !== t && ctx.isActive && ctx.windowFocused ? { ...e, seen: true } : e;
}
// held, nobody left, still showing working (attn wins: it waits for the person) -> what its Stop would have said
function settle(t, ctx) {
  if (!t.held || t.apprentices?.length || t.state !== 'working' || (t.held !== true && ctx.now - t.held < GRACE)) return t;
  return done(unheld(t), ctx, t.heldSay); // the held Stop's reply, if its report-back turn never came
}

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
    case 'PreToolUse': return ATTN_TOOLS.has(p.tool_name) ? to(t, 'attn', ctx, p.tool_name, null, question(p)) : to(t, 'working', ctx, p.tool_name ?? t.tool);
    // a question's or a plan's own permission prompt (if one comes) says what its PreToolUse said: the question, the plan
    case 'PermissionRequest': return to(t, 'attn', ctx, p.tool_name ?? t.tool, null, p.tool_name === 'AskUserQuestion' ? question(p) || t.say || '' : p.tool_name === 'ExitPlanMode' ? '' : asks(p));
    case 'PostToolUse': case 'PostToolUseFailure': return to(t, 'working', ctx, p.tool_name ?? t.tool);
    // its words only when nothing more precise says what it waits for (a permission's own PermissionRequest came first)
    case 'Notification': return ATTN_NOTIF.has(p.notification_type) ? to(t, 'attn', ctx, t.tool, null, (t.state === 'attn' && t.say) || lineOf(p.message)) : t;
    case 'Stop': return done(t, ctx, lineOf(p.last_assistant_message));
    case 'StopFailure': return fail(t, ctx, p.error ?? 'StopFailure', lineOf(p.last_assistant_message));
    default: return t; // SessionStart, SessionEnd (fires on /clear too), unknown
  }
}

export function reduce(t, ev, ctx) {
  switch (ev.type) {
    // shell: no hooks; dormido / crashed (error 'exit N'): no live claude, so late hooks are stale
    case 'hook': {
      if (t.kind === 'shell' || t.state === 'dormido' || (t.state === 'error' && t.error?.startsWith('exit '))) return t;
      const p = ev.payload ?? {}, a = t.apprentices ?? NONE, n = crew(a, ev.name, p, ctx.now), c0 = n === a ? t : { ...t, apprentices: n };
      const c = ev.name === 'Stop' || ev.name === 'SubagentStop' ? shells(c0, p) : c0;
      // a subagent's own hooks (agent_id) run past the parent's Stop: they never move it, but its permission prompt
      // surfaces in the main session (attn). F18: the last one's SubagentStop starts the wait for the parent's wake
      if (p.agent_id) {
        const r = ev.name !== 'PermissionRequest' && ev.name !== 'Notification' ? c : onHook(c, ev.name, p, ctx);
        return ev.name === 'SubagentStop' && r.held === true && !r.apprentices.length ? { ...r, held: ctx.now } : settle(r, ctx);
      }
      const m = compaction(c, ev.name, p);
      // F18: the main turn ended with subagents still out: it keeps working (a pending permission prompt stays attn)
      if (ev.name === 'Stop' && m.apprentices?.length) { const say = lineOf(p.last_assistant_message); return { ...to(m, m.state === 'attn' ? 'attn' : 'working', ctx, null), held: true, ...(say && { heldSay: say }) }; }
      const r = onHook(m, ev.name, p, ctx);
      // a new conversation (or the same one in a new process): its old subagents are gone, a held one settles now
      if (ev.name === 'SessionStart' && FRESH.has(p.source)) { const n = noShells(noCrew(r)); return n.held ? settle({ ...n, held: true }, ctx) : n; }
      return MOVES.has(ev.name) ? unheld(r) : settle(r, ctx);
    }
    // main's minute tick for a held terminal: a missed end ages out (CREW_AGE), the GRACE runs out
    case 'tick': { const a = t.apprentices ?? NONE, n = crew(a, ev.type, {}, ctx.now); return settle(n === a ? t : { ...t, apprentices: n }, ctx); }
    case 'despertar': return to(rest(t), 'idle', ctx, null);
    // main read the transcript (pct: a number, or null); compactEnd: a compaction that never said it ended (main's timer)
    case 'context': return t.ctx === ev.pct || (t.ctx == null && ev.pct == null) ? t : { ...t, ctx: ev.pct };
    case 'compactEnd': return t.compacting ? { ...t, compacting: false } : t;
    // you looked at it (its terminal shown, the window focused): a ✓ is read (idle), an error is seen (out of the queue,
    // still drawn); a "!" stays until it's answered
    case 'focus': return t.state === 'listo' ? to(t, 'idle', ctx, null) : t.state === 'error' && !t.seen ? { ...t, seen: true } : t;
    case 'input': return t.state === 'attn' ? settle(to(t, 'working', ctx), ctx) : t;
    // Esc also cancels a compaction; with the main turn over and subagents out (held) it stops nothing
    case 'interrupt': { const n = t.compacting ? { ...t, compacting: false } : t; return n.state === 'working' && n.held !== true ? to(unheld(n), 'idle', ctx, null) : n; }
    case 'exit': return t.kind === 'shell' || ev.code === 0 ? to(rest(t), 'dormido', ctx, null) : fail(rest(t), ctx, `exit ${ev.code}`);
    case 'spawnError': return fail(rest(t), ctx, ev.message);
    case 'sleep': return to(rest(t), 'dormido', ctx, null); // Dormir / auto-sleep (stream l): main killed the PTY, the record stays
    default: return t;
  }
}

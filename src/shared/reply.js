// The reply card (a user's need: read Claude's last answer while working in another app): the last thing Claude said in
// the main conversation, from the transcript's tail (JSONL, the same lines aging.js reads). Pure.
//
// The last turn = every assistant line after the newest real prompt, its text blocks joined (tool_use, thinking and
// tool results skipped). A prompt with no reply yet keeps the previous turn's (the last thing Claude SAID). Skipped:
// sidechains (subagents), synthetic replies ("<synthetic>": API errors, "No response requested."), meta lines, lines the
// harness writes as a user (a background task's <task-notification>, a local command's output, ! bash mode), a partial last
// line and, cut = the tail doesn't start at the file's start, its first line. A compaction (its boundary, its summary)
// starts a turn like a prompt.
// -> { text, key, complete, start } | null. key: the turn's prompt uuid (else its oldest assistant line's): the same key =
// the same reply growing. complete = its start was found (false: the tail was cut inside the turn, read more); start = the
// index in `text` where the turn's first line begins (complete only: the reader reads from there next time)
export function parseReply(text, cut = false) {
  const lines = text.split('\n'), at = [];
  for (let i = 0, k = 0; i < lines.length; k += lines[i].length + 1, i++) at.push(k);
  const parts = [];
  let key = null;
  for (let i = lines.length - 1; i >= (cut ? 1 : 0); i--) {
    const l = lines[i];
    if (!l.includes('"assistant"') && !l.includes('"user"') && !l.includes('"compact_boundary"')) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (!o || typeof o !== 'object' || o.isSidechain) continue;
    if (o.type === 'assistant') {
      if (o.message?.model === '<synthetic>') continue;
      const texts = textsOf(o.message?.content);
      if (texts.length) { parts.unshift(...texts); key = o.uuid ?? key; }
      continue;
    }
    if (!startsTurn(o)) continue;
    if (parts.length) return { text: parts.join('\n\n'), key: o.uuid ?? key, complete: true, start: at[i] };
  }
  return parts.length ? { text: parts.join('\n\n'), key, complete: false, start: null } : null;
}

const textsOf = (c) => (typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text) : [])
  .filter((s) => s.trim());

// what the harness writes in a user line, never typed by the person
const HARNESS = /^\s*<(task-notification|local-command-stdout|local-command-stderr|local-command-caveat|bash-input|bash-stdout|bash-stderr|system-reminder|user-prompt-submit-hook)>/;
// a person's prompt (text or an image; never only tool results or harness lines, never a meta line), a compaction's
// summary or boundary
function startsTurn(o) {
  if (o.type === 'system') return o.subtype === 'compact_boundary';
  if (o.type !== 'user' || o.isMeta) return false;
  if (o.isCompactSummary) return true;
  const c = o.message?.content;
  if (typeof c === 'string') return !HARNESS.test(c);
  return Array.isArray(c) && c.some((b) => b && b.type !== 'tool_result' && !(b.type === 'text' && HARNESS.test(b.text ?? '')));
}

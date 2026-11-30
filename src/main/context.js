// A Claude session's context % from its transcript's tail (shared/aging.js parses it). No Electron imports.
import fs from 'node:fs';
import path from 'node:path';
import { parseTail, contextOf, settingsWindow, tokensOf } from '../shared/aging.js';
import { parseReply } from '../shared/reply.js';

const FIRST = 256 * 1024, MAX = 4 * 1024 * 1024;

// file = a hook's transcript_path; o = { hint (SessionStart's model), model (the last model this terminal's tail had),
// compactAt (--autocompact), settings ({ cwd, dir }: where the settings that can set an auto-compact window live, read
// only when neither the env var nor the flag decides), size (the file's size at the last read) } -> contextOf()'s
// { pct, tokens, window, compacted } plus { size, model }, { same: true, size } when the file hasn't grown since (nothing
// new to read), or null when it can't be read. Reads 256 KB from the end, then 4x more while no response or boundary shows
// up (a long tool result can push the last reply back), 4 MB at most: never the whole file (the author's run to 70 MB)
// o.reply (a reply card is open): also the last thing Claude said (shared/reply.js) as { reply: { text, key, complete,
// start } }, reading on until its turn's start shows up, within the same 4 MB. o.replyFrom = that start (a byte offset) from
// the last read of this file: the reply is read from there alone (a long turn isn't read again from 256 KB up), as long as
// a line still starts there and the turn fits in 4 MB
export async function readContext(file, env = process.env, o = {}) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch { return null; }
  let r, size, reply = null, fromStart = false;
  // the turn's start as a byte offset: counted from the buffer's END (its first line may begin mid-character)
  const located = (rep, text, end) => rep && { ...rep, start: rep.complete ? end - Buffer.byteLength(text.slice(rep.start)) : null };
  try {
    ({ size } = await fh.stat());
    if (size === o.size) return { same: true, size };
    const from = o.replyFrom;
    if (o.reply && Number.isInteger(from) && from >= 0 && from < size && size - from <= MAX) {
      const pos = Math.max(0, from - 1), buf = Buffer.alloc(size - pos);
      await fh.read(buf, 0, buf.length, pos);
      if (pos === from || buf[0] === 0x0a) {
        const text = buf.toString('utf8', from - pos), rep = located(parseReply(text), text, size);
        if (rep?.complete) { reply = rep; fromStart = true; }
      }
    }
    for (let n = FIRST; ; n *= 4) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, size - len);
      const text = buf.toString('utf8');
      r = parseTail(text, len < size);
      if (o.reply && !fromStart) reply = located(parseReply(text, len < size), text, size);
      if (len === size || n >= MAX || ((r.tokens !== null || r.compacted) && (!o.reply || fromStart || reply?.complete))) break;
    }
  } catch { return null; } finally { await fh.close(); }
  const compactAt = o.compactAt ?? (o.settings && tokensOf(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) === null ? await settingsCompactAt(o.settings.cwd, o.settings.dir) : undefined);
  return { ...contextOf(r, env, { ...o, compactAt }), size, model: r.model ?? o.model ?? null, ...(o.reply && { reply }) };
}

// the settings files that can set an auto-compact window, highest precedence first: the project's local and shared ones
// (cwd = the terminal's folder), then the user's (dir = the Claude config folder: CLAUDE_CONFIG_DIR, else ~/.claude).
// READ ONLY, never written; asynchronous (a dead network or \\wsl$ folder never stalls main: 2 s and it counts as unset),
// cached 30 s per file; a missing, broken or BOM-prefixed-but-valid file reads as it should. Managed settings aren't read
// (they rarely set it). -> model -> tokens | null (aging.js settingsWindow)
const cache = new Map(), TTL = 30e3, SLOW_MS = 2000;
export const clearSettingsCache = () => cache.clear();
async function readJson(f) {
  const hit = cache.get(f);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let v = null;
  try {
    const text = await Promise.race([fs.promises.readFile(f, 'utf8'), new Promise((_, no) => setTimeout(() => no(new Error('slow')), SLOW_MS).unref?.())]);
    v = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch { v = null; }
  cache.set(f, { at: Date.now(), v });
  return v;
}
export async function settingsCompactAt(cwd, dir) {
  const files = [...(cwd ? [path.join(cwd, '.claude', 'settings.local.json'), path.join(cwd, '.claude', 'settings.json')] : []), path.join(dir, 'settings.json')];
  const parsed = await Promise.all(files.map(readJson));
  return (model) => settingsWindow(parsed, model);
}

// a debounce that never drops the last event: kick() runs run() ms after the first kick; kicks while it waits join that
// run (it reads whatever is newest then); a kick while it runs runs it once more after it (the burst's last reply, a
// PostCompact right after SessionStart compact)
export function burst(run, ms) {
  let timer = null, running = false, again = false;
  const fire = async () => {
    timer = null; running = true;
    try { await run(); } catch (e) { console.error('context', e); }
    running = false;
    if (again) { again = false; kick(); }
  };
  // now (the reply card just opened): what waits runs at once
  const kick = (now = false) => { if (running) { again = true; return; } if (now) { clearTimeout(timer); fire(); return; } if (!timer) timer = setTimeout(fire, ms); };
  return kick;
}

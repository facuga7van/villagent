// A Claude session's context % from its transcript's tail (shared/aging.js parses it). No Electron imports.
import fs from 'node:fs';
import path from 'node:path';
import { parseTail, contextOf, settingsWindow } from '../shared/aging.js';

const FIRST = 256 * 1024, MAX = 4 * 1024 * 1024;

// file = a hook's transcript_path; o = { hint (SessionStart's model), model (the last model this terminal's tail had),
// compactAt (--autocompact), size (the file's size at the last read) } -> contextOf()'s { pct, tokens, window, compacted }
// plus { size, model }, { same: true, size } when the file hasn't grown since (nothing new to read), or null when it can't
// be read. Reads 256 KB from the end, then 4x more while no response or boundary shows up (a long tool result can push the
// last reply back), 4 MB at most: never the whole file (the author's run to 70 MB)
export async function readContext(file, env = process.env, o = {}) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch { return null; }
  try {
    const { size } = await fh.stat();
    if (size === o.size) return { same: true, size };
    for (let n = FIRST; ; n *= 4) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, size - len);
      const r = parseTail(buf.toString('utf8'), len < size);
      if (r.tokens !== null || r.compacted || len === size || n >= MAX) return { ...contextOf(r, env, o), size, model: r.model ?? o.model ?? null };
    }
  } catch { return null; } finally { await fh.close(); }
}

// the settings files that can set an auto-compact window, highest precedence first: the project's local and shared ones
// (cwd = the terminal's folder), then the user's. READ ONLY, never written; a missing or broken file counts as unset.
// Managed settings aren't read (they rarely set it). -> model -> tokens | null (aging.js settingsWindow)
export function settingsCompactAt(cwd, home) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const files = [...(cwd ? [path.join(cwd, '.claude', 'settings.local.json'), path.join(cwd, '.claude', 'settings.json')] : []), path.join(home, '.claude', 'settings.json')].map(read);
  return (model) => settingsWindow(files, model);
}

// a debounce that never drops the last event: kick() runs run() ms after the first kick; a kick while it is pending or
// running runs it once more after it (the burst's last reply, a PostCompact right after SessionStart compact)
export function burst(run, ms) {
  let timer = null, again = false;
  const fire = async () => {
    try { await run(); } catch (e) { console.error('context', e); }
    timer = null;
    if (again) { again = false; kick(); }
  };
  const kick = () => { if (timer) { again = true; return; } timer = setTimeout(fire, ms); };
  return kick;
}

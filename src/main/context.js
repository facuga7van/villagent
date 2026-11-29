// A Claude session's context % from its transcript's tail (shared/aging.js parses it). No Electron imports.
import fs from 'node:fs';
import { parseTail, contextOf } from '../shared/aging.js';

const FIRST = 256 * 1024, MAX = 16 * 1024 * 1024;

// file = a hook's transcript_path; o = { hint (SessionStart's model), compactAt (--autocompact) } -> contextOf()'s
// { pct, tokens, window, compacted }, or null when the file can't be read. Reads 256 KB from the end, then 4x more while no
// response or boundary shows up (a long tool result can push the last reply back), 16 MB at most: never the whole file
// (the author's run to 70 MB)
export async function readContext(file, env = process.env, o = {}) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch { return null; }
  try {
    const { size } = await fh.stat();
    for (let n = FIRST; ; n *= 4) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, size - len);
      const r = parseTail(buf.toString('utf8'), len < size);
      if (r.tokens !== null || r.compacted || len === size || n >= MAX) return contextOf(r, env, o);
    }
  } catch { return null; } finally { await fh.close(); }
}

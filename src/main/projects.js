// Claude Code's projects for the picker (groups design §2.B): every ~/.claude*/projects (and $CLAUDE_CONFIG_DIR/projects).
// Per project folder: its newest session .jsonl gives the date and, from its first 64 KB, the real path ("cwd"); the
// count of .jsonl is the uses. A folder with no .jsonl, no cwd, or a path that no longer exists is skipped. Async and
// never more than 64 KB per project: the 3.6 GB of sessions are never read. main caches the result (stale-while-revalidate).
import fs from 'node:fs/promises';
import path from 'node:path';
import { cwdOf } from '../shared/projects.js';

const HEAD = 64 * 1024;

// the projects folders to scan: ALDEA_CLAUDE_PROJECTS (AUTO's fake one) alone when set, else $CLAUDE_CONFIG_DIR's and
// every ~/.claude*/projects
export async function dirsFor(env, home) {
  if (env.ALDEA_CLAUDE_PROJECTS) return [env.ALDEA_CLAUDE_PROJECTS];
  const out = env.CLAUDE_CONFIG_DIR ? [path.join(env.CLAUDE_CONFIG_DIR, 'projects')] : [];
  try { for (const d of await fs.readdir(home)) if (/^\.claude/i.test(d)) out.push(path.join(home, d, 'projects')); } catch {}
  return [...new Set(out.map((d) => path.resolve(d)))];
}

async function head(file) {
  const h = await fs.open(file, 'r');
  try { const b = Buffer.alloc(HEAD); const { bytesRead } = await h.read(b, 0, HEAD, 0); return b.toString('utf8', 0, bytesRead); } finally { await h.close(); }
}

async function one(dir) {
  let files;
  try { files = (await fs.readdir(dir)).filter((f) => f.endsWith('.jsonl')); } catch { return null; }
  if (!files.length) return null;
  const st = await Promise.all(files.map((f) => fs.stat(path.join(dir, f)).then((s) => [f, s.mtimeMs], () => null)));
  const newest = st.filter(Boolean).sort((a, b) => b[1] - a[1])[0];
  if (!newest) return null;
  const cwd = cwdOf(await head(path.join(dir, newest[0])).catch(() => ''));
  if (!cwd) return null;
  const ok = await fs.stat(cwd).then((s) => s.isDirectory(), () => false);
  return ok ? { cwd, at: Math.round(newest[1]), n: files.length } : null;
}

// -> [{ cwd, at, n }]: one per project folder that still points at a real folder
export async function scan(dirs) {
  const out = [];
  for (const d of dirs) {
    let names;
    try { names = await fs.readdir(d, { withFileTypes: true }); } catch { continue; }
    const got = await Promise.all(names.filter((n) => n.isDirectory()).map((n) => one(path.join(d, n.name)).catch(() => null)));
    out.push(...got.filter(Boolean));
  }
  return out;
}

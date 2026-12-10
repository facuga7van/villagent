// A terminal in its own git worktree (spec 2026-12-07-worktree-split, Orca's idea): several claudes on one repo never
// step on each other. The worktrees live in the home folder (C:, outside Syncthing and the slow disk: Facu's call),
// <home>/villagent-worktrees/<repo>/<repo>-N, branch villagent/<repo>-N, from the repo's HEAD. Removal never follows a
// link: a junction inside (node_modules pointing elsewhere) is unlinked, never its target emptied (git worktree remove
// --force follows junctions: the trap that cost a whole folder once). git runs through execFile: no shell.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const DIR = 'villagent-worktrees';
export const rootOf = (home) => path.join(home, DIR);
// a folder and branch name: lowercase, [a-z0-9._-], at most 40, never empty
export const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 40) || 'repo';
// the lowest <repo>-N free among `taken` (folders there, or branches)
export function nextName(repo, taken) {
  const base = slug(repo), t = new Set([...taken].map((x) => String(x).toLowerCase()));
  for (let k = 1; ; k++) if (!t.has(`${base}-${k}`)) return `${base}-${k}`;
}
// p strictly inside root (case-insensitive, Windows): a removal never leaves the worktrees' folder
export function inside(root, p) {
  const r = path.resolve(root).toLowerCase() + path.sep, q = path.resolve(p).toLowerCase();
  return q.startsWith(r) && q.length > r.length;
}
export const isWorktree = (w) => !!w && typeof w === 'object' && ['repo', 'path', 'branch', 'base'].every((k) => typeof w[k] === 'string' && w[k].length > 0 && w[k].length <= 1000);

// git with a timeout; never throws: { ok, out, err }
export function git(args, { cwd, env, timeout = 20000, input } = {}) {
  return new Promise((resolve) => {
    const c = execFile('git', args, { cwd, env, timeout, windowsHide: true, maxBuffer: 4 << 20 }, (e, out, err) => resolve({ ok: !e, out: String(out ?? ''), err: String(err ?? e?.message ?? '') }));
    if (input !== undefined) { c.stdin.on('error', () => {}); c.stdin.end(input); }
  });
}

export const INCLUDE_MAX = 5000;
// .worktreeinclude (Claude Code's own: gitignore syntax at the repo root): copies what it matches AND git ignores
// (.env, secrets/) into the new worktree, so the claude there can run the project. Never overwrites, never follows a link.
// `ls-files --others` already leaves tracked files out (they come with the checkout) and, without --directory, lists the
// files inside a matched folder one by one. --exclude-from only filters by the include file; it says nothing about
// .gitignore, hence check-ignore afterwards (a match that isn't ignored is a file the user wants versioned: not copied).
// check-ignore exits 1 when nothing is ignored: that is an empty list, not a failure. -> { copied, skipped, error? }
async function include(repo, wt, env) {
  const r = { copied: 0, skipped: 0 };
  try {
    const ls = await git(['ls-files', '-z', '--others', '--ignored', '--exclude-from=.worktreeinclude'], { cwd: repo, env, timeout: 60000 });
    if (!ls.ok) return { ...r, error: ls.err.trim() };
    const all = ls.out.split('\0').filter(Boolean);
    if (!all.length) return r;
    const ig = await git(['check-ignore', '-z', '--stdin'], { cwd: repo, env, timeout: 60000, input: all.join('\0') + '\0' });
    if (!ig.ok && ig.err.trim()) return { ...r, error: ig.err.trim() };
    const files = ig.out.split('\0').filter(Boolean);
    r.skipped += all.length - files.length;
    if (files.length > INCLUDE_MAX) { r.skipped += files.length - INCLUDE_MAX; files.length = INCLUDE_MAX; }
    for (const f of files) {
      const src = path.join(repo, f), dst = path.join(wt.path, f);
      try {
        // lstat the file and every folder above it inside the repo: a junction there would copy from outside it
        let link = false;
        for (let p = src; inside(repo, p) && !link; p = path.dirname(p)) link = fs.lstatSync(p).isSymbolicLink();
        if (link || !fs.lstatSync(src).isFile() || !inside(wt.path, dst)) { r.skipped++; continue; }
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
        r.copied++;
      } catch { r.skipped++; } // EEXIST (never overwrite), vanished, locked
    }
  } catch (e) { r.error = e.message; }
  return r;
}

// a new worktree for the repo `cwd` is in -> { repo, path, branch, base, included? } | { error: 'not-repo' | 'git' , detail }
export async function create({ cwd, home, env }) {
  const top = await git(['rev-parse', '--show-toplevel'], { cwd, env });
  if (!top.ok || !top.out.trim()) return { error: 'not-repo', detail: top.err.trim() };
  const repo = path.resolve(top.out.trim());
  const head = await git(['rev-parse', 'HEAD'], { cwd: repo, env });
  if (!head.ok) return { error: 'git', detail: head.err.trim() }; // a repo with no commit yet
  const dir = path.join(rootOf(home), slug(path.basename(repo)));
  fs.mkdirSync(dir, { recursive: true });
  const branches = (await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/villagent/'], { cwd: repo, env })).out.split('\n').map((b) => b.trim().replace(/^villagent\//, '')).filter(Boolean);
  const name = nextName(path.basename(repo), [...fs.readdirSync(dir), ...branches]);
  const wt = { repo, path: path.join(dir, name), branch: `villagent/${name}`, base: head.out.trim() };
  const add = await git(['worktree', 'add', '-b', wt.branch, wt.path, wt.base], { cwd: repo, env, timeout: 120000 });
  if (!add.ok) return { error: 'git', detail: add.err.trim() };
  if (fs.existsSync(path.join(repo, '.worktreeinclude'))) wt.included = await include(repo, wt, env);
  return wt;
}

// what closing would throw away: files changed (tracked or not) and commits on its branch past where it started.
// missing = the folder is gone already
export async function status(wt, env) {
  if (!fs.existsSync(wt.path)) return { missing: true, dirty: 0, ahead: 0 };
  const s = await git(['status', '--porcelain'], { cwd: wt.path, env });
  const a = await git(['rev-list', '--count', `${wt.base}..HEAD`], { cwd: wt.path, env });
  return { missing: false, dirty: s.ok ? s.out.split('\n').filter(Boolean).length : -1, ahead: a.ok ? Number(a.out.trim()) || 0 : -1 };
}

// removes the folder (never through a link: rmSync unlinks a junction or symlink, it never follows it), then git's own
// record of it and the branch. Refused outside the worktrees' folder
export async function remove(wt, { home, env }) {
  if (!isWorktree(wt) || !inside(rootOf(home), wt.path)) return { error: 'outside' };
  try { fs.rmSync(wt.path, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { return { error: 'rm', detail: e.message }; }
  await git(['worktree', 'prune'], { cwd: wt.repo, env });
  const b = await git(['branch', '-D', wt.branch], { cwd: wt.repo, env });
  return { ok: true, branch: b.ok };
}

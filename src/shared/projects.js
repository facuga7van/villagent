// The project picker's data (groups design §2.B-2.E). Pure: main scans the folders (src/main/projects.js), the renderer
// ranks and picks with these. A project is a folder: { key, cwd, name, at (ms), n (uses), open (terminals now), group? }.
//   cwdOf(head)        the first "cwd" of a Claude Code session .jsonl (its first 64 KB): the folder's real path. The
//                      folder names in ~/.claude/projects can't be decoded (every non-alphanumeric is a '-')
//   keyOf(cwd)         one key per folder: lower case, backslashes, no trailing separator
//   merge(src, now)    open terminals + ui.projects (Villagent's own) + Claude Code's, one row per key
//   rank(list, q, now) the rows that match q, best first, each with `hits` (the name's matched indices)
//   groupFor(o)        the group a new terminal in that folder goes to (§2.E)
//   record / hide      ui.projects after an open / a Supr

export const PROJECTS_MAX = 200;

export function cwdOf(head) {
  const m = /"cwd"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(head ?? '');
  if (!m) return null;
  try { return JSON.parse(m[1]) || null; } catch { return null; }
}

const norm = (cwd) => {
  const s = String(cwd ?? '').replaceAll('/', '\\');
  return /^[a-z]:\\$/i.test(s) ? s : s.replace(/\\+$/, '');
};
export const keyOf = (cwd) => norm(cwd).toLowerCase();
export const baseName = (cwd) => { const s = norm(cwd); return /^[a-z]:\\?$/i.test(s) ? (s.endsWith('\\') ? s : `${s}\\`) : s.split('\\').pop() || s; };

// zoxide's weights: within an hour x4, a day x2, a week x1/2, older x1/4
export function frecency(n, at, now) {
  const age = now - at;
  return n * (age <= 3600e3 ? 4 : age <= 86400e3 ? 2 : age <= 7 * 86400e3 ? 0.5 : 0.25);
}

// src = { open: [{ cwd, group }] (the terminals now), own: ui.projects, claude: [{ cwd, at, n }] }. An open folder counts
// as now; a hidden one (Supr) stays out unless a terminal is open there
export function merge({ open = [], own = {}, claude = [] }, now) {
  const out = new Map();
  const row = (cwd) => {
    const key = keyOf(cwd);
    if (!out.has(key)) out.set(key, { key, cwd, name: baseName(cwd), at: 0, n: 0, open: 0, group: undefined, hidden: false });
    return out.get(key);
  };
  for (const c of claude) { const r = row(c.cwd); r.at = Math.max(r.at, c.at || 0); r.n += c.n || 0; }
  for (const [key, p] of Object.entries(own)) {
    if (!p?.cwd || keyOf(p.cwd) !== key) continue;
    const r = row(p.cwd);
    r.cwd = p.cwd; r.at = Math.max(r.at, p.at || 0); r.n += p.n || 0; r.group = p.group; r.hidden = !!p.hidden;
  }
  for (const t of open) { if (!t.cwd) continue; const r = row(t.cwd); r.open++; r.at = now; }
  return [...out.values()].filter((r) => r.open || !r.hidden).map(({ hidden, ...r }) => ({ ...r, n: Math.max(r.n, r.open) }));
}

// name prefix 3 > name substring 2 > name subsequence 1 > path substring 0.5; ties by frecency. hits: the name's indices
// (the quick switcher scores a terminal's label and folder with it too: shared/switcher.js)
export function score(p, q) {
  const name = p.name.toLowerCase(), path = p.cwd.toLowerCase();
  const span = (i) => Array.from({ length: q.length }, (_, k) => i + k);
  if (name.startsWith(q)) return [3, span(0)];
  const i = name.indexOf(q);
  if (i >= 0) return [2, span(i)];
  const hits = [];
  for (let k = 0, j = 0; k < name.length && j < q.length; k++) if (name[k] === q[j]) { hits.push(k); j++; }
  if (hits.length === q.length) return [1, hits];
  return path.includes(q) ? [0.5, []] : [0, []];
}
export function rank(list, query, now) {
  const q = (query ?? '').trim().toLowerCase(), f = (p) => frecency(p.n, p.at, now);
  return list.map((p) => { const [s, hits] = q ? score(p, q) : [1, []]; return { ...p, s, hits, f: f(p) }; })
    .filter((p) => p.s > 0).sort((a, b) => b.s - a.s || b.f - a.f).map(({ s, f: _f, ...p }) => p);
}

// typed as a path: a drive (C:\, d:/), the home (~\, ~/) or a share (\\srv)
export const pathLike = (s) => /^([a-z]:[\\/]|~[\\/]|\\\\)/i.test((s ?? '').trim());

// the entry's fixed group (a hall's menu; null = a fixed "sin grupo") > an open terminal there with a group > the
// folder's memory (ui.projects) > the entry's context (the active terminal's group for Ctrl+Shift+O, null for the well).
// A group that no longer exists never wins
export function groupFor({ fixed, cwd, groups, terminals, projects = {}, context = null }) {
  if (fixed !== undefined) return fixed;
  const ok = (g) => g != null && groups.some((x) => x.id === g), key = keyOf(cwd);
  const open = terminals.find((t) => keyOf(t.cwd) === key && ok(t.group));
  if (open) return open.group;
  const mem = projects[key]?.group;
  if (ok(mem)) return mem;
  return ok(context) ? context : null;
}

const cap = (p) => {
  const keys = Object.keys(p);
  if (keys.length <= PROJECTS_MAX) return p;
  const keep = keys.sort((a, b) => (p[b].at || 0) - (p[a].at || 0)).slice(0, PROJECTS_MAX);
  return Object.fromEntries(keep.map((k) => [k, p[k]]));
};
// an open in that folder: one more use, now, in that group (null: sin grupo); a hidden folder comes back
export function record(projects, cwd, group, now) {
  const key = keyOf(cwd), was = projects[key];
  return cap({ ...projects, [key]: { cwd, at: now, n: (was?.n ?? 0) + 1, group: group ?? null } });
}
// Supr on a row: out of the list until it is opened again (record)
export function hide(projects, cwd) {
  const key = keyOf(cwd);
  return { ...projects, [key]: { ...(projects[key] ?? { cwd, at: 0, n: 0, group: null }), hidden: true } };
}

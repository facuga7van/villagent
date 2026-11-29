// Groups and moves (spec §4.4). Pure: main validates with these, the renderer computes the same patch.
import { PALETTE, BUILDINGS } from './palette.js';
import { t as tr } from './i18n.js';

const firstFree = (all, used, i) => all.find((x) => !used.has(x)) ?? all[i % all.length]; // all taken: cycle

// the next order inside a group (max+1, so a sparse legacy order never collides)
export const nextOrder = (terminals, group) => Math.max(-1, ...terminals.filter((t) => t.group === group).map((t) => t.order ?? 0)) + 1;

// "Grupo N" (N = count+1, skipping taken names), the next unused color and building, last in order
export function nextGroup(groups) {
  const names = new Set(groups.map((g) => g.name));
  let n = groups.length + 1;
  while (names.has(tr('group.n', n))) n++;
  return {
    name: tr('group.n', n), // created in the current language, then it's data
    color: firstFree(PALETTE, new Set(groups.map((g) => g.color)), groups.length),
    building: firstFree(BUILDINGS, new Set(groups.map((g) => g.building)), groups.length),
    order: Math.max(-1, ...groups.map((g) => g.order ?? 0)) + 1,
  };
}

// why a group can't go, or null. Any group can go (groups design 3.C): its terminals stay open without a group, or close
export function deleteGroupError(data, id) {
  return data.groups.some((g) => g.id === id) ? null : tr('err.noGroup', id);
}

// what deleting group `id` does to its terminals (groups design 3.C): mode 'loose' (the default) = each one goes to
// "sin grupo", last there in its group order, as patch entries; mode 'close' = their ids, closed through the normal path
export function afterDelete(terminals, id, mode = 'loose') {
  const mine = terminals.filter((t) => t.group === id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (mode === 'close') return { moves: [], close: mine.map((t) => t.id) };
  const base = nextOrder(terminals, null);
  return { moves: mine.map((t, i) => ({ id: t.id, group: null, order: base + i })), close: [] };
}

// a new group's name prefilled from a folder (groups design 3.A): its last part, or "Grupo N" with none
export const nameFor = (groups, cwd) => (cwd ? (cwd.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || cwd).slice(0, 60) : nextGroup(groups).name);

// "Mover a": the changes as patch entries (group null = "sin grupo"). The moved one goes last in the target; the source closes the gap (dense 0..n-1)
export function moveTo(terminals, id, group) {
  const t = terminals.find((x) => x.id === id);
  if (!t || t.group === group) return [];
  const rest = terminals.filter((x) => x.group === t.group && x.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return [{ id, group, order: nextOrder(terminals, group) }, ...rest.flatMap((x, i) => (x.order === i ? [] : [{ id: x.id, order: i }]))];
}

// a3 (audit power item 1): what a group squeezed in the strip shows instead of "Grup..." repeated. "Grupo 6" -> "G6",
// "Mi Proyecto Web" -> "MPW", "colmena-api" beside "colmena-web" -> "…api"; a short or unique-start name as it is (the
// strip's CSS cuts that one). Two that would read the same: the shortest end (3+ characters) only that name has.
// the chrome's letter has the real "…" (Chromium's own cut draws it too)
const DOTS = '…';
const common = (a, b) => { let i = 0; while (i < a.length && a[i].toLowerCase() === b[i]?.toLowerCase()) i++; return i; };
function rawShort(name, others) {
  if (name.length <= 5) return name;
  const num = /^(\S).*?\s*(\d+)$/.exec(name);
  if (num) return num[1].toUpperCase() + num[2];
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 3).map((w) => w[0].toUpperCase()).join('');
  const start = Math.max(0, ...others.map((o) => common(name, o)));
  return start >= 3 ? DOTS + name.slice(start) : name;
}
export function shortName(name, names) {
  const others = names.filter((n) => n !== name), s = rawShort(name, others);
  if (!others.some((o) => rawShort(o, names.filter((n) => n !== o)) === s)) return s;
  for (let k = 3; k < name.length; k++) { const end = name.slice(-k); if (!others.some((o) => o.endsWith(end))) return DOTS + end; }
  return name;
}

// a4 + groups design 3.D: a strip mark dropped in group `group` (null: "sin grupo") before the terminal at `index` of that
// group's list without it (past the end: last). -> patch entries: the moved one (with its group when it changes) and
// every terminal of the groups touched whose order changed (dense 0..n-1)
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
export function dropTo(terminals, id, group, index) {
  const t = terminals.find((x) => x.id === id);
  if (!t) return [];
  const to = terminals.filter((x) => x.group === group && x.id !== id).sort(byOrder);
  to.splice(Math.max(0, Math.min(index, to.length)), 0, t);
  const out = [];
  to.forEach((x, i) => {
    if (x === t && t.group !== group) out.push({ id, group, order: i });
    else if (x.order !== i) out.push({ id: x.id, order: i });
  });
  if (t.group !== group) terminals.filter((x) => x.group === t.group && x.id !== id).sort(byOrder).forEach((x, i) => { if (x.order !== i) out.push({ id: x.id, order: i }); });
  return out;
}
// a group's strip label dropped before the group at `index` of the list without it
export function reorderGroups(groups, id, index) {
  const g = groups.find((x) => x.id === id);
  if (!g) return [];
  const list = groups.filter((x) => x !== g).sort(byOrder);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, g);
  return list.flatMap((x, i) => (x.order === i ? [] : [{ id: x.id, order: i }]));
}

const base = (cwd) => (cwd ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || (cwd ?? '');

export function ordered(groups, terminals) {
  const g = new Map(groups.map((x) => [x.id, x.order]));
  const key = (t) => [g.has(t.group) ? g.get(t.group) : Infinity, t.order ?? 0];
  return [...terminals].sort((a, b) => { const [a1, a2] = key(a), [b1, b2] = key(b); return a1 - b1 || a2 - b2; });
}

// the Ctrl+digit a terminal answers to: 1..8 the first eight, 9 the last one (audit power item 10, as in browsers)
export function numberOf(list, id) {
  const i = list.findIndex((t) => t.id === id);
  return i < 0 ? null : i < 8 ? i + 1 : i === list.length - 1 ? 9 : null;
}
export const goTarget = (list, n) => (n === 9 ? list.at(-1) : list[n - 1]) ?? null;

export function label(t, list) {
  if (t.label) return t.label;
  const b = base(t.cwd);
  const same = list.filter((x) => !x.label && base(x.cwd) === b);
  // a manual label equal to the derived name takes the first slot
  const n = same.findIndex((x) => x.id === t.id) + (list.some((x) => x.label === b) ? 1 : 0);
  return n > 0 ? `${b} ${n + 1}` : b;
}

// the list walked from the one after `activeId` (cyclic, both ways), never `activeId` itself; from the edge when it isn't in it
function* around(list, activeId, dir = 1) {
  const n = list.length;
  let i = list.findIndex((t) => t.id === activeId);
  if (i < 0) i = dir > 0 ? -1 : n; // active not in list (first run, just closed): start from the edge
  for (let k = 1; k <= n; k++) {
    const t = list[(((i + dir * k) % n) + n) % n];
    if (t.id !== activeId) yield t;
  }
}
// The attention queue (spec 2026-12-11-attention): who waits on you, in ONE order every part uses (Ctrl+Shift+A, the
// summon, the switcher, the toast, the tray, a group's sign, a folded group's mark). What blocks first: a "!" (it can't go
// on without you), then an error, then a ✓ (done, to read); inside each, the one waiting longest (since: when it entered
// that state); a tie keeps the strip's order. A ✓ leaves once you look at it (idle), an error too (seen), a "!" only when
// it's answered. The strip itself never reorders: it's where things are
const RANK = { attn: 0, error: 1, listo: 2 };
export const needs = (s) => (s && !s.seen ? RANK[s.state] ?? null : null);
export const queue = (list, states) => list.filter((t) => needs(states[t.id]) != null)
  .sort((a, b) => needs(states[a.id]) - needs(states[b.id]) || (states[a.id].since ?? 0) - (states[b.id].since ?? 0));
// what blocks (a "!" or an error): the tray's number and the taskbar's flash; the ✓ ones only in its tooltip
export const blocking = (states) => Object.values(states).filter((s) => needs(s) != null && needs(s) < RANK.listo).length;

// Ctrl+Shift+A: the queue's next after the active one, its head when the active one isn't in it; never the active one
// itself (a question left for later doesn't trap you there). walk: the queue's ids when this walk began (the renderer
// keeps it): a ✓ you visit leaves the queue, so the next press goes on from it in that walk (to the next one still waiting)
// instead of back to the head; repeated presses go through all of them and around
export function nextNeedsYou(list, states, activeId = null, walk = null) {
  const q = queue(list, states), there = new Set(q.map((t) => t.id));
  const i = walk ? walk.indexOf(activeId) : -1;
  if (i >= 0) for (let k = 1; k < walk.length; k++) { const id = walk[(i + k) % walk.length]; if (id !== activeId && there.has(id)) return id; }
  for (const t of around(q, activeId)) return t.id;
  return null;
}
// a click on a group's sign: the group's head of the queue, else its first one in the bar's order; null if it has none
export function groupTarget(list, states, gid) {
  const mine = list.filter((t) => t.group === gid);
  return (queue(mine, states)[0] ?? mine[0])?.id ?? null;
}
// a folded group's one mark in the strip (feedback F21): the group's head of the queue (its state and the terminal a click
// opens), else one with a (seen) error, one working, one idle, else asleep; null for an empty group
export function foldSummary(ts, states) {
  const h = queue(ts, states)[0];
  if (h) return { state: states[h.id].state, id: h.id };
  for (const s of ['error', 'working', 'idle']) { const t = ts.find((x) => states[x.id]?.state === s); if (t) return { state: s, id: t.id }; }
  return ts.length ? { state: 'dormido', id: ts[0].id } : null;
}
// the summon hotkey's candidate (audit power item 3): the queue's first "!" (a ✓ or an error never pulls you), other than `skip`
export const firstAttn = (list, states, skip = null) => queue(list, states).find((t) => t.id !== skip && states[t.id].state === 'attn')?.id ?? null;

// the next terminal that way. all = Ctrl+Tab (audit power item 2): the dormant ones too (going there wakes it); else only
// awake ones (a close's next: it never wakes one)
export function cycle(list, states, activeId, dir, all = false) {
  for (const t of around(list, activeId, dir)) if (all || states[t.id]?.state !== 'dormido') return t.id;
  return null;
}

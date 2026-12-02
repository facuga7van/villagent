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
const waits = (s) => s?.state === 'attn' || s?.state === 'listo';

// Ctrl+Shift+A (audit power item 4): the next one after the active, any attn before any listo; the active one is skipped
// (a question left for later doesn't trap you there)
export function nextNeedsYou(list, states, activeId = null) {
  for (const want of ['attn', 'listo']) for (const t of around(list, activeId)) if (states[t.id]?.state === want) return t.id;
  return null;
}
// how many others wait (the title's "3 más esperan")
export const waiting = (list, states, activeId) => list.filter((t) => t.id !== activeId && waits(states[t.id])).length;
// a click on a group's sign: its terminal that asks for you, else its first one in the bar's order; null if it has none
export function groupTarget(list, states, gid) {
  const mine = list.filter((t) => t.group === gid);
  return (mine.find((t) => states[t.id]?.state === 'attn') ?? mine[0])?.id ?? null;
}
// a folded group's one mark in the strip (feedback F21): its most urgent state (one asks for you, then an error, then one
// done) and the terminal a click opens, the first in that state; null for an empty group
const URGENCY = ['attn', 'error', 'listo', 'working', 'idle'];
export function foldSummary(ts, states) {
  for (const s of URGENCY) { const t = ts.find((x) => states[x.id]?.state === s); if (t) return { state: s, id: t.id }; }
  return ts.length ? { state: 'dormido', id: ts[0].id } : null;
}
// the summon hotkey's candidate (audit power item 3): the oldest attn, never a listo, other than `skip`
export function oldestAttn(list, states, skip = null) {
  return list.filter((t) => t.id !== skip && states[t.id]?.state === 'attn').sort((a, b) => states[a.id].since - states[b.id].since)[0]?.id ?? null;
}

// the next terminal that way. all = Ctrl+Tab (audit power item 2): the dormant ones too (going there wakes it); else only
// awake ones (a close's next: it never wakes one)
export function cycle(list, states, activeId, dir, all = false) {
  for (const t of around(list, activeId, dir)) if (all || states[t.id]?.state !== 'dormido') return t.id;
  return null;
}

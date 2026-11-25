const base = (cwd) => (cwd ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || (cwd ?? '');

export function ordered(groups, terminals) {
  const g = new Map(groups.map((x) => [x.id, x.order]));
  const key = (t) => [g.has(t.group) ? g.get(t.group) : Infinity, t.order ?? 0];
  return [...terminals].sort((a, b) => { const [a1, a2] = key(a), [b1, b2] = key(b); return a1 - b1 || a2 - b2; });
}

export function numberOf(list, id) {
  const i = list.findIndex((t) => t.id === id);
  return i >= 0 && i < 9 ? i + 1 : null;
}

export function label(t, list) {
  if (t.label) return t.label;
  const b = base(t.cwd);
  const same = list.filter((x) => !x.label && base(x.cwd) === b);
  // a manual label equal to the derived name takes the first slot
  const n = same.findIndex((x) => x.id === t.id) + (list.some((x) => x.label === b) ? 1 : 0);
  return n > 0 ? `${b} ${n + 1}` : b;
}

export function nextNeedsYou(list, states) {
  for (const want of ['attn', 'listo']) {
    const hit = list.filter((t) => states[t.id]?.state === want).sort((a, b) => states[a.id].since - states[b.id].since)[0];
    if (hit) return hit.id;
  }
  return null;
}

export function cycle(list, states, activeId, dir) {
  const n = list.length;
  let i = list.findIndex((t) => t.id === activeId);
  if (i < 0) i = dir > 0 ? -1 : n; // active not in list (first run, just closed): start from the edge
  for (let k = 1; k <= n; k++) {
    const t = list[(((i + dir * k) % n) + n) % n];
    if (t.id !== activeId && states[t.id]?.state !== 'dormido') return t.id;
  }
  return null;
}

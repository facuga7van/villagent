// Sound and pending count, spec §4.3. Pure: `mem` ({ byTerm: {}, lastAny: 0 }) is the only state, owned by the caller.
const SOUND = { attn: 'bell', listo: 'soft' };
const PER_TERM_MS = 3000, ANY_MS = 1000;

// prev/next are state names. Only a sound that plays arms the debounce
export function decideSound(prev, next, { id, now, isActive, windowFocused, muted }, mem) {
  const s = SOUND[next];
  if (!s || prev === next || muted || (isActive && windowFocused)) return null;
  if (now - (mem.byTerm[id] ?? -Infinity) < PER_TERM_MS || now - mem.lastAny < ANY_MS) return null;
  mem.byTerm[id] = now; mem.lastAny = now;
  return s;
}

// states: id -> record, or an array of records
export const pendingCount = (states) => Object.values(states).filter((s) => s?.state === 'attn' || s?.state === 'listo').length;

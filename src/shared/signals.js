// Sound and pending count, spec §4.3. Pure: `mem` ({ byTerm: {}, lastAny: 0 }, plus lastKind) is the only state, owned by the caller.
const SOUND = { attn: 'bell', listo: 'soft' };
const PER_TERM_MS = 3000, ANY_MS = 1000;

// prev/next are state names. Only a sound that plays arms the debounce.
// A bell right after a soft skips the 1 s limit (attn matters more than listo); the per-terminal 3 s still holds
export function decideSound(prev, next, { id, now, isActive, windowFocused, muted }, mem) {
  const s = SOUND[next];
  if (!s || prev === next || muted || (isActive && windowFocused)) return null;
  if (now - (mem.byTerm[id] ?? -Infinity) < PER_TERM_MS) return null;
  if (now - mem.lastAny < ANY_MS && !(s === 'bell' && mem.lastKind === 'soft')) return null;
  mem.byTerm[id] = now; mem.lastAny = now; mem.lastKind = s;
  return s;
}

// states: id -> record, or an array of records
export const pendingCount = (states) => Object.values(states).filter((s) => s?.state === 'attn' || s?.state === 'listo').length;

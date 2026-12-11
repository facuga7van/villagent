// Sound, the attn toast's words and the pending count, spec §4.3. Pure: `mem` ({ lastAny: 0 }, plus lastKind) is the
// only state, owned by the caller.
import { t as tr } from './i18n.js';
import { errorText } from './life.js';

const SOUND = { attn: 'bell', listo: 'soft' };
// audit power item 12: with 10 to 30 villagers a burst (several finishing or asking at once) is ONE sound
export const BURST_MS = 3000;

// prev/next are state names. listo = ui.soundOn 'both' ("Sonar por: también cuando termina"); the default only sounds
// for attn. muted = everything muted, its group muted (groupMuted), or a fullscreen app with ui.muteFullscreen. Only a
// sound that plays arms the window; a bell right after a soft skips it once (attn matters more than listo)
export function decideSound(prev, next, { now, isActive, windowFocused, muted, listo = false }, mem) {
  const s = SOUND[next];
  if (!s || prev === next || muted || (isActive && windowFocused) || (s === 'soft' && !listo)) return null;
  if (now - mem.lastAny < BURST_MS && !(s === 'bell' && mem.lastKind === 'soft')) return null;
  mem.lastAny = now; mem.lastKind = s;
  return s;
}

// "Silenciar el grupo" (ui.mutedGroups: group ids, PLAZA for the loose ones; a terminal whose group is gone is loose)
export const PLAZA = 'plaza';
export const groupKey = (t, groups) => (groups.some((g) => g.id === t?.group) ? t.group : PLAZA);
export const groupMuted = (ui, groups, t) => !!t && (ui?.mutedGroups ?? []).includes(groupKey(t, groups));

// how many wait on you (a "!", an error: what blocks) and how many are done: the tray's tooltip and the strip's pill
export const waitWords = (n, done = 0) => [n && tr('tray.wait', n), done && tr('tray.done', done)].filter(Boolean).join(' · ');

// what a terminal in the queue tells you, one line (spec 2026-12-11-attention): its say (what it asks, its reply's first
// line, the API's error), else what its state means
export function sayOf(s) {
  if (s?.say) return s.say;
  if (s?.state === 'attn') return tr(s.tool === 'ExitPlanMode' ? 'say.plan' : 'notify.attn');
  if (s?.state === 'error') return s.error ? errorText(s.error) : '';
  return s?.state === 'listo' ? tr('say.done') : '';
}
// the toast (audit first item 13): ONE for everyone in it, in the queue's order. items: [{ label, say }] -> { title, body }
const CUT = 60;
const short = (x) => (x.length > CUT ? `${x.slice(0, CUT - 1).trimEnd()}…` : x);
export function toastText(items) {
  if (items.length === 1) return { title: items[0].label, body: items[0].say };
  const some = items.slice(0, 3).map((i) => (i.say ? `${i.label}: ${short(i.say)}` : i.label)).join(' · ');
  return { title: tr('notify.many', items.length), body: some + (items.length > 3 ? ` +${items.length - 3}` : '') };
}

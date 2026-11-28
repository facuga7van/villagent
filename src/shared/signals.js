// Sound, the attn toast's words and the pending count, spec §4.3. Pure: `mem` ({ lastAny: 0 }, plus lastKind) is the
// only state, owned by the caller.
import { t as tr } from './i18n.js';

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

// the attn toast (audit first item 13): ONE for everyone waiting, oldest first -> { title, body }
export function toastText(labels) {
  if (labels.length === 1) return { title: labels[0], body: tr('notify.attn') };
  return { title: tr('notify.many', labels.length), body: labels.slice(0, 3).join(', ') + (labels.length > 3 ? ` +${labels.length - 3}` : '') };
}

// states: id -> record, or an array of records
export const pendingCount = (states) => Object.values(states).filter((s) => s?.state === 'attn' || s?.state === 'listo').length;

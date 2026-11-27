// Time of day and seasons (generator spec §7, plan Task 52), from the system clock in local time. Pure.
//   moment(date)            -> 'morning' (6-10) | 'day' (10-18) | 'dusk' (18-21) | 'night' (21-6)
//   season(date, hemisphere) -> by month: south Dec-Feb summer, Mar-May autumn, Jun-Aug winter, Sep-Nov spring; north flipped
//   nextChange(date)        -> ms to the next moment boundary or the next month (a season may change), whichever is first
//   hemisphereOf(tz, jan, jul) -> 'south' when the zone's January UTC offset (minutes east) is larger than July's (summer
//                              time in January) or its name is a southern one; else 'north'
//   ambienceOf(date, ui)    -> { moment, season }: ui.ambience false = always day and summer; ui.hemisphere 'auto' | 'south' |
//                              'north' (auto: the system's zone)
export const MOMENTS = ['morning', 'day', 'dusk', 'night'];
const STARTS = [[6, 'morning'], [10, 'day'], [18, 'dusk'], [21, 'night']];
const SOUTH = ['summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter', 'winter', 'winter', 'spring', 'spring', 'spring', 'summer'];
const FLIP = { summer: 'winter', winter: 'summer', autumn: 'spring', spring: 'autumn' };
// the plan's list, plus the legacy Argentine names Windows and Node still report (America/Buenos_Aires on the author's PC) and Uruguay
const SOUTHERN = ['America/Argentina', 'America/Buenos_Aires', 'America/Cordoba', 'America/Mendoza', 'America/Catamarca', 'America/Jujuy', 'America/Rosario',
  'America/Montevideo', 'America/Sao_Paulo', 'Australia/', 'Pacific/Auckland', 'Africa/Johannesburg'];

export function moment(date) {
  const h = date.getHours();
  return STARTS.findLast(([s]) => h >= s)?.[1] ?? 'night';
}
export const season = (date, hemisphere = 'south') => (hemisphere === 'north' ? FLIP[SOUTH[date.getMonth()]] : SOUTH[date.getMonth()]);

export function nextChange(date) {
  const h = date.getHours(), next = STARTS.map(([s]) => s).find((s) => s > h);
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate() + (next === undefined ? 1 : 0), next ?? STARTS[0][0]);
  const month = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return Math.min(b, month) - date;
}

export const hemisphereOf = (tz, jan, jul) => (jan > jul || SOUTHERN.some((p) => (tz ?? '').startsWith(p)) ? 'south' : 'north');

// the system's own zone (the renderer and main both have Intl)
function systemHemisphere(date) {
  const y = date.getFullYear(), off = (m) => -new Date(y, m, 1).getTimezoneOffset();
  return hemisphereOf(Intl.DateTimeFormat().resolvedOptions().timeZone, off(0), off(6));
}

export function ambienceOf(date, ui = {}) {
  if (ui.ambience === false) return { moment: 'day', season: 'summer' };
  const hemi = ui.hemisphere === 'south' || ui.hemisphere === 'north' ? ui.hemisphere : systemHemisphere(date);
  return { moment: moment(date), season: season(date, hemi) };
}

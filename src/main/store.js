import fs from 'node:fs';
import { PALETTE } from '../shared/palette.js';
import { t as tr } from '../shared/i18n.js';
import { SIZES } from './placement.js';

const defaults = () => ({
  version: 1,
  // the first group's name is created in the current language, then it's data
  groups: [{ id: 'g1', name: tr('group.first'), color: PALETTE[0], building: 'granja', order: 0 }],
  terminals: [],
  layout: { collapsed: false, display: null, places: {} }, // places: per display key (placement.js), only setPlace writes them
  ui: {
    active: null, muted: false, motion: true, fontSize: 14, recentCwds: [], language: 'auto', volume: 100, hotkey: 'Ctrl+Shift+Space',
    hideFullscreen: true, villagerSize: 'normal', updates: true, closeOnBlur: false, notify: true, muteFullscreen: false, tipsSeen: [],
  },
});

export function load(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return defaults(); throw e; } // only ENOENT = first run
  try {
    const p = JSON.parse(raw), d = defaults();
    const { village, villageHeight, window, places, display, ...layout } = p.layout ?? {}; // v1 keys the overlay dropped
    const out = { ...d, ...p, layout: { ...d.layout, ...layout }, ui: { ...d.ui, ...p.ui } };
    // places go through setPlace's validators: a hand-edited file never reaches setBounds as NaN
    if (places && typeof places === 'object' && !Array.isArray(places)) for (const [k, v] of Object.entries(places)) setPlace(out, k, v);
    out.layout.display = typeof display === 'string' && Object.hasOwn(out.layout.places, display) ? display : null;
    return out;
  } catch {
    const bad = `${file}.bad-${Date.now()}`; // never lose user data silently
    try { fs.renameSync(file, bad); } catch { fs.copyFileSync(file, bad); } // copy if the rename is locked; throws if that fails too
    return defaults();
  }
}

export function save(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(file + '.tmp', file);
}

export function pushRecent(data, cwd) {
  const rest = data.ui.recentCwds.filter((c) => c.toLowerCase() !== cwd.toLowerCase());
  return { ...data, ui: { ...data.ui, recentCwds: [cwd, ...rest].slice(0, 8) } };
}

// only [a-z0-9]: ids must match the hook server's [a-z0-9]+
export const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// One display's place (placement.js), from main: the renderer reaches it only through invoke('setPlace').
// Merges the valid fields into layout.places[key], makes that display current, returns the stored place.
const frac = (v) => Number.isFinite(v) && v > 0 && v <= 1;
const PLACE = {
  docked: (v) => typeof v === 'boolean',
  x: (v) => v === null || Number.isFinite(v), // null = centered / on the dock edge
  y: (v) => v === null || Number.isFinite(v),
  preset: (v) => v === null || SIZES.includes(v),
  w: frac, h: frac,
  bounds: (r) => !!r && typeof r === 'object' && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0,
};

export function setPlace(data, key, place) {
  const places = data.layout.places, had = typeof key === 'string' && Object.hasOwn(places, key);
  if (typeof key !== 'string' || !/^[a-z0-9-]+$/i.test(key) || !place || typeof place !== 'object') return had ? places[key] : null;
  const out = { ...(had ? places[key] : {}) };
  for (const [k, v] of Object.entries(place)) {
    if (Object.hasOwn(PLACE, k) && PLACE[k](v)) out[k] = k === 'bounds' ? { x: v.x, y: v.y, width: v.width, height: v.height } : v;
  }
  if (place.panel && typeof place.panel === 'object') {
    const panel = { ...out.panel };
    for (const k of ['w', 'h']) if (frac(place.panel[k])) panel[k] = place.panel[k];
    if (Object.keys(panel).length) out.panel = panel;
  }
  places[key] = out;
  data.layout.display = key;
  return out;
}

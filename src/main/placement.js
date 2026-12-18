// Where the island goes on a display (overlay spec §4, §5; the terminal has its own window: spec 2026-12-07-terminal-window). Port of the reference game's ScreenPlacement +
// StripConfig.fit_preset. Pure: a display is { id, bounds, workArea, scaleFactor }, rects are { x, y, width, height }
// in DIP. A place (saved per display, store.setPlace) = { docked, x, y, preset, w, h, bounds }:
// x, y = the island's top-left relative to the work area (null = centered / on the dock edge), w, h = fractions of the
// work area for preset null. x null on a landscape display = against the
// right edge (organic town decision, 2026-11-27: near-square boxes in a bottom corner), on a vertical one = centered.
import { floorScale, ladderFit } from '../shared/scale.js';

export const SIZES = ['chica', 'normal', 'grande', 'full'];
// the smallest island (DIP): Chica or a size of your own never goes below it (the size frame's own floor too)
export const MIN_BOX = { width: 200, height: 140 };
// vertical: full-width bands; landscape: near-square boxes docked in a corner (the author, 2026-11-27: a town needs height)
const PRESET = { chica: { v: [1, 0.22], l: [0.20, 0.30] }, normal: { v: [1, 0.48], l: [0.45, 0.85] }, grande: { v: [1, 0.55], l: [0.60, 1] } };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const vertical = (d) => d.workArea.height > d.workArea.width;
const bottom = (r) => r.y + r.height, bottomX = (r) => r.x + r.width;

export const key = (d) => String(d.id);

// the taskbar side: top only when the top gap is the bigger one and more than 1 px; left, right or hidden -> bottom
export function dock({ bounds: b, workArea: a }) {
  const top = a.y - b.y, low = bottom(b) - bottom(a);
  return top > 1 && top > low ? 'top' : 'bottom';
}

export const defaultPlace = () => ({ docked: true, x: null, y: null, preset: 'normal' });

// an auto-hidden taskbar (audit item 17): the work area is the whole monitor, so an island on the edge would hold the one
// row the mouse reveals the bar with. 2 px stay free at the dock edge (dock() can't see a hidden bar's side: bottom)
const whole = ({ bounds: b, workArea: a }) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
export const reveal = (d) => (whole(d) ? 2 : 0);

// where x null puts a box `width` wide, relative to the work area: the right corner on landscape, centered on vertical
const nullX = (d, width) => (vertical(d) ? (d.workArea.width - width) / 2 : d.workArea.width - width);

// a width x height island placed by `place` on d: docked -> on the dock edge; loose -> where it was; always inside
function position(d, place, width, height) {
  const a = d.workArea, top = dock(d) === 'top', lo = top ? reveal(d) : 0, hi = a.height - height - (top ? 0 : reveal(d));
  const x = place.x ?? nullX(d, width);
  const y = place.docked || place.y == null ? (top ? lo : hi) : place.y;
  return { x: a.x + Math.round(clamp(x, 0, a.width - width)), y: a.y + Math.round(clamp(y, lo, Math.max(lo, hi))), width, height };
}

// the preset's (or the place's own fractions') size, before the need: { width, height } in DIP
export function presetSize(d, place) {
  const a = d.workArea;
  if (place.preset === 'full') return { width: a.width, height: a.height };
  const p = PRESET[place.preset] ?? (place.w > 0 && place.h > 0 ? null : PRESET.normal); // bad fractions -> Normal
  const [fw, fh] = p ? p[vertical(d) ? 'v' : 'l'] : [place.w, place.h];
  return { width: Math.round(a.width * fw), height: Math.round(a.height * fh) };
}

// the island rect (absolute DIP) + full. Never below `need` (logical px) at the floor scale (scale.js floorScale:
// villagers >= 24 DIP, never above the smallest candidate), never past the work area. room = the preset's box itself,
// never shrunk to the town (townBox): the size frame edits it, its guides are the presets' rooms
export function islandBox(d, place, need, { figureH, size }, room = false) {
  const a = d.workArea;
  if (place.preset === 'full') return { ...a, height: a.height - reveal(d), full: true };
  const S = floorScale(d.scaleFactor, figureH, size), min = (n) => Math.ceil(n * S / d.scaleFactor);
  const p = presetSize(d, place);
  // Normal and Grande fit the town (they grow with it); Chica and a size of your own are yours: down to MIN_BOX, the town
  // cut and panned inside (Facu, 2026-12-18: "quiero poder achicar la aldea")
  const fits = place.preset === 'normal' || place.preset === 'grande';
  const width = clamp(Math.max(p.width, fits ? min(need.minW) : MIN_BOX.width), 0, a.width);
  const height = clamp(Math.max(p.height, fits ? min(need.minH) : MIN_BOX.height), 0, a.height - reveal(d));
  const t = room ? null : townBox(d, width, height, need, { figureH, size });
  return { ...position(d, place, t?.width ?? width, t?.height ?? height), full: false };
}

// stream w (feedback items 1 and 5): the preset is the room; a town that fits whole there draws in a box its own size, at
// the scale the scene's ladder picks in the room (the same ladder in the smaller box picks the same S and town: nothing
// bigger fit the room). Then a drag moves what you see (a band as wide as the screen never moved sideways: the town went
// back to its middle) and the panel sits against the town, not against empty box. A town the room cuts (the ladder's pan)
// keeps the room. need.fullW/H = the uncut island (the renderer's report); none yet -> null (the room, as before)
function townBox(d, width, height, need, { figureH, size }) {
  if (!(need.fullW > 0 && need.fullH > 0)) return null;
  const f = ladderFit({ boxW: width, boxH: height, scaleFactor: d.scaleFactor, figureH, size }, { w: need.fullW, h: need.fullH }, () => ({ w: need.minW, h: need.minH }));
  if (!f.S || f.pan) return null;
  const k = f.S / d.scaleFactor, dip = (n, room) => Math.min(room, Math.ceil(n * k - 1e-9));
  return { width: dip(f.need.w, width), height: dip(f.need.h, height) };
}

// the display under the island's center (else the nearest), clamped inside it; no magnet (feedback F2: it stays exactly
// where it is dropped). docked = dropped touching or past the dock edge, where the clamp leaves it anyway; on it, the right
// corner is x null on landscape (it stays in the corner across size changes)
export function placeOnDrop(r, displays) {
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const dist = ({ bounds: b }) => Math.hypot(cx - clamp(cx, b.x, b.x + b.width), cy - clamp(cy, b.y, b.y + b.height));
  const d = displays.reduce((best, x) => (dist(x) < dist(best) ? x : best));
  const a = d.workArea;
  const docked = dock(d) === 'top' ? r.y <= a.y + reveal(d) : bottom(r) >= bottom(a) - reveal(d); // past the edge counts
  const p = position(d, { docked, x: r.x - a.x, y: r.y - a.y }, Math.min(r.width, a.width), Math.min(r.height, a.height));
  let x = p.x - a.x;
  if (docked && x > 0 && bottomX(a) - bottomX(p) <= 0) x = vertical(d) ? a.width - p.width : null;
  return { displayId: d.id, key: key(d), x, y: p.y - a.y, docked };
}

const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// the place to use now: the saved display by id, else by equal bounds, else the primary (its own place or the default).
// `from` = the places key it came from (null = the default): found by bounds, it differs from `key`, so main writes
// a change as setPlace(key, { ...place, ...partial, bounds: display.bounds }), never the bare partial.
// Never mutates and never saves: if the display comes back, so does the island. islandBox does the clamping.
export function reconcile(layout, displays, primaryId) {
  const places = layout.places ?? {}, saved = places[layout.display];
  const d = displays.find((x) => key(x) === layout.display) ?? displays.find((x) => same(x.bounds, saved?.bounds));
  const display = d ?? displays.find((x) => x.id === primaryId) ?? displays[0];
  // found by id with no place of its own yet (a drop or "Mover a" onto it): the default
  const from = d && Object.hasOwn(places, layout.display) ? layout.display : Object.hasOwn(places, key(display)) ? key(display) : null;
  const def = defaultPlace(), got = from === null ? {} : places[from];
  return { display, key: key(display), from, place: { ...def, ...got } };
}

// Ctrl+wheel over the island (spec §5): the next (dir 1) or previous (dir -1) preset, chica..full; a custom size steps to
// the first preset bigger (or smaller) by area, and stays when there is none
export function stepPreset(d, place, dir) {
  const i = SIZES.indexOf(place.preset);
  if (i >= 0) return SIZES[clamp(i + Math.sign(dir), 0, SIZES.length - 1)];
  const area = (p) => { const s = presetSize(d, p); return s.width * s.height; }, now = area(place);
  const by = SIZES.filter((p) => (dir > 0 ? area({ preset: p }) > now : area({ preset: p }) < now));
  return (dir > 0 ? by[0] : by.at(-1)) ?? null;
}

// for the size guides: the nearest candidate within `within`, else the value
export function snapGuide(value, cands, within = 12) {
  const best = cands.reduce((b, c) => (Math.abs(c - value) < Math.abs(b - value) ? c : b), Infinity);
  return Math.abs(best - value) <= within ? best : value;
}

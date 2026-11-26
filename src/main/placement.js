// Where the island and the panel go on a display (overlay spec §4, §5, §7). Port of Forgeline's ScreenPlacement +
// StripConfig.fit_preset. Pure: a display is { id, bounds, workArea, scaleFactor }, rects are { x, y, width, height }
// in DIP. A place (saved per display, store.setPlace) = { docked, x, y, preset, w, h, panel: { w, h }, bounds }:
// x, y = the island's top-left relative to the work area (null = centered / on the dock edge), w, h = fractions of the
// work area for preset null, panel.w/h = fractions of the panel's maximum.
import { candidates } from '../shared/scale.js';

export const SIZES = ['chica', 'normal', 'grande', 'full'];
const PRESET = { chica: { v: [1, 0.30], l: [0.40, 0.28] }, normal: { v: [1, 0.40], l: [0.56, 0.35] }, grande: { v: [1, 0.55], l: [0.80, 0.50] } };
const MAGNET = 24, GAP = 8, ROOM = 320, PANEL_MIN = 160, STRIP = 28;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const vertical = (d) => d.workArea.height > d.workArea.width;
const bottom = (r) => r.y + r.height, bottomX = (r) => r.x + r.width;

export const key = (d) => String(d.id);

// the taskbar side; left, right or hidden -> bottom
export const dock = (d) => (d.workArea.y > d.bounds.y ? 'top' : 'bottom');

export const defaultPlace = () => ({ docked: true, x: null, y: null, preset: 'normal', panel: { w: 1, h: 1 } });

// a width x height island placed by `place` on d: docked -> on the dock edge; loose -> where it was; always inside
function position(d, place, width, height) {
  const a = d.workArea;
  const x = place.x ?? (a.width - width) / 2;
  const y = place.docked || place.y == null ? (dock(d) === 'top' ? 0 : a.height - height) : place.y;
  return { x: a.x + Math.round(clamp(x, 0, a.width - width)), y: a.y + Math.round(clamp(y, 0, a.height - height)), width, height };
}

// the island rect (absolute DIP) + full. Never below `need` (logical px) at the smallest candidate scale.
export function islandBox(d, place, need, { figureH, size }) {
  const a = d.workArea;
  if (place.preset === 'full') return { ...a, full: true };
  const p = PRESET[place.preset] ?? (place.w > 0 && place.h > 0 ? null : PRESET.normal); // bad fractions -> Normal
  const [fw, fh] = p ? p[vertical(d) ? 'v' : 'l'] : [place.w, place.h];
  const S = candidates(d.scaleFactor, figureH, size)[0] ?? 1;
  const min = (n) => Math.ceil(n * S / d.scaleFactor);
  const width = clamp(Math.max(Math.round(a.width * fw), min(need.minW)), 0, a.width);
  const height = clamp(Math.max(Math.round(a.height * fh), min(need.minH)), 0, a.height);
  return { ...position(d, place, width, height), full: false };
}

// the display under the island's center (else the nearest), magnet to its dock edge, else clamped
export function placeOnDrop(r, displays) {
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const dist = ({ bounds: b }) => Math.hypot(cx - clamp(cx, b.x, b.x + b.width), cy - clamp(cy, b.y, b.y + b.height));
  const d = displays.reduce((best, x) => (dist(x) < dist(best) ? x : best));
  const a = d.workArea;
  const docked = dock(d) === 'top' ? r.y <= a.y + MAGNET : bottom(r) >= bottom(a) - MAGNET; // past the edge counts
  const p = position(d, { docked, x: r.x - a.x, y: r.y - a.y }, Math.min(r.width, a.width), Math.min(r.height, a.height));
  return { displayId: d.id, x: p.x - a.x, y: p.y - a.y, docked };
}

const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// the place to use now: the saved display by id, else by equal bounds, else the primary (its own place or the default).
// Never mutates and never saves: if the display comes back, so does the island. islandBox does the clamping.
export function reconcile(layout, displays, primaryId) {
  const saved = layout.places?.[layout.display];
  const d = displays.find((x) => key(x) === layout.display) ?? displays.find((x) => same(x.bounds, saved?.bounds));
  const display = d ?? displays.find((x) => x.id === primaryId) ?? displays[0];
  return { display, key: key(display), place: { ...defaultPlace(), ...(d ? saved : layout.places?.[key(display)]) } };
}

// the panel: beside the island when a side has ROOM (the dock's opposite side first), else over it
export function panelRect(d, island, panel) {
  const a = d.workArea;
  const up = island.y - a.y, down = bottom(a) - bottom(island);
  const first = dock(d) === 'top' ? 'down' : 'up', other = first === 'up' ? 'down' : 'up';
  const side = [first, other].find((s) => (s === 'up' ? up : down) >= ROOM);
  const size = (max, f) => clamp(Math.round(max * f), PANEL_MIN, max);
  if (side) {
    const room = (side === 'up' ? up : down) - GAP;
    const maxW = vertical(d) ? a.width : Math.min(a.width, Math.max(island.width, 960));
    const maxH = vertical(d) ? room : Math.min(room, 800);
    const width = size(maxW, panel.w), height = size(maxH, panel.h);
    const x = clamp(Math.round(island.x + (island.width - width) / 2), a.x, a.x + a.width - width);
    const y = side === 'up' ? island.y - GAP - height : bottom(island) + GAP;
    return { rect: { x, y, width, height }, side, over: false };
  }
  if (vertical(d)) { // a top block, up to 70 %; its grip is the bottom edge
    return { rect: { x: island.x, y: island.y, width: island.width, height: size(Math.round(island.height * 0.7), panel.h) }, side: 'up', over: true };
  }
  const width = size(Math.min(960, Math.round(island.width / 2)), panel.w); // a right column; its grip is the left edge
  return { rect: { x: island.x + island.width - width, y: island.y, width, height: island.height }, side: 'right', over: true };
}

// the isla mini: the strip alone, the preset's width, at the island's edge
export function stripBox(d, place) {
  const { width } = islandBox(d, place, { minW: 0, minH: 0 }, { figureH: 1, size: 'normal' });
  return position(d, place, width, STRIP);
}

// the window = island + the biggest panel, inside the work area; island and panel relative to it. Full = the work area.
export function windowRect(d, island, panelMax) {
  const a = d.workArea;
  const x = Math.max(a.x, Math.min(island.x, panelMax.x)), y = Math.max(a.y, Math.min(island.y, panelMax.y));
  const r = island.full ? { ...a } : {
    x, y,
    width: Math.min(bottomX(a), Math.max(bottomX(island), bottomX(panelMax))) - x,
    height: Math.min(bottom(a), Math.max(bottom(island), bottom(panelMax))) - y,
  };
  const rel = (q) => ({ x: q.x - r.x, y: q.y - r.y, width: q.width, height: q.height });
  return { rect: { x: r.x, y: r.y, width: r.width, height: r.height }, island: rel(island), panel: rel(panelMax) };
}

// for the size guides: the nearest candidate within `within`, else the value
export function snapGuide(value, cands, within = 12) {
  const best = cands.reduce((b, c) => (Math.abs(c - value) < Math.abs(b - value) ? c : b), Infinity);
  return Math.abs(best - value) <= within ? best : value;
}

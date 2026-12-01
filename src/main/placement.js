// Where the island and the panel go on a display (overlay spec §4, §5, §7). Port of the reference game's ScreenPlacement +
// StripConfig.fit_preset. Pure: a display is { id, bounds, workArea, scaleFactor }, rects are { x, y, width, height }
// in DIP. A place (saved per display, store.setPlace) = { docked, x, y, preset, w, h, panel: { w, h }, bounds }:
// x, y = the island's top-left relative to the work area (null = centered / on the dock edge), w, h = fractions of the
// work area for preset null, panel.w/h = fractions of the panel's maximum. x null on a landscape display = against the
// right edge (organic town decision, 2026-11-27: near-square boxes in a bottom corner), on a vertical one = centered.
import { floorScale, ladderFit } from '../shared/scale.js';

export const SIZES = ['chica', 'normal', 'grande', 'full'];
// vertical: full-width bands; landscape: near-square boxes docked in a corner (the author, 2026-11-27: a town needs height)
const PRESET = { chica: { v: [1, 0.30], l: [0.32, 0.60] }, normal: { v: [1, 0.48], l: [0.45, 0.85] }, grande: { v: [1, 0.55], l: [0.60, 1] } };
const GAP = 8, ROOM = 320, PANEL_MIN = 160, STRIP = 28;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const vertical = (d) => d.workArea.height > d.workArea.width;
const bottom = (r) => r.y + r.height, bottomX = (r) => r.x + r.width;

export const key = (d) => String(d.id);

// the smallest panel the town-fit rule (panelRect) may leave: 12 whole xterm rows at font size `font` on a display at
// scale `sf` (DIP = CSS px). xterm's row is the font's height (ascent + descent, whole CSS px; measured in Electron 45:
// Cascadia Mono 12/14/18 -> 14/16/21, Consolas 14 -> 17; floor(1.171 f + 1) bounds both) rounded up to device px, and
// its fit floors the box it gets. Around it: the frame, title bar, grip, strip and the terminal's two lines (34 --px,
// layout.js) and the view's 4 px inset (app.css .term); +1 for layout rounding
export function termMin(font = 14, sf = 1) {
  const px = Math.max(1, Math.round(2 * sf)) / sf, row = Math.ceil(Math.floor(font * 1.171 + 1) * sf - 1e-9) / sf;
  return Math.ceil(34 * px + 8 + Math.ceil(12 * row - 1e-9) - 1e-9) + 1;
}

// the taskbar side: top only when the top gap is the bigger one and more than 1 px; left, right or hidden -> bottom
export function dock({ bounds: b, workArea: a }) {
  const top = a.y - b.y, low = bottom(b) - bottom(a);
  return top > 1 && top > low ? 'top' : 'bottom';
}

// panel = the panel's size beside or over a box preset, panelFull = over a full island (each kept apart: a resize in Normal
// never turns off the full screen's town fit)
export const defaultPlace = () => ({ docked: true, x: null, y: null, preset: 'normal', panel: { w: 1, h: 1 }, panelFull: { w: 1, h: 1 } });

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
  const width = clamp(Math.max(p.width, min(need.minW)), 0, a.width);
  const height = clamp(Math.max(p.height, min(need.minH)), 0, a.height - reveal(d));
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
  return { display, key: key(display), from, place: { ...def, ...got, panel: { ...def.panel, ...got.panel }, panelFull: { ...def.panelFull, ...got.panelFull } } };
}

// the panel: { rect, side, over }.
// - beside (over false): a side of the island with ROOM, the dock's opposite side first. side 'up' = above the island
//   (grip on its top edge), 'down' = below it (grip on its bottom edge). Sizes of spec §7, centered on the island.
//   Landscape, neither has ROOM (the corner boxes, Task 27a): the free side next to it, the roomier one: 'left' (grip on
//   its left edge) or 'right' (grip on its right edge), up to 960 x the work area's height (F4), level with the island's dock edge.
// - over (over true, no side has ROOM: full or a huge island), anchored on the island:
//   landscape -> a right column, side 'right' (grip on its left edge), width min(960, 50 %);
//   vertical -> a block up to the whole island (F4) on the side away from the dock (spec §1: a top dock mirrors everything):
//   bottom dock -> side 'up' at the island's top (grip on its bottom edge); top dock -> side 'down' at its bottom
//   (grip on its top edge).
//   Full + vertical (Facu, 2026-11-27): a panel never resized (auto, below) is lowered so the rect it leaves fits the town
//   whole (town.h DIP: the need at the floor scale), never under town.min (a usable terminal: a town too tall for that
//   pans, as before). A small town: down to the town (2026-11-28: the terminal always wins).
// - vertical with a side that has ROOM, where the cap would reach the island (every box preset since F4; stream v, the owner: the
//   terminal always wins): anchored on the work area's far edge like over (over true, side 'up' at the top for a bottom
//   dock, 'down' at the bottom for a top dock, the grip on its inner edge), up to the cap (F4: the work area but the strip's row) OVER the
//   island (the town is cut there and pans). Auto, it is the room beside the island (today's size: the town whole).
//   (Chica stayed beside while the cap was the 70 %.)
// auto = the place's panel.h is 1 and not chosen (panel.fit !== false): the grips write fit false with what they set, and
// fit true when they snap back to the town's height. Then { fit: the auto rect, auto } come back too, wherever an auto
// height exists (the grip snaps to it, the double click goes back to it).
// panel.w/h are fractions of the maximum; never under PANEL_MIN and never outside the work area.
export function panelRect(d, island, panel, town = null) {
  const a = d.workArea;
  const up = island.y - a.y, down = bottom(a) - bottom(island);
  const first = dock(d) === 'top' ? 'down' : 'up', other = first === 'up' ? 'down' : 'up';
  const side = [first, other].find((s) => (s === 'up' ? up : down) >= ROOM);
  const size = (max, f) => clamp(Math.round(max * f), PANEL_MIN, max);
  const auto = panel.fit !== false && panel.h >= 1;
  const left = island.x - a.x, right = bottomX(a) - bottomX(island), hroom = Math.max(left, right);
  // landscape (stream w): above or below only when it holds a bigger panel than beside it (the terminal wins: a small town
  // docked in the corner leaves room above it, but beside it the panel is 800 tall)
  const roomV = side && (side === 'up' ? up : down) - GAP;
  const besideWins = !vertical(d) && side && hroom >= ROOM
    && Math.min(hroom - GAP, 960) * Math.min(a.height, 800) > Math.min(a.width, Math.max(island.width, 960)) * Math.min(roomV, 800);
  if (side && !besideWins) {
    // the cap (feedback F4): the whole work area but the strip's row (the island's own edge, where it folds to)
    const room = (side === 'up' ? up : down) - GAP, tall = a.height - reveal(d) - STRIP;
    if (vertical(d) && tall > room + 2 * GAP) {
      const width = size(a.width, panel.w), fitH = clamp(room, PANEL_MIN, tall), height = auto ? fitH : size(tall, panel.h);
      const x = clamp(Math.round(island.x + (island.width - width) / 2), a.x, a.x + a.width - width);
      const at = (h) => ({ x, y: side === 'up' ? a.y : bottom(a) - h, width, height: h });
      return { rect: at(height), side, over: true, fit: at(fitH), auto };
    }
    const maxW = vertical(d) ? a.width : Math.min(a.width, Math.max(island.width, 960));
    const maxH = vertical(d) ? room : Math.min(room, 800);
    const width = size(maxW, panel.w), height = size(maxH, panel.h);
    const x = clamp(Math.round(island.x + (island.width - width) / 2), a.x, a.x + a.width - width);
    const y = side === 'up' ? island.y - GAP - height : bottom(island) + GAP;
    return { rect: { x, y, width, height }, side, over: false };
  }
  if (!vertical(d) && hroom >= ROOM) {
    const s = left >= right ? 'left' : 'right';
    const width = size(Math.min(hroom - GAP, 960), panel.w), height = size(a.height, panel.h); // F4: the whole height
    const x = s === 'left' ? island.x - GAP - width : bottomX(island) + GAP;
    const y = clamp(dock(d) === 'top' ? island.y : bottom(island) - height, a.y, bottom(a) - height);
    return { rect: { x, y, width, height }, side: s, over: false };
  }
  const inside = (x, y, width, height) => {
    width = Math.min(width, a.width); height = Math.min(height, a.height);
    return { x: clamp(x, a.x, bottomX(a) - width), y: clamp(y, a.y, bottom(a) - height), width, height };
  };
  if (vertical(d)) {
    const width = size(island.width, panel.w), tall = size(island.height, 1); // F4: up to the whole island
    // the auto height (Facu, 2026-11-28): down to the town's top, so a small town never leaves empty
    // box under the panel; a chosen height (and the grips' max) keeps the cap
    const fitH = island.full && town ? clamp(island.height - town.h, Math.min(town.min, tall), island.height) : null;
    const height = fitH !== null && auto ? fitH : size(tall, panel.h);
    const s = dock(d) === 'top' ? 'down' : 'up', x = Math.round(island.x + (island.width - width) / 2);
    const at = (h) => inside(x, s === 'up' ? island.y : bottom(island) - h, width, h);
    return fitH === null ? { rect: at(height), side: s, over: true } : { rect: at(height), side: s, over: true, fit: at(fitH), auto };
  }
  const width = size(Math.min(960, Math.round(island.width / 2)), panel.w), height = Math.max(PANEL_MIN, island.height);
  return { rect: inside(bottomX(island) - width, island.y, width, height), side: 'right', over: true };
}

// feedback F5: a panel over most of the town hides it (layout.collapsed, Ctrl+Shift+H's) and one shrunk well below that
// shows it again: hidden at >= 2/3 of the island under the panel, shown at <= 1/2 (the gap: no flicker at the edge), and
// only a town it hid itself (auto) comes back. island, panel = the geometry with the town shown. A panel beside the
// island covers none of it. -> the new collapsed, or null = leave it as it is
export function autoFold(island, panel, collapsed, auto) {
  const w = Math.min(bottomX(island), bottomX(panel)) - Math.max(island.x, panel.x);
  const h = Math.min(bottom(island), bottom(panel)) - Math.max(island.y, panel.y);
  const c = w > 0 && h > 0 ? (w * h) / (island.width * island.height) : 0;
  if (!collapsed && c >= 2 / 3) return true;
  if (collapsed && auto && c <= 1 / 2) return false;
  return null;
}

// the isla mini: the strip alone, the preset's width, at the island's edge
export function stripBox(d, place) {
  const width = Math.min(presetSize(d, place).width, d.workArea.width);
  return position(d, place, width, Math.min(STRIP, d.workArea.height));
}

// the isla mini's panel (the author: the strip and the terminal one piece, at any height): flush on the strip (no GAP),
// above or below it, never beside it nor anchored on the far edge. The side away from the dock when it has ROOM, else the
// roomier one; sizes as beside an island (vertical: the whole width and room; landscape: up to 960 x 800)
export function miniPanel(d, strip, panel) {
  const a = d.workArea, up = strip.y - a.y, down = bottom(a) - bottom(strip);
  const first = dock(d) === 'top' ? 'down' : 'up', roomOf = (s) => (s === 'up' ? up : down);
  const side = roomOf(first) >= ROOM ? first : up >= down ? 'up' : 'down', room = roomOf(side);
  const size = (max, f) => clamp(Math.round(max * f), Math.min(PANEL_MIN, max), max);
  const maxW = vertical(d) ? a.width : Math.min(a.width, Math.max(strip.width, 960));
  const width = size(maxW, panel.w), height = size(vertical(d) ? room : Math.min(room, 800), panel.h);
  const x = clamp(Math.round(strip.x + (strip.width - width) / 2), a.x, a.x + a.width - width);
  return { rect: { x, y: side === 'up' ? strip.y - height : bottom(strip), width, height }, side, over: false };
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

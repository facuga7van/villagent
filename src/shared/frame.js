// The island's custom size (overlay spec §5 "A medida", Task 27b), pure: which edges take a grip, which one is under the
// pointer, the rect a drag makes (snapped to the presets and the work area edges, 12 DIP) and the place it stores.
// Rects in DIP relative to the window; area = the work area there; presets = { chica|normal|grande|full: { width, height } },
// the sizes main would give each preset now (need included).
import { snapGuide, MIN_BOX } from '../main/placement.js';

const BAND = 6, SNAP = 12;
const EDGES = ['top', 'bottom', 'left', 'right'];

// every edge but the docked one (it stays on the taskbar)
export const freeEdges = (dock, docked) => EDGES.filter((e) => !(docked && e === dock));

// the free edge whose 6 px band (inside the island's box) holds (x, y), or null
export function edgeAt(r, x, y, free) {
  if (x < r.x || y < r.y || x >= r.x + r.width || y >= r.y + r.height) return null;
  const d = { top: y - r.y, bottom: r.y + r.height - 1 - y, left: x - r.x, right: r.x + r.width - 1 - x };
  return free.find((e) => d[e] < BAND) ?? null;
}

// dragging `edge` of `start` to the pointer p: the opposite edge stays. -> { rect, preset: the name when both sizes are
// a preset's (full = the work area), else null; pct: the dragged axis as a percent of the work area }
export function frameRect(start, edge, p, area, presets) {
  const v = edge === 'top' || edge === 'bottom', back = edge === 'top' || edge === 'left';
  const [pos, len] = v ? ['y', 'height'] : ['x', 'width'];
  const lo = area[pos], hi = area[pos] + area[len];
  const fixed = back ? start[pos] + start[len] : start[pos], MIN = MIN_BOX[len];
  const cands = [lo, hi, ...Object.values(presets).map((s) => fixed + (back ? -1 : 1) * s[len])];
  const m = snapGuide(v ? p.y : p.x, cands, SNAP);
  const at = back ? Math.max(lo, Math.min(fixed - MIN, m)) : Math.min(hi, Math.max(fixed + MIN, m));
  const rect = { ...start, [pos]: back ? at : fixed, [len]: Math.abs(at - fixed) };
  const same = (s) => Math.abs(s.width - rect.width) <= 1 && Math.abs(s.height - rect.height) <= 1;
  const preset = Object.keys(presets).find((n) => same(presets[n])) ?? null;
  return { rect, preset, pct: Math.round((100 * rect[len]) / area[len]) };
}

// what a released rect stores (setPlace): fractions of the work area, x null where null would put it anyway (the right
// corner on landscape, centered on vertical: it stays there across size changes), y only for a loose island
export function placeOfRect(r, area, vertical, docked) {
  const x = r.x - area.x, nul = vertical ? (area.width - r.width) / 2 : area.width - r.width;
  const out = { w: r.width / area.width, h: r.height / area.height, x: Math.abs(x - nul) <= 1 ? null : Math.round(x) };
  if (!docked) out.y = Math.round(r.y - area.y);
  return out;
}

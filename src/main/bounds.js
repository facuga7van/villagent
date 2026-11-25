// Where the window opens (spec §4.4 Arranque): the saved bounds if its title strip is on a connected display (so it
// can be grabbed), sized to fit that display; else the default size centered on the primary. Pure: main passes the
// work areas.
const TITLE = 30;       // the top strip of the window that must be visible
const MIN_GRAB = 100;   // px of that strip, side to side, on the display
const MIN_TALL = 20;    // px of it, top to bottom: tolerates the invisible resize border (a window at y = -8)
const DEFAULT = { w: 900, h: 1600 };

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// saved = { x, y, w, h } | null; areas = every display's workArea; primary = the primary's workArea
export function windowBounds(saved, areas, primary) {
  const ok = saved && [saved.x, saved.y, saved.w, saved.h].every(Number.isFinite) && saved.w > 0 && saved.h > 0;
  const a = ok && areas.find((r) => overlap(saved.x, saved.x + saved.w, r.x, r.x + r.width) >= MIN_GRAB
    && overlap(saved.y, saved.y + TITLE, r.y, r.y + r.height) >= MIN_TALL);
  if (a) return { x: saved.x, y: saved.y, width: Math.min(saved.w, a.width), height: Math.min(saved.h, a.height) };
  const width = Math.min(DEFAULT.w, primary.width), height = Math.min(DEFAULT.h, primary.height);
  return { x: primary.x + Math.round((primary.width - width) / 2), y: primary.y + Math.round((primary.height - height) / 2), width, height };
}

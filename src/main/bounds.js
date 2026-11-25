// Where the window opens (spec §4.4 Arranque): the saved bounds if enough of them is on a connected display,
// else the default size centered on the primary display. Pure: main passes screen's work areas.
const MIN_VISIBLE = 100; // px of the saved window that must land on one display, both ways
const DEFAULT = { w: 900, h: 1600 };

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// saved = { x, y, w, h } | null; areas = every display's workArea; primary = the primary's workArea
export function windowBounds(saved, areas, primary) {
  const ok = saved && [saved.x, saved.y, saved.w, saved.h].every(Number.isFinite) && saved.w > 0 && saved.h > 0
    && areas.some((a) => overlap(saved.x, saved.x + saved.w, a.x, a.x + a.width) >= MIN_VISIBLE
      && overlap(saved.y, saved.y + saved.h, a.y, a.y + a.height) >= MIN_VISIBLE);
  if (ok) return { x: saved.x, y: saved.y, width: saved.w, height: saved.h };
  const width = Math.min(DEFAULT.w, primary.width), height = Math.min(DEFAULT.h, primary.height);
  return { x: primary.x + Math.round((primary.width - width) / 2), y: primary.y + Math.round((primary.height - height) / 2), width, height };
}

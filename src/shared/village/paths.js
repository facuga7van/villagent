// The ground of the roads (spec §5.4): dirt tiles with their grass fringe (World.dirt in scene3.py). Pure. The road
// graph itself is roads.js.
import { hash } from '../villagers.js';

const CELL = 16;

// maximal runs of i in [0, n) where f(i)
function runs(n, f) {
  const out = [];
  for (let i = 0; i < n; i++) if (f(i)) { const a = i; while (i + 1 < n && f(i + 1)) i++; out.push([a, i - a + 1]); }
  return out;
}

// ground tiles: a dirt tile per 16 px cell (by place), then a grass fringe wherever the pixel past a cell's side is not dirt.
// A fringe strip is cut from its tile at sx / sy, so a partial one lines up with the art
export function tiles(paths) {
  const dirt = (x, y) => paths.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h), cells = [];
  for (const p of paths) for (let i = 0; i < p.w; i += CELL) for (let j = 0; j < p.h; j += CELL) {
    const x = p.x + i, y = p.y + j;
    cells.push({ name: `path.dirt${1 + (hash(`${x}:${y}`) % 6)}`, x, y, w: Math.min(CELL, p.w - i), h: Math.min(CELL, p.h - j) });
  }
  const fringe = [];
  for (const { x, y, w, h } of cells) {
    for (const [i, n] of runs(w, (i) => !dirt(x + i, y - 1))) fringe.push({ name: 'path.top', x: x + i, y, w: n, h: 3, sx: i });
    for (const [i, n] of runs(w, (i) => !dirt(x + i, y + h))) fringe.push({ name: 'path.bottom', x: x + i, y: y + h - 3, w: n, h: 3, sx: i });
    for (const [j, n] of runs(h, (j) => !dirt(x - 1, y + j))) fringe.push({ name: 'path.left', x, y: y + j, w: 3, h: n, sy: j });
    for (const [j, n] of runs(h, (j) => !dirt(x + w, y + j))) fringe.push({ name: 'path.right', x: x + w - 3, y: y + j, w: 3, h: n, sy: j });
  }
  return [...cells, ...fringe];
}

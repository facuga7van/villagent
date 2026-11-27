import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tiles } from '../../src/shared/village/paths.js';

test('tiles: no fringe between two dirt cells, a fringe on every outer side', () => {
  const paths = [{ x: 0, y: 32, w: 80, h: 16 }, { x: 22, y: 0, w: 16, h: 32 }, { x: 50, y: 48, w: 26, h: 21 }];
  const T = tiles(paths), dirt = (x, y) => paths.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
  const F = T.filter((t) => !t.name.startsWith('path.dirt'));
  const out = { 'path.top': [0, -1], 'path.bottom': [0, 1], 'path.left': [-1, 0], 'path.right': [1, 0] };
  for (const f of F) {
    const [dx, dy] = out[f.name];
    for (let i = 0; i < f.w; i++) for (let j = 0; j < f.h; j++) {
      const x = f.x + i, y = f.y + j;
      if ((dx && (dx < 0 ? i === 0 : i === f.w - 1)) || (dy && (dy < 0 ? j === 0 : j === f.h - 1))) assert.ok(!dirt(x + dx, y + dy), `${f.name} at (${x},${y}) borders dirt`);
    }
  }
  const covered = (x, y, name) => F.some((f) => f.name === name && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
  for (let x = -1; x <= 81; x++) for (let y = -1; y <= 70; y++) if (dirt(x, y)) for (const [name, [dx, dy]] of Object.entries(out)) {
    if (!dirt(x + dx, y + dy)) assert.ok(covered(x, y, name), `no ${name} at (${x},${y})`);
  }
  for (const c of T.filter((t) => t.name.startsWith('path.dirt'))) assert.match(c.name, /^path\.dirt[1-6]$/);
  assert.deepEqual(tiles(paths), T);
});

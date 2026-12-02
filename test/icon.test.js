import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayGrid, TRAY_SIZES, TRAY, rows, inDot } from '../src/shared/icon.js';

const INK = '#181425', HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;
const FACES = [['normal', 0], ...Array.from({ length: 12 }, (_, i) => ['count', i + 1]), ['muted', 0], ['update', 0]];
const OVERLAY = new Set(['#0099db', '#ffffff', '#e43b44']); // the update arrow, the muted mark's speaker and x

test('icon: the rendered base at every tray size, opaque in the middle', () => {
  for (const s of TRAY_SIZES) {
    const g = rows(s);
    assert.equal(g.length, s);
    for (const r of g) { assert.equal(r.length, s); for (const c of r) assert.ok(c === null || HEX.test(c), `@${s}: ${c}`); }
    assert.equal(g[s >> 1][s >> 1]?.length, 7, `@${s}: the middle is opaque`);
    assert.notDeepEqual(rows(s, true), g, `@${s}: the bare base leaves the cursor out`);
  }
});

test('tray faces: exact sizes, hex colors', () => {
  for (const [face, n] of FACES) for (const s of TRAY_SIZES) {
    const g = trayGrid(face, s, n);
    assert.equal(g.length, s, `${face} ${n} @${s}`);
    for (const r of g) {
      assert.equal(r.length, s, `${face} ${n} @${s}`);
      for (const c of r) assert.ok(c === null || HEX.test(c), `${face} ${n} @${s}: ${c}`);
    }
  }
});

// the overlays sit on the orange body: each is ringed in ink (the pill's edge; the arrow's and the mark's 4-neighbours)
test('tray faces: every overlay is ringed in ink', () => {
  for (const s of TRAY_SIZES) {
    for (const face of ['muted', 'update']) {
      const g = trayGrid(face, s);
      g.forEach((r, y) => r.forEach((c, x) => {
        if (!OVERLAY.has(c)) return;
        for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          const d = g[j]?.[i];
          assert.ok(d === undefined || d === INK || OVERLAY.has(d), `${face} @${s}: ${i},${j} next to the mark is ${d}`);
        }
      }));
    }
  }
});

test('tray count face: a plain attn dot ringed in ink in the corner, the same for any count', () => {
  for (const s of TRAY_SIZES) {
    const g = trayGrid('count', s, 1), d = TRAY[s].dot, x0 = s - d;
    assert.deepEqual(trayGrid('count', s, 12), g, `@${s}: no number`);
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      if (!inDot(d, x, y)) continue;
      const inner = inDot(d, x - 1, y) && inDot(d, x + 1, y) && inDot(d, x, y - 1) && inDot(d, x, y + 1);
      assert.equal(g[x0 + y][x0 + x], inner ? '#feae34' : INK, `@${s}: ${x},${y}`);
    }
    assert.ok(d <= s / 2 + 1, `@${s}: a dot, not a badge (${d})`);
    rows(s, true).forEach((r, y) => r.forEach((c, x) => { if (!(x >= x0 && y >= x0 && inDot(d, x - x0, y - x0))) assert.equal(g[y][x], c, `@${s}: ${x},${y} is the icon`); }));
  }
});

test('tray faces: muted greys the icon out with a speaker-and-x mark, update adds a blue mark, normal is the icon itself', () => {
  for (const s of TRAY_SIZES) {
    const normal = trayGrid('normal', s), muted = trayGrid('muted', s), upd = trayGrid('update', s).flat();
    // the mark: the white and red pixels, all in the bottom-right corner; outside its box the silhouette is the icon's
    const mark = muted.flatMap((r, y) => r.map((c, x) => (c === '#ffffff' || c === '#e43b44' ? [x, y] : null))).filter(Boolean);
    assert.ok(mark.length && mark.every(([x, y]) => x >= s * 0.4 && y >= s / 2), `muted @${s}: a corner mark`);
    assert.ok(muted.flat().includes('#e43b44') && muted.flat().includes('#ffffff'), `muted @${s}: speaker and x`);
    const x0 = Math.min(...mark.map((p) => p[0])) - 1, y0 = Math.min(...mark.map((p) => p[1])) - 1;
    muted.forEach((r, y) => r.forEach((c, x) => { if (x < x0 || y < y0) assert.equal(!!c, !!normal[y][x], `muted @${s}: ${x},${y}`); }));
    muted.forEach((r, y) => r.forEach((c, x) => { if (c && (x < x0 || y < y0)) { const [R, , B] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); assert.ok(B >= R, `muted @${s}: ${x},${y} ${c} is warm`); } }));
    assert.ok(upd.includes('#0099db') && !normal.flat().includes('#0099db'));
  }
});

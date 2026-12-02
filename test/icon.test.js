import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayGrid, TRAY_SIZES, TRAY, DIGITS, rows, badgeText, badgeBox } from '../src/shared/icon.js';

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
    for (const n of [1, 10]) {
      const g = trayGrid('count', s, n), { w, h } = badgeBox(s, badgeText(n).length);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1, corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
        if (edge && !corner) assert.equal(g[s - h + y][s - w + x], INK, `count ${n} @${s}: pill edge ${x},${y}`);
      }
    }
  }
});


// reads the badge back: the digit-colored pixels inside its box (ink on attn; attn on ink for a tight one), cut into
// glyphs and matched against the digit set
function readBadge(s, n) {
  const g = trayGrid('count', s, n), { digits, k } = TRAY[s], set = DIGITS[digits], chars = badgeText(n).length;
  const { w, h, pad, gw, ink } = badgeBox(s, chars), x0 = s - w + pad, y0 = s - h + pad;
  let text = '';
  for (let i = 0; i < chars; i++) {
    const glyph = Array.from({ length: set[0].length }, (_, y) => Array.from({ length: digits }, (_, x) => {
      const px = Array.from({ length: k * k }, (_, j) => g[y0 + y * k + (j / k | 0)][x0 + i * (gw + k) + x * k + (j % k)]);
      assert.ok(px.every((c) => c === px[0]), `${n} @${s}: a scaled digit pixel is whole`);
      return px[0] === ink ? '#' : '.';
    }).join(''));
    text += Object.keys(set).find((ch) => set[ch].join() === glyph.join()) ?? '?';
  }
  return text;
}

test('tray count badge: 1-9 read back as themselves, 10 and up as 9+, at every size', () => {
  assert.deepEqual([1, 9, 10, 99].map(badgeText), ['1', '9', '9+', '9+']);
  for (const s of TRAY_SIZES) for (let n = 1; n <= 12; n++) assert.equal(readBadge(s, n), badgeText(n), `${n} @${s}`);
  for (const set of Object.values(DIGITS)) assert.equal(new Set(Object.values(set).map((g) => g.join())).size, 11); // no two glyphs alike
});

test('tray count badge: 9+ at 16 px is a tight pill, at most 9x7 (the attn one covered half the icon)', () => {
  const b = badgeBox(16, 2);
  assert.ok(b.w <= 9 && b.h <= 7, `${b.w}x${b.h}`);
  const g = trayGrid('count', 16, 10), box = g.slice(16 - b.h).map((r) => r.slice(16 - b.w));
  assert.ok(box.flat().includes('#feae34'), 'the digits stay attn');
  for (const s of [20, 24, 32]) assert.deepEqual([badgeBox(s, 2).fill, badgeBox(s, 1).fill], ['#feae34', '#feae34'], `${s}: the attn pill`);
  assert.equal(badgeBox(16, 1).fill, '#feae34', '1-9 at 16 keep the attn pill');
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trayGrid, TRAY_SIZES, TRAY, DIGITS, ART, rows, badgeText } from '../src/shared/icon.js';

// ENDESGA 32, the pack's palette (visual-direction §4.1): the one truth the faces are checked against
const ENDESGA = new Set(['#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633', '#e43b44', '#f77622',
  '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e', '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4',
  '#5a6988', '#3a4466', '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569']);
const INK = '#181425';
const FACES = [['normal', 0], ...Array.from({ length: 12 }, (_, i) => ['count', i + 1]), ['muted', 0], ['update', 0]];

test('icon: a hand-drawn grid at every tray size (20 too: no padded 16)', () => {
  for (const s of TRAY_SIZES) assert.equal(rows(s).length, s);
  assert.deepEqual(Object.keys(ART).map(Number), TRAY_SIZES);
});

test('tray faces: exact sizes, only ENDESGA 32 colors', () => {
  for (const [face, n] of FACES) for (const s of TRAY_SIZES) {
    const g = trayGrid(face, s, n);
    assert.equal(g.length, s, `${face} ${n} @${s}`);
    for (const r of g) {
      assert.equal(r.length, s, `${face} ${n} @${s}`);
      for (const c of r) assert.ok(c === null || ENDESGA.has(c), `${face} ${n} @${s}: ${c}`);
    }
  }
});

// the light taskbar: every pixel that touches the outside (a transparent 4-neighbour or the edge) is dark, so the shape
// always has its rim: the ink, or (the 16 px island's tip, on the image's edge) a dirt shadow at 4.5:1 or more. The dark
// taskbar: most of the fill is about 3:1 or more against #1f1f1f (2.9: muted's grey #5a6988, theme.css --dim, is 2.99:1)
const lum = (hex) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('tray faces: an ink rim for the light taskbar, fills that read on the dark one', () => {
  for (const [face, n] of FACES) for (const s of TRAY_SIZES) {
    const g = trayGrid(face, s, n), out = (x, y) => !g[y]?.[x];
    let fill = 0, reads = 0;
    g.forEach((r, y) => r.forEach((c, x) => {
      if (!c) return;
      if (out(x - 1, y) || out(x + 1, y) || out(x, y - 1) || out(x, y + 1)) assert.ok(c === INK || contrast(c, '#f3f3f3') >= 4.5, `${face} ${n} @${s}: rim ${x},${y} ${c}`);
      else if (c !== INK) { fill++; if (contrast(c, '#1f1f1f') >= 2.9) reads++; }
    }));
    assert.ok(contrast(INK, '#f3f3f3') > 15);
    assert.ok(reads / fill >= 0.75, `${face} ${n} @${s}: ${reads}/${fill} fill pixels at 3:1 on the dark taskbar`);
  }
});

// reads the badge back: the ink pixels inside its attn box, cut into glyphs and matched against the digit set
function readBadge(s, n) {
  const g = trayGrid('count', s, n), { digits, k } = TRAY[s], set = DIGITS[digits];
  const gw = digits * k, gh = set[0].length * k, chars = badgeText(n).length;
  const w = 4 + chars * gw + (chars - 1) * k, x0 = s - w + 2, y0 = s - gh - 2;
  let text = '';
  for (let i = 0; i < chars; i++) {
    const glyph = Array.from({ length: set[0].length }, (_, y) => Array.from({ length: digits }, (_, x) => {
      const px = Array.from({ length: k * k }, (_, j) => g[y0 + y * k + (j / k | 0)][x0 + i * (gw + k) + x * k + (j % k)]);
      assert.ok(px.every((c) => c === px[0]), `${n} @${s}: a scaled digit pixel is whole`);
      return px[0] === INK ? '#' : '.';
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

test('tray faces: muted greys the cottage out, update adds a blue mark, normal is the icon itself', () => {
  for (const s of TRAY_SIZES) {
    const normal = trayGrid('normal', s).flat(), muted = trayGrid('muted', s).flat(), upd = trayGrid('update', s).flat();
    assert.deepEqual(muted.map((c) => !!c), normal.map((c) => !!c)); // same silhouette
    assert.ok(!muted.some((c) => ['#feae34', '#f77622', '#63c74d', '#fee761'].includes(c)), `muted @${s} keeps no warm color`);
    assert.ok(upd.includes('#0099db') && !normal.includes('#0099db'));
  }
});

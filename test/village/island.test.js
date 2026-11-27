import { test } from 'node:test';
import assert from 'node:assert/strict';
import { silhouette, legal, flatten, inside, topAt, cells } from '../../src/shared/village/island.js';
import { rngFor } from '../../src/shared/village/geom.js';

const ROWS = { deep: 12, shallow: 9 };

test('legal: steps of one cell, peaks at least two columns wide (the outside counts as lower)', () => {
  assert.equal(legal([1, 0, 0, 1]), true);
  assert.equal(legal([2, 1, 0, 0, 1, 1, 2, 2]), true);
  assert.equal(legal([2, 0, 0, 2]), false);          // a two-cell step
  assert.equal(legal([1, 1, 0, 1, 1]), false);       // a one-column peak
  assert.equal(legal([0, 1, 1, 1]), false);          // a one-column peak at the end
  assert.equal(legal([1, 1, 2, 1, 1]), true);        // a one-column valley is fine
});

test('every silhouette is legal, in both profiles, for 200 seeds x 15-64 columns', () => {
  for (const profile of ['deep', 'shallow']) {
    const rows = ROWS[profile];
    for (let seed = 1; seed <= 200; seed++) for (let cols = 15; cols <= 64; cols++) {
      const s = silhouette(cols, rows, seed, { profile });
      const ok = legal(s.top) && legal(s.bottom) && s.top.length === cols && s.top.every((t, c) => t >= 0 && s.bottom[c] >= 0 && t + s.bottom[c] <= rows - 1);
      if (!ok) assert.fail(`silhouette(${cols}, ${rows}, ${seed}, { profile: '${profile}' }) → top ${s.top} bottom ${s.bottom}`);
    }
  }
});

test('profiles: deep has 2 cliff rows and 3-6 steps at the ends, shallow 1 and 1-2', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const d = silhouette(40, 12, seed, { profile: 'deep' }), s = silhouette(40, 9, seed, { profile: 'shallow' });
    assert.equal(d.cliffRows, 2); assert.equal(s.cliffRows, 1);
    for (const e of [d.top[0], d.top.at(-1), d.bottom[0], d.bottom.at(-1)]) assert.ok(e >= 3, `deep end ${e}`);
    for (const e of [s.top[0], s.top.at(-1), s.bottom[0], s.bottom.at(-1)]) assert.ok(e >= 1 && e <= 2, `shallow end ${e}`);
  }
});

test('same seed and columns give the same island', () => {
  assert.deepEqual(silhouette(39, 12, 7, { profile: 'deep' }), silhouette(39, 12, 7, { profile: 'deep' }));
  assert.notDeepEqual(silhouette(39, 12, 7, { profile: 'deep' }).top, silhouette(39, 12, 8, { profile: 'deep' }).top);
});

test('a wider island keeps its hills at the same fractions of the width', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const a = silhouette(22, 12, seed, { profile: 'deep' }), b = silhouette(39, 12, seed, { profile: 'deep' });
    assert.ok(a.hills.length >= 2 && b.hills.length >= 3);
    a.hills.forEach((c, i) => assert.ok(Math.abs((c / 21) * 38 - b.hills[i]) <= 1.5, `seed ${seed} hill ${i}: ${c}/22 vs ${b.hills[i]}/39`));
  }
});

test('forced dips, hills and notches', () => {
  const s = silhouette(30, 12, 3, { profile: 'deep', dips: [14], hills: [8], notches: [20] });
  assert.ok(s.top[14] > s.top[13] || s.top[14] > s.top[15], 'dip');
  assert.equal(s.top[8], 0); assert.equal(s.top[9], 0);
  assert.equal(s.bottom[20], 1);
});

// Task 60b (rule H7): every column a rect spans is checked, not only its corners and its center
test('inside: a notch under a column that is neither an end nor the middle', () => {
  const s = { x0: 0, yb: 160, cols: 8, rows: 10, top: Array(8).fill(0), bottom: [0, 0, 0, 0, 0, 0, 0, 0], cliffRows: 2 };
  const r = { x: 8, y: 100, w: 80, h: 40 };   // columns 0-5, center in column 3
  assert.equal(inside(s, r), true);
  for (const c of [1, 2, 4]) assert.equal(inside({ ...s, bottom: s.bottom.map((b, i) => (i === c ? 2 : b)) }, r), false, `bottom notch in column ${c}`);
  for (const c of [1, 4]) assert.equal(inside({ ...s, top: s.top.map((t, i) => (i === c ? 7 : t)) }, r), false, `top dip in column ${c}`);
});

test('inside: false in a diagonal cut corner, true on the full tile next to it', () => {
  const s = { x0: 0, yb: 160, cols: 4, rows: 10, top: [1, 0, 0, 1], bottom: [0, 0, 0, 0], cliffRows: 2 };
  const pt = (x, y) => inside(s, { x, y, w: 1, h: 1 });
  assert.equal(pt(0, 16), false);   // column 0: its top cell is 'tl', the corner is cut
  assert.equal(pt(15, 16), true);
  assert.equal(pt(16, 0), false);   // column 1 is higher than column 0: its top cell is 'tl' too
  assert.equal(pt(31, 0), true);
  assert.equal(pt(47, 0), false);   // column 2 is 'tr'
  assert.equal(pt(20, 40), true);
  assert.equal(pt(20, 160), false); // under the grass: the cliff isn't inside
  assert.equal(inside(s, { x: 18, y: 2, w: 20, h: 20 }), false);  // its corner is in column 1's cut
  assert.equal(inside(s, { x: 28, y: 6, w: 8, h: 20 }), true);     // between the two diagonals of the hill
  assert.equal(inside(s, { x: 25, y: 3, w: 14, h: 20 }), false);
  assert.equal(inside(s, { x: 25, y: 3, w: 14, h: 20 }, 3), true);
  assert.equal(inside(s, { x: -4, y: 40, w: 20, h: 20 }), false);
  assert.equal(topAt(s, 5), 16); assert.equal(topAt(s, 20), 0); assert.equal(topAt(s, 999), 16);
});

test('flatten raises the profile so every keep rect is inside', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const cols = 22 + (seed % 30), rows = 12, s = silhouette(cols, rows, seed, { profile: 'deep' }), r = rngFor(seed, 'keep');
    const keep = Array.from({ length: 5 }, () => {
      const w = 8 + Math.floor(r() * 32), h = 8 + Math.floor(r() * 32);
      return { x: 16 + Math.floor(r() * (16 * (cols - 2) - w)), y: s.yb - 16 * rows + Math.floor(r() * (16 * rows - h)), w, h };
    });
    const f = flatten(s, keep);
    assert.ok(legal(f.top) && legal(f.bottom), `seed ${seed}`);
    for (const k of keep) assert.ok(inside(f, k), `seed ${seed}: ${JSON.stringify(k)} → top ${f.top} bottom ${f.bottom}`);
    f.top.forEach((t, c) => assert.ok(t <= s.top[c] && f.bottom[c] <= s.bottom[c]), 'flatten only adds grass');
    assert.deepEqual(s, silhouette(cols, rows, seed, { profile: 'deep' }), 'the input is not touched');
  }
});

test('cells: one per place, every column covered from its top down to its cliff', () => {
  for (const [profile, rows] of [['deep', 12], ['shallow', 9]]) {
    const s = silhouette(39, rows, 7, { profile }), C = cells(s);
    const at = new Set(C.map((c) => `${c.name.startsWith('island.cliff') ? 'k' : 'g'}:${c.x},${c.y}`));
    assert.equal(at.size, C.length);
    for (let c = 0; c < s.cols; c++) {
      const x = s.x0 + 16 * c, g = C.filter((e) => e.x === x && !e.name.startsWith('island.cliff')).map((e) => e.y).sort((a, b) => a - b);
      const y0 = s.yb - 16 * (rows - s.top[c]), y1 = s.yb - 16 * s.bottom[c];
      assert.deepEqual(g, Array.from({ length: (y1 - y0) / 16 }, (_, i) => y0 + 16 * i), `column ${c}`);
      const k = C.filter((e) => e.x === x && e.name.startsWith('island.cliff')).map((e) => e.y);
      assert.deepEqual(k, Array.from({ length: s.cliffRows }, (_, i) => y1 + 16 * i), `cliff of column ${c}`);
    }
    const firstGrass = C.findIndex((e) => !e.name.startsWith('island.cliff'));
    assert.ok(C.slice(firstGrass).every((e) => !e.name.startsWith('island.cliff')), 'cliff first: it is drawn behind the grass');
    assert.ok(C.some((e) => e.name === 'island.tl') && C.some((e) => e.name === 'island.tr') && C.some((e) => e.name === 'island.b'));
  }
});

test('full: the mainland covers every pixel, no cliff', () => {
  const s = silhouette(20, 11, 7, { full: true });
  assert.equal(s.cliffRows, 0);
  assert.ok(s.top.every((t) => t === 0) && s.bottom.every((b) => b === 0));
  for (let y = 0; y < 11 * 16; y++) for (let x = 0; x < 20 * 16; x++) if (!inside(s, { x, y, w: 1, h: 1 })) assert.fail(`(${x},${y})`);
  assert.ok(cells(s).every((c) => c.name === 'island.grass'));
  assert.equal(cells(s).length, 20 * 11);
});

test('golden profiles of seed 7', () => {
  const g = (cols) => { const s = silhouette(cols, 12, 7, { profile: 'deep' }); return { top: s.top.join(''), bottom: s.bottom.join('') }; };
  assert.deepEqual(g(22), GOLDEN[22]);
  assert.deepEqual(g(39), GOLDEN[39]);
  assert.deepEqual(g(64), GOLDEN[64]);
});

// reviewed by eye: stairs at the four corners, plateaus of 1 and 2, hills at 0, one or two bottom notches
const GOLDEN = {
  22: { top: '6543221000011112100123', bottom: '4321000000010000123456' },
  39: { top: '654322111221111000011111122222100012345', bottom: '432100000000000000000100000000000123456' },
  64: { top: '6543221112100100012111100100000111122222211111222211000122222345', bottom: '4321000000000000000000000000000000100000000000000000000000123456' },
};

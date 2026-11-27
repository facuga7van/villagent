// The village debug overlay (src/renderer/scene/debug.js, Task 53) without the DOM: a fake art and a recording context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../src/renderer/scene/debug.js';
import { FACU, sceneMeasure as measure, windowLayout } from './village/village.js';

const art = { text: () => {}, textWidth: (s) => 6 * s.length };
// a 2D context that records every call
const recorder = () => { const calls = []; return { calls, set fillStyle(c) { calls.push(['color', c]); }, fillRect: (...a) => calls.push(['rect', ...a]) }; };
const EDG32 = new Set(['#e43b44', '#fee761', '#0099db', '#193c3e', '#b55088', '#ffffff', '#f77622', '#181425']);

test("the author's town bakes clean: no check() fault, no lint failure, density on the plate", () => {
  const d = create({ art, measure }), L = windowLayout(FACU.groups, FACU.counts);
  d.bake(L, { W: L.width, H: L.height, S: 2, seed: 7, fit: 'whole' });
  const t = d.tally();
  assert.deepEqual([t.bakes, t.check, t.lint], [1, 0, 0], t.lines.join('\n'));
});

test('a fault is counted, logged once and marked where it is', () => {
  const d = create({ art, measure }), L = windowLayout(FACU.groups, FACU.counts);
  const warn = console.warn, lines = [];
  console.warn = (s) => lines.push(s);
  try {
    // the plaza's well onto the first path: a footprint on a path (check) and a prop in the way (lint)
    const p = L.paths.find((q) => q.id !== 'plaza'), well = L.objects.find((o) => o.id === 'plaza.well');
    const moved = { ...well, x: p.x + (p.w >> 1), y: p.y + (p.h >> 1), footprint: { ...well.footprint, x: p.x + (p.w >> 1) - (well.footprint.w >> 1), y: p.y + (p.h >> 1) - 2 } };
    d.bake({ ...L, objects: L.objects.map((o) => (o === well ? moved : o)) }, { W: L.width, H: L.height, S: 2, seed: 7, fit: 'whole' });
  } finally { console.warn = warn; }
  const t = d.tally();
  assert.ok(t.check >= 1, t.lines.join('\n'));
  assert.equal(lines.length, t.check + t.lint);
  const g = recorder();
  d.draw(g, 0, 0);
  // a red cross: 5 diagonal pixels each way around the fault
  assert.ok(g.calls.some(([k, c], i) => k === 'color' && c === '#e43b44' && g.calls[i + 1]?.[0] === 'rect' && g.calls[i + 1][3] === 1 && g.calls[i + 1][4] === 1));
});

test('draw: whole pixels in the pack palette only; F9 off draws nothing', () => {
  const d = create({ art, measure }), L = windowLayout(FACU.groups, FACU.counts);
  d.bake(L, { W: L.width, H: L.height, S: 2, seed: 7, fit: 'whole' });
  const g = recorder();
  d.draw(g, 3, 5);
  for (const [k, ...a] of g.calls) {
    if (k === 'color') assert.ok(EDG32.has(a[0]), a[0]);
    else assert.ok(a.every(Number.isInteger), JSON.stringify(a));
  }
  assert.equal(d.toggle(), false);
  const off = recorder();
  d.draw(off, 0, 0);
  assert.equal(off.calls.length, 0);
});

test('covers: the pixels it paints (a region outline, a path, the plate) and none it leaves alone; F9 off covers nothing', () => {
  const d = create({ art, measure }), L = windowLayout(FACU.groups, FACU.counts);
  d.bake(L, { W: L.width, H: L.height, S: 2, seed: 7, fit: 'whole' });
  const g = recorder();
  d.draw(g, 0, 0);
  const painted = new Set();
  for (const [k, x, y, w, h] of g.calls) if (k === 'rect') for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) painted.add(`${x + i},${y + j}`);
  const p = L.paths.find((q) => q.id !== 'plaza');
  assert.ok(d.covers(p.x, p.y) && d.covers(2, 2), 'a path corner and the plate');
  // every pixel of the island's box: covered exactly where a rect was drawn
  const I = L.island, x0 = I.x0, y0 = I.yb - 16 * I.rows;
  let n = 0;
  for (let y = y0; y < I.yb; y += 3) for (let x = x0; x < x0 + 16 * I.cols; x += 3) { assert.equal(d.covers(x, y), painted.has(`${x},${y}`), `${x},${y}`); n++; }
  assert.ok(n > 1000);
  d.toggle();
  assert.equal(d.covers(p.x, p.y), false);
});

test('calm: a walk region is drawn as its outline, never the inner edges of its rects', () => {
  const d = create({ art, measure }), L = windowLayout(FACU.groups, FACU.counts);
  d.bake(L, { W: L.width, H: L.height, S: 2, seed: 7, fit: 'whole' });
  const g = recorder();
  d.draw(g, 0, 0);
  let color = null, green = 0;
  for (const [k, ...a] of g.calls) { if (k === 'color') color = a[0]; else if (color === '#193c3e') green += a[2] * a[3]; }
  const rects = Object.values(L.walkAreas).flatMap((a) => a.rects), every = rects.reduce((n, r) => n + 2 * (r.w + r.h), 0);
  assert.ok(green < every / 2, `${green} px of outline vs ${every} for every rect`);
});

// The village layout interface (src/shared/village.js, Task 48): the generator behind the contract the scene reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { layout, minHeight, minWidth } from '../src/shared/village.js';
import { inside } from '../src/shared/village/island.js';
import { measure as m } from './village/measure.js';
import { FACU } from './village/village.js';

const catalog = JSON.parse(fs.readFileSync(new URL('../assets/stamps.json', import.meta.url), 'utf8'));
const measure = { ...m, catalog };
const { groups, counts } = FACU;
const L360 = layout(groups, counts, 360, 251, 7, measure);

test('the contract: width = w (no scroll), ground tiles, objects by foot, a lot and a label per group', () => {
  assert.equal(L360.width, 360);
  assert.equal(L360.lots.length, 4);
  assert.equal(L360.labels.length, 4);
  assert.ok(L360.ground.length > 0 && L360.ground.every((t) => t.name && Number.isFinite(t.x) && Number.isFinite(t.y)));
  for (const o of L360.objects) assert.ok(o.name && Number.isFinite(o.x) && Number.isFinite(o.y) && 'footprint' in o && o.flip === false, o.name);
  for (const g of groups) assert.ok(L360.walkAreas[g.id].rects.length && L360.walkAreas[g.id].spots.length, g.id);
  assert.equal(L360.profile, 'deep');
  assert.ok(L360.island && L360.offset && L360.minWidth > 0 && L360.minHeight === 176);
  assert.deepEqual(layout(groups, counts, 360, 251, 7, measure), L360, 'same seed, same village');
});

test("a name that fits is never cut (Facu's 4 groups at 360), and every label is on the island", () => {
  assert.deepEqual(L360.labels.map((l) => l.name), ['Personal', 'Westock', 'dardo', 'whatsnap']);
  for (const l of L360.labels) {
    assert.ok(inside(L360.island, l), l.name);
    assert.ok(measure.text(l.name) <= l.w, `${l.name} fits its plate`);
    assert.ok(Number.isFinite(l.foot));
  }
  const long = groups.map((g) => ({ ...g, name: `${g.name} con un nombre larguísimo` })), L = layout(long, counts, 360, 251, 7, measure);
  for (const l of L.labels) assert.ok(measure.text(l.name) <= l.w && (l.name.endsWith('…') || measure.text(l.name) <= l.w), l.name);
});

test('every lot building has its clickable rect (the sprite), one is main; with pens, sleep and core (no house/door since Task 49)', () => {
  for (const l of L360.lots) {
    assert.equal(l.buildings.filter((x) => x.main).length, 1, l.group);
    for (const b of l.buildings) { const s = measure.size(b.name); assert.deepEqual(b.rect, { x: b.x - (s.w >> 1), y: b.y - s.foot, w: s.w, h: s.h }); }
    assert.ok(!('house' in l) && !('door' in l), l.group);
    assert.ok(Array.isArray(l.pens) && l.sleep.length >= 1 && Number.isFinite(l.core.x) && Number.isFinite(l.core.y), l.group);
  }
});

test('a window larger than 1024x640: the island centered, everything shifted inside the window', () => {
  const L = layout(groups, counts, 1500, 700, 7, measure);
  assert.equal(L.width, 1500);
  assert.ok(L.offset.x > 0 && L.offset.y > 0);
  for (const o of L.objects) assert.ok(o.x >= L.offset.x - 8 && o.x <= 1500 - L.offset.x + 8 && o.y >= 0 && o.y <= 700, o.name);
  assert.ok(L.island.x0 >= L.offset.x && L.lots[0].x >= L.offset.x);
  for (const g of groups) for (const s of L.walkAreas[g.id].spots) assert.ok(L.walkAreas[g.id].rects.some((r) => s.x >= r.x && s.x < r.x + r.w && s.y >= r.y && s.y < r.y + r.h));
});

test('layout(..., { full: true }): the mainland, no hole anywhere in the window', () => {
  for (const [w, h] of [[640, 326], [1500, 700]]) {
    const L = layout(groups, counts, w, h, 7, measure, { full: true });
    assert.equal(L.island.cliffRows, 0);
    // every pixel of the window under some ground tile (a 4 px probe grid)
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) assert.ok(L.ground.some((t) => x >= t.x && x < t.x + (t.w ?? 16) && y >= t.y && y < t.y + (t.h ?? 16)), `${w}x${h}: hole at ${x},${y}`);
  }
});

test('minHeight keeps its signature (176); minWidth comes from the groups and counts', () => {
  assert.equal(minHeight(measure), 176);
  assert.equal(minWidth(groups, counts), L360.minWidth);
  assert.ok(minWidth(groups, counts) <= 360);
});

test('sleep spots stay 16 px apart (two sleepers never lie on each other, their number plates never touch)', () => {
  for (const [w, h] of [[360, 251], [640, 326], [360, 176]]) for (const l of layout(groups, counts, w, h, 7, measure).lots) {
    l.sleep.forEach((a, i) => l.sleep.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 16, `${w}x${h} ${l.group}: (${a.x},${a.y}) / (${b.x},${b.y})`)));
  }
});

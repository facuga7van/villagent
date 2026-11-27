import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { sites, plot, closing, town, PLAZA } from '../../src/shared/village/town.js';
import { hit, touch, boxAt, FEET, BODY, BENCH } from '../../src/shared/village/geom.js';
import { BUILDINGS } from '../../src/shared/palette.js';
import { chimneyCol } from '../../src/shared/village/sizes.js';
import fs from 'node:fs';

const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
const SEEDS = [1, 7, 42, 1234, 99991];
const K = 12, all = (n) => [...Array(n).keys()];
const typeOf = (site) => BUILDINGS[site];
const P = (seed, site, k) => plot(seed, site, k, catalog, measure, typeOf(site));
const full = (seed) => all(8).map((site) => ({ site, type: typeOf(site), plots: all(K) }));

// every street as a long corridor from where it leaves (the plaza or the east-west street): growth may reach any length
function corridors(seed) {
  return sites(seed).map((s) => {
    if (s.axis === 'h') return { site: s.site, r: { x: s.sx > 0 ? 24 : -2024, y: -8, w: 2000, h: 16 } };
    const y0 = s.cross ? 8 : 24;   // a cross street leaves the east-west street's edge, a cardinal one the plaza's
    return { site: s.site, r: { x: s.x - 8, y: s.sy > 0 ? y0 : -2000, w: 16, h: 2000 - y0 } };
  });
}

test('sites: 0-3 leave the plaza from its four sides, 4-7 hang off a cross street; the seed turns and flips the order', () => {
  const orders = new Set();
  for (const seed of SEEDS) {
    const S = sites(seed);
    assert.equal(S.length, 8);
    assert.deepEqual(S.slice(0, 4).map((s) => s.dir).sort(), ['E', 'N', 'S', 'W']);
    assert.deepEqual(S.slice(4).map((s) => s.dir).sort(), ['NE', 'NW', 'SE', 'SW']);
    for (const s of S.slice(0, 4)) {
      const start = s.axis === 'h' ? { x: s.sx > 0 ? 24 : -40, y: -8, w: 16, h: 16 } : { x: s.x - 8, y: s.sy > 0 ? 24 : -40, w: 16, h: 16 };
      assert.ok(touch(start, PLAZA) && !hit(start, PLAZA), `${seed} ${s.dir}`);
    }
    for (const s of S.slice(4)) {
      const ew = S.find((q) => q.dir === s.dir[1]);
      assert.equal(s.x, ew.sx * (ew.cross + 8), `${seed} ${s.dir}`);
      assert.ok(s.cross >= 176 && s.cross % 16 === 0);
    }
    orders.add(S.map((s) => s.dir).join());
  }
  assert.ok(orders.size > 1, 'the seed changes the order');
});

test('purity: a plot is the same alone and inside any town', () => {
  for (const seed of SEEDS) {
    const T = town(seed, full(seed), catalog, measure), sparse = town(seed, [{ site: 3, type: typeOf(3), plots: [0, 5, 9] }], catalog, measure);
    for (const g of T.groups) for (const p of g.plots) assert.deepEqual(p, P(seed, g.site, p.k));
    for (const p of sparse.groups[0].plots) assert.deepEqual(p, P(seed, 3, p.k));
  }
});

test('the reserves of the whole 8 x 12 grid never overlap each other, a street or the plaza', () => {
  for (const seed of SEEDS) {
    const R = all(8).flatMap((site) => all(K).map((k) => P(seed, site, k))), C = corridors(seed);
    R.forEach((a, i) => {
      assert.ok(!hit(a.reserve, PLAZA), `${seed} ${a.id} on the plaza`);
      for (const c of C) assert.ok(!hit(a.reserve, c.r), `${seed} ${a.id} on the street of site ${c.site}`);
      for (const b of R.slice(i + 1)) assert.ok(!hit(a.reserve, b.reserve), `${seed} ${a.id} / ${b.id}`);
    });
  }
});

test('a closing never lands on another site, on its own plots or on a street other than its own', () => {
  for (const seed of SEEDS) {
    const R = all(8).flatMap((site) => all(K).map((k) => P(seed, site, k))), C = corridors(seed);
    for (const site of all(8)) for (const last of all(K)) {
      const c = closing(seed, site, all(last + 1), catalog, measure, typeOf(site));
      for (const p of R) if (p.site !== site || p.k <= last) assert.ok(!hit(c.reserve, p.reserve), `${seed} closing ${site}@${last} / ${p.id}`);
      for (const q of C) if (q.site !== site) assert.ok(!hit(c.reserve, q.r), `${seed} closing ${site}@${last} on street ${q.site}`);
      assert.ok(!hit(c.reserve, PLAZA));
    }
    assert.equal(closing(seed, 0, [], catalog, measure, 'granja'), null);
  }
});

test('every door path touches its street; a back view\'s apron is on its stub, between the house and the street', () => {
  for (const seed of SEEDS) {
    const C = corridors(seed);
    for (const site of all(8)) for (const k of all(K)) {
      const p = P(seed, site, k), street = C.find((c) => c.site === site).r;
      assert.ok(touch(p.path, street) && !hit(p.path, street), `${seed} ${p.id}`);
      assert.ok(hit(p.path, p.door.apron), `${seed} ${p.id} path misses the apron`);
      if (p.door.side === 'back') assert.ok(p.door.apron.y >= street.y + street.h && p.door.apron.y < p.y, `${seed} ${p.id}`);
    }
  }
});

test('the cross street\'s gap is free in every row at every k', () => {
  for (const seed of SEEDS) for (const s of sites(seed).filter((q) => q.axis === 'h')) {
    const gap = { x: s.sx > 0 ? s.cross : -s.cross - 16, y: -1000, w: 16, h: 2000 };
    for (const k of all(K)) assert.ok(!hit(P(seed, s.site, k).reserve, gap), `${seed} ${s.dir} ${k}`);
  }
});

test('each plot is legal alone: its villager clears the door and the path, sleeps beside its own door, the chimney is on the hearth', () => {
  for (const seed of SEEDS) for (const site of all(8)) for (const k of all(K)) {
    const p = P(seed, site, k), d = p.door, id = `${seed} ${p.id}`, { w } = measure.size(p.building.name.replace('{roof}', 'orange'));
    const fp = { x: p.x - (w >> 1) + 1, y: p.y - 12, w: w - 2, h: 12 };
    for (const s of [p.spot, p.sleep]) {
      assert.ok(!hit(boxAt(FEET, s.x, s.y), d.apron) && !hit(boxAt(FEET, s.x, s.y), p.path), `${id} feet on the apron or the path`);
      assert.ok(!hit(boxAt(FEET, s.x, s.y), fp), `${id} feet on the footprint`);
    }
    assert.ok(!hit(boxAt(BENCH[p.spot.side], p.spot.x, p.spot.y), fp) && !hit(boxAt(BENCH[p.spot.side], p.spot.x, p.spot.y), d.apron), `${id} bench`);
    if (d.side === 'front') assert.ok(!hit(boxAt(BODY, p.spot.x, p.spot.y), d.rect), `${id} spot hides the door`);
    const anchor = d.side === 'front' ? p.y : d.apron.y + 8;
    assert.ok(Math.hypot(p.sleep.x - d.x, p.sleep.y - anchor) <= 28, `${id} sleeps away from its door (V2)`);
    if (p.building.wall) {
      const dc = Math.floor((d.x - (p.x - (w >> 1)) - 8) / 16), wall = p.building.wall;
      assert.ok(dc === 0 || dc === wall.length - 1, `${id} door at an end`);
      if (d.side === 'front') assert.equal(wall[dc], 'd', id); else assert.ok(!wall.includes('d'), id);
      assert.equal(!!p.building.chimney, chimneyCol(wall, dc) !== null, id);
    }
  }
});

test('k = 0 is the group\'s hall, of its type; the rest are huts or 2x2 houses', () => {
  for (const seed of SEEDS) for (const site of all(8)) {
    assert.ok(P(seed, site, 0).building.hall);
    for (const k of all(K).slice(1)) assert.match(P(seed, site, k).building.name, /^bld\.(hut|hut-door|flat-2x2)\./);
  }
  assert.match(plot(1, 0, 0, catalog, measure, 'granja').building.name, /^bld\.flat-3x2\./);
  // Task 69: a hall is bigger than any house: a hut or 2x2 lead building grows to 3x2; a tower keeps its 3 rows where a
  // vertical street allows them, on the east-west street it is a 3x2 too
  assert.match(plot(1, 0, 0, catalog, measure, 'correo').building.name, /^bld\.flat-3x2\./);
  assert.match(plot(1, 0, 0, catalog, measure, 'forja').building.name, /^bld\.flat-3x2\./);
  const v = sites(1).find((s) => s.axis === 'v').site, h = sites(1).find((s) => s.axis === 'h').site;
  assert.match(plot(1, v, 0, catalog, measure, 'torre').building.name, /^bld\.flat-1x3\./);
  assert.match(plot(1, h, 0, catalog, measure, 'torre').building.name, /^bld\.flat-3x2\./);
});

test('a closing is the type\'s pen with its gate on the street, or a yard; it moves out as the neighborhood grows', () => {
  for (const seed of SEEDS) for (const site of all(8)) {
    const a = closing(seed, site, [0, 1, 2], catalog, measure, 'granja'), b = closing(seed, site, [0, 1, 2, 3, 4], catalog, measure, 'granja');
    assert.equal(a.kind, 'pen'); assert.deepEqual(a.pen.animals, ['cow', 'chicken']);
    assert.notDeepEqual(a.reserve, b.reserve);
    assert.equal(closing(seed, site, [0, 1, 2], catalog, measure, 'forja').kind, 'yard');
  }
});

test('compact: the author\'s 9 houses fit a core of at most 410 x 410 (the approved mock: 384 x 460 with its meadow)', () => {
  for (const seed of SEEDS) {
    const T = town(seed, [5, 1, 2, 1].map((n, site) => ({ site, type: typeOf(site), plots: all(n) })), catalog, measure);
    const rs = T.groups.flatMap((g) => [...g.plots.map((p) => p.reserve), ...(g.closing.kind === 'pen' ? [g.closing.reserve] : [])]);   // a yard shapes nothing
    const w = Math.max(...rs.map((r) => r.x + r.w)) - Math.min(...rs.map((r) => r.x)), h = Math.max(...rs.map((r) => r.y + r.h)) - Math.min(...rs.map((r) => r.y));
    assert.ok(w <= 410 && h <= 410, `${seed}: ${w} x ${h}`);
  }
});

test("a vertical street's closing takes the next slot beside it, its gate on a spur to the street: never past the street's houses", () => {
  for (const seed of SEEDS) for (const s of sites(seed).filter((q) => q.axis === 'v')) for (const n of [1, 2, 3, 6]) {
    const ps = all(n).map((k) => P(seed, s.site, k)), c = closing(seed, s.site, all(n), catalog, measure, 'granja');
    const out = (r) => (s.sy < 0 ? -r.y : r.y + r.h), far = Math.max(...ps.map((p) => out(p.reserve))), street = { x: s.x - 8, y: -4000, w: 16, h: 8000 };
    assert.ok(out(c.reserve) <= far + 64 + 16, `${seed} ${s.dir} ${n}: the pen sticks out`);
    assert.equal(c.path.end.kind, 'gate');
    assert.ok(touch(c.path, street) && !hit(c.path, street), `${seed} ${s.dir} ${n}: the spur misses the street`);
    assert.ok(!hit({ x: c.pen.x, y: c.pen.y, w: 48, h: 48 }, street), `${seed} ${s.dir} ${n}: the pen on the street`);
  }
});

test('a back view\'s villager works under its house (its bench never past it), so the row stays tight', () => {
  for (const seed of SEEDS) for (const s of sites(seed).filter((q) => q.axis === 'h')) for (const k of [1, 3, 5]) {
    const p = P(seed, s.site, k), { w } = measure.size(p.building.name.replace('{roof}', 'orange')), left = p.x - (w >> 1);
    assert.ok(p.reserve.w <= w + 18, `${seed} ${p.id}: ${p.reserve.w} for a ${w} px house`);
    assert.ok(p.spot.x - 8 >= left - 1 && p.spot.x + 9 <= left + w + 1, `${seed} ${p.id}`);
  }
});

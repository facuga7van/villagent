import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { sites, plot, closing, lanes, town, PLAZA } from '../../src/shared/village/town.js';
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
  // Facu's gate: each type its own hall; the first four keep to 64 x 56 (his town at the landscape Normal preset)
  const v = sites(1).find((s) => s.axis === 'v').site, h = sites(1).find((s) => s.axis === 'h').site;
  const hall = (site, type) => { const p = plot(1, site, 0, catalog, measure, type); return [p.building.name, p.wing?.name ?? null]; };
  assert.deepEqual(hall(h, 'granja'), ['bld.flat-3x2.{roof}', null]);
  assert.deepEqual(hall(v, 'deposito'), ['bld.hut-door.{roof}', 'bld.hut.{roof}']);
  assert.deepEqual(hall(v, 'posada'), ['bld.flat-3x3.{roof}', null]);
  assert.deepEqual(hall(v, 'torre'), ['bld.flat-1x3.{roof}', 'bld.flat-1x3.{roof}']);
  assert.deepEqual(hall(h, 'torre'), ['bld.hut-door.{roof}', 'bld.flat-2x2.{roof}']);
  assert.deepEqual(hall(h, 'nada'), ['bld.flat-3x2.{roof}', null]);
});

// a hall's outline: each volume's recipe and size, near to far, and its chimney (the silhouette the eye compares)
function outline(p) {
  const vol = (name) => { const s = measure.size(name.replace('{roof}', 'orange')); return `${name.split('.')[1].replace('hut-door', 'hut')} ${s.w}x${s.h}`; };
  return [vol(p.building.name), ...(p.wing ? [vol(p.wing.name)] : []), p.building.chimney || ''].join(' + ');
}
const box = (p) => {   // the hall and its wing, as drawn
  const rs = [[p.building.name, p.x, p.y], ...(p.wing ? [[p.wing.name, p.wing.x, p.wing.y]] : [])].map(([n, x, y]) => { const s = measure.size(n.replace('{roof}', 'orange')); return { x: x - (s.w >> 1), y: y - s.h, w: s.w, h: s.h }; });
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

test('halls: on each axis every type has its own outline, wider than every house and no shorter; the first four fit 64 x 56', () => {
  for (const seed of SEEDS) for (const axis of ['h', 'v']) {
    const s = sites(seed).find((q) => q.axis === axis), outs = new Map();
    for (const type of BUILDINGS) {
      const p = plot(seed, s.site, 0, catalog, measure, type), o = outline(p), b = box(p);
      assert.ok(!outs.has(o), `${seed} ${axis}: ${type} looks like ${outs.get(o)} (${o})`);
      outs.set(o, type);
      for (const k of all(K).slice(1)) {
        const q = box(plot(seed, s.site, k, catalog, measure, type));
        assert.ok(b.w > q.w && b.h >= q.h, `${seed} ${axis} ${type}: hall ${b.w}x${b.h}, house ${k} ${q.w}x${q.h}`);
      }
      if (BUILDINGS.indexOf(type) < 4) assert.ok(b.w <= 64 && b.h <= 56, `${seed} ${axis} ${type}: ${b.w}x${b.h}`);
      if (axis === 'h') assert.ok(b.h <= 56, `${seed} ${type}: taller than the band's houses`);
      else assert.ok(b.w <= 64, `${seed} ${type}: wider than CLEAR allows`);
    }
  }
});

test('a closing is the type\'s pen with its gate on the street, or a yard; it moves out as the neighborhood grows', () => {
  for (const seed of SEEDS) for (const site of all(8)) {
    const a = closing(seed, site, [0, 1, 2], catalog, measure, 'granja'), b = closing(seed, site, [0, 1, 2, 3, 4], catalog, measure, 'granja');
    assert.equal(a.kind, 'pen'); assert.deepEqual(a.pen.animals, ['cow', 'chicken']);
    assert.notDeepEqual(a.reserve, b.reserve);
    assert.equal(closing(seed, site, [0, 1, 2], catalog, measure, 'forja').kind, 'yard');
  }
});

// F14: a forge, a forgeB and a campfire side by side, the second forge over the first, read as two stone columns by a fire
test('a yard holds one prop of each kind (variants are one, every hearth is one) and no prop\'s art over another\'s', () => {
  const kind = (n) => (/forge|campfire/.test(n) ? 'fire' : n.replace(/(\d+|[A-Z][a-z]*)+$/, ''));
  for (const seed of SEEDS) for (const site of all(8)) for (const type of ['forja', 'taller', 'posada', 'torre']) {
    const { props } = closing(seed, site, [0, 1, 2], catalog, measure, type), ks = props.map((p) => kind(p.name));
    assert.ok(props.every((p) => !/forge|ore|campfire|anvil|trough|shelf|table|ladder|pallet|stall|sign|well|bucket/.test(p.name)), `${seed} ${site} ${type}: a trade piece loose in a yard: ${props.map((p) => p.name)}`);
    assert.ok(props.length >= 2 && new Set(ks).size === ks.length, `${seed} ${site} ${type}: ${props.map((p) => p.name)}`);
    const art = (p) => { const s = measure.size(p.name); return { x: p.x - (s.w >> 1), y: p.y - s.foot, w: s.w, h: s.h }; };
    props.forEach((p, i) => props.slice(i + 1).forEach((q) => assert.ok(!hit(art(p), art(q)), `${seed} ${site} ${type}: ${p.name} / ${q.name}`)));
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

// Facu's gate: a long row gets a real cross street, never a corridor of houses
const L = (seed, site, n) => lanes(seed, site, all(n), catalog, measure, typeOf(site));
const along = (s, r) => (s.axis === 'h' ? (s.sx > 0 ? r.x : -(r.x + r.w)) : s.sy > 0 ? r.y : -(r.y + r.h));   // outward start
test('lanes: no row runs more than 4 houses without a cross street, and each one crosses its street', () => {
  for (const seed of SEEDS) for (const s of sites(seed)) {
    const ls = L(seed, s.site, 24), C = corridors(seed).find((c) => c.site === s.site).r, at = [...new Set(ls.map((l) => along(s, l)))];
    assert.ok(at.length >= 2, `${seed} ${s.dir}: ${at.length} lanes for 12 houses a row`);
    for (const l of ls) assert.ok(touch(l, C) && !hit(l, C) && l.end.kind === 'lane', `${seed} ${l.id} leaves no street`);
    for (const parity of [0, 1]) {
      const row = all(12).map((j) => along(s, P(seed, s.site, 2 * j + parity).reserve));
      const cuts = [-Infinity, ...at.sort((a, b) => a - b), Infinity];
      for (let i = 0; i + 1 < cuts.length; i++) assert.ok(row.filter((x) => x > cuts[i] && x < cuts[i + 1]).length <= 4, `${seed} ${s.dir} row ${parity}: more than 4 houses between ${cuts[i]} and ${cuts[i + 1]}`);
    }
  }
});

test('lanes: planned, never moved: one appears only with a house past it, and stays put as the neighborhood grows or shrinks', () => {
  for (const seed of SEEDS) for (const site of all(8)) {
    let prev = [];
    for (let n = 1; n <= 24; n++) {
      const now = L(seed, site, n), far = Math.max(...all(n).map((k) => along(sites(seed)[site], P(seed, site, k).reserve)));
      for (const l of prev) assert.deepEqual(now.find((q) => q.id === l.id), l, `${seed} ${l.id} moved at ${n}`);
      for (const l of now) assert.ok(along(sites(seed)[site], l) < far, `${seed} ${l.id} with no house past it at ${n}`);
      prev = now;
    }
    assert.deepEqual(lanes(seed, site, [0, 9], catalog, measure, typeOf(site)), L(seed, site, 10), 'sparse plots: the same lanes as the farthest one needs');
  }
});

test('lanes never land on a plot, a closing, another street or the plaza', () => {
  for (const seed of SEEDS) {
    const R = all(8).flatMap((site) => all(24).map((k) => P(seed, site, k))), C = corridors(seed);
    for (const site of all(8)) {
      const ls = L(seed, site, 24);
      for (const l of ls) {
        assert.ok(!hit(l, PLAZA), `${seed} ${l.id} on the plaza`);
        for (const p of R) assert.ok(!hit(l, p.reserve), `${seed} ${l.id} on ${p.id}`);
        // an east-west lane may be the diagonal's own gap (the same 16 px): the same street, not a clash
        for (const c of C) if (c.site !== site && !(l.x === c.r.x && l.w === c.r.w)) assert.ok(!hit(l, c.r), `${seed} ${l.id} on the street of site ${c.site}`);
      }
      for (const n of all(24)) {
        const c = closing(seed, site, all(n + 1), catalog, measure, typeOf(site)), built = L(seed, site, n + 1);
        for (const l of built) assert.ok(!hit(l, c.reserve), `${seed} ${l.id} on the closing at ${n + 1}`);
      }
    }
  }
});

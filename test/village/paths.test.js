import { test } from 'node:test';
import assert from 'node:assert/strict';
import { street, branches, exits, tiles } from '../../src/shared/village/paths.js';
import { network } from '../../src/shared/village/invariants.js';
import { silhouette } from '../../src/shared/village/island.js';
import { expand, at } from '../../src/shared/village/stamps.js';
import { hit, touch } from '../../src/shared/village/geom.js';
import { PALETTE } from '../../src/shared/palette.js';
import { measure } from './measure.js';
import { catalog, FACU, village } from './village.js';

const SIZES = { short: [360, 176], 1080: [360, 251], tall: [360, 326], wide: [640, 326] };

// a stamp alone in the middle of a flat island with room around it
function alone(s, profile = 'deep') {
  const e = expand(s, measure, PALETTE[0], profile), cols = Math.ceil(e.w / 16) + 4, rows = Math.ceil((e.back + 16 + e.front) / 16) + 2;
  const sil = silhouette(cols, rows, 1, { full: true, x0: 0, yb: 16 * rows }), ys = 16 * rows - 16 - e.front - 8;
  const placed = [{ group: 's', x: 32, y: ys, e }], { paths, dropped } = branches(placed, sil, 1), a = at(e, 32, ys, 's');
  return { e, a, dropped, L: { ground: { island: sil }, paths, objects: a.objects, pens: a.pens } };
}

test('street: one rect across the columns with grass above and below it', () => {
  const sil = { x0: 4, yb: 192, cols: 6, rows: 12, top: [6, 2, 1, 1, 1, 3], bottom: [0, 0, 0, 0, 0, 4] };
  // grass top of column c = 192 - 16 * (12 - top[c]): 96, 32, 16, 16, 16, 48; the street at 100 needs <= 84 above, >= 132 below
  assert.deepEqual(street(sil, 100), { id: 'street', x: 20, y: 100, w: 64, h: 16, end: null });
  assert.equal(street(sil, 8), null);
});

test('network() holds for every catalog stamp placed alone, in both profiles, nothing dropped', () => {
  for (const s of catalog) for (const profile of ['deep', 'shallow']) {
    const { L, dropped } = alone(s, profile);
    assert.deepEqual(network(L), [], `${s.id} ${profile}`);
    assert.deepEqual(dropped, [], `${s.id} ${profile}`);
  }
});

test("network() holds for Facu's 4 groups at the four reference sizes, nothing dropped", () => {
  for (const [name, [w, h]] of Object.entries(SIZES)) for (let seed = 1; seed <= 10; seed++) {
    const L = village(FACU.groups, FACU.counts, w, h, seed);
    assert.deepEqual(network(L), [], `${name} seed ${seed}`);
    assert.deepEqual(L.dropped, [], `${name} seed ${seed}`);
    assert.equal(L.objects.filter((o) => o.kind === 'building').length, [...L.placed, ...L.extra].reduce((n, p) => n + p.e.objects.filter((o) => o.kind === 'building').length, 0));
  }
});

test('the L branch of a front-door building touches both its vertical run and the apron', () => {
  const { a, L } = alone(catalog.find((x) => x.id === 'deposito.galpon-adelante'));
  const b = a.objects.find((o) => o.kind === 'building'), door = L.paths.find((p) => p.end?.kind === 'door');
  const run = L.paths.find((p) => p.end?.kind === 'path');
  assert.ok(hit(door, b.door.apron) && touch(door, run) && door.y > run.y);
});

test('a way out ends within 2 px of the island edge, on a column of a margin between two stamps', () => {
  let seen = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const L = village(FACU.groups, FACU.counts, 640, 326, seed), sil = L.ground.island;
    for (const p of L.paths.filter((q) => q.end?.kind === 'edge')) {
      const c = Math.floor((p.x + 8 - sil.x0) / 16);
      const edge = p.far === 'top' ? sil.yb - 16 * (sil.rows - sil.top[c]) : sil.yb - 16 * sil.bottom[c];
      assert.ok(Math.abs((p.far === 'top' ? p.y : p.y + p.h) - edge) <= 2, `seed ${seed}: ${p.id}`);
      if (p.id.startsWith('exit')) {
        seen++;
        assert.equal((p.x - sil.x0) % 16, 0);
        assert.ok(!L.placed.some((q) => p.x < q.x + q.e.w && q.x < p.x + 16), `seed ${seed}: ${p.id} inside a stamp`);
      }
    }
  }
  assert.ok(seen >= 10, `${seen} ways out over 20 seeds at 640`);
});

test('exits: one per ~250 px of width, the stamps own ways out counted', () => {
  const e = (w, own) => ({ w, paths: own ? [{ end: { kind: 'edge' } }] : [] });
  const sil = { x0: 0, cols: 40 };
  const placed = [{ x: 0, e: e(100) }, { x: 200, e: e(100) }, { x: 400, e: e(100) }];
  assert.equal(exits(placed, sil, 1).length, 2);
  assert.equal(exits([{ ...placed[0], e: e(100, true) }, ...placed.slice(1)], sil, 1).length, 1);
});

// granja.casona with its corral moved: the gate (column 1) 6 px beside the hut's door branch (x 40)
test('crossroads: a gate branch within 8 px of a back door branch is aligned with it, unless that cuts a fence post', () => {
  const base = catalog.find((x) => x.id === 'granja.casona');
  const variant = (gateX, cols) => ({ ...base, pens: [{ ...base.pens[0], x: gateX - 16, cols }], paths: base.paths.map((p) => (p.end.kind === 'gate' ? { ...p, x: gateX } : p)) });
  const branch = (s) => { const { L } = alone(s); return [L.paths.find((p) => p.end?.ref === 's.b0').x, L.paths.find((p) => p.end?.kind === 'gate').x]; };
  const [door, gate] = branch(variant(34, 4));    // moved 6 px right: the run beside the gate sits lower than the branch's end
  assert.equal(gate, door);
  const [door2, gate2] = branch(variant(46, 3));  // moved 6 px left: it would cut the corner post
  assert.equal(gate2, door2 + 6);
});

test('a branch on a footprint is dropped with what it serves', () => {
  const s = catalog.find((x) => x.id === 'forja.taller-y-casita'), e = expand(s, measure, PALETTE[0], 'deep');
  const rock = { name: 'prop.rock', kind: 'prop', x: 0, y: 0, footprint: { x: e.paths[1].x + 4, y: e.paths[1].y + 4, w: 6, h: 4 } };
  const sil = silhouette(10, 16, 1, { full: true, x0: 0, yb: 256 }), ys = 256 - 16 - 100;
  const { paths, dropped } = branches([{ group: 's', x: 32, y: ys, e: { ...e, objects: [...e.objects, rock] } }], sil, 1);
  assert.deepEqual(dropped, ['s.b1']);
  assert.ok(!paths.some((p) => p.end?.ref === 's.b1'));
  assert.ok(paths.some((p) => p.end?.ref === 's.b0'));
});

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

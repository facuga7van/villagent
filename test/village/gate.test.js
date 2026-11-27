// Task 69 Step 2: the self-check of the visual gate, on the towns the gate shows (the author's 9 on three seeds, the 5 growth
// stages, 8 groups x 3) plus a deep group (12 houses on one street). Each bullet of the plan as a test:
//   rows    it reads as a town from any side: no row of more than 4 houses without a gap a street wide (a cross street,
//           a turn or the break cell)
//   doors   every door reachable: on the path network (check()'s doors and network rules) and its apron reachable on foot
//           from the plaza (the villagers' walk grid)
//   halls   each group's hall is recognizable: the only house with its group's sign and bigger than any other of its houses
//   chimneys away from the doors (check() rule 9) and never over the door's column
//   markers lead: every bubble box clear of every sign and of every other bubble
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './measure.js';
import { catalog, input } from './village.js';
import { CASES } from '../../tools/village-golden.mjs';
import { generate, cropped } from '../../src/shared/village/generate.js';
import { town } from '../../src/shared/village/town.js';
import { check, reach } from '../../src/shared/village/invariants.js';
import { hit, boxAt, BUBBLE, BODY } from '../../src/shared/village/geom.js';
import { wallCol } from '../../src/shared/village/sizes.js';
import * as nav from '../../src/shared/village/nav.js';
import { BUILDINGS } from '../../src/shared/palette.js';

const all = (n) => [...Array(n).keys()];
const stage = (counts) => counts.map((n, site) => [site, all(n)]);
export const GATE = {
  'facu': CASES.facu, 'grow-1': CASES['grow-1'], 'grow-2': CASES['grow-2'], 'grow-3': CASES['grow-3'], 'grow-4': CASES['grow-4'], 'grow-5': CASES['grow-5'],
  '8x3': stage([3, 3, 3, 3, 3, 3, 3, 3]), 'deep': stage([12, 12, 12, 12]),
};
const SEEDS = [1, 7, 42];
const each = (fn) => { for (const [name, spec] of Object.entries(GATE)) for (const seed of SEEDS) fn(name, spec, seed); };
const gen = (spec, seed) => { const { groups, terminals } = input(spec); return generate(groups, terminals, seed, measure, catalog); };

test('rows: no run of more than 4 houses along one side of a street without a street-wide gap', () => {
  each((name, spec, seed) => {
    const T = town(seed, spec.map(([site, plots]) => ({ site, type: BUILDINGS[site], plots })), catalog, measure);
    for (const g of T.groups) for (const side of [0, 1]) {
      const h = g.axis === 'h', ps = g.plots.filter((p) => p.k % 2 === side).map((p) => p.reserve)
        .map((r) => (h ? [Math.min(Math.abs(r.x), Math.abs(r.x + r.w)), Math.max(Math.abs(r.x), Math.abs(r.x + r.w))] : [Math.min(Math.abs(r.y), Math.abs(r.y + r.h)), Math.max(Math.abs(r.y), Math.abs(r.y + r.h))]))
        .sort((a, b) => a[0] - b[0]);
      let run = ps.length ? 1 : 0, most = run;
      for (let i = 1; i < ps.length; i++) { run = ps[i][0] - ps[i - 1][1] >= 16 ? 1 : run + 1; most = Math.max(most, run); }
      assert.ok(most <= 4, `${name} seed ${seed} site ${g.site} side ${side}: ${most} houses in a row`);
    }
  });
});

test('doors: every door is on the path network and its apron is reachable on foot from the plaza, whole or cut', () => {
  each((name, spec, seed) => {
    const G = gen(spec, seed), bad = check(G, measure).filter((f) => f.rule === 'doors' || f.rule === 'network');
    assert.deepEqual(bad.map((f) => f.msg), [], `${name} seed ${seed}`);
    // the ladder's cut (step 2) too: reach() counts the doors since Task 69
    assert.deepEqual(reach(cropped(G, measure, 0)).map((f) => f.msg), [], `${name} seed ${seed} cut`);
    const g = nav.grid({ ground: G.ground, objects: G.objects, paths: G.paths, decals: G.ground.decals }, { body: BODY });
    const plaza = G.paths.find((p) => p.id === 'plaza'), R = nav.reachable(g, { x: plaza.x + 4, y: plaza.y + 4 });
    for (const b of G.objects.filter((o) => o.kind === 'building')) {
      const a = b.door.apron, cells = [];
      for (let y = a.y; y < a.y + a.h; y += nav.CELL) for (let x = a.x; x < a.x + a.w; x += nav.CELL) cells.push(nav.cellAt(g, x + 2, y + 2));
      assert.ok(cells.some((i) => i >= 0 && R[i]), `${name} seed ${seed}: the door of ${b.id} can't be walked to`);
    }
  });
});

test('halls: each group\'s hall is the only house with its sign and bigger than every other house of its group', () => {
  each((name, spec, seed) => {
    const G = gen(spec, seed);
    for (const l of G.lots) {
      const hall = l.buildings.find((b) => b.main), rest = l.buildings.filter((b) => b !== hall), size = (b) => measure.size(b.name);
      assert.ok(hall, `${name} seed ${seed} ${l.group}: no hall`);
      assert.equal(G.labels.filter((s) => s.group === l.group).length, 1, `${name} seed ${seed} ${l.group}: one sign`);
      // the hall with its wing (Facu's gate: two volumes), as drawn: wider than every house and no shorter
      const vols = [hall, ...G.objects.filter((o) => o.wing && o.grp === hall.id)].map((o) => ({ x: o.x - (size(o).w >> 1), w: size(o).w, h: size(o).h }));
      const W = Math.max(...vols.map((r) => r.x + r.w)) - Math.min(...vols.map((r) => r.x)), Hh = Math.max(...vols.map((r) => r.h));
      for (const b of rest) assert.ok(W > size(b).w && Hh >= size(b).h, `${name} seed ${seed} ${l.group}: hall ${hall.name} (${W}x${Hh}) no bigger than ${b.name}`);
    }
  });
});

test('chimneys: away from the doors (rule 9) and never over the door\'s column', () => {
  each((name, spec, seed) => {
    const G = gen(spec, seed);
    assert.deepEqual(check(G, measure).filter((f) => f.rule === 'chimneys').map((f) => f.msg), [], `${name} seed ${seed}`);
    for (const c of G.objects.filter((o) => o.name.startsWith('part.chimney'))) {
      const b = G.objects.find((o) => o.id === c.grp), { w } = measure.size(b.name), n = b.wall.length;
      assert.ok(Math.abs(wallCol(b.x, w, n, c.x) - wallCol(b.x, w, n, b.door.x)) >= 1, `${name} seed ${seed}: ${b.id}'s chimney over its door`);
    }
  });
});

test('markers lead: every bubble box is clear of every sign and of every other bubble', () => {
  each((name, spec, seed) => {
    const G = gen(spec, seed), bubbles = Object.values(G.walkAreas).flatMap((a) => a.spots).map((s) => boxAt(BUBBLE, s.x, s.y));
    bubbles.forEach((b, i) => {
      for (const l of G.labels) assert.ok(!hit(b, l), `${name} seed ${seed}: a bubble over the sign ${l.name}`);
      for (const c of bubbles.slice(i + 1)) assert.ok(!hit(b, c), `${name} seed ${seed}: two bubbles overlap`);
    });
  });
});

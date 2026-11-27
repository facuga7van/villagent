import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { measure } from './measure.js';
import { load } from '../../src/shared/village/stamps.js';
import { town, sites } from '../../src/shared/village/town.js';
import { roads } from '../../src/shared/village/roads.js';
import { network } from '../../src/shared/village/invariants.js';
import { pen } from '../../src/shared/village/pens.js';
import { touch } from '../../src/shared/village/geom.js';
import { BUILDINGS } from '../../src/shared/palette.js';

const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
const SEEDS = [1, 7, 42, 1234];
const all = (n) => [...Array(n).keys()];
const T = (seed, groups) => town(seed, groups.map(([site, plots]) => ({ site, type: BUILDINGS[site], plots })), catalog, measure);
// the layout rule 3 reads: the roads, each plot's door, each pen's gate
const layout = (t) => ({
  paths: roads(t),
  objects: t.groups.flatMap((g) => g.plots.map((p) => ({ id: p.id, name: p.building.name, kind: 'building', door: p.door }))),
  pens: t.groups.filter((g) => g.closing?.kind === 'pen').map((g) => pen(g.closing.pen, measure)),
  ground: { island: null },
});
const byId = (rs) => Object.fromEntries(rs.map((r) => [r.id, r]));
// the end a road starts from (the plaza's side, or the east-west street's), and how far out it reaches
const start = (r) => ({ right: r.x, left: r.x + r.w, top: r.y + r.h, bottom: r.y }[r.far]);
const reach = (r) => ({ right: r.x + r.w, left: -r.x, top: -r.y, bottom: r.y + r.h }[r.far]);

test('network() is clean for 1-8 sites x 1-12 plots, sparse plots too', () => {
  for (const seed of SEEDS) for (let n = 1; n <= 8; n++) for (let k = 1; k <= 12; k++) {
    const L = layout(T(seed, all(n).map((site) => [site, all(k)])));
    assert.deepEqual(network(L), [], `${seed} ${n} sites x ${k}`);
  }
  for (const seed of SEEDS) assert.deepEqual(network(layout(T(seed, [[0, [0, 5]], [2, [3]], [5, [1, 2, 11]], [7, [4]]]))), []);
});

test('every road declares its end, the plaza is the root', () => {
  const rs = roads(T(7, all(8).map((site) => [site, all(4)])));
  assert.equal(rs.filter((r) => r.id === 'plaza').length, 1);
  for (const r of rs.filter((q) => q.id !== 'plaza')) assert.ok(['door', 'gate', 'path'].includes(r.end?.kind), r.id);
  assert.equal(new Set(rs.map((r) => r.id)).size, rs.length);
});

test('a street ends at the last door, gate or cross street it serves: removing the last plot shortens it, no dead end', () => {
  for (const seed of SEEDS) for (const site of all(8)) {
    let prev = null;
    for (let k = 1; k <= 12; k++) {
      const t = T(seed, [[site, all(k)]]), rs = roads(t), st = rs.find((r) => r.id === `street.${t.groups[0].dir}`);
      // the 16 px at its far end touch something it serves
      const served = rs.filter((r) => r.end?.kind === 'door' || r.end?.kind === 'gate' || r.id.startsWith('link'));
      const pens = layout(t).pens.map((p) => p.gate);
      const slab = { right: { ...st, x: st.x + st.w - 16, w: 16 }, left: { ...st, w: 16 }, top: { ...st, h: 16 }, bottom: { ...st, y: st.y + st.h - 16, h: 16 } }[st.far];
      assert.ok([...served.filter((r) => r !== st), ...pens].some((r) => touch(slab, r)), `${seed} site ${site} @${k}: dead end`);
      if (prev) assert.ok(reach(prev) <= reach(st), `${seed} site ${site} @${k}: did not shorten back`);
      prev = st;
    }
  }
});

test('a diagonal site alone draws its cross street and the stretch of east-west street up to it', () => {
  for (const seed of SEEDS) for (const s of sites(seed).filter((q) => q.cross && q.axis === 'v')) {
    const rs = byId(roads(T(seed, [[s.site, [0]]]))), ew = s.dir[1], other = ew === 'E' ? 'W' : 'E';
    const cross = rs[`street.${s.dir}`], street = rs[`street.${ew}`];
    assert.ok(cross && street, `${seed} ${s.dir}`);
    assert.equal(reach(street), s.cross + 16);
    assert.ok(touch(cross, street));
    assert.equal(rs[`street.${other}`], undefined);
    assert.equal(Object.keys(rs).filter((id) => id.startsWith('street.')).length, 2);
  }
});

test('adding a site or a plot never changes a road\'s start, only extends its end; stubs never change', () => {
  for (const seed of SEEDS) {
    const steps = [];
    for (let n = 1; n <= 8; n++) for (const k of [1, 3, 6, 12]) steps.push(T(seed, all(n).map((site) => [site, all(site < n - 1 ? 12 : k)])));
    for (let i = 1; i < steps.length; i++) {
      const a = byId(roads(steps[i - 1])), b = byId(roads(steps[i]));
      for (const [id, r] of Object.entries(a)) {
        if (id.startsWith('link.')) continue;   // a gate's link moves out with its pen (spec §2: the closing moves)
        const q = b[id];
        assert.ok(q, `${seed} ${id} disappeared`);
        if (id.startsWith('street.')) {
          assert.equal(start(q), start(r), `${seed} ${id} moved its start`);
          assert.ok(reach(q) >= reach(r), `${seed} ${id} shrank`);
        } else assert.deepEqual(q, r, `${seed} ${id}`);
      }
    }
  }
});

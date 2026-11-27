import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load, expand, validate, fallback } from '../../src/shared/village/stamps.js';
import { boxAt, hit, BODY, BUBBLE } from '../../src/shared/village/geom.js';
import { BUILDINGS, PALETTE } from '../../src/shared/palette.js';
import { measure } from './measure.js';

const catalog = load(JSON.parse(fs.readFileSync(new URL('../../assets/stamps.json', import.meta.url), 'utf8')));
const each = (f) => { for (const s of catalog) f(s); };
const hood = (f) => { for (const s of catalog) if (s.role !== 'neighbor') f(s); };   // neighbors have no type, no main building, no spots
const PROFILES = ['deep', 'shallow'];

test('the catalog has the four mockup neighborhoods, frozen', () => {
  for (const id of ['granja.casona', 'deposito.galpon-adelante', 'forja.taller-y-casita', 'correo.casita-y-huerta']) assert.ok(catalog.some((s) => s.id === id), id);
  assert.ok(Object.isFrozen(catalog) && Object.isFrozen(catalog[0]) && Object.isFrozen(catalog[0].buildings[0].door));
  assert.equal(new Set(catalog.map((s) => s.id)).size, catalog.length);
});

// spec §13: 3-4 per type, with variety; one of them compact (Task 41b: one small building, one yard piece, w <= 71);
// plus the 44 px one a compact lot always fits (8 groups in 360): one 32 px hut, two workspots, a sleeper
test('every type has 3-4 stamps, one of them compact, plus its 44 px hut; no two alike', () => {
  for (const type of BUILDINGS) {
    const S = catalog.filter((s) => s.type === type), tiny = S.filter((s) => s.w <= 44);
    assert.equal(tiny.length, 1, `${type}: one 44 px stamp`);
    const [t] = tiny;
    assert.ok(t.buildings.length === 1 && /^bld\.hut(-door)?\./.test(t.buildings[0].name) && t.spots.length >= 2 && t.sleep.length >= 1, t.id);
    assert.ok(S.length - 1 >= 3 && S.length - 1 <= 4, `${type}: ${S.length - 1} stamps`);
    assert.ok(S.some((s) => s.w > 44 && s.w <= 71 && s.buildings.length === 1), `${type}: no compact stamp`);
    const look = (s) => s.buildings.map((b) => `${b.name}@${b.y > 0 ? 'front' : 'back'}`).sort().join() + '|' + s.pens.length + '|' + s.crops.length + '|' + [...new Set(s.parts.map((q) => q.name))].sort().join();
    assert.equal(new Set(S.map(look)).size, S.length, `${type}: two stamps with the same buildings and yard`);
  }
});

test('every stamp validates with zero violations, in both profiles', () => {
  each((s) => assert.deepEqual(validate(s, measure), [], s.id));
});

test('every stamp: a type of BUILDINGS, one main building, every building with a front or back door and its path to the street', () => {
  each((s) => {
    if (s.role !== 'neighbor') assert.ok(BUILDINGS.includes(s.type), s.id);
    assert.equal(s.buildings.filter((b) => b.main).length, s.role === 'neighbor' ? 0 : 1, s.id);
    s.buildings.forEach((b, i) => {
      assert.ok(!b.name.includes('gable'), `${s.id}: no gable house`);
      assert.ok(['front', 'back'].includes(b.door?.side), `${s.id} building ${i}: door side`);
      assert.ok(s.paths.some((p) => p.end.kind === 'door' && p.end.ref === i), `${s.id} building ${i}: no path to its door`);
    });
    // the door paths reach the street (y = 0 .. 16), through 'path' links if they are an L
    const e = expand(s, measure, PALETTE[0], 'deep'), street = { x: 0, y: 0, w: s.w, h: 16 };
    for (const p of e.paths.filter((q) => q.end.kind === 'door')) {
      const seen = new Set([p]), todo = [p];
      while (todo.length) { const a = todo.pop(); for (const q of e.paths) if (!seen.has(q) && hit(grow1(a), q)) { seen.add(q); todo.push(q); } }
      assert.ok([...seen].some((q) => hit(grow1(q), street)), `${s.id}: ${p.id} does not reach the street`);
    }
  });
});
const grow1 = (r) => ({ x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 });

test('every neighborhood has 2+ workspots and a sleep spot (deep)', () => {
  hood((s) => {
    assert.ok(s.spots.filter((p) => p.only !== 'shallow').length >= 2, s.id);
    assert.ok(s.sleep.length >= 1, s.id);
  });
});

test('w, back and front contain all its parts (deep)', () => {
  each((s) => {
    const e = expand(s, measure, PALETTE[0], 'deep'), box = { x: 0, y: -s.back, w: s.w, h: s.back + 16 + s.front };
    const within = (r, what) => assert.ok(r.x >= box.x && r.y >= box.y && r.x + r.w <= box.x + box.w && r.y + r.h <= box.y + box.h, `${s.id}: ${what} ${JSON.stringify(r)} outside ${JSON.stringify(box)}`);
    for (const o of e.objects) {
      const z = measure.size(o.name);
      const r = { x: o.x - (z.w >> 1), y: o.y - z.foot - (o.lift ?? 0), w: z.w, h: z.h };
      within(o.kind === 'blades' ? { x: o.x - 48, y: r.y + (r.h >> 1) - 48, w: 96, h: 96 } : r, o.name);   // the blades' 96 px disc, not the 112 strip cell
      if (o.footprint) within(o.footprint, `footprint of ${o.name}`);
    }
    for (const p of e.paths) within(p, `path ${p.id}`);
    for (const p of e.pens) within(p.rect, `pen ${p.id}`);
    for (const d of e.decals) within({ x: d.x, y: d.y, w: 16, h: 12 }, d.name);
    for (const p of e.spots) { within(boxAt(BODY, p.x, p.y), 'spot'); within(boxAt(BUBBLE, p.x, p.y), 'bubble'); }
    for (const p of e.sleep) within(boxAt(BODY, p.x, p.y), 'sleeper');
  });
});

test('every name a stamp uses resolves in the manifest, for every group color and both profiles', () => {
  each((s) => {
    for (const color of PALETTE) for (const profile of PROFILES) {
      const e = expand(s, measure, color, profile);
      for (const o of e.objects) assert.ok(measure.size(o.name), `${s.id} ${profile} ${color}: ${o.name}`);
      for (const d of e.decals) assert.ok(measure.size(d.name), `${s.id}: ${d.name}`);
    }
  });
});

test('a door sits on its wall: the hut-door in its middle, a flat house on a d column', () => {
  each((s) => s.buildings.forEach((b, i) => {
    const m = /^bld\.flat-(\d)x\d\./.exec(b.name);
    if (!m) return assert.equal(b.door.x, b.x, `${s.id} building ${i}`);
    const left = b.x - (8 + 8 * +m[1]), col = (b.door.x - left - 16) / 16;
    assert.equal(b.wall.length, +m[1], `${s.id} building ${i}: wall`);
    assert.equal(b.wall[col], 'd', `${s.id} building ${i}: door at column ${col} of '${b.wall}'`);
  }));
});

test('spots and sleepers stand on free ground: not in a pen, not on a footprint', () => {
  each((s) => {
    for (const profile of PROFILES) {
      const e = expand(s, measure, PALETTE[0], profile), pt = (p) => ({ x: p.x, y: p.y, w: 1, h: 1 });
      for (const p of [...e.spots, ...e.sleep]) {
        assert.ok(!e.pens.some((q) => hit(pt(p), q.rect)), `${s.id} ${profile}: (${p.x},${p.y}) in a pen`);
        assert.ok(!e.objects.some((o) => o.footprint && hit(pt(p), o.footprint)), `${s.id} ${profile}: (${p.x},${p.y}) on a footprint`);
      }
    }
  });
});

test('shallow: the same neighborhood, every building in the back row at 14 (main) or 18', () => {
  each((s) => {
    const d = expand(s, measure, PALETTE[0], 'deep'), h = expand(s, measure, PALETTE[0], 'shallow');
    const B = (e) => e.objects.filter((o) => o.kind === 'building');
    assert.deepEqual(B(h).map((b) => b.id).sort(), B(d).map((b) => b.id).sort(), `${s.id}: same buildings`);
    if (s.role !== 'neighbor') assert.equal(B(h).find((b) => b.main).name, B(d).find((b) => b.main).name.replace(/x3\./, 'x2.'), `${s.id}: same main building (a roof row lower)`);
    for (const b of B(h)) {
      assert.equal(b.y, b.main ? -14 : -18, `${s.id} ${b.id}`);
      assert.equal(b.door.side, 'front', `${s.id} ${b.id}: a back-row house faces the street`);
    }
    assert.equal(h.pens.length, s.pens.length, `${s.id}: same pens`);
    for (const p of h.pens) assert.equal(p.rect.h, 32, `${s.id}: 2-row pens`);
    if (s.role !== 'neighbor') assert.ok(h.spots.length >= 1, `${s.id}: a workspot left in shallow`);
    assert.equal(h.back, 82); assert.equal(h.front, 46);
  });
});

test('expand: lot-local, the door color and the roof', () => {
  const s = catalog.find((x) => x.type === 'forja'), e = expand(s, measure, '#56B4E9', 'deep');
  const [main, hut] = e.objects.filter((o) => o.kind === 'building');
  assert.equal(main.name, 'bld.flat-2x2.blue');
  assert.equal(main.door.color, '#56B4E9');
  assert.deepEqual(main.door.apron, { x: main.door.x - 8, y: main.y, w: 16, h: 16 });
  assert.equal(hut.door.side, 'back');
  assert.deepEqual(hut.door.apron, { x: hut.x - 8, y: hut.y - 56 - 16, w: 16, h: 16 });
  const g = expand(catalog.find((x) => x.id === 'forja.taller-grande'), measure, '#56B4E9', 'deep'), chimney = g.objects.find((o) => o.name.startsWith('part.chimney'));
  assert.equal(chimney.grp, g.objects.find((o) => o.main).id); assert.ok(chimney.z > g.objects.find((o) => o.main).y);
  const kit = expand({ ...s, buildings: s.buildings.map((b) => ({ ...b, door: { ...b.door, color: 'kit' } })) }, measure, '#56B4E9', 'deep');
  assert.equal(kit.objects.find((o) => o.kind === 'building').door.color, 'kit');
});

test('validate names the profile and the rule of a broken stamp', () => {
  const s = catalog.find((x) => x.type === 'granja');
  const bad = { ...s, parts: [...s.parts, { name: 'prop.barrel', x: s.buildings[1].door.x, y: s.buildings[1].y + 8 }] };   // a barrel in an apron
  const v = validate(bad, measure);
  assert.ok(v.some((x) => x.profile === 'deep' && x.rule === 'doors'), JSON.stringify(v));
});

test("validate: a door apron that the stamp's own paths do not reach is a violation", () => {
  const s = catalog.find((x) => x.id === 'deposito.galpon-adelante');
  const cut = { ...s, paths: s.paths.filter((p) => !(p.end.kind === 'door')) };   // the L link to the front door
  const v = validate(cut, measure);
  assert.ok(v.some((x) => x.profile === 'deep' && x.rule === 'doors' && /not on the path network/.test(x.msg)), JSON.stringify(v));
});

test('validate: a sleeper lies beside its door, never on a path (it would read as a blocked road)', () => {
  const s = catalog.find((x) => x.id === 'forja.taller-y-casita'), p = s.paths[0];
  const bad = { ...s, sleep: [{ x: p.x + 8, y: p.y + 6, facing: 'right' }] };
  assert.ok(validate(bad, measure).some((x) => x.rule === 'spots' && /on a path/.test(x.msg)));
});

// Task 60: a chimney is "chimney": true on its building (or a part.chimneyN name), never a hand-placed part
test('chimney: true puts the part over chimneyCol on the roof row above the wall; a hand-written part.chimney is rejected', () => {
  const s = catalog.find((x) => x.id === 'granja.casona'), i = s.buildings.findIndex((b) => b.main), b = s.buildings[i];
  assert.equal(b.wall, 'dwp'); assert.ok(b.chimney);
  for (const profile of PROFILES) {
    const e = expand(s, measure, PALETTE[0], profile), o = e.objects.find((q) => q.id === `b${i}`), c = e.objects.find((q) => q.name.startsWith('part.chimney'));
    assert.equal(c.x, o.x + 16, profile);                 // the third column of a 64 px house: x - 32 + 8 + 32 + 8
    assert.deepEqual([c.y, c.lift, c.grp, c.smoke], [o.y, 14, o.id, true], profile);
  }
  assert.equal(expand({ ...s, buildings: s.buildings.map((q, k) => (k === i ? { ...q, chimney: 'part.chimney3' } : q)) }, measure, PALETTE[0]).objects.find((q) => q.kind === 'part').name, 'part.chimney3');
  const hand = { ...s, parts: [...s.parts, { name: 'part.chimney2', x: 116, y: -12, lift: 14, on: i }] };
  assert.ok(validate(hand, measure).some((v) => v.rule === 'chimneys' && /hand-written/.test(v.msg)));
  const none = { ...s, buildings: s.buildings.map((q, k) => (k === i ? { ...q, wall: 'dww' } : q)) };   // no plain column: no chimney to put
  assert.ok(validate(none, measure).some((v) => v.rule === 'chimneys' && /no plain/.test(v.msg)));
});

test('molino: a mill declares needs.clear 96 and carries its blades; fallback() is the same stamp with a hut-door and no blades', () => {
  const mills = catalog.filter((s) => s.buildings.some((b) => b.name.startsWith('bld.mill.')));
  assert.ok(mills.filter((s) => s.type === 'molino').length >= 2, 'two molino stamps with a mill');
  for (const s of mills) {
    assert.equal(s.needs?.clear, 96, s.id);
    const i = s.buildings.findIndex((b) => b.name.startsWith('bld.mill.'));
    assert.ok(s.parts.some((q) => q.name === 'mill.blades' && q.on === i), `${s.id}: blades on the mill`);
    const f = fallback(s);
    assert.equal(f.needs, undefined, s.id);
    assert.equal(f.buildings[i].name, 'bld.hut-door.{roof}', s.id);
    assert.ok(!f.parts.some((q) => q.name === 'mill.blades'), s.id);
    assert.deepEqual(validate(f, measure), [], `${s.id} fallback`);
    // the shallow profile has no room for blades: it is the fallback
    assert.ok(!expand(s, measure, PALETTE[0], 'shallow').objects.some((o) => o.kind === 'blades'), `${s.id} shallow`);
  }
  const plain = catalog.find((s) => !s.needs);
  assert.equal(fallback(plain), plain);
});

test('shallow: a 3-row flat house loses a roof row in the back row; deep keeps it', () => {
  const s = catalog.find((x) => x.buildings.some((b) => /x3\./.test(b.name)));
  assert.ok(s, 'a stamp with a 3-row house');
  const i = s.buildings.findIndex((b) => /x3\./.test(b.name));
  const at = (p) => expand(s, measure, PALETTE[0], p).objects.find((o) => o.id === `b${i}`);
  assert.match(at('deep').name, /^bld\.flat-\dx3\./);
  assert.match(at('shallow').name, /^bld\.flat-\dx2\./);
});

test('neighbors (spec §4): one-building stamps hut, hut-door, flat-1x2, flat-2x2, flat-1x3, each with its door path', () => {
  const N = catalog.filter((s) => s.role === 'neighbor');
  assert.deepEqual(N.map((s) => s.buildings[0].name.split('.')[1]).sort(), ['flat-1x2', 'flat-1x3', 'flat-2x2', 'hut', 'hut-door']);
  for (const s of N) {
    assert.equal(s.buildings.length, 1, s.id);
    assert.equal(s.type, undefined, `${s.id}: a neighbor is no neighborhood`);
    assert.deepEqual([s.pens.length, s.spots.length, s.sleep.length], [0, 0, 0], s.id);
    const [b] = s.buildings, hut = b.name.startsWith('bld.hut.');
    assert.equal(b.door.side, hut ? 'back' : 'front', s.id);
    assert.ok(hut ? b.y > 16 : b.y < 0, `${s.id}: ${hut ? 'the hut shows its back from the front row' : 'a back-row house'}`);
  }
});

test('an expanded sleep spot with `on` keeps its building id in `of` (deep and shallow): a dropped hut takes its sleepers', () => {
  let seen = 0;
  for (const s of catalog) for (const profile of ['deep', 'shallow']) {
    const e = expand(s, measure, '#E69F00', profile), ids = new Set(e.objects.filter((o) => o.kind === 'building').map((o) => o.id));
    for (const z of e.sleep) if (z.of !== undefined) { seen++; assert.ok(ids.has(z.of), `${s.id} ${profile}: ${z.of}`); }
  }
  assert.ok(seen > 10, `${seen} sleep spots with an owner`);
});

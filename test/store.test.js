import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load, save, newId, setPlace, townFull, freeSite, freePlot } from '../src/main/store.js';
import { keyOf } from '../src/shared/projects.js';
import { reconcile, islandBox } from '../src/main/placement.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-')), 'aldea.json');

test('load on missing file returns defaults with no group (groups design 1.B: nothing imposed)', () => {
  const d = load(tmp());
  assert.deepEqual(d.groups, []);
  assert.deepEqual(d.terminals, []);
  assert.deepEqual(d.ui.projects, {});
  assert.equal(d.ui.hotkeyNew, 'Super+Shift+N');
  assert.equal('recentCwds' in d.ui, false);
});
test('save then load round-trips', () => {
  const f = tmp(); const d = load(f);
  d.groups.push({ id: 'g1', name: 'P', color: '#E69F00', building: 'granja', order: 0, site: 0 });
  d.terminals.push({ id: 'a1', group: 'g1', order: 0, plot: 0, kind: 'claude', cwd: 'D:\\x', label: null, sessionId: null });
  save(f, d);
  assert.deepEqual(load(f), d);
  assert.equal(fs.existsSync(f + '.tmp'), false);
});
test('corrupted file -> defaults and a .bad- file', () => {
  const f = tmp(); fs.writeFileSync(f, '{nope');
  assert.deepEqual(load(f).groups, []);
  assert.ok(fs.readdirSync(path.dirname(f)).some((n) => n.startsWith('aldea.json.bad-')));
});
test('recentCwds migrates to ui.projects: one use each, newest first, no group; existing groups stay', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({ groups: [{ id: 'g1', name: 'Personal', color: '#E69F00', building: 'granja', order: 0, site: 0 }], ui: { recentCwds: ['D:\b', 'C:\a'] } }));
  const d = load(f);
  assert.equal(d.groups[0].name, 'Personal'); // an existing user keeps their group: it's their data
  assert.equal('recentCwds' in d.ui, false);
  const b = d.ui.projects[keyOf('D:\b')], a = d.ui.projects[keyOf('C:\a')];
  assert.deepEqual([b.cwd, b.n, b.group, a.cwd], ['D:\b', 1, null, 'C:\a']);
  assert.ok(b.at > a.at);
  save(f, d); assert.deepEqual(load(f), d); // idempotent
});
test('a terminal whose group is gone is loose ("sin grupo"), with its own plot among the loose ones', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({ groups: [], terminals: [{ id: 'a', group: 'g1', order: 0, kind: 'shell', cwd: 'D:/x' }, { id: 'b', group: null, order: 1, plot: 0, kind: 'shell', cwd: 'D:/x' }] }));
  const d = load(f);
  assert.deepEqual(d.terminals.map((t) => [t.id, t.group, t.plot]), [['a', null, 1], ['b', null, 0]]);
  assert.equal(freePlot(d.terminals, null), 2);
});
test('townFull: 8 sites taken, no ninth group', () => {
  const gs = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, site: i }));
  assert.equal(townFull(gs.slice(0, 7)), false);
  assert.equal(freeSite(gs.slice(0, 7)), 7);
  assert.equal(townFull(gs), true);
});
test('missing keys are filled from defaults', () => {
  const f = tmp(); fs.writeFileSync(f, JSON.stringify({ groups: [{ id: 'z', name: 'Z', color: '#fff', building: 'forja', order: 0 }] }));
  const d = load(f);
  assert.equal(d.groups[0].id, 'z'); assert.equal(d.groups[0].site, 0); assert.equal(d.version, 2); assert.equal(d.ui.fontSize, 14);
});
test('newId is [a-z0-9] with prefix', () => {
  assert.match(newId('t'), /^t[a-z0-9]+$/);
  assert.notEqual(newId('t'), newId('t'));
});
test('load on a directory path throws (only ENOENT means first run)', () => {
  assert.throws(() => load(path.dirname(tmp())), /EISDIR|EPERM|EACCES/);
});

test('overlay defaults: layout places per display, the new ui keys', () => {
  const d = load(tmp());
  assert.deepEqual(d.layout, { display: null, places: {} });
  const { volume, hotkey, hideFullscreen, villagerSize, updates, closeOnBlur, notify, muteFullscreen, tipsSeen, language, windowMode, pasteWarn } = d.ui;
  assert.deepEqual({ volume, hotkey, hideFullscreen, villagerSize, updates, closeOnBlur, notify, muteFullscreen, tipsSeen, language, windowMode, pasteWarn }, {
    volume: 100, hotkey: 'Ctrl+Shift+Space', hideFullscreen: true, villagerSize: 'normal', updates: true,
    closeOnBlur: 'never', notify: true, muteFullscreen: false, tipsSeen: [], language: 'auto', windowMode: false, pasteWarn: true,
  });
});

test('the old closeOnBlur toggle loads as the choice (on = always, off = never)', () => {
  for (const [was, now] of [[true, 'always'], [false, 'never'], ['never', 'never'], ['always', 'always']]) {
    const f = tmp(); fs.writeFileSync(f, JSON.stringify({ version: 1, groups: [], terminals: [], ui: { closeOnBlur: was } }));
    assert.equal(load(f).ui.closeOnBlur, now);
  }
});

test('migration v2: a version 1 file with closeOnBlur "auto" becomes "never"; a version 2 file keeps "auto"', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({ version: 1, groups: [], terminals: [], ui: { closeOnBlur: 'auto' } }));
  assert.equal(load(f).ui.closeOnBlur, 'never');
  fs.writeFileSync(f, JSON.stringify({ groups: [], terminals: [], ui: { closeOnBlur: 'auto' } })); // no version = 1
  assert.equal(load(f).ui.closeOnBlur, 'never');
  fs.writeFileSync(f, JSON.stringify({ version: 2, groups: [], terminals: [], ui: { closeOnBlur: 'auto' } }));
  assert.equal(load(f).ui.closeOnBlur, 'auto');
  fs.writeFileSync(f, JSON.stringify({ version: 1, groups: [], terminals: [], ui: { closeOnBlur: 'always' } }));
  assert.equal(load(f).ui.closeOnBlur, 'always');
  assert.equal(load(f).version, 2);
});

test('migration v2: the isla mini keys (layout.collapsed, autoCollapsed) are dropped on load', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({ version: 1, layout: { collapsed: true, autoCollapsed: true, display: '2', places: {} } }));
  assert.deepEqual(load(f).layout, { display: null, places: {} });
});

test('stream x: the town starts in the classic theme', () => {
  assert.equal(load(tmp()).ui.theme, 'classic');
});

test('Task 52: time of day and seasons on by default, the hemisphere from the system', () => {
  const d = load(tmp());
  assert.deepEqual([d.ui.ambience, d.ui.hemisphere], [true, 'auto']);
});

test('a v1 file loads without village, villageHeight and window, and keeps the rest', () => {
  const f = tmp();
  const v1 = {
    version: 1, groups: [{ id: 'z', name: 'Z', color: '#fff', building: 'forja', order: 0 }],
    terminals: [{ id: 'a1', group: 'z', order: 0, kind: 'shell', cwd: 'D:/x', label: 'x', sessionId: null }],
    layout: { village: 'top', villageHeight: 0.4, collapsed: true, window: { x: 0, y: 0, w: 900, h: 1600 } },
    ui: { active: 'a1', muted: true, fontSize: 16, recentCwds: ['D:/x'] },
  };
  fs.writeFileSync(f, JSON.stringify(v1));
  const d = load(f);
  assert.deepEqual(d.layout, { display: null, places: {} });
  assert.deepEqual(d.groups, [{ ...v1.groups[0], site: 0 }]); assert.deepEqual(d.terminals, [{ ...v1.terminals[0], plot: 0 }]);
  assert.deepEqual([d.ui.active, d.ui.muted, d.ui.fontSize, d.ui.projects[keyOf('D:/x')].cwd, d.ui.volume], ['a1', true, 16, 'D:/x', 100]);
});

test('setPlace merges a valid place into layout.places[key] and makes that display current', () => {
  const d = load(tmp());
  const bounds = { x: -1920, y: 0, width: 1920, height: 1080 };
  assert.deepEqual(setPlace(d, '7', { docked: false, x: 10.5, y: 20, preset: 'grande', bounds }), { docked: false, x: 10.5, y: 20, preset: 'grande', bounds });
  assert.equal(d.layout.display, '7');
  // a partial place merges; null = centered / back to the preset
  const p = setPlace(d, '7', { x: null, preset: null, w: 0.6, h: 0.3 });
  assert.deepEqual(p, { docked: false, x: null, y: 20, preset: null, w: 0.6, h: 0.3, bounds });
  assert.equal(d.layout.places['7'], p);
  setPlace(d, '2', { preset: 'full' });
  assert.equal(d.layout.display, '2'); assert.equal(d.layout.places['7'], p);
  // the panel slots are gone: the terminal has its own window
  assert.equal('panel' in setPlace(d, '7', { panel: { w: 0.5 }, panelFull: { h: 0.4 } }), false);
  assert.equal('panelFull' in d.layout.places['7'], false);
});

test('setPlace drops every invalid field, never stores it', () => {
  const d = load(tmp());
  setPlace(d, '1', { docked: true, x: 5, y: 6, preset: 'normal', w: 0.5, h: 0.5, bounds: { x: 0, y: 0, width: 10, height: 10 } });
  const before = JSON.stringify(d.layout.places['1']);
  const back = setPlace(d, '1', JSON.parse(`{
    "docked": "yes", "x": "5", "y": null, "preset": "huge", "w": 1.5, "h": 0,
    "bounds": { "x": 0, "y": 0, "width": -5, "height": 10 },
    "extra": 1, "__proto__": { "polluted": 1 }
  }`));
  assert.deepEqual(back, { ...JSON.parse(before), y: null }); // only y (null is valid) changed
  setPlace(d, '1', { x: Infinity, bounds: null });
  assert.equal(JSON.stringify(d.layout.places['1']), JSON.stringify(back));
  assert.equal({}.polluted, undefined);
  // a bad key or a non-object place stores nothing
  for (const [k, pl] of [['__proto__', { x: 1 }], ['', { x: 1 }], ['3', null], ['3', 'x']]) setPlace(d, k, pl);
  assert.deepEqual(Object.keys(d.layout.places), ['1']); assert.equal(d.layout.display, '1');
});

test('places are validated on load: a bad file never gives a NaN rect', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({
    layout: {
      display: '2',
      places: {
        2: { docked: 'yes', x: 'left', y: null, preset: 'huge', w: 7, h: -1, panel: { w: 0.5 }, bounds: { x: 0 }, extra: 1 },
        3: { preset: null, w: 0.5, h: 0.4, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
        'bad key!': { x: 1 }, 4: 'nope',
      },
    },
  }).replace('"bad key!"', '"__proto__":{"x":1},"bad key!"')); // a real own __proto__ key, as JSON.parse makes it
  const d = load(f);
  assert.deepEqual(d.layout.places, { 2: { y: null }, 3: { preset: null, w: 0.5, h: 0.4, bounds: { x: 0, y: 0, width: 1920, height: 1080 } } });
  assert.equal(d.layout.display, '2');
  const disp = { id: 2, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } };
  const r = reconcile(d.layout, [disp], 2);
  const island = islandBox(r.display, r.place, { minW: 360, minH: 176 }, { figureH: 18, size: 'normal' });
  assert.ok(Object.values(island).filter((v) => typeof v === 'number').every(Number.isFinite), JSON.stringify(island));
  // places that aren't an object, and a display with no place, load as empty
  for (const layout of [{ places: [1, 2], display: '0' }, { places: 'x', display: 5 }, { places: {}, display: '9' }]) {
    fs.writeFileSync(f, JSON.stringify({ layout }));
    assert.deepEqual(load(f).layout, { display: null, places: {} });
  }
});

test('a new group gets the lowest free site (0-7), null when all 8 are taken', async () => {
  const { freeSite } = await import('../src/main/store.js');
  assert.equal(freeSite([]), 0);
  assert.equal(freeSite([{ site: 0 }, { site: 2 }]), 1);
  assert.equal(freeSite([{ site: 1 }, { site: 0 }, { site: 2 }]), 3);
  assert.equal(freeSite([0, 1, 2, 3, 4, 5, 6, 7].map((site) => ({ site }))), null);
  assert.deepEqual(load(tmp()).groups, []);   // a new file has none: the first one created takes site 0
});

test('a new terminal gets the lowest free plot of its own group', async () => {
  const { freePlot } = await import('../src/main/store.js');
  const ts = [{ group: 'a', plot: 0 }, { group: 'a', plot: 2 }, { group: 'b', plot: 1 }];
  assert.equal(freePlot(ts, 'a'), 1);
  assert.equal(freePlot(ts, 'b'), 0);
  assert.equal(freePlot(ts, 'c'), 0);
});

test('closing a terminal or deleting a group frees its number and changes nobody else', async () => {
  const { freeSite, freePlot } = await import('../src/main/store.js');
  const groups = [{ id: 'a', site: 0 }, { id: 'b', site: 1 }, { id: 'c', site: 2 }];
  const left = groups.filter((g) => g.id !== 'b');
  assert.deepEqual(left.map((g) => g.site), [0, 2]);
  assert.equal(freeSite(left), 1);
  const ts = [{ id: 't1', group: 'a', plot: 0 }, { id: 't2', group: 'a', plot: 1 }, { id: 't3', group: 'a', plot: 2 }];
  const rest = ts.filter((t) => t.id !== 't2');
  assert.deepEqual(rest.map((t) => t.plot), [0, 2]);
  assert.equal(freePlot(rest, 'a'), 1);
});

test('a file without sites and plots gets them by order on load (idempotent), valid ones are kept', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({
    groups: [{ id: 'b', name: 'B', order: 1 }, { id: 'a', name: 'A', order: 0 }, { id: 'c', name: 'C', order: 2 }],
    terminals: [
      { id: 't2', group: 'a', order: 1 }, { id: 't1', group: 'a', order: 0 }, { id: 't3', group: 'b', order: 0 },
      { id: 't4', group: 'c', order: 0, plot: 3 }, { id: 't5', group: 'c', order: 1 },
    ],
  }));
  const d = load(f);
  assert.deepEqual(d.groups.map((g) => [g.id, g.site]), [['b', 1], ['a', 0], ['c', 2]]);
  assert.deepEqual(d.terminals.map((t) => [t.id, t.plot]), [['t2', 1], ['t1', 0], ['t3', 0], ['t4', 3], ['t5', 0]]);
  save(f, d);
  assert.deepEqual(load(f), d);
});

test('bad or duplicate sites and plots in a file are reassigned, the first valid one stays', () => {
  const f = tmp();
  fs.writeFileSync(f, JSON.stringify({
    groups: [{ id: 'a', order: 0, site: 5 }, { id: 'b', order: 1, site: 5 }, { id: 'c', order: 2, site: 9 }, { id: 'd', order: 3, site: '1' }],
    terminals: [{ id: 't1', group: 'a', order: 0, plot: 1 }, { id: 't2', group: 'a', order: 1, plot: 1 }, { id: 't3', group: 'a', order: 2, plot: -1 }],
  }));
  const d = load(f);
  assert.deepEqual(d.groups.map((g) => g.site), [5, 0, 1, 2]);
  assert.deepEqual(d.terminals.map((t) => t.plot), [1, 0, 2]);
});

test('stream l: a corrupt file is announced through info.bad (the copy\'s path); a good or missing one leaves it unset', () => {
  const f = tmp(); fs.writeFileSync(f, '{nope');
  const info = {};
  load(f, info);
  assert.ok(info.bad && path.basename(info.bad).startsWith('aldea.json.bad-') && fs.existsSync(info.bad), info.bad);
  const ok = {}; load(tmp(), ok); assert.equal(ok.bad, undefined);
  save(f, load(f)); const ok2 = {}; load(f, ok2); assert.equal(ok2.bad, undefined);
});
test('stream l: the closed list and the auto-sleep setting have defaults (nothing closed, nunca)', () => {
  const d = load(tmp());
  assert.deepEqual(d.closed, []);
  assert.equal(d.ui.autoSleep, 0);
});
test('the aging feature: a terminal keeps its compaction count across a save and a load (a restart)', () => {
  const f = tmp(); const d = load(f);
  d.groups.push({ id: 'g1', name: 'P', color: '#E69F00', building: 'granja', order: 0, site: 0 });
  d.terminals.push({ id: 'a1', group: 'g1', order: 0, plot: 0, kind: 'claude', cwd: 'D:/x', label: null, sessionId: 's1', compactions: 3 });
  save(f, d);
  assert.equal(load(f).terminals[0].compactions, 3);
});
test('the aging feature: a saved compaction count that is not a positive integer is dropped on load', () => {
  const f = tmp(); const d = load(f);
  d.groups.push({ id: 'g1', name: 'P', color: '#E69F00', building: 'granja', order: 0, site: 0 });
  for (const [i, v] of [[1, 2], [2, -1], [3, 1.5], [4, '3'], [5, 0]].entries()) d.terminals.push({ id: `a${i}`, group: 'g1', order: i, plot: i, kind: 'claude', cwd: 'D:/x', label: null, sessionId: null, compactions: v[1] });
  save(f, d);
  assert.deepEqual(load(f).terminals.map((t) => t.compactions), [2, undefined, undefined, undefined, undefined]);
});

test('ui.islandZ (2026-12-18): the old islandOnTop off becomes the widget, on or missing becomes a window among the others', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-z-'));
  const at = (ui) => { const f = path.join(dir, `${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify({ version: 2, ui })); return load(f).ui; };
  assert.equal(at({ islandOnTop: false }).islandZ, 'bottom');
  assert.equal(at({ islandOnTop: true }).islandZ, 'normal');
  assert.equal(at({}).islandZ, 'normal');
  assert.equal(at({ islandZ: 'top' }).islandZ, 'top');
  assert.equal('islandOnTop' in at({ islandOnTop: false }), false);
});

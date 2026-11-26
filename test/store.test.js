import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load, save, pushRecent, newId, setPlace } from '../src/main/store.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-')), 'aldea.json');

test('load on missing file returns defaults with one group Personal', () => {
  const d = load(tmp());
  assert.equal(d.groups.length, 1); assert.equal(d.groups[0].name, 'Personal');
  assert.deepEqual(d.terminals, []);
});
test('save then load round-trips', () => {
  const f = tmp(); const d = load(f);
  d.terminals.push({ id: 'a1', group: 'g1', order: 0, kind: 'claude', cwd: 'D:\\x', label: null, sessionId: null });
  save(f, d);
  assert.deepEqual(load(f), d);
  assert.equal(fs.existsSync(f + '.tmp'), false);
});
test('corrupted file -> defaults and a .bad- file', () => {
  const f = tmp(); fs.writeFileSync(f, '{nope');
  assert.equal(load(f).groups[0].name, 'Personal');
  assert.ok(fs.readdirSync(path.dirname(f)).some((n) => n.startsWith('aldea.json.bad-')));
});
test('pushRecent dedupes case-insensitively, max 8, newest first', () => {
  let d = load(tmp());
  d = pushRecent(d, 'D:\\code\\x'); d = pushRecent(d, 'd:\\CODE\\x');
  assert.deepEqual(d.ui.recentCwds, ['d:\\CODE\\x']);
  for (let i = 0; i < 10; i++) d = pushRecent(d, 'D:\\p' + i);
  assert.equal(d.ui.recentCwds.length, 8); assert.equal(d.ui.recentCwds[0], 'D:\\p9');
});
test('missing keys are filled from defaults', () => {
  const f = tmp(); fs.writeFileSync(f, JSON.stringify({ groups: [{ id: 'z', name: 'Z', color: '#fff', building: 'forja', order: 0 }] }));
  const d = load(f);
  assert.equal(d.groups[0].id, 'z'); assert.equal(d.layout.collapsed, false); assert.equal(d.ui.fontSize, 14);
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
  assert.deepEqual(d.layout, { collapsed: false, display: null, places: {} });
  const { volume, hotkey, hideFullscreen, villagerSize, updates, closeOnBlur, notify, muteFullscreen, tipsSeen, language } = d.ui;
  assert.deepEqual({ volume, hotkey, hideFullscreen, villagerSize, updates, closeOnBlur, notify, muteFullscreen, tipsSeen, language }, {
    volume: 100, hotkey: 'Ctrl+Shift+Space', hideFullscreen: true, villagerSize: 'normal', updates: true,
    closeOnBlur: false, notify: true, muteFullscreen: false, tipsSeen: [], language: 'auto',
  });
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
  assert.deepEqual(d.layout, { collapsed: true, display: null, places: {} });
  assert.deepEqual(d.groups, v1.groups); assert.deepEqual(d.terminals, v1.terminals);
  assert.deepEqual([d.ui.active, d.ui.muted, d.ui.fontSize, d.ui.recentCwds, d.ui.volume], ['a1', true, 16, ['D:/x'], 100]);
});

test('setPlace merges a valid place into layout.places[key] and makes that display current', () => {
  const d = load(tmp());
  const bounds = { x: -1920, y: 0, width: 1920, height: 1080 };
  assert.deepEqual(setPlace(d, '7', { docked: false, x: 10.5, y: 20, preset: 'grande', panel: { w: 0.5 }, bounds }),
    { docked: false, x: 10.5, y: 20, preset: 'grande', panel: { w: 0.5 }, bounds });
  assert.equal(d.layout.display, '7');
  // a partial place merges (panel too); null = centered / back to the preset
  const p = setPlace(d, '7', { x: null, preset: null, w: 0.6, h: 0.3, panel: { h: 1 } });
  assert.deepEqual(p, { docked: false, x: null, y: 20, preset: null, w: 0.6, h: 0.3, panel: { w: 0.5, h: 1 }, bounds });
  assert.equal(d.layout.places['7'], p);
  setPlace(d, '2', { preset: 'full' });
  assert.equal(d.layout.display, '2'); assert.equal(d.layout.places['7'], p);
});

test('setPlace drops every invalid field, never stores it', () => {
  const d = load(tmp());
  setPlace(d, '1', { docked: true, x: 5, y: 6, preset: 'normal', w: 0.5, h: 0.5, panel: { w: 1, h: 1 }, bounds: { x: 0, y: 0, width: 10, height: 10 } });
  const before = JSON.stringify(d.layout.places['1']);
  const back = setPlace(d, '1', JSON.parse(`{
    "docked": "yes", "x": "5", "y": null, "preset": "huge", "w": 1.5, "h": 0,
    "panel": { "w": -0.1, "h": "1", "z": 1 }, "bounds": { "x": 0, "y": 0, "width": -5, "height": 10 },
    "extra": 1, "__proto__": { "polluted": 1 }
  }`));
  assert.deepEqual(back, { ...JSON.parse(before), y: null }); // only y (null is valid) changed
  setPlace(d, '1', { x: Infinity, panel: 'big', bounds: null });
  assert.equal(JSON.stringify(d.layout.places['1']), JSON.stringify(back));
  assert.equal({}.polluted, undefined);
  // a bad key or a non-object place stores nothing
  for (const [k, pl] of [['__proto__', { x: 1 }], ['', { x: 1 }], ['3', null], ['3', 'x']]) setPlace(d, k, pl);
  assert.deepEqual(Object.keys(d.layout.places), ['1']); assert.equal(d.layout.display, '1');
});

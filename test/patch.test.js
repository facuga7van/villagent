import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch } from '../src/main/patch.js';
import { PALETTE } from '../src/shared/palette.js';

const D = () => ({
  groups: [{ id: 'g1', name: 'Personal', color: PALETTE[0], order: 0 }, { id: 'g2', name: 'W', color: PALETTE[1], order: 1 }],
  terminals: [{ id: 't1', group: 'g1', order: 0, label: null }],
  layout: { collapsed: false, display: null, places: {} },
  ui: { active: null, muted: false, motion: true, fontSize: 14, recentCwds: [] },
});

test('valid keys are applied', () => {
  const d = D();
  applyPatch(d, {
    layout: { collapsed: true },
    ui: { muted: true, motion: false, fontSize: 16, active: 't1', pasteWarn: false },
    groups: [{ id: 'g2', name: 'Colmena', color: PALETTE[2], order: 5 }],
    terminals: [{ id: 't1', label: 'api', group: 'g2', order: 3 }],
  });
  assert.deepEqual(d.layout, { collapsed: true, display: null, places: {} });
  assert.deepEqual([d.ui.muted, d.ui.motion, d.ui.fontSize, d.ui.active, d.ui.pasteWarn], [true, false, 16, 't1', false]);
  assert.deepEqual(d.groups[1], { id: 'g2', name: 'Colmena', color: PALETTE[2], order: 5 });
  assert.deepEqual(d.terminals[0], { id: 't1', group: 'g2', order: 3, label: 'api', plot: 0 });   // a move takes a plot there
  applyPatch(d, { ui: { active: null }, terminals: [{ id: 't1', label: null }] });
  assert.equal(d.ui.active, null); assert.equal(d.terminals[0].label, null);
});

test('invalid, unknown and inherited keys are dropped silently', () => {
  const d = D(), before = JSON.stringify(D());
  applyPatch(d, JSON.parse(`{
    "layout": { "village": "top", "villageHeight": 0.5, "collapsed": 1, "autoCollapsed": true, "window": {"x":0}, "display": "2", "places": {"2": {"x": 1}}, "__proto__": {"x":1}, "constructor": 1 },
    "ui": { "muted": "yes", "motion": null, "fontSize": 33, "active": "t9", "recentCwds": ["C:\\\\"], "toString": 1 },
    "groups": [{ "id": "g1", "name": "", "color": "#000000", "order": null, "building": "torre" }, { "id": "zz", "name": "x" }],
    "terminals": [{ "id": "t1", "label": "${'x'.repeat(61)}", "group": "g9", "order": "1", "kind": "shell", "cwd": "C:\\\\" }]
  }`));
  applyPatch(d, { ui: { fontSize: 7.5 } }); applyPatch(d, { ui: { fontSize: 14.5 } }); applyPatch(d, { layout: { places: { 1: {} } } }); applyPatch(d, { layout: { display: null } });
  applyPatch(d, null); applyPatch(d, { groups: 'x', terminals: [null] });
  assert.equal(JSON.stringify(d), before);
  assert.equal({}.x, undefined);
});

test('order is a whole number >= 0; a move to a missing group drops the whole entry', () => {
  const d = D(), before = JSON.stringify(D());
  for (const order of [1.5, -1, Infinity]) applyPatch(d, { groups: [{ id: 'g1', order }], terminals: [{ id: 't1', order }] });
  applyPatch(d, { terminals: [{ id: 't1', group: 'g9', order: 4, label: 'x' }] });
  assert.equal(JSON.stringify(d), before);
  applyPatch(d, { terminals: [{ id: 't1', group: 'g2', order: 0 }] });
  assert.deepEqual([d.terminals[0].group, d.terminals[0].order], ['g2', 0]);
  // null is "sin grupo" (groups design 1.A): a move there takes a plot among the loose ones
  d.terminals.push({ id: 't2', group: null, order: 0, plot: 0, label: null });
  applyPatch(d, { terminals: [{ id: 't1', group: null, order: 1 }] });
  assert.deepEqual([d.terminals[0].group, d.terminals[0].order, d.terminals[0].plot], [null, 1, 1]);
  applyPatch(d, { terminals: [{ id: 't1', group: undefined }] });
  assert.equal(d.terminals[0].group, null);
});

test('site and plot are main\'s: the renderer can never patch them', () => {
  const d = D();
  d.groups[0].site = 0; d.groups[1].site = 1; d.terminals[0].plot = 0;
  const before = JSON.stringify(d);
  applyPatch(d, { groups: [{ id: 'g1', site: 4 }, { id: 'g2', site: 0 }], terminals: [{ id: 't1', plot: 7 }] });
  assert.equal(JSON.stringify(d), before);
});

test('a terminal moved to another group gets the lowest free plot there', () => {
  const d = D();
  d.terminals = [{ id: 't1', group: 'g1', order: 0, plot: 0 }, { id: 't2', group: 'g2', order: 0, plot: 0 }, { id: 't3', group: 'g2', order: 1, plot: 2 }];
  applyPatch(d, { terminals: [{ id: 't1', group: 'g2', order: 2 }] });
  assert.deepEqual(d.terminals.map((t) => [t.group, t.plot]), [['g2', 1], ['g2', 0], ['g2', 2]]);
  applyPatch(d, { terminals: [{ id: 't1', group: 'g2', order: 2, label: 'x' }] });   // same group: keeps its plot
  assert.equal(d.terminals[0].plot, 1);
});

test('stream x: ui.theme is an implemented world theme; anything else is dropped', () => {
  const d = D();
  applyPatch(d, { ui: { theme: 'dark-fantasy' } });
  assert.equal(d.ui.theme, 'dark-fantasy');
  applyPatch(d, { ui: { theme: 'cyberpunk' } });
  assert.equal(d.ui.theme, 'dark-fantasy');
  applyPatch(d, { ui: { theme: 'classic' } });
  assert.equal(d.ui.theme, 'classic');
});

test('Task 52: ui.ambience is a boolean, ui.hemisphere auto, south or north; anything else is dropped', () => {
  const d = D();
  applyPatch(d, { ui: { ambience: false, hemisphere: 'north' } });
  assert.deepEqual([d.ui.ambience, d.ui.hemisphere], [false, 'north']);
  applyPatch(d, { ui: { ambience: 'no', hemisphere: 'east' } });
  assert.deepEqual([d.ui.ambience, d.ui.hemisphere], [false, 'north']);
});

// Task 33a: the Opciones rows. Main is the only writer of ui.hotkey (its capture IPC registers it first, Task 33b)
test('the settings keys: valid values apply, anything else is dropped', () => {
  const d = D();
  Object.assign(d.ui, { language: 'auto', volume: 100, hotkey: 'Ctrl+Shift+Space', hideFullscreen: true, villagerSize: 'normal', updates: true,
    closeOnBlur: 'auto', notify: true, muteFullscreen: false, tipsSeen: [], windowMode: false });
  applyPatch(d, { ui: { language: 'en', volume: 0, hideFullscreen: false, villagerSize: 'grande', updates: false, closeOnBlur: 'always', notify: false,
    muteFullscreen: true, tipsSeen: ['first-attn', 'first-terminal'], windowMode: true } });
  assert.deepEqual({ ...d.ui, recentCwds: undefined, active: undefined, muted: undefined, motion: undefined, fontSize: undefined }, {
    language: 'en', volume: 0, hotkey: 'Ctrl+Shift+Space', hideFullscreen: false, villagerSize: 'grande', updates: false, closeOnBlur: 'always',
    notify: false, muteFullscreen: true, tipsSeen: ['first-attn', 'first-terminal'], windowMode: true,
    recentCwds: undefined, active: undefined, muted: undefined, motion: undefined, fontSize: undefined,
  });
  applyPatch(d, { ui: { volume: 100, tipsSeen: [] } });
  assert.deepEqual([d.ui.volume, d.ui.tipsSeen], [100, []]);
  const before = JSON.stringify(d);
  for (const ui of [
    { language: 'de' }, { language: null }, { volume: 101 }, { volume: -1 }, { volume: 50.5 }, { volume: '50' },
    { hotkey: 'Ctrl+K' }, { hideFullscreen: 1 }, { villagerSize: 'enorme' }, { villagerSize: 'chica' }, { updates: 'no' },
    { closeOnBlur: null }, { closeOnBlur: true }, { closeOnBlur: 'sometimes' }, { notify: 0 }, { muteFullscreen: 'true' }, { windowMode: 1 },
    { tipsSeen: ['first-terminal', 'nope'] }, { tipsSeen: ['first-attn', 'first-attn'] }, { tipsSeen: 'first-attn' }, { tipsSeen: [1] },
  ]) applyPatch(d, { ui });
  assert.equal(JSON.stringify(d), before);
});

// the feedback draft (Acerca de > Enviar comentarios): kept as typed until a send works; only its exact shape is stored
test('ui.feedback: a valid draft is stored, anything else dropped', () => {
  const d = D();
  applyPatch(d, { ui: { feedback: { kind: 'idea', message: ' hola ', email: '' } } });
  assert.deepEqual(d.ui.feedback, { kind: 'idea', message: ' hola ', email: '' });
  for (const bad of [null, 'x', { kind: 'rant', message: '', email: '' }, { kind: 'bug', message: 'y'.repeat(4001), email: '' }, { kind: 'bug', message: '', email: '', path: 'C:/' }]) {
    applyPatch(d, { ui: { feedback: bad } });
    assert.deepEqual(d.ui.feedback, { kind: 'idea', message: ' hola ', email: '' });
  }
});

test('stream l: ui.autoSleep takes only nunca / 30 / 60 / 120 minutes', () => {
  const d = { ui: { autoSleep: 0 }, layout: {}, groups: [], terminals: [] };
  applyPatch(d, { ui: { autoSleep: 60 } }); assert.equal(d.ui.autoSleep, 60);
  for (const v of [15, '30', -1, null, 600]) { applyPatch(d, { ui: { autoSleep: v } }); assert.equal(d.ui.autoSleep, 60, String(v)); }
  applyPatch(d, { ui: { autoSleep: 0 } }); assert.equal(d.ui.autoSleep, 0);
});

test('stream s: the Terminal tab, Sonar por and the muted groups take only valid values; claude args only the whitelist', () => {
  const d = D();
  applyPatch(d, { ui: { termFont: 'Consolas', cursorStyle: 'bar', cursorBlink: true, scrollback: 50000, copyOnSelect: true, shell: 'gitbash', claudeArgs: '--model opus --add-dir "C:\a b"', soundOn: 'both', mutedGroups: [d.groups[0].id, 'plaza'] } });
  assert.deepEqual([d.ui.termFont, d.ui.cursorStyle, d.ui.cursorBlink, d.ui.scrollback, d.ui.copyOnSelect, d.ui.shell, d.ui.claudeArgs, d.ui.soundOn, d.ui.mutedGroups],
    ['Consolas', 'bar', true, 50000, true, 'gitbash', '--model opus --add-dir "C:\a b"', 'both', [d.groups[0].id, 'plaza']]);
  const before = JSON.stringify(d);
  for (const ui of [{ termFont: 'Comic Sans' }, { termFont: "x', y" }, { cursorStyle: 'blink' }, { cursorBlink: 1 }, { scrollback: 7 }, { scrollback: '5000' }, { copyOnSelect: 'yes' },
    { shell: 'bash -c x' }, { shell: 'zsh' }, { claudeArgs: '--model opus; calc' }, { claudeArgs: '--dangerously-skip-permissions' }, { claudeArgs: 3 }, { soundOn: 'never' },
    { mutedGroups: ['nope'] }, { mutedGroups: ['plaza', 'plaza'] }, { mutedGroups: 'plaza' }])
    applyPatch(d, { ui });
  assert.equal(JSON.stringify(d), before);
});

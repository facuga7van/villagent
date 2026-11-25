import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch } from '../src/main/patch.js';
import { PALETTE } from '../src/shared/palette.js';

const D = () => ({
  groups: [{ id: 'g1', name: 'Personal', color: PALETTE[0], order: 0 }, { id: 'g2', name: 'W', color: PALETTE[1], order: 1 }],
  terminals: [{ id: 't1', group: 'g1', order: 0, label: null }],
  layout: { village: 'bottom', villageHeight: 0.3, collapsed: false, window: null },
  ui: { active: null, muted: false, motion: true, fontSize: 14, recentCwds: [] },
});

test('valid keys are applied', () => {
  const d = D();
  applyPatch(d, {
    layout: { village: 'top', villageHeight: 0.4, collapsed: true },
    ui: { muted: true, motion: false, fontSize: 16, active: 't1' },
    groups: [{ id: 'g2', name: 'Westock', color: PALETTE[2], order: 5 }],
    terminals: [{ id: 't1', label: 'api', group: 'g2', order: 3 }],
  });
  assert.deepEqual(d.layout, { village: 'top', villageHeight: 0.4, collapsed: true, window: null });
  assert.deepEqual([d.ui.muted, d.ui.motion, d.ui.fontSize, d.ui.active], [true, false, 16, 't1']);
  assert.deepEqual(d.groups[1], { id: 'g2', name: 'Westock', color: PALETTE[2], order: 5 });
  assert.deepEqual(d.terminals[0], { id: 't1', group: 'g2', order: 3, label: 'api' });
  applyPatch(d, { ui: { active: null }, terminals: [{ id: 't1', label: null }] });
  assert.equal(d.ui.active, null); assert.equal(d.terminals[0].label, null);
});

test('invalid, unknown and inherited keys are dropped silently', () => {
  const d = D(), before = JSON.stringify(D());
  applyPatch(d, JSON.parse(`{
    "layout": { "village": "left", "villageHeight": "0.5", "collapsed": 1, "window": {"x":0}, "__proto__": {"x":1}, "constructor": 1 },
    "ui": { "muted": "yes", "motion": null, "fontSize": 33, "active": "t9", "recentCwds": ["C:\\\\"], "toString": 1 },
    "groups": [{ "id": "g1", "name": "", "color": "#000000", "order": null, "building": "torre" }, { "id": "zz", "name": "x" }],
    "terminals": [{ "id": "t1", "label": "${'x'.repeat(61)}", "group": "g9", "order": "1", "kind": "shell", "cwd": "C:\\\\" }]
  }`));
  applyPatch(d, { ui: { fontSize: 7.5 } }); applyPatch(d, { ui: { fontSize: 14.5 } }); applyPatch(d, { layout: { villageHeight: Infinity } }); applyPatch(d, { layout: { villageHeight: 1.5 } }); applyPatch(d, { layout: { villageHeight: -0.1 } });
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
});

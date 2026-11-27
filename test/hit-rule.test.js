import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../src/shared/hit-rule.js';

test('rule 1: a drag of ours keeps the mouse, whatever is under the pointer', () => {
  for (const zone of ['none', 'canvas', 'panel']) assert.equal(decide({ dragging: true, zone, sceneHit: null }), true);
});

test('rule 2: the panel, the strip, a rename box, the resize frame and a tip plate are ours', () => {
  for (const zone of ['panel', 'strip', 'rename', 'frame', 'tip']) assert.equal(decide({ dragging: false, zone, sceneHit: null }), true);
});

test('rule 3: over the canvas only what the scene draws is ours', () => {
  assert.equal(decide({ dragging: false, zone: 'canvas', sceneHit: null }), false);
  assert.equal(decide({ dragging: false, zone: 'canvas', sceneHit: { kind: 'island', id: null } }), true);
  assert.equal(decide({ dragging: false, zone: 'canvas', sceneHit: { kind: 'terminal', id: 't1' } }), true);
});

test('rule 4: anything else passes through', () => {
  assert.equal(decide({ dragging: false, zone: 'none', sceneHit: { kind: 'island' } }), false);
  assert.equal(decide({ dragging: false, zone: 'nope', sceneHit: null }), false);
});

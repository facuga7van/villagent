import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pick, sceneBox, closesOnBlur } from '../src/shared/panel-rule.js';

test('closed: a click on any villager opens the panel on it, focused or not', () => {
  for (const focused of [true, false]) for (const id of ['t1', 't2']) assert.equal(pick({ open: false, active: 't1', id, focused }), 'open');
  assert.equal(pick({ open: false, active: null, id: 't1', focused: false }), 'open');
});

test('open on another terminal: a click switches to it', () => {
  for (const focused of [true, false]) assert.equal(pick({ open: true, active: 't1', id: 't2', focused }), 'switch');
});

test('open on it: closes only when Aldea had the focus at the press, else it takes the focus (never closes what was being read)', () => {
  assert.equal(pick({ open: true, active: 't1', id: 't1', focused: true }), 'close');
  assert.equal(pick({ open: true, active: 't1', id: 't1', focused: false }), 'focus');
});

// the scene's box: the island, or with the panel open over a full island the biggest rect the panel leaves free
const R = (x, y, width, height) => ({ x, y, width, height });

test('sceneBox: closed, or a non-full island, is the island itself (the box beside the panel never changes)', () => {
  const g = { full: true, island: R(0, 0, 1920, 1032), panel: R(960, 0, 960, 1032) };
  assert.deepEqual(sceneBox(g, false), g.island);
  const corner = { full: false, island: R(1400, 600, 520, 432), panel: R(960, 0, 960, 560) };
  assert.deepEqual(sceneBox(corner, true), corner.island);
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 10, 10) }, true), R(0, 0, 10, 10)); // no panel rect yet
});

test('sceneBox: full landscape, the panel a right column: the left of it', () => {
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 1920, 1032), panel: R(960, 0, 960, 1032) }, true), R(0, 0, 960, 1032));
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 1920, 1032), panel: R(1400, 0, 520, 1032) }, true), R(0, 0, 1400, 1032));
});

test('sceneBox: full vertical, the panel over the top (or the bottom): the band it leaves', () => {
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 864, 1488), panel: R(0, 0, 864, 1042) }, true), R(0, 1042, 864, 446));
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 864, 1488), panel: R(0, 446, 864, 1042) }, true), R(0, 0, 864, 446));
});

test('sceneBox: a narrower panel leaves an L: the biggest rect of it, never one the panel overlaps', () => {
  // 600 wide at the top, centered: below it 864x446 beats the 132 px columns beside it
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 864, 1488), panel: R(132, 0, 600, 1042) }, true), R(0, 1042, 864, 446));
  assert.deepEqual(sceneBox({ full: true, island: R(0, 0, 864, 1488), panel: R(0, 0, 400, 1300) }, true), R(400, 0, 464, 1488));
});

test('sceneBox: the island off the window origin keeps its own coordinates', () => {
  assert.deepEqual(sceneBox({ full: true, island: R(10, 20, 1000, 800), panel: R(510, 20, 500, 800) }, true), R(10, 20, 500, 800));
});

test('stream l: open on a dead active terminal (no process), a click wakes it (switch = goId) instead of closing', () => {
  for (const focused of [true, false]) assert.equal(pick({ open: true, active: 't1', id: 't1', focused, dead: true }), 'switch');
  assert.equal(pick({ open: false, active: 't1', id: 't1', focused: true, dead: true }), 'open');
});

// stream w (the owner's decision, 2026-11-28): the panel closes on blur on a landscape monitor (over the editor), never on
// a vertical one (the terminal's own) unless 'always'; never mid-rename or mid-grip
test('closesOnBlur: auto closes on landscape only; always and never as said; never while busy', () => {
  const at = (setting, vertical, busy = false) => closesOnBlur({ setting, vertical, busy });
  assert.deepEqual([at('auto', false), at('auto', true)], [true, false]);
  assert.deepEqual([at('always', false), at('always', true)], [true, true]);
  assert.deepEqual([at('never', false), at('never', true)], [false, false]);
  assert.deepEqual([at('always', false, true), at('auto', false, true)], [false, false]);
  assert.equal(at(undefined, false), true, 'no setting yet = auto');
});

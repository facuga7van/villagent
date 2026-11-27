import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hit, touch, grow, move, bucket, BUBBLE, BODY, boxAt, rngFor, shuffled, discHits } from '../../src/shared/village/geom.js';

test('hit is false on a shared edge, touch is true', () => {
  const a = { x: 0, y: 0, w: 16, h: 16 }, b = { x: 16, y: 0, w: 16, h: 16 };
  assert.equal(hit(a, b), false); assert.equal(touch(a, b), true);
  assert.equal(hit(a, move(b, -1, 0)), true);
  assert.equal(touch(a, move(b, 1, 0)), false);
  assert.deepEqual(grow(a, 2), { x: -2, y: -2, w: 20, h: 20 });
});

test('size buckets are 16 px steps', () => {
  assert.equal(bucket(367), 352); assert.equal(bucket(368), 368); assert.equal(bucket(176), 176); assert.equal(bucket(175), 160);
});

test('rngFor: one repeatable stream per slot', () => {
  const draw = (r) => [r(), r(), r()];
  assert.deepEqual(draw(rngFor(7, 'g1', 'yard')), draw(rngFor(7, 'g1', 'yard')));
  assert.notDeepEqual(draw(rngFor(7, 'g1', 'yard')), draw(rngFor(7, 'g1', 'pen')));
  assert.notDeepEqual(draw(rngFor(7, 'g1', 'yard')), draw(rngFor(7, 'g2', 'yard')));
  assert.notDeepEqual(draw(rngFor(7, 'g1', 'yard')), draw(rngFor(8, 'g1', 'yard')));
  for (const v of draw(rngFor(7, 'g1', 'yard', 3))) assert.ok(v >= 0 && v < 1);
});

test('shuffled keeps every item and is stable for a seed', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f'];
  const s = shuffled(list, rngFor(7, 'g1', 'stamp'));
  assert.deepEqual([...s].sort(), list);
  assert.deepEqual(s, shuffled(list, rngFor(7, 'g1', 'stamp')));
  assert.deepEqual(list, ['a', 'b', 'c', 'd', 'e', 'f']); // the input is not touched
});

test('bubble and body boxes hang from the feet', () => {
  assert.deepEqual(boxAt(BUBBLE, 100, 100), { x: 91, y: 53, w: 18, h: 26 });
  assert.deepEqual(boxAt(BODY, 100, 100), { x: 92, y: 79, w: 17, h: 34 });
});

test('discHits: a rect any pixel of which is under 48 px from the hub', () => {
  const hub = { x: 100, y: 100 };
  assert.equal(discHits(hub, { x: 147, y: 95, w: 10, h: 10 }), true);    // its nearest pixel 47 px to the right
  assert.equal(discHits(hub, { x: 148, y: 95, w: 10, h: 10 }), false);
  assert.equal(discHits(hub, { x: 135, y: 135, w: 10, h: 10 }), false);  // a corner: 35·√2 = 49.5
  assert.equal(discHits(hub, { x: 90, y: 90, w: 4, h: 4 }), true);       // inside it
  assert.equal(discHits(hub, { x: 120, y: 95, w: 4, h: 4 }, 16), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quotePaths, clean, askPaste, preview } from '../src/shared/paste.js';

test('dropped paths: quoted when they have spaces, space-separated', () => {
  assert.equal(quotePaths(['D:\\tmp\\x.png']), 'D:\\tmp\\x.png');
  assert.equal(quotePaths(['D:\\tmp\\a b.png', 'C:\\c.txt']), '"D:\\tmp\\a b.png" C:\\c.txt');
  assert.equal(quotePaths([]), '');
  assert.equal(quotePaths(['', null, 'C:\\x']), 'C:\\x');
});

test('a paste: no bracket markers inside, no trailing newline', () => {
  assert.equal(clean('a\x1b[201~b\r\n'), 'ab');
  assert.equal(clean('a\r\nb\r\n\r\n'), 'a\r\nb');
  assert.equal(clean(null), '');
});

test('more than one line in a shell asks first; claude, bracketed shells and the opt-out never do', () => {
  const two = 'echo a\r\necho b';
  assert.equal(askPaste({ kind: 'shell', text: two, bracketed: false, warn: true }), true);
  assert.equal(askPaste({ kind: 'shell', text: 'echo a', bracketed: false, warn: true }), false);
  assert.equal(askPaste({ kind: 'shell', text: two, bracketed: true, warn: true }), false);
  assert.equal(askPaste({ kind: 'claude', text: two, bracketed: false, warn: true }), false);
  assert.equal(askPaste({ kind: 'shell', text: two, bracketed: false, warn: false }), false);
  assert.equal(askPaste({ kind: 'shell', text: 'a\nb', bracketed: false, warn: undefined }), true); // unset = ask
});

test('the paste confirm shows the line count and the first lines', () => {
  assert.deepEqual(preview('a\r\nb\nc\nd\ne'), { count: 5, first: ['a', 'b', 'c'] });
  assert.deepEqual(preview('x'.repeat(100) + '\ny'), { count: 2, first: ['x'.repeat(57) + '...', 'y'] });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReport } from '../src/main/pty.js';

test('focus and mouse reports are not user input', () => {
  for (const s of ['\x1b[I', '\x1b[O', '\x1b[<64;10;5M', '\x1b[<0;1;1m', '\x1b[M !!', '\x1b[I\x1b[<65;3;4M\x1b[<65;3;4M']) assert.equal(isReport(s), true, JSON.stringify(s));
  for (const s of ['a', '\r', '\x1b', '\x03', '\x1b[A', '\x1b[Ia', '', '\x1b[<64;10M']) assert.equal(isReport(s), false, JSON.stringify(s));
});

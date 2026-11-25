import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReport, validSize, buildEnv } from '../src/main/pty.js';

test('focus and mouse reports are not user input', () => {
  for (const s of ['\x1b[I', '\x1b[O', '\x1b[<64;10;5M', '\x1b[<0;1;1m', '\x1b[M !!', '\x1b[I\x1b[<65;3;4M\x1b[<65;3;4M']) assert.equal(isReport(s), true, JSON.stringify(s));
  for (const s of ['a', '\r', '\x1b', '\x03', '\x1b[A', '\x1b[Ia', '', '\x1b[<64;10M']) assert.equal(isReport(s), false, JSON.stringify(s));
});

test('size: integers 1..1000 only', () => {
  assert.equal(validSize(80, 24), true); assert.equal(validSize(1, 1000), true);
  for (const [c, r] of [[0, 24], [80, 1001], [80.5, 24], ['80', 24], [NaN, 24], [80, undefined]]) assert.equal(validSize(c, r), false, `${c}x${r}`);
});

test('env: every PATH casing replaced by one fresh Path, nested CLAUDE vars dropped', () => {
  const env = buildEnv({ PATH: '/old', Path: 'C:\old', path: 'x', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CONFIG_DIR: 'D:\c', ELECTRON_RUN_AS_NODE: '1', HOME: 'h' }, 'C:\fresh', 't1');
  assert.deepEqual(Object.keys(env).filter((k) => k.toLowerCase() === 'path'), ['Path']);
  assert.equal(env.Path, 'C:\fresh');
  assert.deepEqual([env.CLAUDECODE, env.CLAUDE_CODE_ENTRYPOINT, env.ELECTRON_RUN_AS_NODE], [undefined, undefined, undefined]);
  assert.deepEqual([env.CLAUDE_CONFIG_DIR, env.CLAUDE_CODE_NO_FLICKER, env.ALDEA_TERM_ID, env.HOME], ['D:\c', '1', 't1', 'h']);
});

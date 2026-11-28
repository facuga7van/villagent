import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReport, validSize, buildEnv, scanCwd, PROMPT_HOOK } from '../src/main/pty.js';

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

test('Task 34: detectClaude finds claude.exe (ok), only npm\'s claude.cmd (cmd), or neither (missing)', async () => {
  const { detectClaude } = await import('../src/main/pty.js');
  const fsm = await import('node:fs'), os = await import('node:os'), pathm = await import('node:path');
  const mk = (files) => { const d = fsm.mkdtempSync(pathm.join(os.tmpdir(), 'aldea-dc-')); for (const f of files) fsm.writeFileSync(pathm.join(d, f), ''); return d; };
  const exe = mk(['claude.exe']), cmd = mk(['claude.cmd']), none = mk(['other.exe']);
  try {
    assert.deepEqual(detectClaude(`${none};${exe}`), { status: 'ok', path: pathm.join(exe, 'claude.exe') });
    assert.deepEqual(detectClaude(`${cmd};${exe}`), { status: 'ok', path: pathm.join(exe, 'claude.exe') }); // the exe wins wherever it is
    assert.deepEqual(detectClaude(`${none};${cmd}`), { status: 'cmd', path: pathm.join(cmd, 'claude.cmd') });
    assert.deepEqual(detectClaude(none), { status: 'missing', path: null });
    assert.deepEqual(detectClaude(''), { status: 'missing', path: null });
  } finally { for (const d of [exe, cmd, none]) fsm.rmSync(d, { recursive: true, force: true }); }
});

test('Task 34: claude --version parsed; older than MIN_CLAUDE is old, unreadable is unknown', async () => {
  const { parseVersion, isOld, MIN_CLAUDE } = await import('../src/main/pty.js');
  assert.equal(parseVersion('2.1.322 (Claude Code)\n'), '2.1.322');
  assert.equal(parseVersion('garbage'), null);
  assert.equal(parseVersion(null), null);
  assert.equal(MIN_CLAUDE, '2.1.78');
  assert.equal(isOld('2.1.77'), true);
  assert.equal(isOld('2.1.78'), false);
  assert.equal(isOld('2.1.100'), false); // numeric, not string, order
  assert.equal(isOld('1.9.999'), true);
  assert.equal(isOld('3.0.0'), false);
  assert.equal(isOld(null), false); // unknown never warns
});

test('stream l: the prompt hook\'s OSC 9;9 gives the shell\'s real folder, even split across chunks', () => {
  const E = '\x1b', B = '\x07';
  assert.deepEqual(scanCwd('', `${E}]9;9;C:/work${B}PS C:/work> `), { cwd: 'C:/work', tail: '' });
  assert.deepEqual(scanCwd('', `${E}]9;9;C:/a${B}x${E}]9;9;D:/b${E}\\PS> `), { cwd: 'D:/b', tail: '' }); // the last one, ST too
  assert.deepEqual(scanCwd('', `${E}]9;9;"C:/q q"${B}`), { cwd: 'C:/q q', tail: '' }); // Windows Terminal's quoted form
  const a = scanCwd('', `out${E}]9;9;C:/sp`);
  assert.equal(a.cwd, null);
  assert.deepEqual(scanCwd(a.tail, `lit${B}PS> `), { cwd: 'C:/split', tail: '' });
  const b = scanCwd('', `x${E}`); // a lone ESC at the end may start one
  assert.deepEqual(scanCwd(b.tail, `]9;9;E:\\${B}`), { cwd: 'E:\\', tail: '' });
  assert.deepEqual(scanCwd('', 'plain output, no marks'), { cwd: null, tail: '' });
  assert.ok(scanCwd('', `${E}]9;9;${'x'.repeat(5000)}`).tail.length <= 1024); // never grows without end
  assert.match(PROMPT_HOOK, /9;9;/);
  assert.doesNotMatch(PROMPT_HOOK, /"/); // no double quotes: they would need escaping on the command line
});

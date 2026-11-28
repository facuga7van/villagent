import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClaudeArgs, fontsIn, xtermOptions, FONTS, SCROLLBACK } from '../src/shared/term-opts.js';
import { detectShells, shellSpawn, resolveShell, PROMPT_HOOK } from '../src/main/pty.js';

test('claude args: the whitelisted flags become an argv array', () => {
  assert.deepEqual(parseClaudeArgs(''), { args: [] });
  assert.deepEqual(parseClaudeArgs('   '), { args: [] });
  assert.deepEqual(parseClaudeArgs('--model opus --verbose'), { args: ['--model', 'opus', '--verbose'] });
  assert.deepEqual(parseClaudeArgs('--permission-mode acceptEdits'), { args: ['--permission-mode', 'acceptEdits'] });
  assert.deepEqual(parseClaudeArgs('--model=claude-sonnet-4-5[1m]'), { args: ['--model', 'claude-sonnet-4-5[1m]'] });
  // a folder with spaces: quoted, one argv entry, never split
  assert.deepEqual(parseClaudeArgs('--add-dir "C:\\Mis proyectos\\api" --add-dir D:\\code'), { args: ['--add-dir', 'C:\\Mis proyectos\\api', '--add-dir', 'D:\\code'] });
  assert.deepEqual(parseClaudeArgs('--add-dir C:\\Users\\Facú\\x'), { args: ['--add-dir', 'C:\\Users\\Facú\\x'] });
});

test('claude args: shell metacharacters, unknown flags, positionals and bad values are refused', () => {
  for (const s of ['--model opus; calc', '--model opus && calc', '--verbose | more', '--model $(x)', '--model `x`', '--add-dir C:\\a>b',
    "--model 'opus'", '--model opus%PATH%', '--model op!us', '--add-dir C:\\a^b', '--verbose\r\ncalc', '--model "opus'])
    assert.ok(parseClaudeArgs(s).error, s);
  for (const s of ['--settings x.json', '--resume abc', '--dangerously-skip-permissions', 'hello', '-p hi', '--model', '--add-dir',
    '--model --verbose', '--permission-mode accept-edits', '--add-dir -x', '--verbose=1'])
    assert.ok(parseClaudeArgs(s).error, s);
  assert.equal(parseClaudeArgs('--model opus --print').arg, '--print'); // the error names what was refused
  assert.ok(parseClaudeArgs('x'.repeat(501)).error);
  assert.ok(parseClaudeArgs(42).error);
});

test('fonts: the monospace families found in the font folders, Cascadia Mono always first', () => {
  assert.deepEqual(fontsIn([]), ['Cascadia Mono']);
  assert.deepEqual(fontsIn(['arial.ttf', 'consola.ttf', 'consolab.ttf', 'CascadiaCode.ttf', 'JetBrainsMono-Regular.ttf', 'CascadiaMono.ttf']), ['Cascadia Mono', 'Cascadia Code', 'Consolas', 'JetBrains Mono']);
  assert.deepEqual(fontsIn(['JetBrainsMono[wght].ttf']), ['Cascadia Mono', 'JetBrains Mono']);
  assert.deepEqual(FONTS, ['Cascadia Mono', 'Cascadia Code', 'Consolas', 'JetBrains Mono']);
});

test('xtermOptions: the ui values, anything unknown falls back to the defaults', () => {
  assert.deepEqual(xtermOptions({}), { fontFamily: "'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace", cursorStyle: 'block', cursorBlink: false, scrollback: 5000 });
  const o = xtermOptions({ termFont: 'JetBrains Mono', cursorStyle: 'bar', cursorBlink: true, scrollback: 50000 });
  assert.deepEqual(o, { fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace", cursorStyle: 'bar', cursorBlink: true, scrollback: 50000 });
  assert.equal(xtermOptions({ termFont: "x', evil", scrollback: 7, cursorStyle: 'blink' }).fontFamily, xtermOptions({}).fontFamily);
  assert.deepEqual(SCROLLBACK, [1000, 5000, 10000, 50000]);
});

const SYS = 'C:\\Windows\\System32';
const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
const has = (...files) => (f) => files.includes(f);

test('detectShells: only the shells this PC has', () => {
  const all = detectShells('C:\\Program Files\\PowerShell\\7', { env, exists: has(`${SYS}\\WindowsPowerShell\\v1.0\\powershell.exe`, 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
    `${SYS}\\cmd.exe`, 'C:\\Program Files\\Git\\bin\\bash.exe', `${SYS}\\wsl.exe`) });
  assert.deepEqual(Object.keys(all), ['powershell', 'pwsh', 'cmd', 'gitbash', 'wsl']);
  assert.equal(all.gitbash, 'C:\\Program Files\\Git\\bin\\bash.exe');
  const few = detectShells('', { env, exists: has(`${SYS}\\WindowsPowerShell\\v1.0\\powershell.exe`, `${SYS}\\cmd.exe`) });
  assert.deepEqual(Object.keys(few), ['powershell', 'cmd']);
  // Git from a per-user install, found through git.exe on the PATH (<root>\cmd\git.exe -> <root>\bin\bash.exe)
  const user = detectShells('D:\\tools\\Git\\cmd', { env, exists: has('D:\\tools\\Git\\cmd\\git.exe', 'D:\\tools\\Git\\bin\\bash.exe') });
  assert.equal(user.gitbash, 'D:\\tools\\Git\\bin\\bash.exe');
});

test('resolveShell: the choice when it is there, else pwsh, else Windows PowerShell (today)', () => {
  const found = { powershell: 'p.exe', pwsh: 'pw.exe', cmd: 'c.exe' };
  assert.equal(resolveShell('cmd', found), 'cmd');
  assert.equal(resolveShell('wsl', found), 'pwsh');
  assert.equal(resolveShell('auto', found), 'pwsh');
  assert.equal(resolveShell('auto', { powershell: 'p.exe' }), 'powershell');
  assert.equal(resolveShell('nonsense', {}), 'powershell');
});

test('shellSpawn: each shell announces its folder with OSC 9;9 where it can; never through another shell', () => {
  assert.deepEqual(shellSpawn('pwsh', 'pw.exe'), { file: 'pw.exe', args: ['-NoLogo', '-NoExit', '-Command', PROMPT_HOOK], env: {} });
  assert.deepEqual(shellSpawn('cmd', 'c.exe'), { file: 'c.exe', args: [], env: { PROMPT: '$e]9;9;$P$e\\$P$G' } });
  const bash = shellSpawn('gitbash', 'b.exe');
  assert.deepEqual([bash.file, bash.args, bash.env.CHERE_INVOKING], ['b.exe', ['--login', '-i'], '1']);
  assert.match(bash.env.PROMPT_COMMAND, /9;9;%s.*cygpath -w/);
  assert.deepEqual(shellSpawn('wsl', 'w.exe'), { file: 'w.exe', args: [], env: {} });
});

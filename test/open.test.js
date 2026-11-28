import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLink, isExec, isUnc } from '../src/main/open.js';

const ctx = { cwd: 'D:\\code\\aldea', home: 'C:\\Users\\Facu' };

test('resolution: absolute after it, relative to the terminal folder', () => {
  const T = [
    ['D:/tmp/aldea-s-shots/panel-open.gif', 'D:\\tmp\\aldea-s-shots\\panel-open.gif'],
    ['D:\\tmp\\x.png', 'D:\\tmp\\x.png'],
    ['d:\\tmp\\..\\tmp\\x.png', 'd:\\tmp\\x.png'],
    ['src/main/main.js', 'D:\\code\\aldea\\src\\main\\main.js'],
    ['./docs/a.md', 'D:\\code\\aldea\\docs\\a.md'],
    ['../x/y.txt', 'D:\\code\\x\\y.txt'],
    ['README.md', 'D:\\code\\aldea\\README.md'],
    ['~/notes/todo.md', 'C:\\Users\\Facu\\notes\\todo.md'],
    ['~\\notes', 'C:\\Users\\Facu\\notes'],
    ['/d/code/aldea/src', 'D:\\code\\aldea\\src'],
    ['\\\\server\\share\\dir\\a.txt', '\\\\server\\share\\dir\\a.txt'],
    ['C:\\Program Files\\App\\read me.txt', 'C:\\Program Files\\App\\read me.txt'],
    ['D:\\tmp\\', 'D:\\tmp\\'],
  ];
  for (const [p, want] of T) assert.equal(resolveLink(p, ctx), want, p);
});

test('resolution refuses what Windows would read as something else', () => {
  for (const p of ['', 'D:\\x\\evil.exe.', 'D:\\x\\evil.exe ', 'D:\\x\\a.txt:evil.exe', 'D:\\x\\a.exe::$DATA', '\\\\?\\D:\\x.txt', '\\\\.\\pipe\\x',
    'a\0b', 'x'.repeat(2000), 'CON', 'D:\\x\\nul.txt', 'D:\\x\\COM1']) {
    assert.equal(resolveLink(p, ctx), null, JSON.stringify(p.slice(0, 40)));
  }
  assert.equal(resolveLink('src/a.js', { home: ctx.home }), null); // a relative path needs the terminal's folder
  assert.equal(resolveLink(42, ctx), null);
});

test('executables and scripts are never opened directly', () => {
  for (const f of ['a.exe', 'A.EXE', 'b.bat', 'c.cmd', 'd.com', 'e.ps1', 'e.psm1', 'f.vbs', 'f.vbe', 'g.js', 'g.jse', 'h.wsf', 'h.wsh', 'i.msi', 'i.msc',
    'j.scr', 'k.lnk', 'l.reg', 'm.hta', 'n.cpl', 'o.jar', 'p.pif', 'q.url', 'r.appref-ms', 'D:\\x y\\run.CMD']) assert.equal(isExec(f, ''), true, f);
  for (const f of ['a.png', 'b.md', 'c.txt', 'd.json', 'e.pdf', 'Makefile', 'g.html', 'h.mjs.map']) assert.equal(isExec(f, ''), false, f);
  assert.equal(isExec('tool.xyz', '.COM;.EXE;.XYZ'), true); // whatever PATHEXT says too
  assert.equal(isExec('tool.xyz', '.COM;.EXE'), false);
});

test('UNC: a network path (hovering it never touches the network)', () => {
  assert.equal(isUnc('\\\\server\\share\\a.txt'), true);
  assert.equal(isUnc('D:\\a.txt'), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPaths } from '../src/shared/links.js';

// -> [shown text, path, line, col] for each candidate
const f = (s) => findPaths(s).map((c) => [s.slice(c.start, c.end), c.path, c.line, c.col]);

test('the detection table: what a terminal line offers as a path', () => {
  const T = [
    ['fijate el screenshot en D:/tmp/aldea-s-shots/panel-open.gif.', [['D:/tmp/aldea-s-shots/panel-open.gif', 'D:/tmp/aldea-s-shots/panel-open.gif', null, null]]],
    ['saved D:\\tmp\\x.png', [['D:\\tmp\\x.png', 'D:\\tmp\\x.png', null, null]]],
    ['C:\\Users\\Facu\\notes.md, and more', [['C:\\Users\\Facu\\notes.md', 'C:\\Users\\Facu\\notes.md', null, null]]],
    ['share: \\\\server\\share\\dir\\a.txt', [['\\\\server\\share\\dir\\a.txt', '\\\\server\\share\\dir\\a.txt', null, null]]],
    ['edit ~/notes/todo.md now', [['~/notes/todo.md', '~/notes/todo.md', null, null]]],
    ['see src/main/main.js:120', [['src/main/main.js:120', 'src/main/main.js', 120, null]]],
    ['see src/main/main.js:120:7.', [['src/main/main.js:120:7', 'src/main/main.js', 120, 7]]],
    ['read ./docs/a.md', [['./docs/a.md', './docs/a.md', null, null]]],
    ['up ../x/y.txt', [['../x/y.txt', '../x/y.txt', null, null]]],
    ['(see src/a.js)', [['src/a.js', 'src/a.js', null, null]]],
    ['in `src/renderer/terminals.js:107`', [['src/renderer/terminals.js:107', 'src/renderer/terminals.js', 107, null]]],
    ['open "C:\\Program Files\\App\\read me.txt" now', [['C:\\Program Files\\App\\read me.txt', 'C:\\Program Files\\App\\read me.txt', null, null]]],
    ["open 'D:/tmp/my shots/a b.png'", [['D:/tmp/my shots/a b.png', 'D:/tmp/my shots/a b.png', null, null]]],
    ['file: D:\\tmp\\x.png:', [['D:\\tmp\\x.png', 'D:\\tmp\\x.png', null, null]]],
    ['edité README.md y package.json', [['README.md', 'README.md', null, null], ['package.json', 'package.json', null, null]]],
    ['the folder D:\\tmp\\ is empty', [['D:\\tmp\\', 'D:\\tmp\\', null, null]]],
    ['git bash /d/code/aldea/src', [['/d/code/aldea/src', '/d/code/aldea/src', null, null]]],
    ['at D:\\tmp\\x.png:12:3', [['D:\\tmp\\x.png:12:3', 'D:\\tmp\\x.png', 12, 3]]],
    ['│ D:\\tmp\\x.png │', [['D:\\tmp\\x.png', 'D:\\tmp\\x.png', null, null]]], // Claude's box borders
  ];
  for (const [line, want] of T) assert.deepEqual(f(line), want, line);
});

test('URLs, schemes and plain words are never paths', () => {
  for (const s of ['https://github.com/a/b/pull/3', 'http://localhost:5173/x', 'file:///D:/x.png', 'mailto:a@b.c', 'localhost:5173',
    'hello world', 'ok.', 'v1.2.3', 'C:', '3.14', '...', '-', '1/2']) assert.deepEqual(f(s), [], s);
  assert.deepEqual(f('PR: https://github.com/a/b.md and src/x.js'), [['src/x.js', 'src/x.js', null, null]]);
});

test('apostrophes do not swallow a path, quoted prose is not a path', () => {
  assert.deepEqual(f("don't open src/a.js, it's big"), [['src/a.js', 'src/a.js', null, null]]);
  assert.deepEqual(f('he said "go to the store"'), []);
});

test('a ")" only goes when it is unbalanced', () => {
  assert.deepEqual(f('C:\\x\\a(1).txt'), [['C:\\x\\a(1).txt', 'C:\\x\\a(1).txt', null, null]]);
  assert.deepEqual(f('(C:\\x\\a.txt)'), [['C:\\x\\a.txt', 'C:\\x\\a.txt', null, null]]);
});

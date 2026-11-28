import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cwdOf, keyOf, frecency, merge, rank, pathLike, groupFor, record, hide, baseName } from '../src/shared/projects.js';
import { scan } from '../src/main/projects.js';

const H = 3600e3, D = 24 * H, NOW = Date.UTC(2026, 10, 28, 12);

test('cwdOf: the first "cwd" of a session jsonl, JSON-unescaped; never the folder name', () => {
  const head = '{"type":"summary"}\n{"parentUuid":null,"cwd":"C:\\\\Users\\\\facu-\\\\lw-review","sessionId":"x"}\n{"cwd":"D:\\\\other"}\n';
  assert.equal(cwdOf(head), 'C:\\Users\\facu-\\lw-review'); // the '-' in "facu-" survives (the folder name can't say it)
  assert.equal(cwdOf('{"cwd": "D:\\\\a b\\\\c.d_e"}'), 'D:\\a b\\c.d_e');
  assert.equal(cwdOf('{"type":"summary"}\n'), null);
  assert.equal(cwdOf('{"cwd":"D:\\\\cut'), null); // a 64 KB head may cut the line: no half path
  assert.equal(cwdOf('{"cwd":""}'), null);
});

test('keyOf: one key per folder (case, slashes, a trailing separator)', () => {
  assert.equal(keyOf('D:\\Code\\Horno\\'), keyOf('d:/code/horno'));
  assert.equal(keyOf('C:\\'), 'c:\\');
  assert.equal(baseName('D:\\code\\horno\\'), 'horno');
  assert.equal(baseName('C:\\'), 'C:\\');
});

test('frecency: uses times an age weight, zoxide-like', () => {
  assert.equal(frecency(3, NOW - 10 * 60e3, NOW), 12); // within an hour: x4
  assert.equal(frecency(3, NOW - 5 * H, NOW), 6); // within a day: x2
  assert.equal(frecency(4, NOW - 3 * D, NOW), 2); // within a week: x1/2
  assert.equal(frecency(4, NOW - 30 * D, NOW), 1); // older: x1/4
  // what you use every day beats what you opened once an hour ago
  assert.ok(frecency(20, NOW - 2 * D, NOW) > frecency(1, NOW - 30 * 60e3, NOW));
});

test('merge: open terminals, own history and Claude Code, one row per folder; open counts as now; hidden goes', () => {
  const list = merge({
    open: [{ cwd: 'D:\\code\\horno', group: 'g3' }, { cwd: 'd:/code/horno', group: 'g3' }],
    own: { 'd:\\code\\horno': { cwd: 'D:\\code\\horno', at: NOW - 3 * D, n: 2, group: 'g3' }, 'd:\\tmp\\sandbox': { cwd: 'D:\\tmp\\sandbox', at: NOW - H, n: 9, hidden: true } },
    claude: [{ cwd: 'D:\\code\\horno', at: NOW - D, n: 5 }, { cwd: 'D:\\code\\faro', at: NOW - 2 * D, n: 1 }, { cwd: 'D:\\tmp\\sandbox', at: NOW, n: 3 }],
  }, NOW);
  const horno = list.find((p) => p.key === keyOf('D:\\code\\horno'));
  assert.deepEqual({ open: horno.open, n: horno.n, at: horno.at, group: horno.group }, { open: 2, n: 7, at: NOW, group: 'g3' });
  assert.ok(list.some((p) => p.cwd === 'D:\\code\\faro'));
  assert.ok(!list.some((p) => p.key === keyOf('D:\\tmp\\sandbox')), 'Supr hid it');
  assert.equal(list.length, 2);
});

test('rank: empty query by frecency; prefix > substring > subsequence > path; ties by frecency; underlines', () => {
  const P = (cwd, n, at) => ({ key: keyOf(cwd), cwd, name: baseName(cwd), n, at, open: 0 });
  const list = [P('D:\\work\\colmena', 1, NOW - 30 * D), P('D:\\work\\colmena-web', 9, NOW - H), P('D:\\code\\recolector', 50, NOW), P('D:\\x\\cxoxl', 99, NOW), P('D:\\col\\zz', 99, NOW), P('D:\\code\\horno', 2, NOW)];
  assert.deepEqual(rank(list, '', NOW).map((p) => p.name), ['cxoxl', 'zz', 'recolector', 'colmena-web', 'horno', 'colmena']);
  const r = rank(list, 'col', NOW);
  assert.deepEqual(r.map((p) => p.name), ['colmena-web', 'colmena', 'recolector', 'cxoxl', 'zz']); // horno doesn't match
  assert.deepEqual(r[0].hits, [0, 1, 2]);
  assert.deepEqual(r[2].hits, [2, 3, 4]);
  assert.deepEqual(r[3].hits, [0, 2, 4]); // the subsequence c..o..l
  assert.deepEqual(r[4].hits, []); // matched on its path only: nothing to underline in the name
  assert.deepEqual(rank(list, 'COL', NOW).map((p) => p.name), r.map((p) => p.name)); // case doesn't matter
});

test('pathLike: what looks typed as a path', () => {
  for (const s of ['C:\\x', 'd:/code', '~\\x', '~/x', '\\\\srv\\share']) assert.ok(pathLike(s), s);
  for (const s of ['horno', 'C:', 'col\\x']) assert.ok(!pathLike(s), s);
});

test('groupFor: the entry\'s fixed group, then an open terminal there, then the folder\'s memory, then the context', () => {
  const groups = [{ id: 'g1' }, { id: 'g2' }, { id: 'g3' }];
  const terminals = [{ id: 't1', cwd: 'D:\\code\\horno', group: 'g3' }, { id: 't2', cwd: 'D:\\code\\loose', group: null }];
  const projects = { [keyOf('D:\\code\\horno')]: { group: 'g1' }, [keyOf('D:\\code\\faro')]: { group: 'g2' }, [keyOf('D:\\code\\gone')]: { group: 'gX' }, [keyOf('D:\\code\\loose')]: { group: 'g2' } };
  const at = (cwd, o = {}) => groupFor({ cwd, groups, terminals, projects, context: 'g1', ...o });
  assert.equal(at('D:\\code\\horno', { fixed: 'g2' }), 'g2'); // the hall's menu
  assert.equal(at('d:/code/horno/'), 'g3'); // an open terminal there wins over the memory
  assert.equal(at('D:\\code\\faro'), 'g2'); // the folder remembers
  assert.equal(at('D:\\code\\gone'), 'g1'); // a deleted group: the context
  assert.equal(at('D:\\code\\loose'), 'g2'); // a loose open terminal says nothing: the memory
  assert.equal(at('D:\\code\\new'), 'g1');
  assert.equal(at('D:\\code\\new', { context: null }), null); // the well: sin grupo
  assert.equal(at('D:\\code\\faro', { fixed: null }), null); // a fixed "sin grupo" is fixed too
});

test('record and hide: the folder\'s count, date and group; Supr hides it until it is opened again', () => {
  let p = record({}, 'D:\\code\\horno', 'g3', NOW - D);
  p = record(p, 'd:/code/horno/', null, NOW);
  const k = keyOf('D:\\code\\horno');
  assert.deepEqual(p[k], { cwd: 'd:/code/horno/', at: NOW, n: 2, group: null });
  p = hide(p, 'D:\\code\\horno');
  assert.equal(p[k].hidden, true);
  p = record(p, 'D:\\code\\horno', 'g1', NOW);
  assert.equal(p[k].hidden, undefined);
  p = hide(p, 'D:\\code\\never'); // hiding a folder only Claude Code knows keeps a record of it
  assert.equal(p[keyOf('D:\\code\\never')].hidden, true);
  // capped: the oldest go
  let big = {};
  for (let i = 0; i < 260; i++) big = record(big, `D:\\p${i}`, null, NOW + i);
  assert.equal(Object.keys(big).length, 200);
  assert.ok(!big[keyOf('D:\\p0')] && big[keyOf('D:\\p259')]);
});

test('scan: ~/.claude*/projects, the newest jsonl\'s cwd; no jsonl, no cwd or a gone folder are skipped', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-proj-'));
  const real = path.join(root, 'facu-'), dash = path.join(root, 'a-b c');
  fs.mkdirSync(real); fs.mkdirSync(dash);
  const proj = (dir, name, files) => { const d = path.join(dir, name); fs.mkdirSync(d, { recursive: true }); for (const [f, body, age] of files) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), body); const t = (NOW - age) / 1000; fs.utimesSync(path.join(d, f), t, t); } };
  const line = (cwd) => `{"type":"summary"}\n${JSON.stringify({ cwd, sessionId: 's' })}\n`;
  const p1 = path.join(root, 'projects');
  proj(p1, 'C--whatever--x', [['old.jsonl', line('C:\\nope'), 5 * D], ['new.jsonl', line(real), H]]);
  proj(p1, 'only-memory', [['memory/notes.md', 'x', 0]]);
  proj(p1, 'gone', [['a.jsonl', line(path.join(root, 'deleted')), H]]);
  proj(p1, 'nocwd', [['a.jsonl', '{"type":"summary"}\n', H]]);
  const p2 = path.join(root, 'projects2');
  proj(p2, 'D--a-b-c', [['a.jsonl', line(dash), 2 * D]]);
  const out = await scan([p1, p2, path.join(root, 'missing')]);
  const by = Object.fromEntries(out.map((p) => [p.cwd, p]));
  assert.deepEqual(Object.keys(by).sort(), [dash, real].sort());
  assert.equal(by[real].n, 2);
  assert.ok(Math.abs(by[real].at - (NOW - H)) < 2000);
});

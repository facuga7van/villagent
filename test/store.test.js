import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { load, save, pushRecent, newId } from '../src/main/store.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-')), 'aldea.json');

test('load on missing file returns defaults with one group Personal', () => {
  const d = load(tmp());
  assert.equal(d.groups.length, 1); assert.equal(d.groups[0].name, 'Personal');
  assert.deepEqual(d.terminals, []);
});
test('save then load round-trips', () => {
  const f = tmp(); const d = load(f);
  d.terminals.push({ id: 'a1', group: 'g1', order: 0, kind: 'claude', cwd: 'D:\\x', label: null, sessionId: null });
  save(f, d);
  assert.deepEqual(load(f), d);
  assert.equal(fs.existsSync(f + '.tmp'), false);
});
test('corrupted file -> defaults and a .bad- file', () => {
  const f = tmp(); fs.writeFileSync(f, '{nope');
  assert.equal(load(f).groups[0].name, 'Personal');
  assert.ok(fs.readdirSync(path.dirname(f)).some((n) => n.startsWith('aldea.json.bad-')));
});
test('pushRecent dedupes case-insensitively, max 8, newest first', () => {
  let d = load(tmp());
  d = pushRecent(d, 'D:\\code\\x'); d = pushRecent(d, 'd:\\CODE\\x');
  assert.deepEqual(d.ui.recentCwds, ['d:\\CODE\\x']);
  for (let i = 0; i < 10; i++) d = pushRecent(d, 'D:\\p' + i);
  assert.equal(d.ui.recentCwds.length, 8); assert.equal(d.ui.recentCwds[0], 'D:\\p9');
});
test('missing keys are filled from defaults', () => {
  const f = tmp(); fs.writeFileSync(f, JSON.stringify({ groups: [{ id: 'z', name: 'Z', color: '#fff', building: 'forja', order: 0 }] }));
  const d = load(f);
  assert.equal(d.groups[0].id, 'z'); assert.equal(d.layout.village, 'bottom'); assert.equal(d.ui.fontSize, 14);
});
test('newId is [a-z0-9] with prefix', () => {
  assert.match(newId('t'), /^t[a-z0-9]+$/);
  assert.notEqual(newId('t'), newId('t'));
});
test('load on a directory path throws (only ENOENT means first run)', () => {
  assert.throws(() => load(path.dirname(tmp())), /EISDIR|EPERM|EACCES/);
});

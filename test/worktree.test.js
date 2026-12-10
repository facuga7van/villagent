import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { slug, nextName, inside, rootOf, isWorktree, create, status, remove } from '../src/main/worktree.js';

test('slug and nextName: lowercase, safe, the lowest free N', () => {
  assert.equal(slug('My Repo!'), 'my-repo');
  assert.equal(slug('...'), 'repo');
  assert.equal(nextName('Aldea', []), 'aldea-1');
  assert.equal(nextName('aldea', ['aldea-1', 'ALDEA-2', 'other']), 'aldea-3');
});

test('inside: only strictly under the root, case-insensitive', () => {
  const r = path.join('C:', 'h', 'villagent-worktrees');
  assert.ok(inside(r, path.join(r, 'aldea', 'aldea-1')));
  assert.ok(inside(r, path.join(r.toUpperCase(), 'x')));
  assert.ok(!inside(r, r));
  assert.ok(!inside(r, path.join('C:', 'h', 'villagent-worktrees-evil', 'x')));
  assert.ok(!inside(r, path.join(r, '..', 'code')));
  assert.equal(rootOf(path.join('C:', 'h')), r);
  assert.ok(isWorktree({ repo: 'a', path: 'b', branch: 'c', base: 'd' }) && !isWorktree({ repo: 'a' }));
});

// a real repo in the temp folder: create, status, and a removal that never empties a junction's target
const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
test('create / status / remove on a real repo; a junction inside is unlinked, its target kept', { skip: !hasGit }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-test-')), home = path.join(tmp, 'home'), repo = path.join(tmp, 'My Repo');
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe' });
  try {
    fs.mkdirSync(repo, { recursive: true });
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a'); g('add', '.'); g('commit', '-qm', 'a');
    const wt = await create({ cwd: repo, home });
    assert.ok(isWorktree(wt), JSON.stringify(wt));
    assert.equal(path.basename(wt.path), 'my-repo-1');
    assert.equal(wt.branch, 'villagent/my-repo-1');
    assert.ok(fs.existsSync(path.join(wt.path, 'a.txt')));
    assert.deepEqual(await status(wt), { missing: false, dirty: 0, ahead: 0 });
    const wt2 = await create({ cwd: repo, home });
    assert.equal(path.basename(wt2.path), 'my-repo-2');
    // dirty and a commit ahead
    fs.writeFileSync(path.join(wt.path, 'b.txt'), 'b');
    assert.equal((await status(wt)).dirty, 1);
    execFileSync('git', ['add', '.'], { cwd: wt.path }); execFileSync('git', ['commit', '-qm', 'b'], { cwd: wt.path });
    assert.deepEqual(await status(wt), { missing: false, dirty: 0, ahead: 1 });
    // the trap: a junction to a folder outside, as an npm junction would be
    const outside = path.join(tmp, 'precious');
    fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
    fs.symlinkSync(outside, path.join(wt.path, 'node_modules'), 'junction');
    const r = await remove(wt, { home });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(!fs.existsSync(wt.path));
    assert.ok(fs.existsSync(path.join(outside, 'keep.txt')), 'the junction target must survive');
    assert.ok(!execFileSync('git', ['branch', '--list', wt.branch], { cwd: repo }).toString().trim());
    assert.ok(!execFileSync('git', ['worktree', 'list'], { cwd: repo }).toString().includes('my-repo-1'));
    assert.deepEqual(await status(wt), { missing: true, dirty: 0, ahead: 0 });
    // never outside the worktrees' folder
    assert.deepEqual(await remove({ ...wt2, path: repo }, { home }), { error: 'outside' });
    assert.ok(fs.existsSync(path.join(repo, 'a.txt')));
    // not a repo
    assert.equal((await create({ cwd: outside, home })).error, 'not-repo');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('.worktreeinclude copies what it matches and git ignores; tracked and unmatched stay, nothing is overwritten', { skip: !hasGit }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-inc-')), home = path.join(tmp, 'home'), repo = path.join(tmp, 'repo');
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe' });
  const w = (f, c) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), c); };
  const rd = (wt, f) => fs.readFileSync(path.join(wt.path, f), 'utf8');
  try {
    fs.mkdirSync(repo, { recursive: true });
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    w('.gitignore', '.env\nsecrets/\nnode_modules/\n'); w('config.json', 'tracked'); w('.env.example', 'ex');
    g('add', '.'); g('commit', '-qm', 'a');
    // no .worktreeinclude: no `included` field
    const none = await create({ cwd: repo, home });
    assert.ok(isWorktree(none) && !('included' in none));
    await remove(none, { home });
    w('.worktreeinclude', '.env\nsecrets/\nconfig.json\n'); w('.env', 'SECRET'); w('secrets/a.txt', 'a'); w('node_modules/x.js', 'x');
    const wt = await create({ cwd: repo, home });
    assert.ok(isWorktree(wt));
    assert.deepEqual(wt.included, { copied: 2, skipped: 0 });
    assert.equal(rd(wt, '.env'), 'SECRET');
    assert.equal(rd(wt, 'secrets/a.txt'), 'a');
    assert.ok(!fs.existsSync(path.join(wt.path, 'node_modules')));
    assert.equal(rd(wt, 'config.json'), 'tracked'); // tracked: came with the checkout, not copied
    assert.ok(fs.existsSync(path.join(wt.path, '.env.example')));
    // never overwritten: the destination keeps what was there (tracked config edited in the repo stays as committed)
    w('config.json', 'edited');
    const wt2 = await create({ cwd: repo, home });
    assert.equal(rd(wt2, 'config.json'), 'tracked');
    await remove(wt, { home }); await remove(wt2, { home });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

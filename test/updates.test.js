import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewer, pickLatest, lockers, updatedTo, feedFor, createUpdates, freeInstallDir } from '../src/main/updates.js';

test('isNewer: numeric per part, a leading v ignored, missing parts are 0', () => {
  assert.equal(isNewer('0.1.10', '0.1.9'), true);
  assert.equal(isNewer('v1.0.0', '0.9.9'), true);
  assert.equal(isNewer('1.0', '1.0.0'), false);
  assert.equal(isNewer('1.0.0', '1.0.1'), false);
  assert.equal(isNewer('1.0.0', '1.0.0'), false);
});

test('pickLatest: the highest semver, whatever the list order; drafts, prereleases and -suffix tags skipped', () => {
  const r = (tag_name, o = {}) => ({ tag_name, name: tag_name, body: `notes ${tag_name}`, draft: false, prerelease: false, ...o });
  const list = [r('v0.2.0'), r('v0.10.0'), r('v0.9.1'), r('v0.11.0', { draft: true }), r('v0.12.0', { prerelease: true }), r('v0.13.0-beta'), r('junk')];
  assert.deepEqual(pickLatest(list), { tag: 'v0.10.0', version: '0.10.0', name: 'v0.10.0', body: 'notes v0.10.0' });
  assert.equal(pickLatest([]), null);
  assert.equal(pickLatest(null), null);
  assert.equal(pickLatest([r('v1.0.0', { draft: true })]), null);
});

test('feedFor: a generic provider pinned to that release download folder', () => {
  assert.deepEqual(feedFor({ tag: 'v0.2.0' }, 'https://github.com/o/r/releases/download/'),
    { provider: 'generic', url: 'https://github.com/o/r/releases/download/v0.2.0', channel: 'latest', useMultipleRangeRequest: false });
});

test('lockers: processes run from the install folder that are not ours (they lock app.asar.unpacked)', () => {
  const dir = String.raw`C:\Users\x\AppData\Local\Programs\Villagent`;
  const procs = [
    { pid: 1, path: `${dir}\\Villagent.exe` },
    { pid: 2, path: `${dir}\\resources\\app.asar.unpacked\\node_modules\\node-pty\\build\\Release\\conpty\\OpenConsole.exe` },
    { pid: 3, path: 'C:\\Windows\\System32\\conhost.exe' },
    { pid: 4, path: `${dir.toLowerCase()}\\resources\\app.asar.unpacked\\x\\winpty-agent.exe` },
    { pid: 5, path: null },
    { pid: 6, path: `${dir}-other\\a.exe` },
  ];
  assert.deepEqual(lockers(procs, dir, [1]).map((p) => p.pid), [2, 4]);
});

test('updatedTo: the version to announce once after an update; never on a first run or the same version', () => {
  assert.equal(updatedTo(null, '0.1.0'), null);
  assert.equal(updatedTo('0.1.0', '0.1.0'), null);
  assert.equal(updatedTo('0.1.0', '0.2.0'), '0.2.0');
  assert.equal(updatedTo('0.3.0', '0.2.0'), null); // a downgrade by hand: nothing to celebrate
});

// a fake electron-updater: emits what the test tells it, records the calls
function fakeUpdater() {
  const on = {}, calls = [];
  return {
    calls, emit: (e, a) => on[e]?.(a),
    on: (e, f) => { on[e] = f; },
    setFeedURL: (f) => calls.push(['feed', f]),
    checkForUpdates: async () => { calls.push(['check']); },
    downloadUpdate: async () => { calls.push(['download']); },
    quitAndInstall: (...a) => calls.push(['quitAndInstall', ...a]),
  };
}
const make = (o = {}) => {
  const au = fakeUpdater(), lines = [], seen = [];
  const u = createUpdates({
    autoUpdater: au, current: '0.1.0', log: (s) => lines.push(s), onChange: (s) => seen.push(s.status),
    resolve: async () => ({ tag: 'v0.2.0', version: '0.2.0', name: 'v0.2.0', body: 'the notes' }),
    beforeInstall: async () => { au.calls.push(['beforeInstall']); }, timers: { setInterval: () => 1, clearInterval: () => {} }, ...o,
  });
  return { au, u, lines, seen };
};

test('updates: start sets the safe options, pins the feed to the highest release and checks', async () => {
  const { au, u } = make();
  await u.start();
  assert.equal(au.autoDownload, false);
  assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(au.allowDowngrade, false);
  assert.deepEqual(au.calls.slice(0, 2), [['feed', feedFor({ tag: 'v0.2.0' }, 'https://github.com/facuga7van/villagent/releases/download/')], ['check']]);
});

test('updates: a fixed feed (ALDEA_UPDATE_FEED) never asks GitHub', async () => {
  let asked = false;
  const { au, u } = make({ feed: 'http://127.0.0.1:9/', resolve: async () => { asked = true; return null; } });
  await u.start();
  assert.equal(asked, false);
  assert.deepEqual(au.calls[0], ['feed', { provider: 'generic', url: 'http://127.0.0.1:9/', channel: 'latest' }]);
});

test('updates: the resolution failing leaves the default provider (fail open) and still checks', async () => {
  const { au, u } = make({ resolve: async () => null });
  await u.start();
  assert.deepEqual(au.calls, [['check']]);
});

test('updates: available -> downloading -> downloaded -> install (beforeInstall awaited first); notes from the resolved release', async () => {
  const { au, u, seen } = make();
  await u.start();
  au.emit('update-available', { version: '0.2.0' });
  assert.deepEqual(u.state(), { status: 'available', version: '0.2.0', notes: 'the notes', percent: 0, error: null, auto: false });
  const d = u.download();
  au.emit('download-progress', { percent: 42.4 });
  assert.equal(u.state().percent, 42);
  await d;
  au.emit('update-downloaded', { version: '0.2.0' });
  assert.equal(u.state().status, 'downloaded');
  await u.install();
  assert.deepEqual(au.calls.slice(-2), [['beforeInstall'], ['quitAndInstall', true, true]]);
  assert.deepEqual(seen, ['available', 'downloading', 'downloading', 'downloaded']);
});

test('updates: background errors are silent; a failed user download says so once', async () => {
  const { au, u } = make();
  await u.start();
  au.emit('error', new Error('offline'));
  assert.equal(u.state().error, null);
  au.emit('update-available', { version: '0.2.0' });
  au.downloadUpdate = async () => { throw new Error('net::ERR_FAILED'); };
  await u.download();
  assert.equal(u.state().status, 'available');
  assert.equal(u.state().error, 'net::ERR_FAILED');
});

test('updates: install before a download is a no-op', async () => {
  const { au, u } = make();
  await u.start();
  await u.install();
  assert.ok(!au.calls.some((c) => c[0] === 'quitAndInstall' || c[0] === 'beforeInstall'));
});

test('updates: beforeInstall returning false (a working terminal kept) cancels the install', async () => {
  const { au, u } = make({ beforeInstall: async () => false });
  await u.start();
  au.emit('update-available', { version: '0.2.0' });
  await u.download();
  au.emit('update-downloaded', { version: '0.2.0' });
  await u.install();
  assert.ok(!au.calls.some((c) => c[0] === 'quitAndInstall'));
});

test('freeInstallDir: waits while a locker goes by itself; kills by pid what is still there after 3 s', async () => {
  const dir = String.raw`C:\P\Villagent`, oc = { pid: 7, path: String.raw`C:\P\Villagent\resources\OpenConsole.exe` };
  let left = 2; const killed = [];
  await freeInstallDir({ dir, ours: [], log: () => {}, list: () => (left-- > 0 ? [oc] : []), kill: (p) => killed.push(p), sleep: async () => {} });
  assert.deepEqual(killed, []);
  await freeInstallDir({ dir, ours: [], log: () => {}, list: () => [oc], kill: (p) => killed.push(p), sleep: async () => {} });
  assert.deepEqual(killed, [7]);
});

test('updates, bootAuto: what the launch finds downloads by itself and installs at once while idle; later checks never do', async () => {
  const { au, u, lines } = make({ bootAuto: true, idle: () => true });
  await u.start();
  au.emit('update-available', { version: '0.2.0' }); // the launch's own check answering
  assert.equal(u.state().auto, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(au.calls.some((c) => c[0] === 'download'), 'downloaded without a click');
  au.emit('update-downloaded', { version: '0.2.0' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(au.calls.slice(-2), [['beforeInstall'], ['quitAndInstall', true, true]]);
  assert.ok(lines.includes('updates available 0.2.0 auto'));
});

test('updates, bootAuto: a working terminal holds the install back (it installs on quit)', async () => {
  const { au, u, lines } = make({ bootAuto: true, idle: () => false });
  await u.start();
  au.emit('update-available', { version: '0.2.0' });
  await new Promise((r) => setTimeout(r, 0));
  au.emit('update-downloaded', { version: '0.2.0' });
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(!au.calls.some((c) => c[0] === 'quitAndInstall'));
  assert.equal(u.state().status, 'downloaded');
  assert.ok(lines.includes('updates waiting: a terminal works (it installs on quit)'));
});

test('updates, bootAuto: an update found by a later check (the 4 h poll) waits for a click, as before', async () => {
  const { au, u } = make({ bootAuto: true, idle: () => true });
  await u.start();
  au.emit('update-not-available'); // the launch's check: nothing new
  au.emit('update-available', { version: '0.2.0' }); // a later poll
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(u.state().auto, false);
  assert.ok(!au.calls.some((c) => c[0] === 'download'));
});

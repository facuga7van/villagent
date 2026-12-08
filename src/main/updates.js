// Updates from the project's PUBLIC GitHub Releases (plan Task 35; a port of the reference terminal app's src/main/updates.ts).
//
// NETWORK RULE (the only network traffic Villagent makes; Task 36 puts it in the README):
//   - read-only: one GET to api.github.com for the release list, then electron-updater fetches latest.yml and the
//     installer from that release's download folder. Nothing is ever sent but those requests.
//   - GitHub only, this project's repo only (facuga7van/villagent). No user data, no telemetry, never.
//   - opt-out: ui.updates (Opciones > Acerca de). Off in AUTO, in dev (not packaged) and in the portable build (it
//     can't replace itself: its Acerca de row links to the releases page instead).
//
// Why the release list and not GitHub's "Latest" pointer: GitHub dates that pointer by the release COMMIT, so after a
// few releases in a row it can point at an older one and the app climbs one version at a time (the reference terminal app's bug). We
// pick the highest semver ourselves and pin electron-updater to that release with a generic provider. If the list
// can't be read, nothing is pinned: the default github provider (app-update.yml) still works (fail open).
// ALDEA_UPDATE_FEED=<url> replaces all of that with a fixed generic feed (a local test server).
import https from 'node:https';
import { spawnSync } from 'node:child_process';

const REPO = 'facuga7van/villagent';
export const RELEASES_URL = `https://github.com/${REPO}/releases`;
const DL_BASE = `https://github.com/${REPO}/releases/download/`;
const POLL_MS = 4 * 60 * 60 * 1000;

const parts = (v) => String(v ?? '').replace(/^v/i, '').split(/[.\-+]/).map((n) => parseInt(n, 10)).filter((n) => !Number.isNaN(n));

export function isNewer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// the highest-semver release that isn't a draft, a prerelease or a -suffix tag, whatever order GitHub lists them in
export function pickLatest(releases) {
  if (!Array.isArray(releases)) return null;
  const c = releases
    .filter((r) => r && !r.draft && !r.prerelease && typeof r.tag_name === 'string')
    .map((r) => ({ tag: r.tag_name, version: r.tag_name.replace(/^v/i, ''), name: typeof r.name === 'string' ? r.name : null, body: typeof r.body === 'string' ? r.body : null }))
    .filter((r) => parts(r.version).length > 0 && !r.version.includes('-'));
  return c.reduce((best, r) => (!best || isNewer(r.version, best.version) ? r : best), null);
}

export const feedFor = (r, base) => ({ provider: 'generic', url: base + r.tag, channel: 'latest', useMultipleRangeRequest: false });

// the version to announce once after an update (ui.lastVersion is written by main only): never on a first run
export const updatedTo = (last, current) => (last && isNewer(current, last) ? current : null);

// processes run from the install folder that aren't ours: a surviving OpenConsole.exe / winpty-agent.exe locks
// app.asar.unpacked and the installer fails (review 26)
export function lockers(procs, dir, ours) {
  const d = dir.toLowerCase().replace(/[\\/]+$/, '') + '\\';
  return procs.filter((p) => p.path && p.path.toLowerCase().startsWith(d) && !ours.includes(p.pid));
}

// every process with its executable (Windows; [] if PowerShell fails)
function listProcs() {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ExecutablePath | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  try { return [JSON.parse(r.stdout)].flat().map((p) => ({ pid: p.ProcessId, path: p.ExecutablePath })); } catch { return []; }
}

// after killAll(): wait up to 3 s for the lockers to go by themselves, then kill them by pid
export async function freeInstallDir({ dir, ours, log, list = listProcs, kill = (pid) => process.kill(pid), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  for (let t = 0; t < 3000; t += 250) {
    if (!lockers(list(), dir, ours).length) return;
    await sleep(250);
  }
  for (const p of lockers(list(), dir, ours)) { log(`updates kill ${p.pid} ${p.path}`); try { kill(p.pid); } catch {} }
}

// one GET, 6 s, never rejects: the parsed JSON or null
function getJson(path) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; resolve(v); } };
    const req = https.get({ hostname: 'api.github.com', path, timeout: 6000, headers: { 'User-Agent': 'Villagent', Accept: 'application/vnd.github+json' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return end(null); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 2_000_000) req.destroy(); });
      res.on('end', () => { try { end(JSON.parse(body)); } catch { end(null); } });
    });
    req.on('error', () => end(null));
    req.on('timeout', () => { req.destroy(); end(null); });
  });
}

export const resolveLatestRelease = async () => pickLatest(await getJson(`/repos/${REPO}/releases?per_page=100`));

// the update flow around electron-updater, its state for the tray and Acerca de (Tasks 28b/33b read state() and get
// onChange). Background checks are silent; a failed user-started download keeps one line in state().error.
// beforeInstall returning false cancels the install (a "working" terminal the user chose to keep).
// bootAuto (Facu, 2026-12-07): what the launch's own check finds downloads by itself, and installs once downloaded when
// idle() says no terminal works (the app restarts on it, Claude's conversations resume); else it waits for the quit
// (autoInstallOnAppQuit). state().auto = this update came that way (main skips the "click to download" toast)
export function createUpdates({ autoUpdater: au, current, log, onChange = () => {}, resolve = resolveLatestRelease, feed = null, beforeInstall = async () => {}, unattended = false, bootAuto = false, idle = () => true, timers = globalThis }) {
  const s = { status: 'idle', version: null, notes: null, percent: 0, error: null, auto: false };
  const set = (p) => { Object.assign(s, p); onChange({ ...s }); };
  let resolved = null, downloading = false, poll = 0, bootPending = false; // bootPending: the launch's check has no answer yet

  async function ensureFeed() {
    try {
      if (feed) return au.setFeedURL({ provider: 'generic', url: feed, channel: 'latest' });
      const r = await resolve();
      if (r) { au.setFeedURL(feedFor(r, DL_BASE)); resolved = r; }
    } catch (e) { log(`updates feed ${e?.message ?? e}`); } // fail open: the default provider stays
  }

  async function check() {
    await ensureFeed();
    try { await au.checkForUpdates(); } catch (e) { log(`updates check ${e?.message ?? e}`); }
  }

  async function download() {
    if (s.status !== 'available') return;
    downloading = true;
    set({ status: 'downloading', percent: 0, error: null });
    try {
      await ensureFeed();
      await au.checkForUpdates(); // electron-updater won't download without a fresh check
      await au.downloadUpdate();
    } catch (e) {
      downloading = false;
      set({ status: 'available', error: String(e?.message ?? e) });
    }
  }

  async function install() {
    if (s.status !== 'downloaded') return;
    if ((await beforeInstall()) === false) return;
    log(`updates install ${s.version}`);
    au.quitAndInstall(true, true); // silent installer, the app starts again after it
  }

  async function start() {
    au.autoDownload = false;
    au.autoInstallOnAppQuit = true;
    au.allowDowngrade = false;
    au.on('update-available', (info) => {
      if (downloading) return; // download()'s own check
      const auto = unattended || (bootAuto && bootPending);
      bootPending = false;
      const notes = resolved?.version === info?.version ? resolved.body : typeof info?.releaseNotes === 'string' ? info.releaseNotes : null;
      log(`updates available ${info?.version}${auto ? ' auto' : ''}`);
      set({ status: 'available', version: info?.version ?? null, notes, percent: 0, error: null, auto });
      if (auto) download();
    });
    au.on('update-not-available', () => { bootPending = false; if (!downloading) log('updates none'); });
    au.on('download-progress', (p) => set({ percent: Math.max(0, Math.min(100, Math.round(p?.percent || 0))) }));
    au.on('update-downloaded', (info) => {
      downloading = false;
      log(`updates downloaded ${info?.version}`);
      set({ status: 'downloaded', percent: 100 });
      if (unattended || (s.auto && idle())) install();
      else if (s.auto) log('updates waiting: a terminal works (it installs on quit)');
    });
    au.on('error', (e) => { bootPending = false; log(`updates error ${e?.message ?? e}`); }); // silent: download() reports its own failure
    bootPending = true;
    await check();
    poll = timers.setInterval(check, POLL_MS);
  }

  return { start, check, download, install, stop: () => timers.clearInterval(poll), state: () => ({ ...s }) };
}

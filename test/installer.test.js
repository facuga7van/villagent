import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// audit public item 9: "Iniciar con Windows" leaves no orphan Run value behind after an uninstall. Electron names the value
// after the AppUserModelId when setLoginItemSettings gets no `name` (electron.d.ts: "value name to write into registry.
// Defaults to the app's AppUserModelId()"; checked on the notebook, see the stream s report), so the uninstaller deletes
// exactly that value, in Run and in StartupApproved\Run, and only on a real uninstall
test('the uninstaller deletes the login value Electron writes: the AppUserModelId, never on an update', () => {
  const main = fs.readFileSync('src/main/main.js', 'utf8'), nsh = fs.readFileSync('build/installer.nsh', 'utf8');
  const aumid = /app\.setAppUserModelId\('([^']+)'\)/.exec(main)?.[1];
  assert.equal(aumid, JSON.parse(fs.readFileSync('package.json', 'utf8')).build.appId);
  // no `name` anywhere: the value name stays the AppUserModelId
  for (const m of main.matchAll(/setLoginItemSettings\(([^)]*)\)/g)) assert.ok(!/\bname\b/.test(m[1]), m[0]);
  const body = /!macro customUnInstall([\s\S]*?)!macroend/.exec(nsh)[1];
  const guarded = /\$\{ifNot\} \$\{isUpdated\}([\s\S]*?)\$\{endIf\}/.exec(body)[1];
  const dels = [...body.matchAll(/DeleteRegValue\s+(\S+)\s+"([^"]+)"\s+"([^"]+)"/g)].map((m) => m.slice(1));
  assert.deepEqual(dels, [['HKCU', 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', aumid], ['HKCU', 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', aumid]]);
  assert.equal([...guarded.matchAll(/DeleteRegValue/g)].length, 2); // both inside the real-uninstall branch
  assert.ok(!/DeleteRegKey/.test(nsh)); // never a whole key: other apps' values stay
});

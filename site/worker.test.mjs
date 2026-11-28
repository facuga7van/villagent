import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latest } from './worker.js';

test('latest picks the installer and the portable, never latest.yml or the blockmap', async () => {
  const assets = ['latest.yml', 'Villagent-0.2.0-portable.exe', 'Villagent-Setup-0.2.0.exe', 'Villagent-Setup-0.2.0.exe.blockmap']
    .map((name, i) => ({ name, size: i + 1, browser_download_url: `https://x/${name}` }));
  const info = await latest(async () => Response.json({ tag_name: 'v0.2.0', assets }));
  assert.deepEqual(info, {
    version: 'v0.2.0',
    files: {
      setup: { name: 'Villagent-Setup-0.2.0.exe', size: 3, url: 'https://x/Villagent-Setup-0.2.0.exe' },
      portable: { name: 'Villagent-0.2.0-portable.exe', size: 2, url: 'https://x/Villagent-0.2.0-portable.exe' },
    },
  });
  await assert.rejects(latest(async () => new Response('', { status: 403 })));
});

test('the handler: 302 to the asset, sizes without urls, everything else to the assets, the releases page when GitHub fails', async () => {
  const { default: worker } = await import('./worker.js');
  const store = new Map();
  globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } } };
  let calls = 0, up = true;
  const assets = [{ name: 'Villagent-Setup-0.2.0.exe', size: 9, browser_download_url: 'https://gh/setup.exe' }, { name: 'Villagent-0.2.0-portable.exe', size: 8, browser_download_url: 'https://gh/portable.exe' }];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return up ? Response.json({ tag_name: 'v0.2.0', assets }) : new Response('', { status: 500 }); };
  const pending = [], ctx = { waitUntil: (p) => pending.push(p) };
  const env = { ASSETS: { fetch: async () => new Response('asset') } };
  const get = async (path) => { const r = await worker.fetch(new Request(`https://villagent.test${path}`), env, ctx); await Promise.all(pending); return r; };
  try {
    let r = await get('/download/setup');
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://gh/setup.exe');
    r = await get('/download/portable/');
    assert.equal(r.headers.get('location'), 'https://gh/portable.exe');
    r = await get('/download/info');
    assert.deepEqual(await r.json(), { version: 'v0.2.0', files: { setup: { name: 'Villagent-Setup-0.2.0.exe', size: 9 }, portable: { name: 'Villagent-0.2.0-portable.exe', size: 8 } } });
    assert.equal(calls, 1, 'the release is cached');
    assert.equal(await (await get('/download/nope')).text(), 'asset');
    assert.equal(await (await get('/')).text(), 'asset');
    store.clear(); up = false;
    r = await get('/download/setup');
    assert.equal(r.headers.get('location'), 'https://github.com/facuga7van/villagent/releases/latest');
    assert.equal((await get('/download/info')).status, 502);
  } finally { globalThis.fetch = realFetch; delete globalThis.caches; }
});

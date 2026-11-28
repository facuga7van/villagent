// The landing's Worker: static assets, plus /download/* (run_worker_first in wrangler.jsonc sends only those here).
//   /download/setup, /download/portable: a 302 to that file of the latest GitHub release (the names carry the version)
//   /download/info: { version, files: { setup: { name, size }, portable: { name, size } } } for the page to show sizes
// The release is read from the GitHub API and kept 10 minutes in the colo's cache (the unauthenticated API allows 60
// requests an hour per IP). When GitHub can't be reached, the downloads fall back to the releases page.
const REPO = 'facuga7van/villagent';
const RELEASES = `https://github.com/${REPO}/releases/latest`;
const PICK = { setup: /^Villagent-Setup-[\d.]+\.exe$/, portable: /^Villagent-[\d.]+-portable\.exe$/ };
const TTL = 600;

export async function latest(fetcher = fetch) {
  const res = await fetcher(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'villagent-site' },
  });
  if (!res.ok) throw new Error(`github ${res.status}`);
  const r = await res.json(), files = {};
  for (const [k, re] of Object.entries(PICK)) {
    const a = r.assets?.find((x) => re.test(x.name));
    if (a) files[k] = { name: a.name, size: a.size, url: a.browser_download_url };
  }
  return { version: r.tag_name, files };
}

async function cached(req, ctx) {
  const cache = caches.default, key = new Request(new URL('/download/__release', req.url));
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const info = await latest();
  ctx.waitUntil(cache.put(key, Response.json(info, { headers: { 'cache-control': `public, max-age=${TTL}` } })));
  return info;
}

export default {
  async fetch(req, env, ctx) {
    const what = new URL(req.url).pathname.match(/^\/download\/(setup|portable|info)\/?$/)?.[1];
    if (!what) return env.ASSETS.fetch(req);
    const info = await cached(req, ctx).catch(() => null);
    if (what === 'info') {
      if (!info) return Response.json({ error: 'unavailable' }, { status: 502 });
      const files = Object.fromEntries(Object.entries(info.files).map(([k, f]) => [k, { name: f.name, size: f.size }]));
      return Response.json({ version: info.version, files }, { headers: { 'cache-control': `public, max-age=${TTL}` } });
    }
    return Response.redirect(info?.files[what]?.url ?? RELEASES, 302);
  },
};

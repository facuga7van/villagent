// The landing runs the app's own village scene (src/renderer/scene/scene.js) on a fake model: the same generator,
// villagers, growth, ambience and art code as Villagent. Three bits of sprites.js are swapped at build time: art comes
// from the site's atlas (src/atlas.js) and the m5x7 font from public/fonts (the page's own copy, one download). A swap that no longer matches
// fails the build, so an app refactor can't ship a broken landing silently.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const SWAPS = [
  ["const ASSETS = new URL('../../../assets/', import.meta.url);",
    "import { pngOf as __pngOf } from '/src/atlas.js';"],
  ['const pngOf = (rel) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = new URL(rel, ASSETS).href; });',
    'const pngOf = __pngOf;'],
  ["new URL('fonts/m5x7.ttf', ASSETS).href", "new URL(import.meta.env.BASE_URL + 'fonts/m5x7.woff2', location.href).href"],
];

// the scene never draws a villager under 24 DIP (src/shared/scale.js); a phone's stage would then only show part of the
// town, so the site may lower that floor (town.js sets it on small screens): the whole island stays in view
const SCALE_SWAPS = [["const FLOOR_DIP = 24;", "const FLOOR_DIP = globalThis.__villagentFloorDip ?? 24;"]];
// the villager tooltip names its app shortcut (Ctrl+2); in a browser Ctrl+2 switches tabs, so the page leaves it out
const SCENE_SWAPS = [["+ (n ? ` · Ctrl+${n}` : '')", '']];
const swap = (code, list, file) => {
  for (const [from, to] of list) {
    if (!code.includes(from)) throw new Error(`villagent-engine: ${file} changed, update the swap for: ${from}`);
    code = code.replace(from, to);
  }
  return code;
};

const engine = {
  name: 'villagent-engine',
  enforce: 'pre',
  transform(code, id) {
    const f = id.replace(/\\/g, '/');
    if (f.endsWith('/src/renderer/scene/sprites.js')) return swap(code, SWAPS, 'sprites.js');
    if (f.endsWith('/src/shared/scale.js')) return swap(code, SCALE_SWAPS, 'scale.js');
    if (f.endsWith('/src/renderer/scene/scene.js')) return swap(code, SCENE_SWAPS, 'scene.js');
    return null;
  },
};

// dist/version.json names the commit this build came from, so the wampaland ops panel can tell whether the live landing
// is current (panel decisiones.md §19.6). A dirty tree (in what the landing builds from) still names HEAD, with
// sucio: true. public/_headers keeps it out of every cache.
const version = {
  name: 'villagent-version',
  apply: 'build',
  generateBundle() {
    const git = (...a) => execFileSync('git', a, { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8' }).trim();
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({
      commit: git('rev-parse', 'HEAD'), mensaje: git('log', '-1', '--format=%s'), fecha: new Date().toISOString(),
      sucio: git('status', '--porcelain', '--', '.', '../src', '../assets') !== '',
    }) });
  },
};

export default defineConfig({
  plugins: [engine, version],
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  build: { target: 'es2022', assetsInlineLimit: 0 },
});

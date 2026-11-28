// sprites.js's pngOf(rel) on the site: every file comes out of art/atlas.png (or its own PNG, atlas.json says which) as a
// canvas of its own, so the scene draws and copies it like the original image. A file the atlas lacks: null (the scene's
// procedural stand-in), exactly what a missing file does in the app.
const base = new URL(`${import.meta.env.BASE_URL}art/`, location.href);
const png = (name) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = new URL(name, base).href; });

let ready = null;
const load = () => (ready ??= fetch(new URL('atlas.json', base)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  .then(async (map) => ({ map, sheets: new Map(await Promise.all([...new Set(Object.values(map).filter((v) => typeof v === 'string'))].map(async (n) => [n, await png(n)]))) })));

export async function pngOf(rel) {
  const { map, sheets } = await load(), at = map[rel];
  if (!at || rel === '@atlas') return null;
  if (typeof at === 'string') return sheets.get(at);
  const img = sheets.get(map['@atlas']);
  if (!img) return null;
  const [x, y, w, h] = at, c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return c;
}

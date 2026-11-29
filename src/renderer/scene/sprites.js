// The ONLY module that knows about art (plan Tasks 15/17). It reads assets/manifest.json (coordinates and names),
// loads the Sunnyside World sheets (gitignored, assets/sunnyside/) and the m5x7 font, and draws by name on a canvas
// in LOGICAL pixels (scene.js blits that canvas at an integer scale). Never scales or rotates a sprite: only a
// horizontal mirror and palette swaps inside the pack's colors (visual-direction §4.5).
// A key whose art is missing (a clone without the pack) gets a procedural stand-in and ONE console warning.
import M from '../../../assets/manifest.json' with { type: 'json' };
import { SPRITES as GLYPHS, BANG, BANG_BUBBLE } from '../glyphs.js';
import { sizer, blueprint, paints } from '../../shared/village/sizes.js';
import { filesOf } from '../../shared/sheets.js';
import { themeOf, sceneColor, graded } from '../../shared/themes.js';
import { PROPS as THEME_PROPS } from '../../shared/themes/props.js';
import { greyHair, hairColors, shadowOf, stoop, cane, feathers, STOOPS, MARKS, OLD } from '../../shared/aging.js';

const ASSETS = new URL('../../../assets/', import.meta.url);
const INK = '#181425'; // the pack's outline color
const warned = new Set();
const warn = (k) => { if (!warned.has(k)) { warned.add(k); console.warn(`aldea art: falta ${k}, uso el reemplazo procedural`); } };

// a name's size (Task 48): manifest sprites and strips, building recipes (sizes.js, the generator's own measure);
// 'house' = the Task 15 house with its ridge trim; an unknown name: 16x16 and one warning, never a throw
const known = sizer(M);
export function sizeOf(name) {
  if (name === 'house') { const s = M.sprites[`house.${M.roofs['#E69F00'].roof}`]; return { w: s.w, h: s.h + 3, foot: s.h + 3, footprint: null }; }
  const s = known(name);
  if (s) return s;
  warn(name);
  return { w: 16, h: 16, foot: 16, footprint: null };
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pngOf = (rel) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = new URL(rel, ASSETS).href; });
const hex = (s) => parseInt(s.slice(1), 16);

// palette swap: every pixel within 3 per channel of a key takes its value (the pack has off-by-one twins: #e8ad7d/#e8ac7d);
// r = only that rect of the canvas
function swap(c, map, r = { x: 0, y: 0, w: c.width, h: c.height }) {
  const keys = Object.entries(map).map(([a, b]) => [hex(a), hex(b)]);
  if (!keys.length) return c;
  const x = c.getContext('2d'), d = x.getImageData(r.x, r.y, r.w, r.h), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    for (const [a, b] of keys) {
      if (Math.abs(p[i] - (a >> 16)) <= 3 && Math.abs(p[i + 1] - ((a >> 8) & 255)) <= 3 && Math.abs(p[i + 2] - (a & 255)) <= 3) {
        p[i] = b >> 16; p[i + 1] = (b >> 8) & 255; p[i + 2] = b & 255; break;
      }
    }
  }
  x.putImageData(d, r.x, r.y);
  return c;
}

// every pixel within 3 per channel of one of these colors goes transparent
function erase(c, colors) {
  const keys = colors.map(hex), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] && keys.some((k) => Math.abs(p[i] - (k >> 16)) <= 3 && Math.abs(p[i + 1] - ((k >> 8) & 255)) <= 3 && Math.abs(p[i + 2] - (k & 255)) <= 3)) p[i + 3] = 0;
  }
  x.putImageData(d, 0, 0);
  return c;
}

// dormido: every color one step down its ENDESGA 32 ramp (the pack's palette). A remap, never alpha or a filter
const RAMPS = [
  ['#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425'],
  ['#e8b796', '#e4a672', '#c28569', '#b86f50', '#733e39', '#3e2731', '#181425'],
  ['#ead4aa', '#e4a672', '#d77643', '#be4a2f', '#733e39'],
  ['#fee761', '#feae34', '#f77622', '#be4a2f', '#733e39'],
  ['#f6757a', '#e43b44', '#a22633', '#3e2731'],
  ['#ff0044', '#a22633'],
  ['#b55088', '#68386c', '#3e2731'],
  ['#2ce8f5', '#0099db', '#124e89', '#262b44'],
  ['#63c74d', '#3e8948', '#265c42', '#193c3e', '#181425'],
];
const EDG32 = [...new Set(RAMPS.flat())].map(hex);
const DOWN = new Map(RAMPS.flatMap((r) => r.slice(0, -1).map((c, i) => [hex(c), hex(r[i + 1])])));
function dim(c) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), p = d.data, memo = new Map();
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const k = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    if (!memo.has(k)) {
      let best = EDG32[0], bd = Infinity; // the pack color's place in EDG32 (its off-palette tones snap to the nearest)
      for (const e of EDG32) { const dd = ((e >> 16) - p[i]) ** 2 + (((e >> 8) & 255) - p[i + 1]) ** 2 + ((e & 255) - p[i + 2]) ** 2; if (dd < bd) { bd = dd; best = e; } }
      memo.set(k, DOWN.get(best) ?? best);
    }
    const v = memo.get(k);
    p[i] = v >> 16; p[i + 1] = (v >> 8) & 255; p[i + 2] = v & 255;
  }
  x.putImageData(d, 0, 0);
  return c;
}

// every pixel's color through fn(#rrggbb) -> #rrggbb, once per color (Task 52's moment and season, stream x's theme:
// shared/themes.js sceneColor)
function paint(c, fn) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), p = d.data, memo = new Map();
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const k = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    if (!memo.has(k)) memo.set(k, hex(fn(`#${k.toString(16).padStart(6, '0')}`)));
    const v = memo.get(k);
    p[i] = v >> 16; p[i + 1] = (v >> 8) & 255; p[i + 2] = v & 255;
  }
  x.putImageData(d, 0, 0);
  return c;
}

// the pixels of c inside r whose color in `from` (the same building before any remap) is within 3 of a key of map take
// its value: a window's glass lit (Task 52's lamps at night, stream x's ember windows), whatever the moment did to it
function lightUp(c, from, r, map) {
  const keys = Object.entries(map).map(([a, b]) => [hex(a), hex(b)]);
  const x = c.getContext('2d'), d = x.getImageData(r.x, r.y, r.w, r.h), p = d.data, q = from.getContext('2d').getImageData(r.x, r.y, r.w, r.h).data;
  for (let i = 0; i < p.length; i += 4) {
    if (!q[i + 3]) continue;
    const k = keys.find(([a]) => Math.abs(q[i] - (a >> 16)) <= 3 && Math.abs(q[i + 1] - ((a >> 8) & 255)) <= 3 && Math.abs(q[i + 2] - (a & 255)) <= 3);
    if (k) { p[i] = k[1] >> 16; p[i + 1] = (k[1] >> 8) & 255; p[i + 2] = k[1] & 255; }
  }
  x.putImageData(d, r.x, r.y);
  return c;
}
const LAMP = { '#181425': '#fee761' }; // classic: a lamp behind the dark glass
// the aging feature: a villager writing its memories inside (compacting) lights its glass, by its day tones, at any moment
const MEMORIES = { '#262b44': '#fee761' }; // the kit's glass (8x4 of #262b44 in each window)

// stream b-themes: snow on a roof (theme.roofSnow), drawn on the building before its grade: from each column's top outline
// px, `depth` px of snow (#fbfdff, its lowest px #c3cfe0: the theme's anchors give both their colors per moment, the moon's
// at night) with a lumpy lower edge and a few clumps under it; it stops at the first clear px (a roof's rounded side, an
// eave), so it lies on the roof and never past it; the dark px (the outline, the tiles' grooves) stay
const LUMP = [0, 1, 2, 2, 1, 0, -1, -2, -2, -1, 1, 3, 3, 2, 0, -1, 0, 2, 1, -1];
const SNOW_LIT = [0xfb, 0xfd, 0xff], SNOW_EDGE = [0xc3, 0xcf, 0xe0];
function roofSnow(c, depth) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), p = d.data, W = c.width, H = c.height;
  for (let X = 0; X < W; X++) {
    let y = 0;
    while (y < H && !p[(y * W + X) * 4 + 3]) y++;
    const n = depth + LUMP[X % LUMP.length], clump = X % 7 === 3 ? n + 2 : 0;
    for (let k = 1; k <= Math.max(n, clump) && y + k < H; k++) {
      const i = ((y + k) * W + X) * 4;
      if (!p[i + 3]) break;
      if (k > n && k < clump) continue;   // a clump: one px of snow under the edge
      if (0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2] < 80) continue;   // v2: the roof's outline and grooves show through (its silhouette)
      [p[i], p[i + 1], p[i + 2]] = k === n || k === clump ? SNOW_EDGE : SNOW_LIT;
    }
  }
  x.putImageData(d, 0, 0);
  return c;
}

// the z z z glyphs, hand-drawn on the grid (visual-direction §6.3): 5x5, 4x4, 3x3
const ZEES = [['#####', '...#.', '..#..', '.#...', '#####'], ['####', '..#.', '.#..', '####'], ['###', '.#.', '###']];

// ---- procedural stand-ins (dev only: a clone without the pack still runs) ----
function block(w, h, fill) {
  const c = canvas(w, h), x = c.getContext('2d');
  x.fillStyle = INK; x.fillRect(0, 0, w, h);
  x.fillStyle = fill; x.fillRect(1, 1, w - 2, h - 2);
  return c;
}
function glyph(name, color) { // the strip's 7x7 glyphs, same grid
  const rows = GLYPHS[name], c = canvas(rows[0].length + 2, rows.length + 2), x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, i) => { if (ch === '#') { x.fillStyle = INK; x.fillRect(i, y, 3, 3); } }));
  x.fillStyle = color;
  rows.forEach((r, y) => [...r].forEach((ch, i) => { if (ch === '#') x.fillRect(i + 1, y + 1, 1, 1); }));
  return c;
}
function figureStrip(frames, f, a) { // a 10x18 villager per frame, at the manifest's anchor
  const c = canvas(f.w * frames, f.h), x = c.getContext('2d');
  for (let i = 0; i < frames; i++) {
    const ox = i * f.w + a.x - 5, oy = a.y - 18 - (i % 2);
    x.drawImage(block(10, 10, '#3a4466'), ox, oy + 8);
    x.drawImage(block(8, 8, '#e8b796'), ox + 1, oy + 1);
  }
  return c;
}
function goblinStrip(frames, f, a) { // the apprentice without its strips: a green head over a light body, 16x11 at the anchor
  const c = canvas(f.w * frames, f.h), x = c.getContext('2d');
  for (let i = 0; i < frames; i++) {
    x.drawImage(block(8, 5, '#c0cbdc'), i * f.w + a.x - 4, a.y - 5);
    x.drawImage(block(12, 7, '#3e8948'), i * f.w + a.x - 6, a.y - 11);
  }
  return c;
}

let fontReady = false;
const texts = new Map();

// missing = draw as if the pack weren't there (ALDEA_ART=missing): the procedural stand-ins everywhere
export async function load({ missing = false } = {}) {
  const img = missing ? async () => null : pngOf;
  const font = new FontFace('m5x7', `url(${new URL('fonts/m5x7.ttf', ASSETS).href})`);
  // every file the scene uses, loaded up front (a frame never waits on the disk): filesOf's list, the same one the
  // build stages (Task 18), so loading and packaging can't drift
  const entries = filesOf(M);
  const [files] = await Promise.all([
    Promise.all(entries.map(async (e) => [e.file, await img(e.file)])).then((e) => new Map(e)),
    font.load().then((f) => { document.fonts.add(f); fontReady = true; }, () => warn('fonts/m5x7.ttf')),
  ]);
  const sheets = Object.fromEntries(Object.entries(M.sheets).map(([k, p]) => [k, files.get(M.root + p)]));
  // by manifest path, as art() reads the figure and goblin strips
  const layers = new Map(entries.map((e) => [e.key, files.get(e.file)]));
  return art(sheets, layers, missing);
}

function art(sheets, layers, missing) {
  const cache = new Map();
  const memo = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };
  // Task 52: the moment's light and the season's crowns (manifest ambience), applied to every static sprite through lit()
  const AMB = M.ambience ?? { moments: {}, seasons: {} };
  let moment = 'day', season = 'summer', theme = themeOf('classic');
  // tree: the sprite's name when it is a tree (its crown takes the season's map; spec.trees: only those, the evergreens stay)
  // who 'building': a graded theme's building step (shared/themes.js: no band, no snow, quieter roofs). A theme with
  // crowns false (winter: its snow is in the grade) never takes the season's crowns
  const lit = (src, key, tree = null, who = 'world') => {
    const spec = tree && theme.crowns !== false && AMB.seasons[season], crowns = spec && (!spec.trees || spec.trees.includes(tree)) ? spec.crowns : null;
    const light = AMB.moments[moment] ?? {};
    if (!theme.grade && !crowns && !Object.keys(light).length) return src;
    // stream x: the season's crowns, then the theme's grade and its moment (shared/themes.js sceneColor)
    return memo(`${key}@${moment}@${tree ? season : ''}`, () => paint(copy(src), (h) => sceneColor(theme, h, { light, crowns, moment, who })));
  };

  // a manifest sprite as its own canvas (so swaps and dims never touch the sheet)
  const sprite = (name) => memo(`s:${name}`, () => {
    const s = M.sprites[name], sh = s && sheets[s.sheet];
    if (!sh) { warn(name); return block(s?.w ?? 12, s?.h ?? 12, '#8b9bb4'); }
    const c = canvas(s.w, s.h);
    c.getContext('2d').drawImage(sh, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
    return c;
  });
  const whole = (name, fallback) => memo(`w:${name}`, () => {
    const sh = sheets[name];
    if (!sh) { warn(name); return fallback(); }
    const c = canvas(sh.width, sh.height);
    c.getContext('2d').drawImage(sh, 0, 0);
    return c;
  });

  // villager strips: base + hair + tools, the skin swap, optionally dimmed. variant = { hair, skin } indexes, and the aging
  // feature's age (0..4: the hair greyed by stage, at 4 hunched with a cane) and marks (its compactions: feathers, MARKS at most)
  const H = M.human, F = H.frame, A = H.anchor;
  const strip = (v, anim, dimmed = false) => memo(`c:${v.hair}:${v.skin}:${anim}:${dimmed}:${v.age ?? 0}:${Math.min(MARKS, v.marks ?? 0)}${cm()}`, () => {
    const a = H.anims[anim];
    if (dimmed) return dim(copy(strip(v, anim)));
    const named = H.layers.filter((l) => !(a.noTools && l === 'tools')).map((l) => [l, layers.get(a.path.replace('{layer}', l.replace('{hair}', H.hairs[v.hair])))]);
    const files = named.map(([, f]) => f);
    if (!files[0]) { warn(a.path.replace('{layer}', 'base')); return figureStrip(a.frames, F, A); }
    const c = canvas(F.w * a.frames, F.h), x = c.getContext('2d');
    // a.erase: colors only the effects use in the base layer (MINING's swoosh and sparks), dropped before the rest
    x.drawImage(a.erase ? erase(copy(files[0]), a.erase) : files[0], 0, 0);
    for (const [l, f] of named.slice(1)) if (f) x.drawImage(l === '{hair}' && v.age ? pixels(copy(f), (d) => greyHair(d, v.age, hairPalette(v.hair), hairLayer(v.hair, anim)?.keep)) : f, 0, 0);
    if ((v.age === OLD && STOOPS.has(anim)) || v.marks) pixels(c, (d) => {
      if (v.age === OLD && STOOPS.has(anim)) { stoop(d, F.w, A.y); cane(d, F.w, A.x, A.y); }
      feathers(d, F.w, v.marks ?? 0);
    });
    return chars(swap(c, H.skins[v.skin] ?? {}));
  });
  // a hair style's palette: the colors of its every anim's strip together, so each greys the same in all of them
  // and each anim's forehead shadow (aging.js shadowOf: the skin the hair layer paints over the eyes, never greyed)
  const SKINS = [...new Set(H.skins.flatMap((s) => Object.keys(s)))];
  const dataOf = (f) => { const c = copy(f); return c.getContext('2d').getImageData(0, 0, c.width, c.height); };
  const hairLayer = (h, anim) => memo(`hl:${h}:${anim}`, () => {
    const a = H.anims[anim], hf = layers.get(a.path.replace('{layer}', H.hairs[h])), bf = layers.get(a.path.replace('{layer}', 'base'));
    if (!hf || !bf) return null;
    const img = dataOf(hf);
    return { img, keep: shadowOf(img, dataOf(bf), SKINS) };
  });
  const hairPalette = (h) => memo(`hp:${h}`, () => hairColors(Object.keys(H.anims).map((a) => hairLayer(h, a)).filter(Boolean)));
  // a shared/aging.js pixel op on a canvas: its ImageData in, back out
  const pixels = (c, fn) => { const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height); fn(d); x.putImageData(d, 0, 0); return c; };
  const copy = (src) => { const c = canvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; };
  // villagers and what they carry, animals (who 'animal'): a graded theme (shared/themes.js graded) gives them only its
  // ambient light and part of the moment's, never its hue remap, so they stand in the same light; their copies are per
  // moment (cm: the key's @moment@). Never the "!" bubble nor the attention orange (bang(), icon(), TONES never come here)
  const chars = (c, who = 'char') => (theme.grade ? paint(c, (h) => graded(theme, h, moment, who)) : c);
  const cm = () => (theme.grade ? `@${moment}@` : '');
  // a theme's own prop (shared/themes/props.js): its frames side by side, the ENDESGA layer (recolored like the pack)
  // and the glow layer (raw: embers, flames, crystals, mushrooms light the night); "~night|day" (stream b-themes: winter's
  // lamps) glows at dusk and night, by day its ENDESGA color
  const themeProp = (name) => memo(`tpp:${name}${cm()}`, () => {
    const P = THEME_PROPS[name], frames = P.frames ?? [P.rows], w = frames[0][0].length, h = frames[0].length, dark = moment === 'dusk' || moment === 'night';
    const base = canvas(w * frames.length, h), glow = canvas(w * frames.length, h), b = base.getContext('2d'), g = glow.getContext('2d');
    frames.forEach((rows, f) => rows.forEach((r, y) => [...r].forEach((ch, x) => {
      let c = P.pal[ch];
      if (!c) return;
      if (c[0] === '~') { const [night, day] = c.slice(1).split('|'); c = dark ? `!${night}` : day; }
      if (!c) return;   // '~night|': nothing by day (a lantern's glow on the ground)
      const to = c[0] === '!' ? g : b;
      to.fillStyle = c[0] === '!' ? (theme.grade ? graded(theme, c.slice(1), moment, 'glow') : c.slice(1)) : c;
      to.fillRect(f * w + x, y, 1, 1);
    })));
    return { base, glow, w, h, frames: frames.length };
  });
  // stream b-themes v3: a theme's rim light (theme.rim[moment] = { color, on: a name regex }: embrujado's low dusk sun on
  // trunks and crowns): every solid px whose west neighbor in its frame is clear and east one solid (a 1 px twig stays a
  // silhouette) takes the color, raw (it is the light).
  // Mirrored (flip), the east edge of the source (it lands west)
  const rimmed = (name) => { const R = theme.rim?.[moment]; return !!R && memo(`rimre:${R.on}`, () => new RegExp(R.on)).test(name); };
  const rimOf = (src, key, fw, flip) => memo(`rim:${key}:${flip ? 'e' : 'w'}${cm()}`, () => {
    const c = canvas(src.width, src.height), x = c.getContext('2d'), d = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
    const o = x.createImageData(src.width, src.height), p = o.data, W = src.width, rgb = hex(theme.rim[moment].color), dx = flip ? 1 : -1;
    for (let Y = 0; Y < src.height; Y++) for (let X = 0; X < W; X++) {
      const k = (Y * W + X) * 4, n = X + dx, edge = n < 0 || n >= W || Math.floor(n / fw) !== Math.floor(X / fw) || !d[(Y * W + n) * 4 + 3];
      const m = X - dx, back = m >= 0 && m < W && Math.floor(m / fw) === Math.floor(X / fw) && d[(Y * W + m) * 4 + 3];   // 1 px twigs stay dark
      if (d[k + 3] && edge && back) { p[k] = rgb >> 16; p[k + 1] = (rgb >> 8) & 255; p[k + 2] = rgb & 255; p[k + 3] = 255; }
    }
    x.putImageData(o, 0, 0);
    return c;
  });
  // a strip's 1 px outline in `color`: every clear pixel with a solid 4-neighbor in the same frame (drawn under the
  // strip itself, so only the ring shows)
  const ring = (v, anim, dimmed, color) => memo(`r:${v.hair}:${v.skin}:${anim}:${dimmed}:${v.age ?? 0}:${Math.min(MARKS, v.marks ?? 0)}:${color}${cm()}`, () => {
    const src = strip(v, anim, dimmed), w = src.width, h = src.height, c = copy(src), x = c.getContext('2d');
    const d = x.getImageData(0, 0, w, h), p = d.data, on = (X, Y) => p[(Y * w + X) * 4 + 3] > 0;
    const out = new Uint8Array(w * h), rgb = [hex(color) >> 16, (hex(color) >> 8) & 255, hex(color) & 255];
    for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
      if (on(X, Y)) continue;
      const f = X % F.w; // the frame's own columns: a ring never bleeds into the next frame
      out[Y * w + X] = (f > 0 && on(X - 1, Y)) || (f < F.w - 1 && on(X + 1, Y)) || (Y > 0 && on(X, Y - 1)) || (Y < h - 1 && on(X, Y + 1));
    }
    for (let i = 0; i < out.length; i++) { const k = i * 4; if (out[i]) { [p[k], p[k + 1], p[k + 2]] = rgb; p[k + 3] = 255; } else p[k + 3] = 0; }
    x.putImageData(d, 0, 0);
    return c;
  });

  // draw a frame of a strip whose frame is fw x fh with its anchor at (x, y), mirrored when flip
  function frameAt(ctx, src, i, fw, fh, ax, ay, x, y, flip) {
    if (!flip) return ctx.drawImage(src, i * fw, 0, fw, fh, x - ax, y - ay, fw, fh);
    // mirrored, the anchor column stays on x: column u lands on (left + fw - 1 - u)
    const left = x - fw + 1 + ax;
    ctx.save();
    ctx.translate(left + fw, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(src, i * fw, 0, fw, fh, 0, y - ay, fw, fh);
    ctx.restore();
  }

  // text in m5x7 at its native 16 px (1 font pixel = 1 logical px), thresholded: never an antialiased fringe.
  // y = the baseline; outline = a 1 px ring in `outline` around every glyph pixel
  const BASE = 12;
  function textCanvas(s, color, outline) {
    return memo(`t:${s}:${color}:${outline}`, () => {
      const m = canvas(1, 1).getContext('2d');
      m.font = '16px m5x7';
      const tw = Math.ceil(m.measureText(s).width), c = canvas(tw + 4, 18), x = c.getContext('2d');
      c.tw = tw;
      x.font = '16px m5x7'; x.fillStyle = color; x.textBaseline = 'alphabetic';
      x.fillText(s, 2, BASE + 1);
      const d = x.getImageData(0, 0, c.width, c.height), p = d.data, on = new Uint8Array(c.width * c.height);
      for (let i = 0; i < on.length; i++) on[i] = p[i * 4 + 3] >= 128;
      const [r, g, b] = [hex(color) >> 16, (hex(color) >> 8) & 255, hex(color) & 255];
      const [or, og, ob] = outline ? [hex(outline) >> 16, (hex(outline) >> 8) & 255, hex(outline) & 255] : [];
      for (let i = 0; i < on.length; i++) {
        const k = i * 4;
        if (on[i]) { p[k] = r; p[k + 1] = g; p[k + 2] = b; p[k + 3] = 255; continue; }
        const X = i % c.width, Y = (i / c.width) | 0;
        const near = outline && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => on[(Y + dy) * c.width + X + dx] && X + dx >= 0 && X + dx < c.width);
        if (near) { p[k] = or; p[k + 1] = og; p[k + 2] = ob; p[k + 3] = 255; } else p[k + 3] = 0;
      }
      x.putImageData(d, 0, 0);
      return c;
    });
  }

  // a white pack box of any size from its 3x3 slices (edges tiled, the last tile cropped); hi = its fill flashed yellow
  // tones of the white box: attn is orange (its fill on --attn, its highlight one step up), attnHi its flash a step down
  const TONES = { plain: {}, attn: { '#c0cbdc': '#feae34', '#ffffff': '#fee761' }, attnHi: { '#c0cbdc': '#f77622', '#ffffff': '#feae34' } };
  function box(ctx, x, y, w, h, tone = 'plain') {
    const s = (k) => (tone !== 'plain' && sheets[`box.${k}`] ? memo(`${tone}:${k}`, () => swap(copy(sheets[`box.${k}`]), TONES[tone])) : sheets[`box.${k}`]);
    if (!s('c')) { warn('box'); ctx.fillStyle = INK; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2); return; }
    const tile = (k, X, Y, W, H) => { for (let i = 0; i < W; i += 3) for (let j = 0; j < H; j += 3) ctx.drawImage(s(k), 0, 0, Math.min(3, W - i), Math.min(3, H - j), X + i, Y + j, Math.min(3, W - i), Math.min(3, H - j)); };
    tile('c', x + 3, y + 3, w - 6, h - 6);
    tile('tc', x + 3, y, w - 6, 3); tile('bc', x + 3, y + h - 3, w - 6, 3);
    tile('lc', x, y + 3, 3, h - 6); tile('rc', x + w - 3, y + 3, 3, h - 6);
    ctx.drawImage(s('tl'), x, y); ctx.drawImage(s('tr'), x + w - 3, y); ctx.drawImage(s('bl'), x, y + h - 3); ctx.drawImage(s('br'), x + w - 3, y + h - 3);
  }

  const roof = (color) => M.roofs[color] ?? M.roofs['#E69F00'];
  const house = (color) => memo(`h:${color}`, () => {
    const r = roof(color), body = sprite(`house.${r.roof}`), cap = sprite(`cap.${r.roof}`);
    const c = canvas(body.width, body.height + 3), x = c.getContext('2d');
    x.drawImage(body, 0, 3);
    x.drawImage(cap, 0, 0); // the ridge trim sits 3 px into the roof's peak
    return r.swap ? swap(c, r.swap) : c;
  });

  const smokeImg = () => whole('smoke', () => block(15 * M.strips.smoke.frames, 37, '#c0cbdc')); // the pack's own whites: grey smoke vanished on the grass
  const icon = (name) => memo(`i:${name}`, () => {
    const fb = { attn: () => glyph('attn', '#feae34'), listo: () => glyph('listo', '#63c74d'), error: () => glyph('error', '#e43b44') }[name];
    return whole(name, fb ?? (() => block(8, 8, '#ffffff')));
  });
  // the pack box at 16x20 in the tone, its tail, the own "!" (ink and white), then a 1 px white rim around every opaque
  // pixel (4-neighbors): it reads over any roof, the orange one too
  const bang = (tone) => memo(`bang:${tone}`, () => {
    const B = BANG_BUBBLE, c = canvas(B.w, B.h), x = c.getContext('2d');
    box(x, B.box.x, B.box.y, B.box.w, B.box.h, tone);
    if (sheets.bubble) { const t = canvas(3, 3); t.getContext('2d').drawImage(sheets.bubble, 2, 6, 3, 3, 0, 0, 3, 3); x.drawImage(swap(t, { '#262b44': INK, ...TONES[tone] }), B.tail.x, B.tail.y); }
    BANG.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') { x.fillStyle = ch === 'o' ? INK : '#ffffff'; x.fillRect(B.glyph.x + i, B.glyph.y + j, 1, 1); } }));
    const d = x.getImageData(0, 0, B.w, B.h), p = d.data, solid = (X, Y) => X >= 0 && Y >= 0 && X < B.w && Y < B.h && p[(Y * B.w + X) * 4 + 3] > 0;
    const rim = [];
    for (let Y = 0; Y < B.h; Y++) for (let X = 0; X < B.w; X++) if (!solid(X, Y) && (solid(X - 1, Y) || solid(X + 1, Y) || solid(X, Y - 1) || solid(X, Y + 1))) rim.push([X, Y]);
    x.fillStyle = '#ffffff';
    for (const [X, Y] of rim) x.fillRect(X, Y, 1, 1);
    return c;
  });
  return {
    frame: F, anchor: A, hitbox: H.hitbox, figureH: H.figureH,
    hairs: H.hairs.length, skins: H.skins.length,
    frames: (anim) => H.anims[anim]?.frames ?? 1,
    tool: (name) => M.tools[name] ?? M.tools['*'],
    // outline: a color = the hovered villager's 1 px ring
    char(ctx, v, anim, i, x, y, flip, dimmed, outline) {
      const a = H.anims[anim];
      if (outline) frameAt(ctx, ring(v, anim, dimmed, outline), i % a.frames, F.w, F.h, A.x, A.y, x, y, flip);
      frameAt(ctx, strip(v, anim, dimmed), i % a.frames, F.w, F.h, A.x, A.y, x, y, flip);
    },
    // Task 70: a subagent's helper, the small goblin of tools/mini-goblin.mjs (anim: doing at the bench, walk in and
    // out), in its full colors: dimmed it read as a dark block (stream Q). It stays behind the villagers by its size
    // (11 px to their 18) and having no plate or bubbles
    apprentice(ctx, i, x, y, flip, anim = 'doing') {
      const g = M.goblin, a = g.anims[anim], raw = layers.get(a.path), src = raw && theme.grade ? memo(`ch:gob:${anim}${cm()}`, () => chars(copy(raw))) : raw;
      if (!raw) warn(a.path);
      frameAt(ctx, src ?? memo(`gob-fb:${anim}`, () => goblinStrip(a.frames, g.frame, g.anchor)), i % a.frames, g.frame.w, g.frame.h, g.anchor.x, g.anchor.y, x, y, flip);
    },
    // a prop or decoration with its foot line at y, centered on x
    size: sizeOf,
    // every strip these looks will draw, built now: the palette swaps never cost a frame later
    prewarm(looks) { for (const v of looks) { for (const a of Object.keys(H.anims)) strip(v, a); strip(v, 'idle', true); } },
    // raw: never remapped (a bench or tool a villager pulls out, a fire: they keep their colors at night)
    prop(ctx, name, x, y, flip, i = 0, raw = false) {
      if (name === 'eyes' && theme.eyes) name = theme.eyes;   // v2: a theme's own eyes in the dark (dim, small, blinking)
      const st = M.strips[name], tree = name.startsWith('tree.') ? name : null;
      if (THEME_PROPS[name]) {   // a theme's own tree takes the season's crowns like the pack's (none in a crowns: false theme)
        const t = themeProp(name), f = i % t.frames;
        frameAt(ctx, lit(t.base, `tp:${name}`, tree), f, t.w, t.h, t.w >> 1, t.h, x, y, flip);
        if (rimmed(name)) frameAt(ctx, rimOf(t.base, `tp:${name}`, t.w, flip), f, t.w, t.h, t.w >> 1, t.h, x, y, flip);
        return frameAt(ctx, t.glow, f, t.w, t.h, t.w >> 1, t.h, x, y, flip);
      }
      // a graded theme: animals, birds and what a villager pulls out take the characters' light; fire, eyes, glints stay lit
      if (theme.grade && (name.startsWith('animal.') || (raw && !/^(fire|eyes|glint|smoke)/.test(name)))) {
        const who = name.startsWith('animal.') || name === 'bird' ? 'animal' : 'char';
        if (st) { const src = memo(`ch:${st.sheet}${cm()}`, () => chars(copy(whole(st.sheet, () => block(st.w * st.frames, st.h, '#ffffff'))), who)); return frameAt(ctx, src, i % st.frames, st.w, st.h, st.w >> 1, st.foot ?? st.h, x, y, flip); }
        const c = memo(`ch:${name}${cm()}`, () => chars(copy(sprite(name)), who));
        return frameAt(ctx, c, 0, c.width, c.height, c.width >> 1, M.sprites[name]?.foot ?? c.height, x, y, flip);
      }
      if (st) {
        const src = whole(st.sheet, () => block(st.w * st.frames, st.h, '#ffffff'));
        frameAt(ctx, raw ? src : lit(src, `w:${st.sheet}`, tree), i % st.frames, st.w, st.h, st.w >> 1, st.foot ?? st.h, x, y, flip);
        if (!raw && rimmed(name)) frameAt(ctx, rimOf(src, `w:${st.sheet}`, st.w, flip), i % st.frames, st.w, st.h, st.w >> 1, st.foot ?? st.h, x, y, flip);
        return;
      }
      const s = M.sprites[name], c = raw ? sprite(name) : lit(sprite(name), `s:${name}`, tree);
      frameAt(ctx, c, 0, c.width, c.height, c.width >> 1, s?.foot ?? c.height, x, y, flip);
      if (!raw && rimmed(name)) frameAt(ctx, rimOf(sprite(name), `s:${name}`, c.width, flip), 0, c.width, c.height, c.width >> 1, s?.foot ?? c.height, x, y, flip);
    },
    // ground tiles and decorations, top-left; w/h/sx/sy = only that part of the tile (a path's grass fringe strip)
    tile(ctx, name, x, y, w, h, sx = 0, sy = 0) {
      if (!sheets[M.sprites[name]?.sheet]) { // no pack: the ground still reads as grass, dirt and cliff
        warn(name);
        const s = M.sprites[name] ?? { w: 16, h: 16 };
        ctx.fillStyle = /cliff/.test(name) ? '#733e39' : /^island/.test(name) ? '#63c74d' : /^path\.(top|bottom|left|right)/.test(name) ? '#3e8948' : /^(path|decal)/.test(name) ? '#c28569' : '#8b9bb4';
        return ctx.fillRect(x, y, w ?? s.w, h ?? s.h);
      }
      // stream b-themes: a theme's tile swap (winter: the empty fields under snow), pack colors -> pack colors before the grade
      const sw = theme.tiles && Object.entries(theme.tiles).find(([k]) => name.startsWith(k))?.[1];
      const c = lit(sw ? memo(`s:${name}@sw`, () => swap(copy(sprite(name)), sw)) : sprite(name), `s:${name}`);
      if (w === undefined) return ctx.drawImage(c, x, y);
      ctx.drawImage(c, sx, sy, Math.min(w, c.width - sx), Math.min(h, c.height - sy), x, y, Math.min(w, c.width - sx), Math.min(h, c.height - sy));
    },
    // a group color's roof kit (what a stamp's {roof} resolves to)
    roof: (color) => roof(color).roof,
    // a generated building o ({ name: bld.<recipe>.<roof>, wall, cross, door }) of a group `color`, its foot at y,
    // centered on x: the recipe's tiles drawn once into its own canvas, then the roof swap of the group color and the
    // door ramp of door.color (inside the door rects only; 'kit' keeps the red). No pack: the Task 15 block in its color
    // lamp: its windows lit (#fee761) at night, someone of its group awake; memories (the aging feature): someone compacts
    // inside, its windows and its door's transom lit at every moment
    building(ctx, o, color, x, y, lamp = false, memories = false) {
      const key = `b:${o.name}:${o.wall ?? ''}:${o.cross ?? ''}:${color}:${o.door?.color}`;
      const base = memo(key, () => {
        const bp = blueprint(M, o.name, { wall: o.wall, cross: o.cross, doorX: o.door ? o.door.x - o.x : 0 });
        if (!bp || !sheets.tiles) { const z = sizeOf(o.name); if (bp) warn('tiles'); return block(z.w, z.h, color ?? '#8b9bb4'); }
        const b = canvas(bp.w, bp.h), g = b.getContext('2d');
        for (const t of bp.tiles) g.drawImage(sheets.tiles, t.sx, t.sy, t.w, t.h, t.dx, t.dy, t.w, t.h);
        const p = paints(M, color, o.door?.color);
        swap(b, p.roof);
        for (const r of bp.doors) swap(b, p.door, r);
        b.windows = bp.windows;
        // the aging feature: what lights while someone compacts inside: the windows and each door's transom (its rect 2 px up);
        // a hut has no window rect: its wall band, where its own glass is (8x4 of #262b44, the door's transom when one is pasted)
        b.glass = bp.windows.length ? [...bp.windows, ...bp.doors.map((r) => ({ x: r.x, y: Math.max(0, r.y - 2), w: r.w, h: r.h + 2 }))] : [{ x: 0, y: Math.max(0, bp.h - 16), w: bp.w, h: Math.min(16, bp.h) }];
        return b;
      });
      // stream b-themes: a theme with roofSnow snows its roofs first
      // (v2: over about 55% of the roof: a flat's ridge and tiles above its 16 px wall, a hut's 30 px roof)
      const roofed = theme.roofSnow ? memo(`${key}@snow`, () => roofSnow(copy(base), Math.round(0.55 * (/^bld\.(hut|hut-door|mill)\./.test(o.name) ? 30 : base.height - 16)))) : base;
      let c = lit(roofed, key, null, 'building');
      // stream x: a theme with allLit has every window lit in its own tones, at every moment (the same lamps)
      // (its glass by its day tones: #262b44 and the ink, as the mockups lit them); classic keeps Task 52's lamp: the glass
      // the night made ink
      if (theme.allLit && base.windows?.length && (!theme.litAt || theme.litAt.includes(moment))) {   // litAt (v2): only at those moments
        const glow = { '#181425': theme.lit['#feae34'], '#262b44': theme.lit['#feae34'], ...theme.lit };
        c = memo(`${key}@${moment}@lamp`, () => { const k = copy(c); for (const r of base.windows) lightUp(k, base, r, glow); return k; });
      } else if (lamp && moment === 'night' && base.windows?.length) c = memo(`${key}@night@lamp`, () => { const k = copy(c); for (const r of base.windows) swap(k, LAMP, r); return k; });
      if (memories && base.glass?.length) c = memo(`${key}@${moment}@memories${theme.allLit ? '@all' : ''}${lamp ? '@lamp' : ''}`, () => { const k = copy(c); for (const r of base.glass) lightUp(k, base, r, MEMORIES); return k; });
      ctx.drawImage(c, x - (c.width >> 1), y - c.height);
    },
    house(ctx, color, x, y) { ctx.drawImage(house(color), x, y); },
    // stream x: the world theme every sprite is drawn in from now on (shared/themes.js): its copies of the old one dropped
    theme(id) {
      const t = themeOf(id);
      if (t === theme) return false;
      theme = t;
      for (const k of [...cache.keys()]) if (k.includes('@')) cache.delete(k);   // every graded copy is keyed @moment@
      return true;
    },
    themeId: () => theme.id,
    // Task 52: the light and the season every static sprite is drawn in from now on; the old moment's copies are dropped
    ambience(m, s) {
      if (m === moment && s === season) return false;
      for (const k of [...cache.keys()]) if (k.includes(`@${moment}@`)) cache.delete(k);
      moment = m; season = s;
      return true;
    },
    // the pack's wooden label, w wide (left + middle tiled + right), 13 px tall
    // (a graded theme: its wood in the scene's light, the characters' grade so the name on it still reads; the name and the
    // group square are drawn over it by scene.js, never graded)
    plate(ctx, x, y, w) {
      const P = (k) => (sheets[k] && theme.grade ? memo(`p:${k}${cm()}`, () => chars(copy(sheets[k]))) : sheets[k]);
      const l = P('plate.l'), m = P('plate.m'), r = P('plate.r');
      if (!l || !m || !r) { warn('plate'); ctx.drawImage(block(w, 13, '#c28569'), x, y); return; }
      for (let i = 4; i < w - 4; i += 16) ctx.drawImage(m, 0, 0, Math.min(16, w - 4 - i), 13, x + i, y, Math.min(16, w - 4 - i), 13);
      ctx.drawImage(l, x, y); ctx.drawImage(r, x + w - 4, y);
    },
    box,
    // the bubble tail: the pack's chat bubble's bottom two rows, kitbashed under a box
    // its rows 6-8 (the tail, cols 2-4) with the outline in the box's ink: they open the box's bottom edge
    tail(ctx, x, y, tone = 'plain') {
      if (!sheets.bubble) return;
      const t = memo(`tail:${tone}`, () => {
        const c = canvas(3, 3);
        c.getContext('2d').drawImage(sheets.bubble, 2, 6, 3, 3, 0, 0, 3, 3);
        return swap(c, { '#262b44': INK, ...TONES[tone] });
      });
      ctx.drawImage(t, x, y);
    },
    // the pack's white pointer (indicator.png), its tip at (x, y)
    pointer(ctx, x, y) {
      const p = sheets.pointer;
      if (!p) { warn('pointer'); ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 2, y - 3, 5, 2); return; }
      ctx.drawImage(p, x - (p.width >> 1), y - p.height + 1);
    },
    // white = the icon's light colors all white (the "!" on the orange attn bubble)
    icon(ctx, name, x, y, white = false) {
      ctx.drawImage(white ? memo(`iw:${name}`, () => swap(copy(icon(name)), { '#feae34': '#ffffff', '#fee761': '#ffffff' })) : icon(name), x, y);
    },
    iconSize: (name) => { const c = icon(name); return { w: c.width, h: c.height }; },
    // Task 50: the "!" bubble (glyphs.js BANG_BUBBLE), its top-left at (x, y); tone attn or attnHi (the flash)
    bang(ctx, x, y, tone = 'attn') { ctx.drawImage(bang(tone), x, y); },
    // stream b-themes v2: a theme's 1 px cool shadow under the "!" (theme.bangShadow[moment]: winter's bright snow, where its
    // white rim melts into the snow): its silhouette 1 px down and right, drawn before it, so the bubble's own pixels stay
    // byte-identical
    bangShadow(ctx, x, y) {
      const color = theme.bangShadow?.[moment];
      if (!color) return;
      const c = memo(`bsh:${color}`, () => { const k = copy(bang('attn')), g = k.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, k.width, k.height); return k; });
      ctx.drawImage(c, x + 1, y + 1);
    },
    smoke(ctx, i, x, y) { const s = M.strips.smoke; frameAt(ctx, smokeImg(), i % s.frames, s.w, s.h, s.w >> 1, s.h, x, y, false); },
    // the sleeper's "z z z": three hand-drawn z's (5, 4 and 3 px) with the pack's 1 px outline, in a shade of its grey
    // ramp (k = 0 big .. 2 small); (x, y) = top-left of the glyph
    zee(ctx, k, x, y, shade) {
      const c = memo(`z:${k}:${shade}`, () => {
        const rows = ZEES[k], w = rows[0].length, h = rows.length, z = canvas(w + 2, h + 2), g = z.getContext('2d');
        g.fillStyle = INK;
        rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') g.fillRect(i, j, 3, 3); }));
        g.fillStyle = shade;
        rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') g.fillRect(i + 1, j + 1, 1, 1); }));
        return z;
      });
      ctx.drawImage(c, x - 1, y - 1);
    },
    text(ctx, s, x, y, color, outline) { if (!fontReady) return; ctx.drawImage(textCanvas(s, color, outline), x - 2, y - BASE - 1); },
    textWidth(s) { if (!fontReady) return s.length * 6; return textCanvas(s, '#000000', null).tw; },
  };
}

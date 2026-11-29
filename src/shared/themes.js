// World themes (stream x). A theme is data (src/shared/themes/<id>.json):
//   grade    how every color is drawn: an OKLab step per color (graded below), the moment's step after it
//   lit      the window tones (#fee761 #feae34 #f77622) -> the theme's lit ones; allLit: every window always lit
//   ui       the theme.css roles it swaps (never --attn: the "!" orange is the same in every theme)
// Who takes what (sprites.js): the world (tiles, houses, trees, props, the hall plates' wood) the whole grade; villagers,
// animals and what they carry only its ambient light (no hue remap), so they stand in the same light; the "!", the check,
// the "z", every bubble, the plates' text and group square and the UI never. Classic: the manifest's ambience as it was
// (the season's crowns on the nearest ENDESGA 32, then the moment's map). Pure: no DOM; sprites.js memoizes per color.
import DF from './themes/dark-fantasy.json' with { type: 'json' };

export const EDG32 = ['#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425', '#e8b796', '#e4a672', '#c28569', '#b86f50', '#733e39',
  '#3e2731', '#ead4aa', '#d77643', '#be4a2f', '#fee761', '#feae34', '#f77622', '#f6757a', '#e43b44', '#a22633', '#ff0044', '#b55088', '#68386c',
  '#2ce8f5', '#0099db', '#124e89', '#63c74d', '#3e8948', '#265c42', '#193c3e'];

// classic = theme.css as it is, no grade: the app as it was
const CLASSIC_UI = { bg: '#181425', surface: '#262b44', border: '#3a4466', dim: '#5a6988', muted: '#8b9bb4', text: '#c0cbdc', strong: '#ffffff' };
export const THEMES = {
  classic: { id: 'classic', name: 'Clásico', ui: CLASSIC_UI },
  'dark-fantasy': { id: 'dark-fantasy', ...DF },
};
export const THEME_IDS = Object.keys(THEMES);
export const themeOf = (id) => THEMES[id] ?? THEMES.classic;

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
const E = EDG32.map(rgb), near = new Map();
export function nearest32(h) {
  if (!near.has(h)) {
    const c = rgb(h);
    let best = 0, bd = Infinity;
    E.forEach((e, i) => { const d = (e[0] - c[0]) ** 2 + (e[1] - c[1]) ** 2 + (e[2] - c[2]) ** 2; if (d < bd) { bd = d; best = i; } });
    near.set(h, EDG32[best]);
  }
  return near.get(h);
}

// the source color s as drawn: theme, then the season's crowns (tree crowns only) and the moment's light (both ENDESGA 32 maps)
export function sceneColor(theme, s, { light = {}, crowns = null, moment = 'day' } = {}) {
  const e = nearest32(s), x = crowns?.[e] ?? s;
  return theme.grade ? graded(theme, x, moment) : light[nearest32(x)] ?? x;
}

// does this theme recolor that kind of thing? scene: the world (tiles, houses, trees, props); character: villagers, animals
// and what they carry (its ambient light only); bang / attn: the "!" bubble and the attention orange, never
export const recolors = (theme, kind) => (kind === 'scene' || kind === 'character' ? !!theme.grade : false);

// the theme.css variables a theme sets (--attn, --attn-hi, --attn-lo, --listo, --error are never a theme's)
const VARS = { bg: '--bg', surface: '--surface', border: '--border', dim: '--dim', muted: '--muted', text: '--text', strong: '--text-strong' };
export const uiVars = (theme) => Object.fromEntries(Object.entries(VARS).map(([k, v]) => [v, theme.ui[k]]));

// ---- OKLab ----
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v) => { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); };
function lab(c) {
  const [r, g, b] = c.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function unlab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.round(gam(v)));
}
// ---- a graded theme (theme.grade): an OKLab step per color ----
// step g = { l: [mul, add], lcap, c, cap, hue, cast: [a, b], band }: L*mul + add, softly capped at lcap (tanh: bright paths
// and roofs compress, the darks stay); chroma *c, softly capped at cap (the loudest colors, the roofs, give the most, so
// nothing pops); the hue turned `hue` degrees; then the cast added (it tints the neutrals: wood, wool, stone never go grey).
// band [hue, width, lmul, cmul]: the colors within width degrees of hue (the grass) take lmul and cmul more, so the ground
// sits under what stands on it. castOut: the share of the cast the colors outside the band take (the band and the neutrals
// take it whole): the moon turns the ground and the stone violet, the wood stays a dark warm brown.
// grade = { world, moments: { <moment>: step }, ambient, animal, charMoment, glow }:
//   world    every pack color of the scene, then its moment's step (day: none)
//   char     villagers and what they carry: no hue remap, only the ambient step, then charMoment of the moment's
//   animal   the same with its own step (the ducks' yellow a touch quieter), else the ambient
//   glow     a theme prop's raw glow pixels (mushrooms, crystals, embers), toned down; no moment (they light the night)
function step(p, g) {
  if (!g) return p;
  const C = Math.hypot(p[1], p[2]), h = (Math.atan2(p[2], p[1]) * 180) / Math.PI, [bh, bw, bl, bc] = g.band ?? [0, -1, 1, 1];
  const inBand = C > 0.03 && Math.abs(((h - bh + 540) % 360) - 180) <= bw, [m, add] = g.l ?? [1, 0];
  const c = C * (g.c ?? 1) * (inBand ? bc : 1), k = C ? (g.cap ? g.cap * Math.tanh(c / g.cap) : c) / C : 0;
  const r = ((g.hue ?? 0) * Math.PI) / 180, a = (p[1] * Math.cos(r) - p[2] * Math.sin(r)) * k, b = (p[1] * Math.sin(r) + p[2] * Math.cos(r)) * k;
  const L = (p[0] * m + add) * (inBand ? bl : 1);
  const w = inBand || C <= 0.03 ? 1 : g.castOut ?? 1;
  return [g.lcap ? g.lcap * Math.tanh(L / g.lcap) : L, a + (g.cast?.[0] ?? 0) * w, b + (g.cast?.[1] ?? 0) * w];
}
export function graded(theme, h, moment = 'day', who = 'world') {
  const G = theme.grade, p = lab(rgb(h)), mo = G.moments?.[moment];
  if (who === 'glow') return hex(unlab(step(p, G.glow)));
  if (who === 'char' || who === 'animal') { const q = step(p, who === 'animal' ? G.animal ?? G.ambient : G.ambient), r = step(q, mo), t = G.charMoment ?? 1; return hex(unlab(q.map((v, i) => v + (r[i] - v) * t))); }
  return hex(unlab(step(step(p, G.world), mo)));
}

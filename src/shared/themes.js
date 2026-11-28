// World themes (stream x). A theme is data (src/shared/themes/<id>.json):
//   map32    each ENDESGA 32 color -> the theme's color (the design: the mockups' palettes.json)
//   table    every color the pack draws -> its theme color, an exact lookup (tools/theme-table.mjs writes it with
//            tableColor below: the anchor's theme color plus the source's own light offset, so the pack's shading stays)
//   lit      the window tones (#fee761 #feae34 #f77622) -> the theme's lit ones; allLit: every window always lit
//   ui       the theme.css roles it swaps (never --attn: the "!" orange is the same in every theme)
//   recolorCharacters  villagers, benches, tools, signs, fire take the table too (false: never recolored, as the manifest's
//            ambience.about says); the "!" bubble and the attention orange never, in any theme
// Composition with the time of day and the seasons (manifest ambience), per source color s, e = s's nearest ENDESGA 32:
//   classic  today's remap: the season's crowns on e, then the moment's map (day: s untouched)
//   a theme  the table first (t = table[s], else map32[e]; e = the OKLab anchor the table used for s, else the nearest);
//            then the crowns and the moment move e to e2 INSIDE ENDESGA 32,
//            and t moves by the same step in the theme's palette: t + map32[e2] - map32[e]. Day = the table exactly; at
//            night every shade keeps its offset from its neighbors (the pack's shading survives, the theme stays itself)
// Pure: no DOM. sprites.js applies it per pixel, memoized per color.
import DF from './themes/dark-fantasy.json' with { type: 'json' };

export const EDG32 = ['#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466', '#262b44', '#181425', '#e8b796', '#e4a672', '#c28569', '#b86f50', '#733e39',
  '#3e2731', '#ead4aa', '#d77643', '#be4a2f', '#fee761', '#feae34', '#f77622', '#f6757a', '#e43b44', '#a22633', '#ff0044', '#b55088', '#68386c',
  '#2ce8f5', '#0099db', '#124e89', '#63c74d', '#3e8948', '#265c42', '#193c3e'];

// classic = theme.css as it is, no table: the app as it was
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

// the theme's color for a source color, before any moment: exact, else its nearest ENDESGA 32's (classic: itself)
export const base = (theme, h) => theme.table?.[h] ?? theme.map32?.[nearest32(h)] ?? h;

// the source color s as drawn: theme, then the season's crowns (tree crowns only) and the moment's light (both ENDESGA 32 maps)
export function sceneColor(theme, s, { light = {}, crowns = null } = {}) {
  if (!theme.map32) { const e = nearest32(s), x = crowns?.[e] ?? s; return light[nearest32(x)] ?? x; }
  // the step is taken from the row the table took the color from (its OKLab anchor), else the nearest
  const e = theme.table?.[s] ? anchor(s) : nearest32(s), t = base(theme, s), e1 = crowns?.[e] ?? e, e2 = light[e1] ?? e1;
  if (e2 === e) return t;
  const a = rgb(theme.map32[e]), b = rgb(theme.map32[e2]), c = rgb(t);
  return hex(c.map((v, i) => v + b[i] - a[i]));
}

// does this theme recolor that kind of thing? scene: the world (tiles, houses, trees, props); character: villagers and what
// they carry, signs, fire (manifest ambience.about); bang / attn: the "!" bubble and the attention orange, never
export const recolors = (theme, kind) => (kind === 'scene' ? !!theme.map32 : kind === 'character' ? !!theme.recolorCharacters : false);

// the theme.css variables a theme sets (--attn, --attn-hi, --attn-lo, --listo, --error are never a theme's)
const VARS = { bg: '--bg', surface: '--surface', border: '--border', dim: '--dim', muted: '--muted', text: '--text', strong: '--text-strong' };
export const uiVars = (theme) => Object.fromEntries(Object.entries(VARS).map(([k, v]) => [v, theme.ui[k]]));

// ---- the table's formula (the mockups' render.py, ported): OKLab ----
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
const KLAB = EDG32.map((e) => lab(rgb(e)));
const FIX = { '#9d573f': '#be4a2f' };   // the cliff's dark band keeps its own anchor (a theme can paint it)
// the ENDESGA 32 color a source anchors to: OKLab with chroma counted double (the pack's roof orange #ef9734 is a warm, not the path)
const anchors = new Map();
export function anchor(h) {
  if (!anchors.has(h)) anchors.set(h, anchorOf(h));
  return anchors.get(h);
}
function anchorOf(h) {
  if (FIX[h]) return FIX[h];
  const p = lab(rgb(h));
  let best = 0, bd = Infinity;
  KLAB.forEach((k, i) => { const d = (p[0] - k[0]) ** 2 + 2 * ((p[1] - k[1]) ** 2 + (p[2] - k[2]) ** 2); if (d < bd) { bd = d; best = i; } });
  return EDG32[best];
}
// a source color in a theme: its anchor's theme color plus its own OKLab offset from that anchor (light kl, chroma kab)
export function tableColor(map32, h, { kl = 0.85, kab = 0.35 } = {}) {
  const e = anchor(h), p = lab(rgb(h)), k = lab(rgb(e)), t = lab(rgb(map32[e]));
  return hex(unlab([t[0] + (p[0] - k[0]) * kl, t[1] + (p[1] - k[1]) * kab, t[2] + (p[2] - k[2]) * kab]));
}

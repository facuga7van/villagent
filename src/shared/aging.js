// The villager ages as its Claude session's context window fills (feedback 2026-11-28; research:
// docs/internal/research/context-aging.md). Pure: the transcript tail -> context %, the % -> an age stage, and the pixel
// ops that age a villager strip (RGBA arrays, so node tests them; sprites.js runs them on a canvas's ImageData).

// ---- the context window
export const W200 = 200_000, W1M = 1_000_000;
// models that run the 1M window natively (code.claude.com/docs/en/model-config "Extended context"): the Fable models,
// Sonnet 5 and later, Haiku 5.5, Opus 4.7 and later. Everything else (Opus/Sonnet 4.6 without [1m], an unknown id) is
// 200K. The transcript's model id never carries "[1m]": a 4.6 session on its [1m] variant reads 200K until its tokens pass
// 200K (then it can only be 1M) or SessionStart's model said "[1m]" (hint)
export function windowOf(model, tokens = 0, env = {}) {
  let w = W200;
  const m = /claude-(opus|sonnet|haiku|fable)(?:-(\d+)(?:-(\d{1,2})(?!\d))?)?/i.exec(model ?? '');
  if (/\[1m\]/i.test(model ?? '')) w = W1M;
  else if (m) {
    const [, fam, a, b] = m, maj = Number(a ?? 0), min = Number(b ?? 0);
    if (fam.toLowerCase() === 'fable' || (fam.toLowerCase() === 'sonnet' && maj >= 5) || (fam.toLowerCase() === 'haiku' && (maj > 5 || (maj === 5 && min >= 5)))
      || (fam.toLowerCase() === 'opus' && (maj >= 5 || (maj === 4 && min >= 7)))) w = W1M;
  }
  if (env.CLAUDE_CODE_DISABLE_1M_CONTEXT === '1') w = W200;
  if (tokens > w) w = W1M; // ponytail: past 200K it can only be 1M (no larger window exists today)
  return w;
}
// "200000", "200k", "1M" -> tokens; bare = 'thousands' reads 100..1000 as thousands (the --autocompact flag), the env var
// reads it as tokens. Under 100K is raised to the 100K minimum; null when it isn't a size
export function tokensOf(s, bare = 'tokens', floor = true) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  let n = Number(m[1]) * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1);
  if (!m[2] && bare === 'thousands' && n >= 100 && n <= 1000) n *= 1e3;
  if (!(n > 0)) return null;
  return floor ? Math.max(100_000, Math.round(n)) : Math.round(n);
}

// the transcript's tail (JSONL; cut = it doesn't start at the file's start, so its first line is partial) -> what the last
// main-conversation response used: { tokens, model, compacted }. tokens = input + cache creation + cache read, the input-only
// formula the status line's used_percentage uses (code.claude.com/docs/en/statusline "Context window fields"). A compact
// boundary after the last response = the context was just replaced: tokens = its postTokens, or null until the next response
export function parseTail(text, cut = false) {
  const lines = text.split('\n');
  if (cut) lines.shift();
  const out = { tokens: null, model: null, compacted: false };
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    const boundary = l.includes('"compact_boundary"'), reply = l.includes('"assistant"') && l.includes('"usage"');
    if (!boundary && !reply) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (o.isSidechain) continue;
    if (boundary && o.type === 'system' && o.subtype === 'compact_boundary') {
      if (out.tokens === null && !out.compacted) { out.compacted = true; const p = o.compactMetadata?.postTokens; out.tokens = Number.isFinite(p) ? p : null; }
      continue;
    }
    const u = o.type === 'assistant' && o.message?.usage, model = o.message?.model;
    if (!u || model === '<synthetic>') continue;
    if (out.tokens === null && !out.compacted) out.tokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    out.model = /\[1m\]/i.test(o.requestedModel ?? '') ? o.requestedModel : model ?? null; // requestedModel: undocumented, a hint only
    break; // the newest real response: its model sizes the window (also after a boundary)
  }
  return out;
}

// a parsed tail -> { pct, tokens, window }. The denominator is the window (what the status line shows), or the auto-compact
// window when one is set (CLAUDE_CODE_AUTO_COMPACT_WINDOW, or --autocompact in Villagent's claude arguments: o.compactAt),
// since that's when the compaction really runs. pct null = nothing to say yet (no response, or just compacted)
export function contextOf(r, env = {}, o = {}) {
  if (!r || r.tokens === null || r.tokens === undefined) return { pct: null, tokens: null, window: null, compacted: !!r?.compacted };
  // the model: the tail's newest reply, else the last one this terminal saw (o.model: right after a compaction the tail may
  // hold only the boundary and its summary), else SessionStart's (o.hint). "[1m]" in the hint wins only while the tail's
  // model is still that model (the transcript never writes "[1m]"): a /model to another one mid-session takes over
  const one = o.hint && /\[1m\]/i.test(o.hint) && sameModel(o.hint, r.model ?? o.model);
  const model = one ? o.hint : r.model ?? o.model ?? o.hint, w = windowOf(model, r.tokens, env);
  // the window's own 100 %, or the auto-compact window: the env var, then --autocompact, then the settings (o.compactAt: a
  // number, or model -> number, since a settings file can set one per model)
  const ca = typeof o.compactAt === 'function' ? o.compactAt(model) : o.compactAt;
  const at = Math.min(w, tokensOf(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) ?? ca ?? w);
  return { pct: Math.min(100, Math.round((100 * r.tokens) / at)), tokens: r.tokens, window: at, compacted: !!r.compacted };
}

// the auto-compact window the user's settings set for this model (code.claude.com/docs/en/settings-reference
// "autoCompactWindow", "modelSettings"): files = the parsed settings, highest precedence first (local project, project,
// user). The first file that sets one decides; in it, modelSettings[model].autoCompactWindow beats the top-level key. A
// model's entry matches its alias forms: "[1m]" and a date suffix dropped. "auto" or nothing = none (null)
const canon = (m) => String(m ?? '').toLowerCase().replace(/\[1m\]/g, '').replace(/-\d{8}$/, '');
// a hint ("claude-opus-4-6[1m]", "opus[1m]") and a tail model ("claude-opus-4-6") are the same model: no tail model yet,
// the same canonical id, or the alias inside it
export function sameModel(hint, model) {
  if (!model) return true;
  const h = canon(hint).replace(/^claude-/, ''), m = canon(model);
  return m === canon(hint) || m.includes(h);
}
export function settingsWindow(files, model) {
  for (const f of files) {
    if (!f || typeof f !== 'object') continue;
    const ms = f.modelSettings && typeof f.modelSettings === 'object' ? Object.entries(f.modelSettings).find(([k]) => model && canon(k) === canon(model))?.[1] : null;
    const v = ms?.autoCompactWindow ?? f.autoCompactWindow;
    if (v === undefined || v === null) continue;
    if (v === 'auto') return null;
    // under the 100K minimum: not a usable window, the same for a number and a string (the docs: "at least 100000")
    const n = typeof v === 'number' ? v : tokensOf(v, 'tokens', false);
    return n >= 100_000 ? Math.round(n) : null;
  }
  return null;
}

// --autocompact in claude's arguments ("--autocompact 200", "--autocompact=500k") -> tokens, or null
export function autocompactOf(args = []) {
  const i = args.findIndex((a) => a === '--autocompact' || a.startsWith('--autocompact='));
  if (i < 0) return null;
  return tokensOf(args[i].includes('=') ? args[i].slice(args[i].indexOf('=') + 1) : args[i + 1], 'thousands');
}

// ---- the age, on the window's % (the status line's number): <25 young; 25 its highlights grey; 50 grey; 75 light grey,
// slower; 85 the old one: white, hunched, with a cane and slowest (85 must read as a different, last stage, not one more
// shade: it's the "compact or restart soon" warning)
export const STAGES = [25, 50, 75, 85];
export const OLD = STAGES.length; // the last stage: hunched, the cane
export const stageOf = (pct) => (typeof pct === 'number' ? STAGES.filter((s) => pct >= s).length : 0);
export const SLOW = [1, 1, 0.9, 0.8, 0.6]; // the idle stroll's pace per stage (never a walk the user is waiting on)
export const MARKS = 3; // feathers drawn at most; the tooltip says the real count

// ---- the pixel ops. img = { data: RGBA array, width, height }; a strip is frames of fw side by side, feet at (ax, ay)
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const near = (a, b, d) => Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d && Math.abs(a[2] - b[2]) <= d;
// the grey ramps of ENDESGA 32 (the pack's palette), dark to light, per stage. Stage 1 is salt and pepper: the highlights
// light grey, the mid tone grey in every other column (streaks: a column parity stays put through the idle's vertical bob,
// where a checker would flicker), the dark tone kept, so it reads at 1x on every style. Stage 2 keeps its darkest tone
// warm (#3e2731, the pack's own dark hair brown): the slate greys alone read blue against the skin
const STREAK = 'streak';
const GREYS = [null, [null, ['#8b9bb4', STREAK], '#c0cbdc'], ['#3e2731', '#5a6988', '#8b9bb4'], ['#5a6988', '#8b9bb4', '#c0cbdc'], ['#8b9bb4', '#c0cbdc', '#ffffff']]
  .map((r) => r && r.map((c) => (Array.isArray(c) ? { c: hex(c[0]), streak: true } : c && { c: hex(c) })));
// the skin tones of the pack's figure (manifest human.skins keys), within the skin swap's own 3 per channel
export const SKIN = ['#e8ad7d', '#c87f5b', '#bb6d53'];
const INK = hex('#181425'), CANE = hex('#733e39'), QUILL = hex('#0099db'), TIP = hex('#ffffff');
const skins = (keys) => keys.map(hex);
const skinAt = (d, k, sk) => d[k + 3] > 0 && sk.some((s) => near(s, [d[k], d[k + 1], d[k + 2]], 3));

// the shadow the hair casts on the forehead (the row of pixels over the eyes, and a wedge of it on some styles): a hair
// layer paints it in skin tones (#c87f5b, #bb6d53, their twins, mophair's #c58158). It's skin, never hair: it must not grey,
// and the skin swap must still reach it. Found by position, not color alone (bowlhair's crown highlight is #bb6d53 too):
// a skin-toned hair pixel with the face showing right under it (no hair there, the base layer's skin), and every
// skin-toned hair pixel joined to one of those (4-neighbors). hair, base: the same anim's layers, same size -> a mask (1 = keep)
export function shadowOf(hair, base, skin = SKIN) {
  const sk = skins(skin), w = hair.width, h = hair.height, H = hair.data, Bd = base.data, keep = new Uint8Array(w * h), todo = [];
  const tone = (i) => skinAt(H, i * 4, sk);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i + w;
    if (tone(i) && !H[j * 4 + 3] && skinAt(Bd, j * 4, sk)) { keep[i] = 1; todo.push(i); }
  }
  while (todo.length) {
    const i = todo.pop(), x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !keep[j] && tone(j)) { keep[j] = 1; todo.push(j); }
  }
  return keep;
}
// the hair colors of some layers ([{ img, keep }] or images): one style's every strip together is its palette, so a color
// greys the same in every anim (a walk strip missing the idle's highlight must not rank its colors differently). The ink
// outline and the kept shadow never count
export function hairColors(list) {
  const seen = new Map();
  for (const it of [].concat(list)) {
    const img = it.img ?? it, keep = it.keep, p = img.data;
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] && !keep?.[i >> 2] && lum(p[i], p[i + 1], p[i + 2]) >= 32) seen.set((p[i] << 16) | (p[i + 1] << 8) | p[i + 2], [p[i], p[i + 1], p[i + 2]]);
  }
  return [...seen.values()];
}
// a hair layer greyed: the palette's colors (the pack's off-by-one twins merged) ranked by lightness onto the stage's 3
// greys, darkest to darkest; the ink and the forehead shadow (keep: shadowOf()) untouched. A remap inside the palette,
// never a filter. palette: hairColors() of the style's strips
export function greyHair(img, stage, palette = hairColors({ img, keep: null }), keep = null) {
  const ramp = GREYS[stage];
  if (!ramp) return img;
  const p = img.data, groups = [];
  for (const c of [...palette].sort((a, b) => lum(...a) - lum(...b))) {
    const g = groups.find((x) => near(x[0], c, 8));
    if (g) g.push(c); else groups.push([c]);
  }
  const to = new Map();
  // the ranks onto the ramp's 3 slots; stage 1 by role (only the lightest tone is a highlight, only the darkest is the dark):
  // longhair has 5 tones and its main orange would otherwise rank as a highlight and go all light grey
  const n = groups.length, slot = (k) => (n === 1 ? 1 : stage === 1 ? (k === n - 1 ? 2 : k === 0 ? 0 : 1) : Math.round((k * 2) / (n - 1)));
  groups.forEach((g, k) => { const j = slot(k); if (ramp[j]) for (const c of g) to.set((c[0] << 16) | (c[1] << 8) | c[2], ramp[j]); });
  for (let i = 0; i < p.length; i += 4) {
    if (keep?.[i >> 2]) continue;
    const t = p[i + 3] && to.get((p[i] << 16) | (p[i + 1] << 8) | p[i + 2]);
    if (!t || (t.streak && ((i >> 2) % img.width) % 2)) continue;
    p[i] = t.c[0]; p[i + 1] = t.c[1]; p[i + 2] = t.c[2];
  }
  return img;
}

const at = (img, x, y) => (y * img.width + x) * 4;
const put = (img, x, y, c) => { if (x < 0 || y < 0 || x >= img.width || y >= img.height) return; const k = at(img, x, y); img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255; };
const solid = (img, x, y) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[at(img, x, y) + 3] > 0;

// hunched: the head (every row above the feet line minus 6: the pack's chibi head is 11 of its 16 rows) one px down and one
// forward (+x: the strips face right, the mirror turns it), over the shoulders
export function stoop(img, fw, ay) {
  const cut = ay - 6, d = img.data, src = Uint8ClampedArray.from(d);
  for (let f = 0; f * fw < img.width; f++) {
    const x0 = f * fw;
    for (let y = 0; y <= cut; y++) for (let x = x0; x < x0 + fw; x++) d[at(img, x, y) + 3] = 0;
    for (let y = cut; y >= 0; y--) for (let x = x0 + fw - 2; x >= x0; x--) {
      const k = at(img, x, y);
      if (!src[k + 3]) continue;
      const n = at(img, x + 1, y + 1);
      d[n] = src[k]; d[n + 1] = src[k + 1]; d[n + 2] = src[k + 2]; d[n + 3] = src[k + 3];
    }
  }
  return img;
}

// a walking cane drawn from scratch in each frame: 1 px of the pack's brown in an ink outline, standing on the feet line
// just ahead of the front hand, its handle hooked back over the hand
export function cane(img, fw, ax, ay) {
  for (let f = 0; f * fw < img.width; f++) {
    const x = f * fw + ax + 7, top = ay - 7;
    for (let y = top; y < ay; y++) { put(img, x, y, CANE); for (const dx of [-1, 1]) if (!solid(img, x + dx, y)) put(img, x + dx, y, INK); }
    put(img, x - 1, top, CANE);
    for (const dx of [-2, -1, 0, 1]) put(img, x + dx, top - 1, INK);
    if (!solid(img, x - 2, top)) put(img, x - 2, top, INK);
  }
  return img;
}

// n veteran feathers (one per compaction, MARKS at most): a blue quill with a white tip in an ink outline (blue: no hair is,
// so it reads on white hair too; never the attention orange nor the error red), standing on the back of the head 2 px apart
// and leaning back; found per frame from the figure's top row, so they ride every bob of the animation
export function feathers(img, fw, n) {
  n = Math.min(MARKS, n | 0);
  if (n <= 0) return img;
  for (let f = 0; f * fw < img.width; f++) {
    const x0 = f * fw;
    let top = -1, left = -1;
    for (let y = 0; y < img.height && top < 0; y++) for (let x = x0; x < x0 + fw; x++) if (solid(img, x, y)) { top = y; break; }
    if (top < 3) continue;
    for (let x = x0; x < x0 + fw; x++) if (solid(img, x, top + 1)) { left = x; break; }
    const pts = [];
    for (let k = 0; k < n; k++) { const x = left + 2 + 2 * k; pts.push([x, top, QUILL], [x, top - 1, QUILL], [x - 1, top - 2, TIP]); }
    for (const [x, y, c] of pts) put(img, x, y, c);
    for (const [x, y] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) if (!solid(img, x + dx, y + dy)) put(img, x + dx, y + dy, INK);
  }
  return img;
}

// the anims a hunched villager with a cane plays (a tool's anim keeps its pose: the tool needs both hands)
export const STOOPS = new Set(['idle', 'walk', 'look']);

// The pixel sky behind the story: hard bands with a dithered seam, stars that blink, a sun or a moon, and clouds that
// drift a whole sky pixel at a time. Drawn small (one sky pixel = K CSS px) and scaled up pixelated, at
// 8 fps, only while the story is on screen. Colors: ENDESGA 32 only.
const K = 4;
const SKIES = {
  night: { bands: ['#181425', '#262b44', '#3a4466'], stops: [0.74, 0.92], cloud: ['#3a4466', '#262b44'], stars: 1, body: 'moon' },
  dusk: { bands: ['#262b44', '#3e2731', '#68386c', '#b55088'], stops: [0.62, 0.82, 0.94], cloud: ['#b55088', '#68386c'], stars: 0.4, body: 'moon' },
  morning: { bands: ['#262b44', '#3a4466', '#5a6988', '#e8b796'], stops: [0.66, 0.84, 0.95], cloud: ['#e8b796', '#c28569'], stars: 0.15, body: 'sun' },
  // under the rest of the page: one dark band, so small muted text keeps its contrast anywhere on it
  deep: { bands: ['#181425', '#181425'], stops: [0.99], cloud: ['#262b44', '#262b44'], stars: 0.7, body: null },
  day: { bands: ['#124e89', '#0099db'], stops: [0.84], cloud: ['#ffffff', '#c0cbdc'], stars: 0, body: 'sun' },
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let cv, ctx, W = 0, H = 0, moment = 'night', stars = [], clouds = [], timer = 0, on = false, t = 0, px = 0;
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

export function init(canvas) {
  cv = canvas; ctx = cv.getContext('2d');
  addEventListener('resize', size);
  addEventListener('pointermove', (e) => { const n = Math.round((e.clientX / innerWidth - 0.5) * 6); if (n !== px) { px = n; if (reduce.matches) draw(); } }, { passive: true });
  size();
}
export function setMoment(m) { if (SKIES[m] && m !== moment) { moment = m; draw(); } }
export function setVisible(v) {
  if (v === on) return;
  on = v; cv.style.visibility = v ? 'visible' : 'hidden';
  clearInterval(timer);
  if (v && !reduce.matches) timer = setInterval(() => { t++; step(); draw(); }, 125);
  if (v) draw();
}

function size() {
  const w = Math.ceil(innerWidth / K), h = Math.ceil(innerHeight / K);
  if (w === W && h === H) return;
  W = cv.width = w; H = cv.height = h;
  stars = Array.from({ length: Math.round((W * H) / 700) }, () => ({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * H * 0.72), plus: rnd() < 0.05, lit: rnd() < 0.8, next: Math.floor(rnd() * 40), c: rnd() < 0.5 ? '#ffffff' : '#c0cbdc' }));
  clouds = Array.from({ length: Math.max(4, Math.round(W / 48)) }, (_, i) => cloud(rnd() * W, i));
  draw();
}
function cloud(x, i) {
  const far = i % 2 === 0;
  // high and far, or low and near: never across the middle, where the text is
  return { x, y: Math.floor((far ? 0.05 + rnd() * 0.14 : 0.84 + rnd() * 0.1) * H), w: 10 + Math.floor(rnd() * (far ? 14 : 24)), far, every: far ? 24 : 12, seed: rnd() };
}
function step() {
  for (const s of stars) if (t >= s.next) { s.lit = !s.lit; s.next = t + (s.lit ? 20 + Math.floor(rnd() * 80) : 2 + Math.floor(rnd() * 6)); }
  for (const c of clouds) if (t % c.every === 0) { c.x += 1; if (c.x > W + 4) Object.assign(c, cloud(-c.w * 2, c.far ? 0 : 1)); }
}

function draw() {
  if (!ctx || !W) return;
  const S = SKIES[moment];
  // bands, each seam two rows of a checker dither (a pixel-art gradient, never a smooth one)
  const edges = [0, ...S.stops.map((f) => Math.round(f * H)), H];
  for (let i = 0; i < S.bands.length; i++) { ctx.fillStyle = S.bands[i]; ctx.fillRect(0, edges[i], W, edges[i + 1] - edges[i]); }
  for (let i = 1; i < S.bands.length; i++) {
    ctx.fillStyle = S.bands[i];
    for (let x = 0; x < W; x += 2) { ctx.fillRect(x, edges[i] - 2, 1, 1); ctx.fillRect(x + 1, edges[i] - 1, 1, 1); }
    ctx.fillStyle = S.bands[i - 1];
    for (let x = 0; x < W; x += 2) { ctx.fillRect(x + 1, edges[i], 1, 1); }
  }
  // on wide screens the text column stays clear sky (no star or cloud behind a paragraph)
  const quiet = (x, y, w = 1) => (W * K >= 900 ? x + w > W * 0.02 && x < W * 0.42 && y > H * 0.22 && y < H * 0.8 : y > H * 0.55);
  if (S.stars) for (const s of stars) {
    if (s.y > H * (0.4 + 0.3 * S.stars) || (s.x * 7 + s.y * 3) % 10 >= S.stars * 10 || quiet(s.x, s.y)) continue;
    ctx.fillStyle = s.lit ? s.c : '#5a6988';
    const x = s.x + Math.round(px / 3);
    ctx.fillRect(x, s.y, 1, 1);
    if (s.plus && s.lit) { ctx.fillRect(x - 1, s.y, 1, 1); ctx.fillRect(x + 1, s.y, 1, 1); ctx.fillRect(x, s.y - 1, 1, 1); ctx.fillRect(x, s.y + 1, 1, 1); }
  }
  body(S);
  for (const c of clouds) if (c.far) puff(c, S, Math.round(px / 2));
  for (const c of clouds) if (!c.far) puff(c, S, px);
}

// a filled pixel disc (radius r) with whole-pixel rows
function disc(cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1); }
}
function body(S) {
  const x = Math.round(W * 0.86) + Math.round(px / 4), y = Math.round(H * (moment === 'day' ? 0.13 : moment === 'morning' ? 0.32 : 0.16));
  if (!S.body) return;
  if (S.body === 'moon') {
    disc(x, y, 7, '#c0cbdc'); disc(x, y - 1, 6, '#ffffff');
    ctx.fillStyle = '#c0cbdc'; ctx.fillRect(x - 3, y - 2, 2, 2); ctx.fillRect(x + 2, y + 2, 3, 2); ctx.fillRect(x + 1, y - 4, 1, 1);
  } else { disc(x, y, 8, '#feae34'); disc(x, y, 7, '#fee761'); }
}
function puff(c, S, dx) {
  const x0 = c.x + dx, h = Math.max(3, Math.round(c.w / 4));
  // three bumps over a flat base, the base row in the darker cloud color
  const bumps = [[0.25, 0.55], [0.55, 0.85], [0.8, 0.45]];
  ctx.fillStyle = S.cloud[0];
  for (const [f, s] of bumps) { const r = Math.max(2, Math.round(h * s)); for (let y = -r; y <= 0; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); ctx.fillRect(Math.round(x0 + c.w * f) - w, c.y + y, w * 2 + 1, 1); } }
  ctx.fillRect(x0, c.y - 1, c.w, 2);
  ctx.fillStyle = S.cloud[1]; ctx.fillRect(x0 + 1, c.y + 1, c.w - 2, 1);
}

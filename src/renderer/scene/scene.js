// The village scene (spec §4, §4.1, §4.3, §4.5; plan Tasks 15-17). One canvas: everything is drawn in LOGICAL
// pixels into a small buffer, then blitted at an integer scale into a backing store in DEVICE pixels, so every
// sprite, glyph and letter sits on the same grid (no fractional scale, no smoothing). Art comes only from sprites.js.
// Loop: rAF while someone walks; otherwise a timer to the next frame change (8 fps animations, the z, a wait that
// ends); nothing at all when everything is still, minimized or collapsed.
import { scale as scaleOf } from '../../shared/layout-scene.js';
import { layout as village } from '../../shared/village.js';
import { init as wanderInit, step, clampTo, mulberry32 } from '../../shared/wander.js';
import { stateOf, markTitle } from '../glyphs.js';
import { label, numberOf } from '../../shared/order.js';
import * as menu from '../menu.js';
import * as sprites from './sprites.js';

const INK = '#181425';
const SPEED = 24; // logical px/s (spec §4.5)

const wrap = document.getElementById('scene');
const cv = wrap.querySelector('canvas');
const ctx = cv.getContext('2d');
const buf = document.createElement('canvas');
const bx = buf.getContext('2d');
const tip = document.getElementById('scene-tip');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let M, A, art = null;
let W = 0, H = 0, S = 2, dpr = 1, scrollX = 0, scrollW = 0;
let L = null, zoneOf = new Map(), houses = []; // L = village.js's layout; houses = its lots with their group and zone
let ground = null, layoutSig = '';
const V = new Map(); // id -> villager
let raf = 0, timer = 0, last = 0, minimized = false, frames = 0, hoverId = null;
let nextAt = Infinity; // filled while drawing: the soonest frame change of anything animated

const now = () => performance.now() / 1000;
const frozenMotion = () => reduce.matches || M().ui.motion === false;
const collapsed = () => !!M().layout.collapsed;

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export async function init({ model, onChange, actions }) {
  M = model; A = actions;
  art = await sprites.load();
  new ResizeObserver(resize).observe(wrap);
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', resize, { once: true });
  window.api.on('minimize', () => { minimized = true; stop(); });
  window.api.on('restore', () => { minimized = false; wake(); });
  reduce.addEventListener('change', () => wake());
  onChange(() => { sync(); wake(); });
  menu.setSceneTarget(hitMenu);
  sync();
  wrap.addEventListener('click', (e) => { const v = hit(e.clientX, e.clientY); if (v?.kind === 'terminal') A.goId(v.id); });
  wrap.addEventListener('mousemove', (e) => hover(e));
  wrap.addEventListener('mouseleave', () => hover(null));
  wrap.addEventListener('wheel', (e) => { if (scrollW > W) { scrollX = Math.max(0, Math.min(scrollW - W, scrollX + Math.sign(e.deltaY || e.deltaX) * 24)); wake(); } }, { passive: true });
  resize();
}

// ---- geometry ----
function resize() {
  dpr = devicePixelRatio || 1;
  const cw = wrap.clientWidth, ch = wrap.clientHeight;
  if (!cw || !ch) return;
  S = scaleOf(cw, dpr);
  W = Math.floor((cw * dpr) / S); H = Math.floor((ch * dpr) / S);
  cv.width = W * S; cv.height = H * S;
  cv.style.width = `${(W * S) / dpr}px`; cv.style.height = `${(H * S) / dpr}px`;
  // land the canvas on a whole device pixel (125%: the village may start at y = 400.4 device px)
  const r = wrap.getBoundingClientRect();
  cv.style.transform = `translate(${-((r.left * dpr) % 1) / dpr}px, ${-((r.top * dpr) % 1) / dpr}px)`;
  buf.width = W; buf.height = H;
  layout();
  sync(); // villagers need zones: the first sync may have run before the first size
  wake();
}

function layout() {
  if (!art || !W) return;
  const { groups, list } = M();
  const gs = [...groups].sort((a, b) => a.order - b.order);
  const counts = {};
  for (const t of list) counts[t.group] = (counts[t.group] ?? 0) + 1;
  L = village(gs, counts, W, H, 7, { house: art.houseSize(), text: (s) => art.textWidth(s) });
  scrollW = L.width;
  scrollX = Math.min(scrollX, Math.max(0, scrollW - W));
  // a zone = what wander.js needs (its walk rect) plus the lot's horizontal extent (props and bubbles stay inside it)
  zoneOf = new Map(L.lots.map((l) => [l.group, { id: l.group, x: l.x, w: l.w, walk: L.walkAreas[l.group] }]));
  houses = L.lots.map((l) => ({ ...l, ...l.house, g: gs.find((g) => g.id === l.group), z: zoneOf.get(l.group), name: l.plate.name }));
  for (const v of V.values()) { const z = zoneOf.get(v.gid); if (z && !v.home && v.st !== 'dormido') Object.assign(v, clampTo(v, z)); }
  ground = paintGround();
}

// grass, the street, the decor, the houses and their name plates: drawn once per layout
function paintGround() {
  const c = document.createElement('canvas'); c.width = scrollW; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = art.groundColor; g.fillRect(0, 0, scrollW, H);
  const rng = mulberry32(7);
  if (L.street) for (let x = 0; x < scrollW; x += 16) {
    const t = ['ground.dirt', 'ground.dirt2', 'ground.dirt3', 'ground.dirt4'][Math.floor(rng() * 4)];
    art.tile(g, t, x, L.street.y); art.tile(g, 'ground.edgeTop', x, L.street.y); art.tile(g, 'ground.edgeBottom', x, L.street.y);
  }
  for (const d of L.decor) art.prop(g, d.name, d.x, d.y, d.flip);
  for (const h of houses) { art.house(g, h.g.color, h.x, h.y); plate(g, h); }
  return c;
}

// ---- villagers: one per terminal, synced from the model ----
function sync() {
  if (!art) return;
  const { list, states, groups } = M();
  // zones depend on the groups and on how many terminals each has
  const sig = JSON.stringify([groups.map((g) => [g.id, g.name, g.color, g.order]), list.map((x) => x.group)]);
  if (sig !== layoutSig) { layoutSig = sig; layout(); }
  const t = now();
  const ids = new Set(list.map((x) => x.id));
  for (const id of V.keys()) if (!ids.has(id)) V.delete(id);
  const taken = new Set();
  for (const x of list) {
    const s = states[x.id], st = stateOf(s), z = zoneOf.get(x.group);
    if (!z) continue;
    let v = V.get(x.id);
    if (!v) {
      const rng = mulberry32(hash(x.id));
      v = { id: x.id, gid: x.group, rng, st, tool: null, stAt: t, home: null, facing: 'right', ...wanderInit({}, z, rng) };
      V.set(x.id, v);
    }
    // variety from the id, never two alike while there are combinations left (the same id keeps its look)
    const n = art.hairs * art.skins;
    let k = hash(x.id) % n;
    for (let i = 0; i < n && taken.has(k); i++) k = (k + 1) % n;
    taken.add(k);
    v.look = { hair: k % art.hairs, skin: Math.floor(k / art.hairs) };
    if (v.gid !== x.group) { v.gid = x.group; Object.assign(v, clampTo(v, z)); v.home = null; }
    const tool = st === 'working' ? s.tool ?? null : null;
    if (st !== v.st) transition(v, v.st, st, t, z);
    if (st === 'working' && tool !== v.tool) v.propAt = t; // a new tool: the new prop pulls out in place
    v.tool = tool;
  }
}

function transition(v, from, to, t, z) {
  v.st = to; v.stAt = t;
  v.vari = null; v.propX = undefined;
  if (to === 'dormido' && from !== 'dormido') {
    // /exit and friends: walk into the house, then sleep by its door (spec §4.4)
    const h = houses.find((x) => x.g.id === v.gid);
    if (h && !frozenMotion()) { v.home = 'going'; v.tx = h.door.x; v.ty = h.door.y; v.walking = true; v.facing = h.door.x < v.x ? 'left' : 'right'; }
    return;
  }
  if (from === 'dormido' && to !== 'dormido') {
    // waking up: out of the door and down into the walk area
    const h = houses.find((x) => x.g.id === v.gid);
    v.home = null;
    if (h) { v.x = h.door.x; v.y = h.door.y; }
    if (h && to === 'idle' && !frozenMotion()) {
      const taken = [...V.values()].filter((o) => o !== v && o.gid === v.gid).map((o) => ({ x: o.tx ?? o.x, y: o.ty ?? o.y }));
      let p = null;
      for (let i = 0; i < 8 && (!p || taken.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 18)); i++) p = wanderInit({}, z, v.rng);
      v.tx = p.x; v.ty = p.y; v.walking = true; v.wait = 0; v.facing = p.x < v.x ? 'left' : 'right';
    }
    else { Object.assign(v, clampTo(v, z)); if (to !== 'idle') settle(v, z); }
    if (to === 'working') v.propAt = t;
    if (to === 'attn' || to === 'listo') v.popAt = t;
    return;
  }
  if (to !== 'idle') { v.walking = false; v.tx = v.x; v.ty = v.y; settle(v, z); }
  if (to === 'working') v.propAt = t;
  if (to === 'attn' || to === 'listo') v.popAt = t;
}

// a villager that stops to work (or to wait for Facu) first steps to a free spot: two benches or two bubbles never
// pile up. A stopped villager takes about 40x30 around itself and its prop
function busyBox(o, x = o.tx ?? o.x, y = o.ty ?? o.y) { return { x0: x - 20, x1: x + 20, y0: y - 24, y1: y + 12 }; }
function settle(v, z) {
  if (frozenMotion()) return;
  const others = [...V.values()].filter((o) => o !== v && o.gid === v.gid && o.st !== 'idle' && o.st !== 'dormido').map((o) => busyBox(o));
  const talks = v.st === 'attn' || v.st === 'listo' || v.st === 'error'; // its bubble must clear every name plate
  const free = (x, y) => { const b = busyBox(v, x, y); return !(talks && coversName(x, y)) && !others.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0); };
  if (free(v.x, v.y)) { makeRoom(v); return; }
  const w = z.walk; let best = null, bd = Infinity;
  for (let y = w.y + 10; y <= w.y + w.h - 10; y += 6) for (let x = w.x + 20; x <= w.x + w.w - 20; x += 6) {
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bd && free(x, y)) { bd = d; best = { x, y }; }
  }
  if (best) { v.tx = best.x; v.ty = best.y; v.walking = true; v.settle = true; v.facing = best.x < v.x ? 'left' : 'right'; }
}

// would a bubble over a villager standing at (x, y) cover a group's name? (the biggest bubble, active or not)
function coversName(x, y) {
  const b = { x0: x - 4, x1: x + 16, y0: y - 47, y1: y - 18 };
  return houses.some((h) => b.x0 < h.plate.x + h.plate.w && b.x1 > h.plate.x && b.y0 < h.plate.y + h.plate.h && b.y1 > h.plate.y);
}

function makeRoom(v) {
  const b = busyBox(v);
  for (const o of V.values()) if (o !== v && o.gid === v.gid && o.st === 'idle' && !o.walking && o.x > b.x0 && o.x < b.x1 && o.y > b.y0 - 6 && o.y < b.y1 + 6) o.wait = 0;
}

// where the dormidos of a group stand: beside their house, facing it, up to 2 a side; the rest on the first row of grass
function sleepSpot(v) {
  const h = houses.find((x) => x.g.id === v.gid);
  if (!h) return { x: v.x, y: v.y, facing: v.facing };
  const ds = [...V.values()].filter((o) => o.gid === v.gid && o.st === 'dormido' && o.home !== 'going' && o.home !== 'inside');
  const k = ds.indexOf(v), w = h.z.walk;
  if (k < h.sleep.length) return h.sleep[k];
  const j = k - h.sleep.length, cols = Math.max(1, Math.floor((w.w - 8) / 16));
  return { x: w.x + 12 + (j % cols) * 16, y: w.y + 14 + Math.floor(j / cols) * 24, facing: 'right' };
}

// a frozen villager turns so its prop fits inside its zone
function propSide(v, z, dx) {
  const fits = (dir) => v.x + dir * (dx + 8) <= z.x + z.w - 2 && v.x + dir * (dx + 8) >= z.x + 2;
  const dir = v.facing === 'left' ? -1 : 1;
  return fits(dir) ? dir : -dir;
}

function update(dt, t) {
  let walking = false;
  const still = frozenMotion();
  for (const v of V.values()) {
    const z = zoneOf.get(v.gid);
    if (!z) continue;
    if (v.home === 'going') {
      const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy), m = SPEED * 1.3 * dt;
      if (d <= m) { v.x = v.tx; v.y = v.ty; v.home = 'inside'; v.insideUntil = t + 1.2; v.walking = false; }
      else { v.x += (dx / d) * m; v.y += (dy / d) * m; walking = true; }
      continue;
    }
    if (v.home === 'inside') { if (t >= v.insideUntil) v.home = null; continue; }
    if (v.settle) {
      const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy), m = SPEED * 1.5 * dt;
      if (d <= m) { v.x = v.tx; v.y = v.ty; v.settle = false; v.walking = false; v.propAt = t; v.popAt = t; makeRoom(v); }
      else { v.x += (dx / d) * m; v.y += (dy / d) * m; walking = true; }
      continue;
    }
    if (v.st !== 'idle') continue;
    const was = v.walking;
    // never stop on someone standing still: the busy ones and the sleepers out on the grass
    const avoid = [...V.values()].filter((o) => o !== v && o.gid === v.gid && o.st !== 'idle' && o.st !== undefined).flatMap((o) => (o.st === 'dormido' ? [{ x: o.sx ?? o.x, y: o.sy ?? o.y }] : o.propX === undefined ? [o] : [o, { x: o.propX, y: o.y }]))
      .concat([...V.values()].filter((o) => o !== v && o.gid === v.gid && o.st === 'idle').map((o) => ({ x: o.tx, y: o.ty })));
    Object.assign(v, step(v, dt, z, v.rng, { speed: SPEED, frozen: still, avoid, avoidRadius: 18 }));
    if (v.walking) walking = true;
    // just stopped: sometimes an idle variation (look around) somewhere inside the wait (plan VISUAL QUALITY)
    if (was && !v.walking && v.rng() < 0.6) v.vari = { at: t + 1 + v.rng() * Math.max(0, v.wait - 3), anim: v.rng() < 0.5 ? 'look' : 'idle' };
  }
  return walking;
}

// ---- loop ----
const paused = () => minimized || collapsed() || !W || !art;
function wake() {
  if (raf || paused()) return;
  clearTimeout(timer); timer = 0;
  raf = requestAnimationFrame(tick);
}
function stop() { cancelAnimationFrame(raf); raf = 0; clearTimeout(timer); timer = 0; last = 0; }

function tick(ms) {
  raf = 0;
  if (paused()) { last = 0; return; }
  const t = ms / 1000, dt = last ? t - last : 0;
  last = t;
  const walking = update(dt, t);
  draw(t);
  if (walking) { raf = requestAnimationFrame(tick); return; }
  // asleep until the next thing that changes on screen
  let at = nextAt;
  for (const v of V.values()) {
    if (v.st === 'idle' && !v.walking && !frozenMotion()) at = Math.min(at, t + v.wait);
    if (v.vari && v.vari.at > t) at = Math.min(at, v.vari.at);
    if (v.home === 'inside') at = Math.min(at, v.insideUntil);
  }
  if (at === Infinity) { last = 0; return; }
  timer = setTimeout(() => { timer = 0; wake(); }, Math.max(16, (at - t) * 1000));
}

// an animation at `fps` started at t0: its frame now, and the next change registered for the scheduler
function fr(t, t0, fps) {
  const k = Math.floor((t - t0) * fps + 1e-6);
  nextAt = Math.min(nextAt, t0 + (k + 1) / fps);
  return Math.max(0, k);
}

// ---- drawing ----
function draw(t) {
  frames++;
  nextAt = Infinity;
  const { list, active } = M();
  const sx = Math.round(scrollX);
  bx.drawImage(ground, sx, 0, W, H, 0, 0, W, H);
  const items = [];
  const overlays = [];
  const still = frozenMotion();
  for (const x of list) {
    const v = V.get(x.id), z = v && zoneOf.get(v.gid);
    if (!v || !z || v.home === 'inside') continue;
    let px = v.x, py = v.y, flip = v.facing === 'left';
    if (v.st === 'dormido' && !v.home) { const s = sleepSpot(v); px = s.x; py = s.y; flip = s.facing === 'left'; v.sx = px; v.sy = py; }
    else { v.sx = px; v.sy = py; }
    const X = Math.round(px) - sx, Y = Math.round(py);
    let anim = 'idle', f = 0, dimmed = false;
    if (v.walking || v.home === 'going' || v.settle) { anim = 'walk'; f = fr(t, 0, 8); }
    else if (v.st === 'working' && !v.settle) {
      const tl = art.tool(v.tool), dir = propSide(v, z, tl.dx);
      flip = dir < 0; anim = tl.anim; f = fr(t, v.stAt, 8);
      const pf = fr(t, v.propAt ?? v.stAt, 8);
      const PX = X + dir * tl.dx;
      v.propX = px + dir * tl.dx;
      if (pf < 3) nextAt = Math.min(nextAt, (v.propAt ?? v.stAt) + (pf + 1) / 8);
      items.push({ y: Y - 0.5, draw: () => prop(tl.prop, PX, Y, dir < 0, pf, t, v) });
    } else if (v.st === 'dormido') dimmed = true;
    else if (v.st === 'idle' && v.vari && t >= v.vari.at) {
      const k = fr(t, v.vari.at, 8);
      if (k < art.frames(v.vari.anim)) { anim = v.vari.anim; f = k; } else v.vari = null;
    }
    items.push({ y: Y, draw: () => art.char(bx, v.look, anim, f, X, Y, flip, dimmed) });
    overlays.push({ v, x, X, Y, flip });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
  // overlays ALWAYS last (spec §4): numbers, the z, smoke, then the bubbles (✗, ✓, and the "!" on top of everything)
  for (const o of overlays) number(o, numberOf(list, o.x.id), o.x.id === active);
  for (const o of overlays) if (o.x.id === active) art.pointer(bx, o.X, o.Y - 21);
  for (const o of overlays) if (o.v.st === 'dormido' && !o.v.home) sleepZ(o, t, still);
  for (const o of overlays) if (o.v.st === 'error') art.smoke(bx, fr(t, o.v.stAt, 8), o.X - 8, o.Y - 12);
  for (const o of overlays) if (o.v.st === 'error') bubble(o, 'error', t, still, false, o.x.id === active);
  for (const o of overlays) if (o.v.st === 'listo') bubble(o, 'listo', t, still, false, o.x.id === active);
  for (const o of overlays) if (o.v.st === 'attn') bubble(o, 'attn', t, still, true, o.x.id === active);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buf, 0, 0, W, H, 0, 0, W * S, H * S);
}

function plate(g, h) {
  const p = h.plate;
  art.plate(g, p.x, p.y, p.w);
  // the group color chip (Okabe-Ito, data): 5x5 with the pack's 1 px outline, then the name in the pack's ink
  g.fillStyle = INK; g.fillRect(p.x + 4, p.y + 3, 7, 7);
  g.fillStyle = h.g.color; g.fillRect(p.x + 5, p.y + 4, 5, 5);
  art.text(g, h.name, p.x + 13, p.y + 10, INK);
}

// the prop "pulls out" of the ground: 2 px showing, then 2 px sunk, then in place (3 frames at 8 fps)
function prop(name, x, y, flip, pf, t, v) {
  const sink = [art.size(name === 'apprentice' ? 'prop.barrel' : name).h - 3, 2][pf] ?? 0;
  bx.save();
  if (sink) { bx.beginPath(); bx.rect(x - 40, 0, 80, y + 1); bx.clip(); }
  if (name === 'apprentice') art.apprentice(bx, fr(t, v.stAt, 8), x, y + sink, !flip);
  else if (name === 'bird') art.prop(bx, 'bird', x, y + sink, !flip, fr(t, v.stAt, 4));
  else art.prop(bx, name, x, y + sink, flip);
  bx.restore();
}

// the number 1..9 under the feet on the pack's white plate; the active one inverted (its pointer goes over its head)
function number(o, n, on) {
  const s = n ? String(n) : '';
  if (s) {
    const w = art.textWidth(s) + 6, x = o.X - (w >> 1), y = o.Y + 2;
    if (on) { bx.fillStyle = '#ffffff'; bx.fillRect(x, y, w, 11); bx.fillStyle = INK; bx.fillRect(x + 1, y + 1, w - 2, 9); }
    else art.box(bx, x, y, w, 11);
    art.text(bx, s, x + 3, y + 9, on ? '#ffffff' : INK);
  }
}

function sleepZ(o, t, still) {
  const k = still ? 0 : fr(t, 0, 2) % 3;
  art.text(bx, 'z', o.X + (o.flip ? -9 : 5), o.Y - 18 - k, '#ffffff', INK);
}

// a pack bubble with an icon over the head: pops in from 3 px low, 2 px of overshoot, then in place (2 frames at
// 8 fps); the "!" one bounces 1 px and flashes its fill yellow (a palette flash, never a glow)
const POP = [3, -2];
function bubble(o, name, t, still, loud, active) {
  const ic = art.iconSize(name), w = ic.w + 6, h = ic.h + 6, t0 = o.v.popAt ?? o.v.stAt;
  const k = still ? 9 : fr(t, t0, 8);
  const bounce = loud && !still && k >= 2 ? fr(t, t0, 4) % 2 : 0;
  const hi = loud && !still && k >= 2 && fr(t, t0, 2) % 2 === 1;
  let x = o.X - 3, y = o.Y - 20 - (active ? 7 : 0) - h + (POP[k] ?? 0) - bounce; // the tail's tip touches the hair
  // never over a group's name: then it goes under the number plate instead (no tail: it would point away)
  const sx = Math.round(scrollX), over = houses.some((p) => x + sx < p.plate.x + p.plate.w && x + w + sx > p.plate.x && y < p.plate.y + p.plate.h && y + h > p.plate.y);
  if (over) y = o.Y + 15 + (POP[k] ?? 0) + bounce;
  art.box(bx, x, y, w, h, hi);
  if (!over) art.tail(bx, x + 2, y + h - 1, hi);
  art.icon(bx, name, x + 3, y + 3);
}

// ---- input ----
// client point -> what's under it: the topmost villager (hitbox grown 2x, spec §4), a building, or grass
function hit(cx, cy) {
  if (!W || collapsed()) return null;
  const r = cv.getBoundingClientRect();
  if (cx < r.left || cy < r.top || cx >= r.right || cy >= r.bottom) return null;
  const lx = ((cx - r.left) * dpr) / S + scrollX, ly = ((cy - r.top) * dpr) / S;
  const hb = art.hitbox, a = art.anchor;
  const vs = [...V.values()].filter((v) => v.home !== 'inside' && v.sx !== undefined).sort((p, q) => q.sy - p.sy);
  // the body first (so a neighbor in front never steals a click on someone), then the hitbox grown 2x
  for (const grow of [0.5, 1]) for (const v of vs) {
    const cxl = v.sx + hb.x + hb.w / 2 - a.x, cyl = v.sy + hb.y + hb.h / 2 - a.y;
    if (Math.abs(lx - cxl) <= hb.w * grow && Math.abs(ly - cyl) <= hb.h * grow) return { kind: 'terminal', id: v.id };
  }
  for (const h of houses) {
    const inHouse = lx >= h.x && lx < h.x + h.w && ly >= h.y && ly < h.y + h.h;
    const p = h.plate, inPlate = lx >= p.x && lx < p.x + p.w && ly >= p.y && ly < p.y + p.h;
    if (inHouse || inPlate) return { kind: 'group', id: h.g.id };
  }
  return { kind: 'grass', id: null };
}
function hitMenu(cx, cy) { const h = hit(cx, cy); return h && { target: h.kind, id: h.id }; }

function hover(e) {
  const h = e && hit(e.clientX, e.clientY);
  const id = h?.kind === 'terminal' ? h.id : null;
  wrap.style.cursor = id ? 'pointer' : '';
  if (!id) { tip.hidden = true; hoverId = null; return; }
  const { groups, list, states } = M(), t = list.find((x) => x.id === id);
  if (!t) return;
  tip.textContent = markTitle(groups.find((g) => g.id === t.group)?.name ?? '?', label(t, list), states[id]);
  tip.hidden = false;
  hoverId = id;
  const w = tip.offsetWidth, hh = tip.offsetHeight;
  tip.style.left = `${Math.min(e.clientX + 12, innerWidth - w - 4)}px`;
  tip.style.top = `${Math.max(4, e.clientY - hh - 8)}px`;
}

// ---- test hooks (the AUTO driver) ----
// the i-th villager in Aldea order (0-based) as a client point on its body, or null
export function point(i) {
  const { list } = M(), v = list[i] && V.get(list[i].id);
  if (!v || v.sx === undefined) return null;
  const r = cv.getBoundingClientRect(), hb = art.hitbox, a = art.anchor;
  return { x: Math.round(r.left + ((v.sx + hb.x + hb.w / 2 - a.x - scrollX) * S) / dpr), y: Math.round(r.top + ((v.sy + hb.y + hb.h / 2 - a.y) * S) / dpr) };
}
// a client point on open grass (bottom-right corner of the walk area) and on a group's house
export function grassPoint() { const r = cv.getBoundingClientRect(); return { x: Math.round(r.right - 6), y: Math.round(r.bottom - 6) }; }
export function housePoint(gid) {
  const h = houses.find((x) => x.g.id === gid), r = cv.getBoundingClientRect();
  return h && { x: Math.round(r.left + ((h.x + h.w / 2 - scrollX) * S) / dpr), y: Math.round(r.top + ((h.y + h.h / 2) * S) / dpr) };
}
export const frameCount = () => frames;
export const villagers = () => [...V.values()].map((v) => ({ id: v.id, st: v.st, home: v.home, x: Math.round(v.sx ?? v.x), y: Math.round(v.sy ?? v.y), walking: !!v.walking }));
export const info = () => ({ W, H, S, dpr, scrollW, villagers: V.size, running: !!(raf || timer) });

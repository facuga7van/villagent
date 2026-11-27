// The village debug overlay (plan Task 53, ALDEA_VILLAGE_DEBUG=1): loaded only then (scene.js imports it dynamically),
// so without the variable it costs nothing. After every bake the scene hands it the layout: it runs check() (the 9
// invariants) and lint() (the realism rules), logs one console line per fault and keeps where each one is. Over
// everything it draws, 1 px on the art's grid, in ENDESGA 32: footprints red, aprons yellow, paths blue with a dot at the
// declared end, each walk region's outline dark green (it reads on grass; the union's outline, not every rect), pen
// interiors magenta, spots and sleep spots as white dots, label and bubble boxes by their white corners, the island's
// silhouette as a line; a red cross per check() fault, an orange one with its rule id per lint failure; a plate in the
// top-left corner with the numbers. Task 69 calmed it (one outline per region, corners for boxes, no center lines): the
// same information, less ink. It is laid out once per bake as rects in layout coordinates, so covers() knows the pixels
// it paints (the no-trails check compares the canvas with the ground only where it paints nothing).
// F9 hides or shows it, F10 cycles the reference boxes (scene.js).
import { check } from '../../shared/village/invariants.js';
import { lint } from '../../shared/village/lint.js';
import { coverage } from '../../shared/village/fill.js';
import { boxAt, BUBBLE } from '../../shared/village/geom.js';
import { load } from '../../shared/village/stamps.js';
import MANIFEST from '../../../assets/manifest.json' with { type: 'json' };
import STAMPS from '../../../assets/stamps.json' with { type: 'json' };

const RED = '#e43b44', YELLOW = '#fee761', BLUE = '#0099db', GREEN = '#193c3e', MAGENTA = '#b55088', WHITE = '#ffffff', ORANGE = '#f77622', INK = '#181425';
// the four reference boxes (DIP) F10 cycles through after the real one: a short strip, a landscape 1080p's Normal, a
// vertical monitor's tall box, a wide one
export const REFS = [['short', 1440, 236], ['1080', 864, 884], ['tall', 1080, 1880], ['wide', 1920, 540]];

// the generator's shape of a placed layout (check() and lint() read ground.island)
const asGenerated = (L) => ({ ...L, ground: { island: L.island } });
const sprite = (o, measure) => { const s = measure.size(o.name); return { x: o.x - (s.w >> 1), y: o.y - s.foot - (o.lift ?? 0), w: s.w, h: s.h }; };

// a fault's key (an id, a name, `name@x,y`, a pen, a path, a label) -> the point to mark, or null
function where(L, k, measure) {
  if (k === undefined || k === null) return null;
  const o = L.objects.find((q) => q.id === k || `${q.name}@${q.x},${q.y}` === k || q.name === k);
  if (o) { const r = o.footprint ?? sprite(o, measure); return { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) }; }
  const r = L.pens.find((p) => p.id === k)?.rect ?? L.paths.find((p) => p.id === k) ?? L.labels.find((l) => l.name === k || l.group === k);
  return r ? { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) } : null;
}

export function create({ art, measure }) {
  const catalog = { stamps: load(STAMPS), manifest: MANIFEST };
  let L = null, faults = [], on = true, info = {}, ops = [], texts = [], cover = null;
  const tally = { bakes: 0, check: 0, lint: 0, lines: [] };

  // a new layout on screen: its faults, logged once, and the overlay laid out
  function bake(layout, plate) {
    L = layout; info = plate;
    if (!L?.island) { faults = []; ops = []; texts = []; cover = null; return; }
    const G = asGenerated(L);
    const c = check(G, measure).map((f) => ({ kind: 'check', id: f.rule, msg: f.msg, at: where(L, f.a, measure) }));
    const l = lint(G, measure, catalog).map((f) => ({ kind: 'lint', id: f.id, msg: f.msg, at: where(L, f.at, measure) }));
    faults = [...c, ...l];
    info.density = Math.round(100 * coverage(G, measure));
    tally.bakes++; tally.check += c.length; tally.lint += l.length;
    for (const f of faults) {
      const line = `village ${f.kind} ${f.id}: ${f.msg} [${plate.W}x${plate.H} S${plate.S} ${plate.fit} seed ${plate.seed}, ${L.lots.length} groups ${L.lots.reduce((n, l) => n + l.buildings.length, 0)} houses]`;
      console.warn(line);
      if (tally.lines.length < 50) tally.lines.push(line);
    }
    layOut();
  }

  // the overlay as whole-pixel rects [color, x, y, w, h] in layout coordinates (fills only: a stroke would antialias)
  function layOut() {
    ops = []; texts = [];
    const px = (color, x, y, w = 1, h = 1) => ops.push([color, Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))]);
    const rect = (r, color) => { if (!r) return; px(color, r.x, r.y, r.w, 1); px(color, r.x, r.y + r.h - 1, r.w, 1); px(color, r.x, r.y, 1, r.h); px(color, r.x + r.w - 1, r.y, 1, r.h); };
    // a box by its four corners, 3 px each way
    const corners = (r, color) => {
      const x0 = Math.round(r.x), y0 = Math.round(r.y), x1 = x0 + Math.round(r.w) - 1, y1 = y0 + Math.round(r.h) - 1, n = Math.min(3, Math.round(r.w), Math.round(r.h));
      for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { px(color, dx > 0 ? x : x - n + 1, y, n, 1); px(color, x, dy > 0 ? y : y - n + 1, 1, n); }
    };
    const dot = (p, color, n = 1) => px(color, Math.round(p.x) - (n >> 1), Math.round(p.y) - (n >> 1), n, n);
    const line = (x0, y0, x1, y1, color) => px(color, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 1, Math.abs(y1 - y0) + 1);
    // the silhouette: each column's top and bottom edge, and the steps between columns
    const I = L.island;
    const top = (c) => I.yb - 16 * (I.rows - I.top[c]), bot = (c) => I.yb - 16 * I.bottom[c];
    for (let c = 0; c < I.cols; c++) {
      const x = I.x0 + 16 * c;
      line(x, top(c), x + 15, top(c), WHITE); line(x, bot(c) - 1, x + 15, bot(c) - 1, WHITE);
      const [pt, pb] = c ? [top(c - 1), bot(c - 1)] : [bot(c) - 1, top(c)];
      line(x, Math.min(pt, top(c)), x, Math.max(pt, top(c)), WHITE); line(x, Math.min(pb, bot(c) - 1), x, Math.max(pb, bot(c) - 1), WHITE);
    }
    line(I.x0 + 16 * I.cols - 1, top(I.cols - 1), I.x0 + 16 * I.cols - 1, bot(I.cols - 1) - 1, WHITE);
    for (const a of Object.values(L.walkAreas)) outline(a.rects, GREEN, px);
    for (const p of L.paths) {
      rect(p, BLUE);
      const cx = p.x + (p.w >> 1), cy = p.y + (p.h >> 1), end = { top: [cx, p.y], bottom: [cx, p.y + p.h - 1], left: [p.x, cy], right: [p.x + p.w - 1, cy] }[p.far];
      if (end) dot({ x: end[0], y: end[1] }, WHITE, 3);
    }
    for (const p of L.pens) rect(p.inner, MAGENTA);
    for (const o of L.objects) rect(o.footprint, RED);
    for (const l of L.lots) for (const b of l.buildings) rect(b.apron, YELLOW);
    for (const l of L.labels) corners(l, WHITE);
    for (const a of Object.values(L.walkAreas)) for (const s of a.spots) { if (!s) continue; corners(boxAt(BUBBLE, s.x, s.y), WHITE); dot(s, WHITE, 2); }
    for (const l of L.lots) for (const s of l.sleep) if (s) dot(s, WHITE, 2);
    // the faults: a 5x5 cross at the place; a lint failure's in orange with its rule id
    for (const f of faults) {
      if (!f.at) continue;
      const color = f.kind === 'check' ? RED : ORANGE, x = f.at.x, y = f.at.y;
      for (let i = -2; i <= 2; i++) { dot({ x: x + i, y: y + i }, color); dot({ x: x + i, y: y - i }, color); }
      if (f.kind === 'lint') texts.push([f.id, Math.round(x) + 4, Math.round(y) + 3]);
    }
    // what it paints, for covers(): every op and every rule id's box
    const boxes = [...ops.map(([, x, y, w, h]) => ({ x, y, w, h })), ...texts.map(([s, x, y]) => ({ x, y: y - 8, w: art.textWidth(s) + 1, h: 10 }))];
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y)), w = Math.max(...boxes.map((b) => b.x + b.w)) - x0, h = Math.max(...boxes.map((b) => b.y + b.h)) - y0;
    cover = { x0, y0, w, h, m: new Uint8Array(w * h) };
    for (const b of boxes) for (let y = b.y - y0; y < b.y - y0 + b.h; y++) cover.m.fill(1, y * w + b.x - x0, y * w + b.x - x0 + b.w);
  }

  // the plate: the box and its fit, the seed, how full the town is and its faults (check and lint apart), on screen
  const rows = () => { const nc = faults.filter((f) => f.kind === 'check').length; return [`${info.W}x${info.H} S${info.S} ${info.fit}${info.ref ? ` ${info.ref}` : ''}`, `seed ${info.seed} obj ${L.objects.length}`, `dens ${info.density}%`, `check ${nc} lint ${faults.length - nc}`]; };
  const plateBox = () => { const r = rows(); return { x: 1, y: 1, w: Math.max(...r.map((s) => art.textWidth(s))) + 6, h: 9 * r.length + 3 }; };

  // over the frame in buf (g), the view scrolled by (sx, sy)
  function draw(g, sx, sy) {
    if (!on || !L) return;
    let color = null;
    for (const [c, x, y, w, h] of ops) { if (c !== color) g.fillStyle = color = c; g.fillRect(x - sx, y - sy, w, h); }
    for (const [s, x, y] of texts) art.text(g, s, x - sx, y - sy, ORANGE, INK);
    const r = rows(), b = plateBox();
    g.fillStyle = INK; g.fillRect(b.x, b.y, b.w, b.h);
    r.forEach((s, i) => art.text(g, s, 4, 10 + 9 * i, i === 3 && faults.length ? ORANGE : WHITE));
  }

  // does the overlay paint the layout pixel (x, y) with the view scrolled by (sx, sy)? (its rects, a rule id, the plate)
  function covers(x, y, sx = 0, sy = 0) {
    if (!on || !L) return false;
    const b = plateBox(), X = Math.floor(x), Y = Math.floor(y);
    if (X - sx >= b.x && X - sx < b.x + b.w && Y - sy >= b.y && Y - sy < b.y + b.h) return true;
    if (!cover || X < cover.x0 || Y < cover.y0 || X >= cover.x0 + cover.w || Y >= cover.y0 + cover.h) return false;
    return !!cover.m[(Y - cover.y0) * cover.w + X - cover.x0];
  }

  return { REFS, bake, draw, covers, toggle: () => { on = !on; return on; }, tally: () => ({ ...tally, lines: [...tally.lines], now: faults.map((f) => `${f.kind} ${f.id}: ${f.msg}`) }) };
}

// the outline of a union of rects: the pixels inside it with a 4-neighbor outside, as one rect per horizontal run
function outline(rects, color, px) {
  if (!rects.length) return;
  const R = rects.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }));
  const x0 = Math.min(...R.map((r) => r.x)), y0 = Math.min(...R.map((r) => r.y)), w = Math.max(...R.map((r) => r.x + r.w)) - x0, h = Math.max(...R.map((r) => r.y + r.h)) - y0;
  const m = new Uint8Array(w * h), at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
  for (const r of R) for (let y = r.y - y0; y < r.y - y0 + r.h; y++) m.fill(1, y * w + r.x - x0, y * w + r.x - x0 + r.w);
  for (let y = 0; y < h; y++) {
    let run = -1;
    for (let x = 0; x <= w; x++) {
      const edge = x < w && at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1));
      if (edge && run < 0) run = x;
      if (!edge && run >= 0) { px(color, x0 + run, y0 + y, x - run, 1); run = -1; }
    }
  }
}

// The village debug overlay (plan Task 53, ALDEA_VILLAGE_DEBUG=1): loaded only then (scene.js imports it dynamically),
// so without the variable it costs nothing. After every bake the scene hands it the layout: it runs check() (the 9
// invariants) and lint() (the realism rules), logs one console line per fault and keeps where each one is. Over
// everything it draws, 1 px on the art's grid, in ENDESGA 32: footprints red, aprons yellow, paths blue with their
// center line and a dot at the declared end, walk regions dark green (it reads on grass), pen interiors magenta, spots and sleep spots as white
// dots, label and bubble boxes as white outlines, the island's silhouette as a line; a red cross per check() fault, an
// orange one with its rule id per lint failure; a plate in the top-left corner with the numbers. F9 hides or shows it,
// F10 cycles the reference boxes (scene.js).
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
  let L = null, faults = [], on = true, info = {};
  const tally = { bakes: 0, check: 0, lint: 0, lines: [] };

  // a new layout on screen: its faults, logged once
  function bake(layout, plate) {
    L = layout; info = plate;
    if (!L?.island) { faults = []; return; }
    const G = asGenerated(L);
    const c = check(G, measure).map((f) => ({ kind: 'check', id: f.rule, msg: f.msg, at: where(L, f.a, measure) }));
    const l = lint(G, measure, catalog).map((f) => ({ kind: 'lint', id: f.id, msg: f.msg, at: where(L, f.at, measure) }));
    faults = [...c, ...l];
    info.density = Math.round(100 * coverage(G, measure));
    tally.bakes++; tally.check += c.length; tally.lint += l.length;
    for (const f of faults) {
      const line = `village ${f.kind} ${f.id}: ${f.msg}`;
      console.warn(line);
      if (tally.lines.length < 50) tally.lines.push(line);
    }
  }

  // over the frame in buf (g), the view scrolled by (sx, sy)
  function draw(g, sx, sy) {
    if (!on || !L) return;
    // fills only (a stroke would antialias): every line a whole pixel
    const rect = (r, color) => {
      if (!r) return;
      const x = Math.round(r.x - sx), y = Math.round(r.y - sy), w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h));
      g.fillStyle = color; g.fillRect(x, y, w, 1); g.fillRect(x, y + h - 1, w, 1); g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h);
    };
    const dot = (p, color, n = 1) => { g.fillStyle = color; g.fillRect(Math.round(p.x - sx) - (n >> 1), Math.round(p.y - sy) - (n >> 1), n, n); };
    const line = (x0, y0, x1, y1, color) => { g.fillStyle = color; g.fillRect(Math.round(Math.min(x0, x1) - sx), Math.round(Math.min(y0, y1) - sy), Math.abs(x1 - x0) + 1, Math.abs(y1 - y0) + 1); };
    // the silhouette: each column's top and bottom edge, and the steps between columns
    const I = L.island;
    if (I) {
      const top = (c) => I.yb - 16 * (I.rows - I.top[c]), bot = (c) => I.yb - 16 * I.bottom[c];
      for (let c = 0; c < I.cols; c++) {
        const x = I.x0 + 16 * c;
        line(x, top(c), x + 15, top(c), WHITE); line(x, bot(c) - 1, x + 15, bot(c) - 1, WHITE);
        const [pt, pb] = c ? [top(c - 1), bot(c - 1)] : [bot(c) - 1, top(c)];
        line(x, Math.min(pt, top(c)), x, Math.max(pt, top(c)), WHITE); line(x, Math.min(pb, bot(c) - 1), x, Math.max(pb, bot(c) - 1), WHITE);
      }
      const c = I.cols - 1, x = I.x0 + 16 * I.cols - 1;
      line(x, top(c), x, bot(c) - 1, WHITE);
    }
    for (const a of Object.values(L.walkAreas)) for (const r of a.rects) rect(r, GREEN);
    for (const p of L.paths) {
      rect(p, BLUE);
      const v = p.far === 'top' || p.far === 'bottom', cx = p.x + (p.w >> 1), cy = p.y + (p.h >> 1);
      if (v) line(cx, p.y, cx, p.y + p.h - 1, BLUE); else line(p.x, cy, p.x + p.w - 1, cy, BLUE);
      const end = { top: [cx, p.y], bottom: [cx, p.y + p.h - 1], left: [p.x, cy], right: [p.x + p.w - 1, cy] }[p.far];
      if (end) dot({ x: end[0], y: end[1] }, WHITE, 3);
    }
    for (const p of L.pens) rect(p.inner, MAGENTA);
    for (const o of L.objects) rect(o.footprint, RED);
    for (const l of L.lots) for (const b of l.buildings) rect(b.apron, YELLOW);
    for (const l of L.labels) rect(l, WHITE);
    for (const a of Object.values(L.walkAreas)) for (const s of a.spots) { if (!s) continue; rect(boxAt(BUBBLE, s.x, s.y), WHITE); dot(s, WHITE, 2); }
    for (const l of L.lots) for (const s of l.sleep) if (s) dot(s, WHITE, 2);
    // the faults: a 5x5 cross at the place; lint's in orange with its rule id
    for (const f of faults) {
      if (!f.at) continue;
      const color = f.kind === 'check' ? RED : ORANGE, x = f.at.x, y = f.at.y;
      for (let i = -2; i <= 2; i++) { dot({ x: x + i, y: y + i }, color); dot({ x: x + i, y: y - i }, color); }
      if (f.kind === 'lint') art.text(g, f.id, Math.round(x - sx) + 4, Math.round(y - sy) + 3, ORANGE, INK);
    }
    // the plate: the box and its fit, the seed, how full the town is and its faults (check and lint apart)
    const nc = faults.filter((f) => f.kind === 'check').length, rows = [`${info.W}x${info.H} S${info.S} ${info.fit}${info.ref ? ` ${info.ref}` : ''}`, `seed ${info.seed} obj ${L.objects.length}`,
      `dens ${info.density}%`, `check ${nc} lint ${faults.length - nc}`];
    const w = Math.max(...rows.map((s) => art.textWidth(s))) + 6;
    g.fillStyle = INK; g.fillRect(1, 1, w, 9 * rows.length + 3);
    rows.forEach((s, i) => art.text(g, s, 4, 10 + 9 * i, i === 3 && faults.length ? ORANGE : WHITE));
  }

  return { REFS, bake, draw, toggle: () => { on = !on; return on; }, tally: () => ({ ...tally, lines: [...tally.lines], now: faults.map((f) => `${f.kind} ${f.id}: ${f.msg}`) }) };
}

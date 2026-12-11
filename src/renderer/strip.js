// The strip (spec §4.3): per group its initial, then one mark per terminal; the loose ones last under "sin grupo" (groups
// design 3.1: last, so a new loose one never shifts the groups' Ctrl+1..9); a "+" (a new terminal: the picker, 2.F, for
// the isla mini and a cut town where the well is out of view); the pending count on the right.
// Marks are reused by id: a state change touches ONE mark, a full pass only moves/updates nodes (no innerHTML).
// The navigation batch (stream n): a squeezed group shows its short name (a3); a mark drags to reorder or into another
// group, a group's name drags to reorder the groups (a4 + groups design 3.D); past the row's width a thin pixel scrollbar
// and an arrow at each cut edge say there's more (Facu's feedback item 9).
import { svg, stateOf, stateWord, markTitle } from './glyphs.js';
import { label, numberOf, foldSummary, queue, blocking, needs } from '../shared/order.js';
import { shortName } from '../shared/groups.js';
import { dragged } from '../shared/pan.js';
import { t as tr } from '../shared/i18n.js';
import { gridKeyframes, DUR, EASE } from '../shared/motion.js';
import * as motion from './motion.js';
import { PLAZA, waitWords } from '../shared/signals.js';

const root = document.getElementById('strip');
const marks = new Map(); // id -> { el, glyph, st, n }
const grps = new Map();  // group id -> { el, ini }
let M, A, row, pend, ind, plus, upd, lastActive = null;
let edgeL, edgeR, sbar, thumb, dropEl; // the overflow cue and a drag's insertion line
const LOOSE = '~plaza'; // the loose segment's data-id: menu.js opens the plaza's menu on it
const foldOf = new Map(); // F21: a folded group's terminal id -> its group's one mark (the active one shows there)
const shown = (id) => foldOf.get(id) ?? marks.get(id)?.el;
let off = new Set(); // Task 68: the villagers a panned island doesn't show (scene.js): their marks carry a top bar

const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
// replaceChildren only when the order really changed: a mark under the mouse keeps its place (and its click); new ones
// only at the end are appended (a dragged mark keeps its pointer capture)
const place = (parent, kids) => {
  const n = parent.children.length;
  if (kids.length >= n && kids.slice(0, n).every((k, i) => parent.children[i] === k)) parent.append(...kids.slice(n));
  else parent.replaceChildren(...kids);
};

export function init({ model, onChange, actions }) {
  M = model; A = actions;
  row = el('div', 'groups');
  pend = el('span', 'pend');
  pend.append(el('b', ''), el('span', 'w'));
  ind = el('span', 'ind'); // the active mark's line while it slides to a new one (spec §5.3)
  plus = el('span', 'plus');
  plus.append(svg('plus'));
  // stream s (audit public item 3): an update found, downloading or ready: a small dot; a click opens Acerca de
  upd = el('span', 'upd');
  upd.append(el('i', ''));
  // the overflow cue: an arrow over each cut edge (a click pages that way) and the scrollbar on the bottom row
  edgeL = el('span', 'edge l'); edgeL.append(svg('left'));
  edgeR = el('span', 'edge r'); edgeR.append(svg('right'));
  sbar = el('span', 'sbar'); thumb = el('span', 'thumb'); sbar.append(thumb);
  dropEl = el('span', 'drop'); dropEl.hidden = true;
  root.replaceChildren(row, plus, upd, pend, ind, edgeL, edgeR, sbar, dropEl);
  // the row's width changes (the isla mini is narrower, its ▲ takes room, the box follows the town a moment later): the
  // active mark stays in view; the names and the cue follow the new width
  new ResizeObserver(() => { names(); reveal(shown(M().active)); cue(); }).observe(row);
  edgeL.addEventListener('click', () => page(-1));
  edgeR.addEventListener('click', () => page(1));
  scrollbar();
  dragging();
  // non-focusable spans; app.js's document mousedown guard keeps the keyboard in the terminal
  root.addEventListener('click', (e) => {
    const m = e.target.closest('.mark');
    // Ctrl+click: beside the active one (the split); a plain click opens / switches / closes / focuses, like its villager (spec §7)
    if (m) { if (e.ctrlKey && !m.classList.contains('sum')) actions.side(m.dataset.id); else actions.pick(m.dataset.id); }
    else if (e.target.closest('.gmore i')) { // the group's "⋯": the same menu as its right click, under it
      const id = e.target.closest('.grp').dataset.id, r = e.target.closest('.gmore i').getBoundingClientRect();
      actions.menu(id === LOOSE ? 'plaza' : 'group', id === LOOSE ? null : id, r.left, r.bottom);
    }
    else if (e.target.closest('.gname')) { const id = e.target.closest('.grp').dataset.id; actions.foldGroup(id === LOOSE ? PLAZA : id); } // F21
    else if (e.target.closest('.plus')) actions.newPick('well');
    else if (e.target.closest('.pend.some')) actions.next(); // the count never scrolls away: it reaches hidden attn marks too
    else if (e.target.closest('.upd')) actions.settings('about');
  });
  // middle click on a mark closes it (like a browser tab); the mousedown stops Chromium's autoscroll. close() asks first if busy
  root.addEventListener('mousedown', (e) => { if (e.button === 1 && e.target.closest('.mark:not(.sum)')) e.preventDefault(); });
  root.addEventListener('auxclick', (e) => { const m = e.button === 1 && e.target.closest('.mark:not(.sum)'); if (m) actions.close(m.dataset.id); });
  // overflow: the vertical wheel scrolls sideways (deltaX is native); a mouse notch eases (the platform's smooth scroll),
  // a touchpad's small deltas move 1:1
  // the row scrolling under a sliding line (a wheel, or the smooth scroll to a new mark): its target moved, so the line
  // goes and the mark's own shows (never a line landing beside the mark)
  row.addEventListener('scroll', () => { if (root.classList.contains('sliding')) { motion.stop('strip-ind'); root.classList.remove('sliding'); } cue(); }, { passive: true });
  row.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) >= 50 && !motion.reduced()) row.scrollBy({ left: e.deltaY, behavior: 'smooth' });
    else row.scrollLeft += e.deltaY;
  }, { passive: true });
  onChange((id) => { if (id && marks.has(id) && !foldOf.has(id)) { update(id); count(); } else all(); }); // folded: its group's mark sums it
  all();
}

function all() {
  const { groups, list } = M(), was = shown(lastActive);
  foldOf.clear();
  const seen = new Set();
  const gs = [...groups].sort((a, b) => a.order - b.order);
  const ids = new Set(gs.map((g) => g.id)), loose = list.filter((t) => !ids.has(t.group));
  // "sin grupo" shows with loose ones, with no group at all (the first run) and while a mark drags: a drop target out of a group
  const plaza = loose.length || !gs.length || (drag?.on && drag.kind === 'mark');
  const mutedKeys = M().ui?.mutedGroups ?? [], foldKeys = M().ui?.foldedGroups ?? [];
  const seg = (id, name, color, ts) => {
    let ge = grps.get(id);
    if (!ge) { ge = { el: el('span', `grp${id === LOOSE ? ' loose' : ''}`), ini: el('span', 'gname'), more: el('span', 'gmore'), mute: el('span', 'gmute') }; ge.mute.append(svg('mute')); ge.more.append(el('i', ''));
      ge.more.firstChild.append(svg('dots')); ge.el.dataset.id = id; grps.set(id, ge); } // data-id: menu.js's group target
    ge.more.firstChild.title = tr('strip.groupMore');
    ge.ini.dataset.name = name; // spec §4.3: groups always carry their name (CSS cuts it at 10ch; squeezed: names())
    ge.ini.style.color = color; // group color is data (Okabe-Ito); sin grupo is the chrome's muted
    const key = id === LOOSE ? PLAZA : id, folded = foldKeys.includes(key);
    ge.el.classList.toggle('folded', folded);
    ge.ini.title = `${name} · ${tr(folded ? 'strip.unfold' : 'strip.fold')} · ${tr('strip.groupMore')}`; // the whole name: the strip cuts it
    // "Silenciar el grupo" (stream s): the speaker with an x after its name
    const muted = mutedKeys.includes(key);
    ge.mute.title = tr('strip.groupMuted');
    for (const t of ts) seen.add(t.id);
    // F21: folded, one mark for the whole group (its most urgent state); its data-id is the terminal a click opens
    const sum = folded && foldSummary(ts, M().states);
    if (sum) {
      ge.sum ??= { el: el('span', 'mark sum'), glyph: svg('dormido'), st: 'dormido' };
      if (ge.sum.st !== sum.state) { const g = svg(sum.state); ge.sum.glyph.replaceWith(g); ge.sum.glyph = g; ge.sum.st = sum.state; }
      if (ge.sum.glyph.parentNode !== ge.sum.el) ge.sum.el.append(ge.sum.glyph);
      const on = ts.some((t) => t.id === M().active);
      ge.sum.el.className = `mark sum s-${sum.state}${on ? ' on' : ''}`;
      ge.sum.el.dataset.id = sum.id;
      ge.sum.el.title = `${name} · ${tr('strip.folded', ts.length)} · ${stateWord(M().states[sum.id])}
${tr('strip.foldedHint')}`;
      for (const t of ts) foldOf.set(t.id, ge.sum.el);
    }
    place(ge.el, [ge.ini, ge.more, ...(muted ? [ge.mute] : []), ...(sum ? [ge.sum.el] : ts.map((t) => mark(t.id).el))]);
    return ge.el;
  };
  place(row, [...gs.map((g) => seg(g.id, g.name, g.color, list.filter((t) => t.group === g.id))), ...(plaza ? [seg(LOOSE, tr('group.none'), 'var(--muted)', loose)] : [])]);
  for (const id of marks.keys()) if (!seen.has(id)) marks.delete(id);
  for (const id of grps.keys()) if (!groups.some((g) => g.id === id) && !(id === LOOSE && plaza)) grps.delete(id);
  for (const id of seen) update(id);
  count();
  names();
  // every title here, not once at init: a language change redraws through all()
  plus.title = tr('strip.new');
  edgeL.title = tr('strip.left'); edgeR.title = tr('strip.right');
  upd.hidden = !M().update;
  upd.title = tr('strip.update');
  const { active } = M();
  if (active !== lastActive) {
    lastActive = active;
    const to = shown(active);
    slide(was, to);
    reveal(to, !motion.reduced()); // overflow: a new active mark scrolls into view
  }
  cue();
}

// a3 (audit power item 1): a name the row squeezed under its own width (down to 5 characters, app.css) shows what tells
// it apart ("G6", "MPW", "...api": shared/groups.js shortName), never "Grup..." repeated. All full first, read once, then
// the short ones written
function names() {
  for (const e of row.querySelectorAll('.gname')) if (e.textContent !== e.dataset.name) e.textContent = e.dataset.name;
  const els = [...row.querySelectorAll('.grp:not(.loose) .gname')]; // "sin grupo" keeps its own words (CSS cuts them)
  // squeezed = cut AND under its 10ch: a long name with room keeps its own start ("Mi Proyect...")
  const squeezed = (e) => { const c = getComputedStyle(e); return e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) < parseFloat(c.maxWidth) - 0.5; };
  const all = els.map((e) => e.dataset.name), cut = els.filter((e) => e.scrollWidth > e.clientWidth + 0.5 && squeezed(e));
  for (const e of cut) e.textContent = shortName(e.dataset.name, all);
}

// ---- the overflow cue (Facu's feedback item 9, "una barrita que represente el scroll"): only while the row is cut. The
// thumb is the view's share of the row, on the strip's bottom row of pixels; an arrow covers each edge with more past it
// (a click pages that way). Whole --px: every length a multiple of it from the row's own left ----
const unit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 2;
function cue() {
  if (!row) return;
  const max = row.scrollWidth - row.clientWidth, cut = max > 1, x = row.scrollLeft;
  root.classList.toggle('cut', cut);
  edgeL.hidden = !cut || x <= 0.5;
  edgeR.hidden = !cut || x >= max - 0.5;
  sbar.hidden = !cut;
  if (!cut) return;
  const u = unit(), snap = (v) => Math.round(v / u) * u;
  const s = root.getBoundingClientRect(), r = row.getBoundingClientRect(), L = r.left - s.left, W = snap(r.width);
  edgeL.style.left = `${L}px`;
  edgeR.style.left = `${L + W - snap(edgeR.offsetWidth)}px`;
  sbar.style.left = `${L}px`; sbar.style.width = `${W}px`;
  const tw = Math.max(4 * u, snap((W * row.clientWidth) / row.scrollWidth));
  thumb.style.width = `${tw}px`;
  thumb.style.left = `${snap(((W - tw) * x) / max)}px`;
}
// an arrow's click: most of a view that way (the platform's smooth scroll; a jump when reduced)
function page(dir) { row.scrollBy({ left: dir * Math.round(row.clientWidth * 0.8), behavior: motion.reduced() ? 'auto' : 'smooth' }); }
// the scrollbar drags too: the thumb's middle follows the pointer (the row's snapping off while it does)
function scrollbar() {
  let on = false;
  const to = (e) => {
    const r = sbar.getBoundingClientRect(), tw = thumb.offsetWidth, max = row.scrollWidth - row.clientWidth;
    row.scrollLeft = Math.max(0, Math.min(1, (e.clientX - r.left - tw / 2) / Math.max(1, r.width - tw))) * max;
  };
  sbar.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; on = true; sbar.setPointerCapture(e.pointerId); row.style.scrollSnapType = 'none'; to(e); });
  sbar.addEventListener('pointermove', (e) => { if (on) to(e); });
  const end = () => { if (!on) return; on = false; row.style.scrollSnapType = ''; };
  sbar.addEventListener('pointerup', end);
  sbar.addEventListener('lostpointercapture', end);
}

// ---- a4 + groups design 3.D: drag in the strip. A mark lands before or after the mark under the pointer, or first in the
// group whose name it's over ("sin grupo" too: it moves there). A group's name lands before or after the group under it
// ("sin grupo" stays last). Past 4 px it's a drag (a click below that); a line of one --px shows where it lands; near an
// edge the row scrolls; Esc cancels. Nothing animates: whole-pixel jumps, the same with reduced motion ----
let drag = null, swallow = false, raf = 0;
const segs = () => [...row.querySelectorAll('.grp')];
const gidOf = (seg) => (seg.dataset.id === LOOSE ? null : seg.dataset.id);
function nearest(els, x) {
  let best = null, d = Infinity;
  for (const e of els) { const r = e.getBoundingClientRect(), k = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (k < d) { d = k; best = e; } }
  return best;
}
// where a drop at client x lands: { group, index, x } for a mark (x: the line's client x); { index, x } for a group
function spot(x) {
  if (drag.kind === 'mark') {
    const items = segs().flatMap((g) => [g.querySelector('.gname'), ...g.querySelectorAll('.mark:not(.sum)')]).filter((e) => e && e !== drag.el);
    const e = nearest(items, x);
    if (!e) return null;
    const seg = e.closest('.grp'), r = e.getBoundingClientRect();
    if (e.classList.contains('gname')) return { group: gidOf(seg), index: 0, x: r.right };
    const ms = [...seg.querySelectorAll('.mark:not(.sum)')].filter((m) => m !== drag.el), i = ms.indexOf(e), before = x < r.left + r.width / 2;
    return { group: gidOf(seg), index: before ? i : i + 1, x: before ? r.left : r.right };
  }
  const gs = segs().filter((g) => g.dataset.id !== LOOSE && g.dataset.id !== drag.id);
  if (!gs.length) return null;
  const span = (g) => ({ l: g.querySelector('.gname').getBoundingClientRect().left, r: g.lastElementChild.getBoundingClientRect().right });
  let i = gs.findIndex((g) => { const p = span(g); return x < (p.l + p.r) / 2; });
  if (i < 0) i = gs.length;
  const u = unit();
  return { index: i, x: i < gs.length ? span(gs[i]).l - 5 * u : span(gs.at(-1)).r + 4 * u };
}
function showDrop(at) {
  dropEl.hidden = !at;
  if (!at) return;
  const u = unit(), s = root.getBoundingClientRect();
  dropEl.style.left = `${Math.round((at.x - s.left) / u) * u}px`;
}
function finish(commit) {
  const d = drag;
  drag = null;
  cancelAnimationFrame(raf);
  if (!d?.on) return;
  swallow = true; // the click that ends a drag is no click (never a switch to the mark it lands on)
  setTimeout(() => { swallow = false; }, 0);
  try { d.el.releasePointerCapture(d.pid); } catch {}
  d.el.classList.remove('drag');
  root.classList.remove('dragging');
  row.style.scrollSnapType = '';
  showDrop(null);
  if (d.kind === 'mark') all(); // the drag's "sin grupo" goes again when nothing is loose
  // a mark dropped on the terminal: beside the active one (the split)
  if (commit && d.kind === 'mark' && document.elementFromPoint(d.cx, d.cy ?? -1)?.closest('#terms')) { A.side(d.id); return; }
  if (!commit || !d.at) return;
  if (d.kind === 'mark') A.reorder(d.id, d.at.group, d.at.index);
  else A.reorderGroup(d.id, d.at.index);
}
function dragging() {
  row.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    if (e.target.closest('.sum')) return; // F21: a folded group's mark is a click, never a drag
    const m = e.target.closest('.mark'), g = m ? null : e.target.closest('.gname'), gid = g?.parentElement.dataset.id;
    if (!m && !(g && gid !== LOOSE)) return;
    drag = { kind: m ? 'mark' : 'group', id: m ? m.dataset.id : gid, el: m ?? g, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, at: null, cx: e.clientX };
  });
  // near an edge the row scrolls under a still pointer, 2 --px a frame
  const tick = () => {
    if (!drag?.on) return;
    const r = row.getBoundingClientRect(), u = unit(), d = drag.cx < r.left + 8 * u ? -2 * u : drag.cx > r.right - 8 * u ? 2 * u : 0;
    if (d) { row.scrollLeft += d; drag.at = spot(drag.cx); showDrop(drag.at); }
    raf = requestAnimationFrame(tick);
  };
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.cx = e.clientX; drag.cy = e.clientY;
    if (!drag.on) {
      if (!dragged(e.clientX - drag.x, e.clientY - drag.y)) return;
      drag.on = true;
      if (drag.kind === 'mark' && !row.querySelector('.grp.loose')) all(); // "sin grupo" as a target
      try { drag.el.setPointerCapture(drag.pid); } catch {}
      drag.el.classList.add('drag');
      root.classList.add('dragging');
      row.style.scrollSnapType = 'none'; // the edge scroll moves a few pixels at a time
      raf = requestAnimationFrame(tick);
    }
    drag.at = spot(e.clientX);
    showDrop(drag.at);
  });
  addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.pid) finish(true); });
  addEventListener('pointercancel', () => finish(false));
  addEventListener('blur', () => finish(false));
  addEventListener('keydown', (e) => { if (drag?.on && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } }, true);
  root.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); } }, true);
}
// a mark scrolled whole into the row's view. The row snaps to an item's start (app.css), so scrollIntoView can settle on
// the snap point just short of it and leave it cut: past the right edge, the first item start from which it is whole
function reveal(el, smooth = false) {
  if (!el) return;
  const r = row.getBoundingClientRect(), e = el.getBoundingClientRect(), x = row.scrollLeft;
  if (e.left >= r.left - 0.5 && e.right <= r.right + 0.5) return;
  const want = e.left < r.left ? e.left - r.left + x : e.right - r.right + x;
  const starts = [...row.querySelectorAll('.gname, .mark')].map((k) => k.getBoundingClientRect().left - r.left + x).filter((v) => v >= want - 0.5);
  row.scrollTo({ left: e.left < r.left ? want : Math.min(...starts, e.left - r.left + x), behavior: smooth ? 'smooth' : 'auto' });
}
// the active line slides from the old mark to the new one, moving and widening in whole --px (140 ms, eased); the mark's
// own line (.mark.on::after) waits under it. Not when the new mark is out of the row's view (it scrolls there) or reduced
function slide(from, to) {
  if (!from?.isConnected || !to || from === to || motion.reduced()) return;
  const s = root.getBoundingClientRect(), v = row.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (b.left < v.left - 0.5 || b.right > v.right + 0.5 || a.right < v.left || a.left > v.right) return;
  const u = motion.hudUnit(), at = (r) => [r.left - s.left + u, r.width - 2 * u];
  root.classList.add('sliding');
  const kf = gridKeyframes('x', at(a), at(b), { dur: motion.ms(DUR.short), ease: EASE.out, unit: u, fmt: ([x, w]) => ({ left: `${x}px`, width: `${w}px` }) });
  motion.play('strip-ind', [[ind, kf]], { dur: DUR.short }).then((ok) => { if (ok) root.classList.remove('sliding'); });
}

function mark(id) {
  if (!marks.has(id)) {
    const m = { el: el('span', 'mark'), glyph: svg('dormido'), st: 'dormido', n: el('span', 'n') };
    m.el.dataset.id = id;
    m.el.append(m.glyph, m.n);
    marks.set(id, m);
  }
  return marks.get(id);
}

function update(id) {
  const { groups, list, states, active, split = [] } = M();
  const t = list.find((x) => x.id === id), m = marks.get(id);
  if (!t || !m) return;
  const s = states[id], st = stateOf(s);
  if (st !== m.st) { const g = svg(st); m.glyph.replaceWith(g); m.glyph = g; m.st = st; }
  // beside: the other pane of the split (spec 2026-12-07-worktree-split), shown but without the keyboard
  m.el.className = `mark s-${st}${id === active ? ' on' : split.includes(id) ? ' beside' : ''}${off.has(id) ? ' off' : ''}`;
  m.n.textContent = numberOf(list, id) ?? '';
  m.el.title = `${markTitle(groups.find((g) => g.id === t.group)?.name ?? tr('group.none'), label(t, list), s)}\n${tr('strip.markHint')}`; // how it changes group (feedback: no one found "Mover a")
}

function count() {
  const { list, states } = M();
  // the tray's count (what blocks: a "!", an error) in orange; with none, the ✓ ones quiet. A click walks the whole queue
  const q = queue(list, states), n = blocking(q.map((t) => states[t.id])), done = q.filter((t) => needs(states[t.id]) === 2).length;
  pend.firstChild.textContent = n || done;
  pend.lastChild.textContent = n || !done ? tr('pending', n) : tr('pend.done', done);
  pend.classList.toggle('some', q.length > 0);
  pend.classList.toggle('block', n > 0);
  pend.title = q.length ? `${waitWords(n, done)} · ${tr('pending.next')}` : '';
}

// Task 68: the scene calls this when the set of villagers outside a panned view changes (never per frame)
export function offView(ids) {
  off = new Set(ids);
  for (const [id, m] of marks) m.el.classList.toggle('off', off.has(id));
}

// the driver's view (AUTO): the names as stored and as shown, the marks by group, the numbers, the scroll, the cue, a drag
export function state() {
  const r = (e) => { if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
  return {
    groups: segs().map((g) => ({ id: g.dataset.id, name: g.querySelector('.gname').dataset.name, shown: g.querySelector('.gname').textContent, folded: g.classList.contains('folded'), marks: [...g.querySelectorAll('.mark:not(.sum)')].map((m) => m.dataset.id) })),
    numbers: Object.fromEntries([...marks].map(([id, m]) => [id, m.n.textContent])),
    scroll: { left: row.scrollLeft, width: row.scrollWidth, client: row.clientWidth }, cut: root.classList.contains('cut'),
    row: r(row), edgeL: r(edgeL), edgeR: r(edgeR), bar: r(sbar), thumb: sbar.hidden ? null : r(thumb),
    drag: drag?.on ? { kind: drag.kind, id: drag.id, at: drag.at, line: r(dropEl) } : null,
  };
}

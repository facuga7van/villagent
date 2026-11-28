// The strip (spec §4.3): per group its initial, then one mark per terminal; the loose ones last under "sin grupo" (groups
// design 3.1: last, so a new loose one never shifts the groups' Ctrl+1..9); a "+" (a new terminal: the picker, 2.F, for
// the isla mini and a cut town where the well is out of view); the pending count on the right.
// Marks are reused by id: a state change touches ONE mark, a full pass only moves/updates nodes (no innerHTML).
import { svg, stateOf, markTitle } from './glyphs.js';
import { label, numberOf } from '../shared/order.js';
import { t as tr } from '../shared/i18n.js';
import { gridKeyframes, DUR, EASE } from '../shared/motion.js';
import * as motion from './motion.js';
import { PLAZA } from '../shared/signals.js';

const root = document.getElementById('strip');
const marks = new Map(); // id -> { el, glyph, st, n }
const grps = new Map();  // group id -> { el, ini }
let M, row, pend, ind, plus, show, upd, lastActive = null;
const LOOSE = '~plaza'; // the loose segment's data-id: menu.js opens the plaza's menu on it
let off = new Set(); // Task 68: the villagers a panned island doesn't show (scene.js): their marks carry a top bar

const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
// replaceChildren only when the order really changed: a mark under the mouse keeps its place (and its click)
const place = (parent, kids) => {
  if (kids.length !== parent.children.length || kids.some((k, i) => parent.children[i] !== k)) parent.replaceChildren(...kids);
};

export function init({ model, onChange, actions }) {
  M = model;
  row = el('div', 'groups');
  pend = el('span', 'pend');
  pend.append(el('b', ''), el('span', 'w'));
  ind = el('span', 'ind'); // the active mark's line while it slides to a new one (spec §5.3)
  plus = el('span', 'plus');
  plus.append(svg('plus'));
  plus.title = tr('strip.new');
  // the isla mini's visible way back (audit first-run item 10): a pixel ▲ at the strip's end, only folded (app.css)
  show = el('span', 'show');
  show.append(svg('up'));
  // stream s (audit public item 3): an update found, downloading or ready: a small dot; a click opens Acerca de
  upd = el('span', 'upd');
  upd.append(el('i', ''));
  root.replaceChildren(row, plus, upd, pend, show, ind);
  // the row's width changes (the isla mini is narrower, its ▲ takes room, the box follows the town a moment later): the
  // active mark stays in view
  new ResizeObserver(() => reveal(marks.get(M().active)?.el)).observe(row);
  // non-focusable spans; app.js's document mousedown guard keeps the keyboard in the terminal
  root.addEventListener('click', (e) => {
    const m = e.target.closest('.mark');
    if (m) actions.pick(m.dataset.id); // open / switch / close / focus, like its villager (spec §7)
    else if (e.target.closest('.plus')) actions.newPick('well');
    else if (e.target.closest('.pend.some')) actions.next(); // the count never scrolls away: it reaches hidden attn marks too
    else if (e.target.closest('.show')) actions.toggleCollapse();
    else if (e.target.closest('.upd')) actions.settings('about');
  });
  // the isla mini (Task 26c): a double click on the strip (not on a mark: those are clicks) goes back to the island
  root.addEventListener('dblclick', (e) => { if (M().layout.collapsed && !e.target.closest('.mark, .pend.some, .show, .plus')) actions.toggleCollapse(); });
  // overflow: the vertical wheel scrolls sideways (deltaX is native); a mouse notch eases (the platform's smooth scroll),
  // a touchpad's small deltas move 1:1
  // the row scrolling under a sliding line (a wheel, or the smooth scroll to a new mark): its target moved, so the line
  // goes and the mark's own shows (never a line landing beside the mark)
  row.addEventListener('scroll', () => { if (root.classList.contains('sliding')) { motion.stop('strip-ind'); root.classList.remove('sliding'); } }, { passive: true });
  row.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) >= 50 && !motion.reduced()) row.scrollBy({ left: e.deltaY, behavior: 'smooth' });
    else row.scrollLeft += e.deltaY;
  }, { passive: true });
  onChange((id) => { if (id && marks.has(id)) { update(id); count(); } else all(); });
  all();
}

function all() {
  const { groups, list } = M(), was = marks.get(lastActive)?.el;
  const seen = new Set();
  const gs = [...groups].sort((a, b) => a.order - b.order);
  const ids = new Set(gs.map((g) => g.id)), loose = list.filter((t) => !ids.has(t.group));
  const mutedKeys = M().ui?.mutedGroups ?? [];
  const seg = (id, name, color, ts) => {
    let ge = grps.get(id);
    if (!ge) { ge = { el: el('span', `grp${id === LOOSE ? ' loose' : ''}`), ini: el('span', 'gname'), mute: el('span', 'gmute') }; ge.mute.append(svg('mute')); ge.el.dataset.id = id; grps.set(id, ge); } // data-id: menu.js's group target
    ge.ini.textContent = name; // spec §4.3: groups always carry their name (CSS cuts it at 10ch)
    ge.ini.style.color = color; // group color is data (Okabe-Ito); sin grupo is the chrome's muted
    ge.ini.title = name;
    // "Silenciar el grupo" (stream s): the speaker with an x after its name
    const muted = mutedKeys.includes(id === LOOSE ? PLAZA : id);
    ge.mute.title = tr('strip.groupMuted');
    place(ge.el, [ge.ini, ...(muted ? [ge.mute] : []), ...ts.map((t) => { seen.add(t.id); return mark(t.id).el; })]);
    return ge.el;
  };
  place(row, [...gs.map((g) => seg(g.id, g.name, g.color, list.filter((t) => t.group === g.id))), ...(loose.length || !gs.length ? [seg(LOOSE, tr('group.none'), 'var(--muted)', loose)] : [])]); // no group at all: it says so (the first run)
  for (const id of marks.keys()) if (!seen.has(id)) marks.delete(id);
  for (const id of grps.keys()) if (!groups.some((g) => g.id === id) && !(id === LOOSE && (loose.length || !gs.length))) grps.delete(id);
  for (const id of seen) update(id);
  count();
  // folded, the strip says how it comes back (its marks and the count keep their own titles)
  const mini = !!M().layout.collapsed;
  root.title = mini ? tr('strip.mini') : '';
  show.title = tr('strip.show');
  upd.hidden = !M().update;
  upd.title = tr('strip.update');
  const { active } = M();
  if (active !== lastActive) {
    lastActive = active;
    const to = marks.get(active)?.el;
    slide(was, to);
    reveal(to, !motion.reduced()); // overflow: a new active mark scrolls into view
  }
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
  const { groups, list, states, active } = M();
  const t = list.find((x) => x.id === id), m = marks.get(id);
  if (!t || !m) return;
  const s = states[id], st = stateOf(s);
  if (st !== m.st) { const g = svg(st); m.glyph.replaceWith(g); m.glyph = g; m.st = st; }
  m.el.className = `mark s-${st}${id === active ? ' on' : ''}${off.has(id) ? ' off' : ''}`;
  m.n.textContent = numberOf(list, id) ?? '';
  m.el.title = markTitle(groups.find((g) => g.id === t.group)?.name ?? tr('group.none'), label(t, list), s);
}

function count() {
  const { list, states } = M();
  const n = list.filter((t) => states[t.id]?.state === 'attn' || states[t.id]?.state === 'listo').length;
  pend.firstChild.textContent = n;
  pend.lastChild.textContent = tr('pending', n);
  pend.classList.toggle('some', n > 0);
  pend.title = n ? tr('pending.next') : '';
}

// Task 68: the scene calls this when the set of villagers outside a panned view changes (never per frame)
export function offView(ids) {
  off = new Set(ids);
  for (const [id, m] of marks) m.el.classList.toggle('off', off.has(id));
}

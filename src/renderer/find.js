// The scrollback search (Ctrl+Shift+F): a box in the title bar over the active view's SearchAddon. Open = the keyboard
// in the box: Enter / Shift+Enter = next / previous, Esc closes; a press in the terminal or a switch closes it too.
// It shows "n de m" (the addon counts only with decorations on: matches in --border, the current one framed in white).
import { t as tr } from '../shared/i18n.js';
import { capsTop } from './menu.js';

const el = document.getElementById('find');
const input = el.querySelector('input'), count = el.querySelector('.find-count');
let v = null, sub = null, back = () => {};
let deco = null; // theme.css colors, as #rrggbb (the addon wants that format)

function colors() {
  const css = getComputedStyle(document.documentElement), c = (k) => css.getPropertyValue(k).trim();
  deco = { matchBackground: c('--border'), matchOverviewRuler: c('--border'), activeMatchBackground: c('--dim'), activeMatchBorder: c('--text-strong'),
    activeMatchColorOverviewRuler: c('--text-strong') };
}

export function init(o) {
  back = o.back;
  colors();
  addEventListener('aldea-theme', colors); // stream x: a world theme swaps these roles live
  input.spellcheck = false;
  input.addEventListener('input', () => go(1, true));
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(e.shiftKey ? -1 : 1); }
  });
}

function go(d, incremental = false) {
  if (!v) return;
  const q = input.value;
  if (!q) { v.search.clearDecorations(); v.term.clearSelection(); count.textContent = ''; return; }
  const o = { decorations: deco, incremental };
  if (d > 0) v.search.findNext(q, o); else v.search.findPrevious(q, o);
}

const show = ({ resultIndex: i, resultCount: n }) => {
  count.textContent = !input.value ? '' : !n ? tr('find.none') : i < 0 ? tr('find.many', n) : tr('find.count', i + 1, n);
};

// open on view `view` (the active one), or just take the keyboard back if it already is
export function open(view) {
  if (v !== view) { close(false); v = view; sub = v.search.onDidChangeResults(show); }
  el.hidden = false;
  input.placeholder = tr('find.place'); // the language may have changed since
  fit();
  input.focus();
  input.select();
  if (input.value) go(1);
}

// focus = the keyboard back to the terminal; false = the caller moves it (a switch, a press in the terminal)
export function close(focus = true) {
  if (!v && el.hidden) return;
  sub?.dispose(); sub = null;
  v?.search.clearDecorations();
  v = null;
  el.hidden = true;
  count.textContent = '';
  if (focus) back();
}

export const isOpen = () => !el.hidden;
export const focus = () => input.focus();
export const viewOf = () => v;
export const state = () => ({ open: !el.hidden, query: input.value, count: count.textContent, focused: document.activeElement === input });

// the box is the rename box's twin: 13 rows over the title bar, its caps on the bar's (menu.js measures where the letter
// puts them in the 7 art px band; the bar's caps sit --cap-in into it: theme.css's formula, a custom property reads unresolved)
function fit() {
  const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')), lh = 7 * px, dpx = 1 / devicePixelRatio;
  const capIn = Math.floor((7 * px - 9 * dpx) / 2 / dpx + 1e-6) * dpx, pt = Math.max(0, 2 * px + capIn - capsTop(lh));
  input.style.paddingTop = `${pt}px`;
  input.style.paddingBottom = `${11 * px - lh - pt}px`;
}

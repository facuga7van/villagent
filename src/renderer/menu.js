// Context menus and rename (spec §4.4). Never imports app.js: it gets model and actions in init().
// The scene answers what's under the mouse (setSceneTarget): a villager, a building or the island's ground.
import { idoc } from './island.js';

let M, A, box = null, sceneHit = null;

export function init({ model, actions }) {
  M = model; A = actions;
  // the town is in the island's window (island.js): its menus pop there
  idoc.addEventListener('contextmenu', (e) => {
    box?.blur();
    e.preventDefault();
    if (e.target.closest('#scene')) { const h = sceneHit?.(e.clientX, e.clientY); if (h) openMenu(h.target, h.id, e.clientX, e.clientY, 'island'); }
  });
  document.addEventListener('contextmenu', (e) => {
    box?.blur(); // an open rename ends (cancelled) before another menu opens
    e.preventDefault(); // no Chromium menu anywhere (and no stray "Inspect")
    const mark = e.target.closest('.mark:not(.sum)'), grp = e.target.closest('.gname, .gmore, .sum'); // a folded group's mark: the group's menu
    if (mark) openMenu('terminal', mark.dataset.id, e.clientX, e.clientY);
    else if (grp) { const id = grp.parentElement.dataset.id; openMenu(id === '~plaza' ? 'plaza' : 'group', id === '~plaza' ? null : id, e.clientX, e.clientY); } // "sin grupo": the plaza's
    else if (e.target.closest('#strip')) openMenu('island', null, e.clientX, e.clientY);
  });
}

// the scene answers what's under a point: { target: 'terminal' | 'group' | 'plaza' (the well) | 'island', id }, or null (not ours)
export const setSceneTarget = (fn) => { sceneHit = fn; };

// the native menu, then its action, then the keyboard back in the terminal (actions.menu, app.js). where: the window the
// point is in ('term' = this page, 'island'): main pops the menu over that one
export const openMenu = (target, id, x, y, where = 'term') => A.menu(target, id, Math.round(x), Math.round(y), where);
export const renaming = () => !!box;

// a group renames over its strip name; a terminal over the title bar when active, else over its strip mark
function anchor(target, id) {
  const q = (s) => document.querySelector(s);
  if (target === 'group') return q(`.grp[data-id="${CSS.escape(id)}"] .gname`);
  return id === M().active ? q('#titlebar .tb-label') : q(`.mark[data-id="${CSS.escape(id)}"]`);
}

// where this font's caps start in a line box `lh` CSS px tall (Chromium rounds the ascent and the half-leading per size:
// measured, never assumed)
export function capsTop(lh) {
  const d = document.createElement('div'), s = document.createElement('span');
  d.style.cssText = `position: fixed; visibility: hidden; line-height: ${lh}px`;
  s.style.cssText = 'display: inline-block; text-box: trim-both cap alphabetic';
  s.textContent = 'H';
  d.append(s);
  document.body.append(d);
  const top = s.getBoundingClientRect().top - d.getBoundingClientRect().top;
  d.remove();
  return top;
}

// an <input> laid over the label: Enter -> the trimmed text, Esc -> null. Clicks on the chrome keep it open (app.js's
// mousedown guard); only a click that moves the keyboard (a .term, or a strip mark's switch) blurs it -> null.
// Aldea keys never fire inside it (app.js skips inputs) and none of its keys reach a PTY (xterm isn't focused)
export function rename(target, id, value) {
  const a = anchor(target, id);
  if (!a || box) return Promise.resolve(null);
  return new Promise((resolve) => {
    const r = a.getBoundingClientRect();
    const input = box = document.createElement('input');
    input.className = 'rename';
    input.value = value;
    input.maxLength = 60; // = patch.js's limit
    input.spellcheck = false;
    input.style.left = `calc(${r.left}px - var(--rename-inset))`; // the text sits where the label's text was
    // the label's text box is trimmed to its caps (app.css), under its padding: the box's top 3 rows over them, its caps
    // on them (app.css .rename)
    const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')), lh = 7 * px; // the caps' band (theme.css)
    const caps = r.top + parseFloat(getComputedStyle(a).paddingTop), pt = Math.max(0, 2 * px - capsTop(lh)); // frame + pt + the caps' place in the line = 3 rows
    input.style.top = `${caps - 3 * px}px`;
    input.style.paddingTop = `${pt}px`;
    input.style.paddingBottom = `${11 * px - lh - pt}px`; // the line box fills the rest: Chromium centers it in a taller one
    input.style.width = `${Math.floor(Math.min(Math.max(r.width + 16, 160), innerWidth - r.left - 8) / px) * px}px`; // whole rows: the right edge on the grid
    input.style.fontWeight = getComputedStyle(a).fontWeight;
    const bar = a.closest('#titlebar');
    bar?.classList.add('renaming'); // only the group name stays next to the box: no cut-off cwd behind it
    const end = (v) => { if (box !== input) return; box = null; bar?.classList.remove('renaming'); input.remove(); resolve(v); };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault(); e.stopPropagation(); // prevented keydown = no keypress: the Enter never lands in the terminal
      end(e.key === 'Enter' ? input.value.trim() : null);
    });
    input.addEventListener('blur', () => { if (document.hasFocus()) end(null); }); // switching windows keeps it open
    document.body.append(input);
    input.focus();
    input.select();
  });
}

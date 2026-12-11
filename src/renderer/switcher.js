// The quick switcher (a1: audit power item 1, Ctrl+Shift+P): a filterable list of the terminals in the panel, in the
// project picker's look (picker.css) and with its scoring (shared/switcher.js, on shared/projects.js's score). Matches a
// label, a folder, a group or a state; the waiting ones on top. Enter goes there (app.js's goId: a sleeping one wakes with
// --resume), Esc goes back. The keyboard stays in its search box: its class is the picker's (pk-input), so Aldea keys
// still work there and nothing reaches a PTY (xterm has no focus). Never imports app.js.
// Typed text also finds routines (spec 2026-12-10-routines), under the terminals: Enter runs one (onRun).
//   create({ model, onGo(id), onRun(id), onCancel() }) -> { el, show(), hide(), isOpen(), focus(), refresh(), state() }
import { bare } from './crisp.js';
import { switchRows, routineRows } from '../shared/switcher.js';
import { scheduleOf } from '../shared/routines.js';
import { label, queue } from '../shared/order.js';
import { sayOf } from '../shared/signals.js';
import { svg, stateOf, stateWord } from './glyphs.js';
import { t as tr } from '../shared/i18n.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) { if (tag === 'button') e.append(bare(text)); else e.textContent = text; } return e; }; // a button paints a background (hover, chosen): its words in a bare span

export function create({ model: M, onGo, onRun, onCancel }) {
  const el = h('div', 'picker switcher');
  el.hidden = true;
  let open = false, query = '', sel = 0, rows = [];
  const input = h('input', 'pk-input');
  input.type = 'text'; input.spellcheck = false; input.autocomplete = 'off';
  input.dataset.k = 'switch';
  input.addEventListener('input', () => { query = input.value; sel = 0; draw(); });
  input.addEventListener('keydown', onKey);

  function show() { query = ''; input.value = ''; sel = 0; open = true; el.hidden = false; draw(); focus(); }
  function hide() { open = false; el.hidden = true; }
  function focus() { if (open && document.activeElement !== input) input.focus({ preventScroll: true }); }

  // the terminals as switchRows reads them, in Aldea order
  function items() {
    const { list, groups, states, active } = M(), q = queue(list, states).map((t) => t.id);
    return { active, all: list.map((t) => {
      const g = groups.find((x) => x.id === t.group), s = states[t.id], k = q.indexOf(t.id);
      return { id: t.id, label: label(t, list), cwd: t.cwd ?? '', group: g?.name ?? null, color: g?.color ?? null, word: stateWord(s), state: stateOf(s),
        ...(k >= 0 && { wait: k, say: sayOf(s) }) };
    }) };
  }

  function draw() {
    if (!open) return;
    const had = document.activeElement === input, { all, active } = items();
    const terms = switchRows(all, query, active), routines = routineRows(M().routines ?? [], query);
    rows = [...terms, ...routines];
    sel = Math.max(0, Math.min(sel, rows.length - 1));
    input.placeholder = tr('sw.search');
    const head = h('div', 'pk-head'), x = h('button', 'pk-x');
    x.append(svg('close')); x.tabIndex = -1; x.title = tr('pk.esc');
    x.addEventListener('click', () => onCancel?.());
    head.append(h('span', 'pk-title', tr('sw.title')), h('span', 'pk-fill'), h('span', 'pk-esc', tr('pk.esc')), x);
    const body = h('div', 'pk-body'), search = h('label', 'pk-search'), sect = h('div', 'pk-sect'), box = h('div', 'pk-rows');
    search.append(h('span', 'pk-prompt', '>'), input);
    sect.append(h('span', null, tr('sw.terms')), h('span', 'pk-line'), h('span', null, query.trim() ? tr('pk.of', terms.length, all.length) : String(all.length)));
    terms.forEach((r, i) => box.append(rowEl(r, i, r.id === active)));
    if (!terms.length) box.append(h('div', 'pk-empty', tr('sw.none')));
    body.append(search, sect, box);
    if (routines.length) {
      const rs = h('div', 'pk-sect'), rbox = h('div', 'pk-rows');
      rs.append(h('span', null, tr('sw.routines')), h('span', 'pk-line'), h('span', null, String(routines.length)));
      routines.forEach((r, k) => rbox.append(routineEl(r, terms.length + k)));
      body.append(rs, rbox);
    }
    el.replaceChildren(head, body, h('div', 'pk-keys', tr('sw.keys')));
    if (had) input.focus({ preventScroll: true });
    box.querySelector('.pk-row.on')?.scrollIntoView({ block: 'nearest' });
  }

  // its state glyph (color by state class, as the strip's marks), the label with the matched letters underlined, the
  // folder, the group (its color square, or "sin grupo"), the state word
  const pathCell = (cwd) => { const pa = h('span', 'pk-pa'); pa.append(h('bdi', null, cwd)); return pa; };
  function rowEl(r, i, isActive) {
    const e = h('div', `pk-row sw-row s-${r.state}${i === sel ? ' on' : ''}${isActive ? ' here' : ''}`);
    e.dataset.i = i; e.dataset.id = r.id;
    const nm = h('span', 'pk-nm'), hits = new Set(r.hits);
    [...r.label].forEach((c, k) => nm.append(hits.has(k) ? h('u', null, c) : c));
    const gr = h('span', `pk-gr${r.group === null ? ' none' : ''}`);
    if (r.group === null) gr.textContent = tr('group.none');
    else { const sq = h('span', 'pk-sq'); sq.style.background = r.color; gr.append(sq, h('span', null, r.group)); } // a group's color is data
    // one in the queue says what it waits for where its folder goes (the folder stays in the tooltip)
    const pa = pathCell(r.say ?? r.cwd);
    if (r.say) pa.classList.add('sw-say');
    e.append(svg(r.state), nm, pa, gr, h('span', 'pk-ag sw-st', r.word)); // bdi: see picker.js
    e.title = r.cwd;
    e.addEventListener('mousemove', () => { if (sel !== i) { sel = i; el.querySelectorAll('.pk-row').forEach((x) => x.classList.toggle('on', +x.dataset.i === sel)); } });
    e.addEventListener('click', () => { sel = i; go(); });
    return e;
  }
  // a routine: its name (matched letters underlined), its folder, when it runs, "correr"
  function routineEl(r, i) {
    const e = h('div', `pk-row sw-row s-routine${i === sel ? ' on' : ''}`);
    e.dataset.i = i; e.dataset.routine = r.id;
    const nm = h('span', 'pk-nm'), hits = new Set(r.hits);
    [...r.name].forEach((c, k) => nm.append(hits.has(k) ? h('u', null, c) : c));
    e.append(svg('right'), nm, pathCell(r.cwd), h('span', 'pk-gr none', scheduleOf(r, tr)), h('span', 'pk-ag sw-st', tr('sw.run')));
    e.title = r.cwd;
    e.addEventListener('mousemove', () => { if (sel !== i) { sel = i; el.querySelectorAll('.pk-row').forEach((x) => x.classList.toggle('on', +x.dataset.i === sel)); } });
    e.addEventListener('click', () => { sel = i; go(); });
    return e;
  }
  const go = () => { const r = rows[sel]; if (r?.kind === 'routine') onRun?.(r.id); else if (r) onGo?.(r.id); };

  function onKey(e) {
    if (e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); }, k = e.key, n = rows.length;
    if ((k === 'ArrowDown' || k === 'ArrowUp') && n) { stop(); sel = (sel + (k === 'ArrowDown' ? 1 : n - 1)) % n; draw(); return; }
    if (k === 'PageDown' || k === 'PageUp') { stop(); sel = Math.max(0, Math.min(n - 1, sel + (k === 'PageDown' ? 8 : -8))); draw(); return; }
    if (k === 'Enter') { stop(); go(); return; }
    if (k === 'Escape') { stop(); onCancel?.(); return; }
    if (k === 'Tab') { stop(); return; } // nowhere else to go: never out of the box
    // the rest is typing: the input's own
  }

  const state = () => ({ open, query, sel, focusIn: document.activeElement === input, rows: rows.map((r) => ({ id: r.id, label: r.label ?? r.name, state: r.state ?? null, kind: r.kind ?? 'terminal', hits: r.hits })) });
  return { el, show, hide, isOpen: () => open, focus, refresh: draw, state };
}

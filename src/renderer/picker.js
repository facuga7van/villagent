// The project picker (groups design 2.A-2.E): what a new terminal opens in, inside the panel (like the welcome card) or
// embedded in the welcome card's step 3 (2.4). One search box with the keyboard in it, the folders ranked by frecency
// (shared/projects.js: open terminals, Villagent's own history, Claude Code's ~/.claude*/projects), "Abrir <ruta>" for a
// typed path and "Abrir carpeta..." always last. The footer says the group the terminal goes to (the folder remembers
// its group, 2.E) and the type: Enter = claude, Ctrl+Enter = shell. Keyboard only works everywhere (2.3) and nothing
// reaches a PTY (the keyboard is in this input; app.js skips inputs). Never imports app.js.
//   create({ model, api, embedded, onChoose, onCancel }) -> { el, show(opts), hide(), isOpen(), focus(), refresh(), state() }
//   opts = { fixed: a group id or null (a hall's "Nueva terminal aquí"), context: the group when nothing else says (the
//   active terminal's for Ctrl+Shift+O, null for the well) }. onChoose({ cwd, kind, group, newGroup? }): newGroup = the
//   name of a group to create first (the dropdown's "+ Nuevo grupo: <carpeta>")
import { bare } from './crisp.js';
import { merge, rank, pathLike, groupFor, baseName } from '../shared/projects.js';
import { svg } from './glyphs.js';
import { t as tr } from '../shared/i18n.js';

const MAX_ROWS = 60, EMBED_ROWS = 4, SITES = 8;
const NEW = '+new';
let claude = []; // Claude Code's projects as main last scanned them (shared by every picker)
const all = new Set();

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) { if (tag === 'button') e.append(bare(text)); else e.textContent = text; } return e; }; // a button paints a background (hover, chosen): its words in a bare span
const sq = (color) => { const s = h('span', 'pk-sq'); s.style.background = color; return s; }; // a group's color is data

// how long ago, in the chrome's short words
export function ago(at, now) {
  const m = (now - at) / 60e3;
  if (m < 1) return tr('age.now');
  if (m < 60) return tr('age.min', Math.floor(m));
  if (m < 24 * 60) return tr('age.h', Math.floor(m / 60));
  if (m < 48 * 60) return tr('age.day');
  if (m < 7 * 24 * 60) return tr('age.d', Math.floor(m / 1440));
  if (m < 35 * 24 * 60) return tr('age.w', Math.floor(m / 10080));
  return tr('age.old');
}

export function create({ model: M, api, embedded = false, onChoose, onCancel }) {
  const el = h('div', `picker${embedded ? ' embedded' : ''}`);
  el.hidden = !embedded;
  let open = embedded, opts = {}, query = '', sel = 0, kind = 'claude', pickedGroup, drop = null, dirOk = null, rows = [];
  const me = { el, show, hide, isOpen: () => open, focus, refresh: draw, state };
  all.add(me);

  const input = h('input', 'pk-input');
  input.type = 'text'; input.spellcheck = false; input.autocomplete = 'off';
  input.dataset.k = 'pick';
  input.placeholder = tr('pk.search');
  input.addEventListener('input', () => { query = input.value; sel = 0; checkDir(); draw(); });
  input.addEventListener('keydown', onKey);

  function show(o = {}) {
    opts = o; query = ''; input.value = ''; sel = 0; kind = 'claude'; pickedGroup = undefined; drop = null; dirOk = null;
    open = true; el.hidden = false;
    load();
    draw();
    focus();
  }
  function hide() { if (embedded) return; open = false; el.hidden = true; drop = null; }
  function focus() { if (open && document.activeElement !== input) input.focus({ preventScroll: true }); }
  // what main has: Claude Code's list (cached: at once) and the own history; a fresh scan lands later ('projects')
  async function load() {
    const r = await api.invoke('projects');
    if (r?.claude) claude = r.claude;
    if (r?.own) M().ui.projects = r.own;
    draw();
  }
  // a typed path: main says whether it is a folder (the "Abrir <ruta>" row only for one that exists)
  let asked = '';
  async function checkDir() {
    const q = query.trim();
    if (!pathLike(q)) { dirOk = null; return; }
    asked = q;
    const ok = await api.invoke('isDir', q);
    if (asked === q) { dirOk = ok ? q : null; draw(); }
  }

  const now = () => Date.now();
  function list() {
    const m = M(), src = merge({ open: m.terminals, own: m.ui.projects ?? {}, claude }, now());
    return rank(src, query, now());
  }
  // the group a new terminal in `cwd` goes to: the one picked in the dropdown, else the rule (2.E). A pick sticks until
  // the picker closes: moving the mouse over the rows on the way to a click, typing or the arrows never undo it
  const groupOf = (cwd) => {
    if (pickedGroup !== undefined) return pickedGroup;
    const m = M();
    return groupFor({ fixed: opts.fixed, cwd, groups: m.groups, terminals: m.terminals, projects: m.ui.projects ?? {}, context: opts.context ?? null });
  };
  const ownGroup = (cwd) => { const m = M(); return groupFor({ cwd, groups: m.groups, terminals: m.terminals, projects: m.ui.projects ?? {}, context: null }); };
  const full = () => M().groups.length >= SITES;
  const current = () => rows[sel] ?? null;

  function rowsNow() {
    const ps = list(), out = [];
    if (dirOk && dirOk === query.trim()) out.push({ kind: 'path', cwd: dirOk });
    for (const p of ps.slice(0, embedded ? EMBED_ROWS : MAX_ROWS)) out.push({ kind: 'project', ...p });
    out.push({ kind: 'folder' });
    return { out, total: ps.length };
  }

  function draw() {
    if (!open) return;
    const had = document.activeElement === input; // before the input moves into its new box (moving it drops the focus)
    const m = M(), { out, total } = rowsNow(), base = merge({ open: m.terminals, own: m.ui.projects ?? {}, claude }, now()).length;
    rows = out;
    sel = Math.max(0, Math.min(sel, rows.length - 1));
    input.placeholder = tr('pk.search'); // the language may have changed (Opciones)
    const kids = [];
    if (!embedded) {
      const head = h('div', 'pk-head');
      const x = h('button', 'pk-x');
      x.append(svg('close')); x.tabIndex = -1; x.title = tr('pk.esc');
      x.addEventListener('click', () => onCancel?.());
      head.append(h('span', 'pk-title', tr('pk.title')), h('span', 'pk-fill'), h('span', 'pk-esc', tr('pk.esc')), x);
      kids.push(head);
    }
    const body = h('div', 'pk-body');
    const search = h('label', 'pk-search');
    search.append(h('span', 'pk-prompt', '>'), input);
    body.append(search);
    if (!embedded) {
      const sect = h('div', 'pk-sect');
      sect.append(h('span', null, tr('pk.projects')), h('span', 'pk-line'), h('span', null, query.trim() ? tr('pk.of', total, base) : String(base)));
      body.append(sect);
    }
    const box = h('div', 'pk-rows');
    rows.forEach((r, i) => box.append(rowEl(r, i)));
    if (!rows.some((r) => r.kind !== 'folder') && query.trim()) box.prepend(h('div', 'pk-empty', tr('pk.none')));
    body.append(box);
    kids.push(body);
    if (!embedded) kids.push(foot());
    kids.push(h('div', 'pk-keys', tr(embedded ? 'pk.keys.first' : drop ? 'pk.keys.drop' : 'pk.keys')));
    el.replaceChildren(...kids);
    if (had) input.focus({ preventScroll: true });
    box.querySelector('.pk-row.on')?.scrollIntoView({ block: 'nearest' });
  }

  function rowEl(r, i) {
    const e = h('div', `pk-row${i === sel ? ' on' : ''}${r.kind === 'project' ? '' : ' act'}`);
    e.dataset.i = i;
    if (r.kind === 'folder') {
      e.append(svg('plus'), h('span', 'pk-nm', tr('pk.folder')), h('span', 'pk-k', 'Ctrl+O'));
    } else if (r.kind === 'path') {
      e.append(svg('plus'), h('span', 'pk-nm', tr('pk.openPath', r.cwd)));
    } else {
      const nm = h('span', 'pk-nm');
      const hits = new Set(r.hits);
      [...r.name].forEach((c, k) => nm.append(hits.has(k) ? h('u', null, c) : c));
      const pa = h('span', 'pk-pa'); pa.append(h('bdi', null, r.cwd)); // bdi: the rtl ellipsis box keeps a trailing '-' (C:\Users\facu-) on the right, like the title bar
      const g = M().groups.find((x) => x.id === ownGroup(r.cwd));
      const gr = h('span', `pk-gr${g ? '' : ' none'}`);
      if (g) gr.append(sq(g.color), h('span', null, g.name)); else gr.textContent = tr('group.none');
      const ag = h('span', `pk-ag${r.open ? ' open' : ''}`, r.open ? tr('pk.open', r.open) : ago(r.at, now()));
      e.append(nm, pa, ...(embedded ? [] : [gr]), ag);
      e.title = r.cwd;
    }
    e.addEventListener('mousemove', () => { if (sel !== i) { sel = i; mark(); } });
    e.addEventListener('click', () => { sel = i; choose(kind); });
    return e;
  }
  // the highlight moved by the mouse: only the classes and the footer (a redraw would eat the click's target)
  function mark() {
    el.querySelectorAll('.pk-row').forEach((x) => x.classList.toggle('on', +x.dataset.i === sel));
    const f = el.querySelector('.pk-foot');
    if (f) f.replaceWith(foot());
  }

  // Grupo [chip] (Tab opens the list) · Tipo [claude|shell] (the mouse's Ctrl+Enter)
  function foot() {
    const f = h('div', 'pk-foot'), r = current(), cwd = r?.cwd ?? null, gid = cwd ? groupOf(cwd) : pickedGroup ?? opts.fixed ?? opts.context ?? null;
    const g = M().groups.find((x) => x.id === gid);
    const chip = h('button', `pk-chip${drop ? ' focus' : ''}`);
    chip.tabIndex = -1;
    if (gid === NEW) chip.append(svg('plus'), h('span', null, cwd ? baseName(cwd) : tr('pk.newGroupBare')));
    else if (g) chip.append(sq(g.color), h('span', null, g.name));
    else chip.append(h('span', 'pk-dim', tr('group.none')));
    chip.addEventListener('click', () => { drop ? closeDrop() : openDrop(); });
    const seg = h('span', 'pk-seg');
    for (const k of ['claude', 'shell']) {
      const b = h('button', k === kind ? 'on' : '', k);
      b.tabIndex = -1;
      b.addEventListener('click', () => { kind = k; mark(); });
      seg.append(b);
    }
    const fg = h('span', 'pk-field'), ft = h('span', 'pk-field');
    fg.append(h('span', 'pk-l', tr('pk.group')), chip);
    ft.append(h('span', 'pk-l', tr('pk.type')), seg);
    f.append(fg, ft);
    if (drop) f.append(dropEl(cwd));
    return f;
  }

  // the group list over the footer: sin grupo, the groups (color, how many terminals), then "+ Nuevo grupo: <carpeta>",
  // greyed out with the reason at 8/8 (groups design 3.E)
  function items(cwd) {
    const m = M();
    const gs = [...m.groups].sort((a, b) => a.order - b.order).map((g) => ({ id: g.id, g, n: m.terminals.filter((t) => t.group === g.id).length }));
    return [{ id: null }, ...gs, { id: NEW, off: full(), name: cwd ? baseName(cwd) : null }];
  }
  function openDrop() {
    const r = current(), its = items(r?.cwd), gid = r?.cwd ? groupOf(r.cwd) : null;
    drop = { sel: Math.max(0, its.findIndex((x) => x.id === gid)) };
    draw();
  }
  function closeDrop() { drop = null; draw(); }
  function dropEl(cwd) {
    const d = h('div', 'pk-drop'), its = items(cwd);
    its.forEach((it, i) => {
      if (it.id === NEW) d.append(h('div', 'pk-dsep'));
      const e = h('div', `pk-it${i === drop.sel ? ' on' : ''}${it.off ? ' off' : ''}`);
      if (it.id === null) e.append(h('span', 'pk-dim', tr('group.none')));
      else if (it.id === NEW) { e.append(svg('plus'), h('span', null, it.name ? tr('pk.newGroup', it.name) : tr('pk.newGroupBare'))); if (it.off) e.append(h('span', 'pk-n', `${SITES}/${SITES}`)); }
      else e.append(sq(it.g.color), h('span', null, it.g.name), h('span', 'pk-n', String(it.n)));
      e.addEventListener('mousedown', (ev) => ev.preventDefault());
      e.addEventListener('click', () => { drop.sel = i; pickDrop(); });
      d.append(e);
      if (it.id === NEW && it.off) d.append(h('div', 'pk-note', tr('pk.full')));
    });
    return d;
  }
  function pickDrop() {
    const it = items(current()?.cwd)[drop.sel];
    if (!it || it.off) return;
    pickedGroup = it.id;
    closeDrop();
  }

  // Enter (claude) / Ctrl+Enter (shell) / Alt+Enter (a claude in a new git worktree of that folder's repo) / a click: the
  // row's folder, or the folder dialog
  async function choose(k, worktree = false) {
    const r = current();
    if (!r) return;
    let cwd = r.cwd;
    if (r.kind === 'folder') {
      cwd = await api.invoke('pickFolder');
      if (!cwd) { focus(); return; }
    }
    const group = groupOf(cwd);
    const wt = worktree ? { worktree: true } : {};
    if (group === NEW) onChoose?.({ cwd, kind: k, group: null, newGroup: baseName(cwd), ...wt });
    else onChoose?.({ cwd, kind: k, group, ...wt });
  }

  async function forget() {
    const r = current();
    if (r?.kind !== 'project') return;
    const own = await api.invoke('hideProject', r.cwd);
    if (own) M().ui.projects = own;
    draw();
  }

  function onKey(e) {
    if (e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const k = e.key;
    if (drop) {
      const its = items(current()?.cwd);
      if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); drop.sel = (drop.sel + (k === 'ArrowDown' ? 1 : its.length - 1)) % its.length; draw(); return; }
      if (k === 'Enter') { stop(); pickDrop(); return; }
      if (k === 'Escape' || (k === 'Tab' && e.shiftKey)) { stop(); closeDrop(); return; }
      if (k === 'Tab') { stop(); return; }
    }
    if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); sel = (sel + (k === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; draw(); return; }
    if (k === 'Enter') { stop(); choose(e.ctrlKey ? 'shell' : e.altKey ? 'claude' : kind, e.altKey && !e.ctrlKey); return; }
    if (k === 'Escape') { stop(); if (!embedded) onCancel?.(); return; }
    if ((e.code === 'KeyO' || k === 'o' || k === 'O') && e.ctrlKey && !e.shiftKey && !e.altKey) { stop(); sel = rows.length - 1; choose(kind); return; }
    if (k === 'Tab') { stop(); if (!embedded && !e.shiftKey) openDrop(); return; }
    if (k === 'Delete' && current()?.kind === 'project') { stop(); forget(); return; }
    // the rest is typing: the input's own (never an Aldea key: app.js skips inputs; never a PTY: xterm has no focus)
  }

  function state() {
    const r = current();
    const ae = document.activeElement;
    return { active: ae ? `${ae.tagName}.${ae.className}` : null, visible: !!input.offsetParent, connected: input.isConnected, open, query, sel, kind, drop: drop && { sel: drop.sel, items: items(r?.cwd).map((x) => ({ id: x.id, off: !!x.off })) }, focusIn: document.activeElement === input,
      rows: rows.map((x) => ({ kind: x.kind, cwd: x.cwd ?? null, name: x.name ?? null, open: x.open ?? 0, hits: x.hits ?? [] })), group: r?.cwd ? groupOf(r.cwd) : null, note: !!el.querySelector('.pk-note') };
  }
  return me;
}

// Claude Code's list as a fresh scan left it (main's 'projects'): every open picker redraws
export function onProjects(list) {
  if (!Array.isArray(list)) return;
  claude = list;
  for (const p of all) if (p.isOpen()) p.refresh();
}

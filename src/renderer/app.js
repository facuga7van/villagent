// Boot, state cache and actions. Every action ends with the keyboard back in the active terminal (spec §4.1).
//
// 8b contract: app.js is the ONLY entry and nothing imports it (top-level await + an import cycle = TDZ errors).
// app.js imports layout.js (which owns strip.init) and, after boot, calls `layout.init({ model, onChange, actions, T })`:
//   model()      -> { groups, terminals, layout, ui, list, states, active }
//   onChange(cb) -> unsubscribe; cb(id) = that terminal's state changed, cb(null) = anything else
//   actions      -> go(n), goId(id), pick(id), wake(id), next, cycle(d), newSame, newPick, create(o), close(id?),
//                   toggleMute, menu(target, id, x, y, where) (the context menu and its choice, Task 12)
//   T            -> terminals.js (setDragging, fitVisible, focusActive, active...)
// first: it opens the island's window and moves the town's nodes there before any module reads them (spec
// 2026-12-07-terminal-window: this page is the terminal's window and owns the JS)
import { idoc, iwin } from './island.js';
import { bare } from './crisp.js';
import { ordered, label, nextNeedsYou, cycle as nextAwake, goTarget, blocking, queue } from '../shared/order.js';
import { moveTo, nameFor, dropTo, reorderGroups } from '../shared/groups.js';
import * as picker from './picker.js';
import * as switcher from './switcher.js';
import * as strip from './strip.js'; // only its state() for the driver: layout.js owns its init
import { aldeaKey, fires } from './keys.js';
import * as T from './terminals.js';
import * as layout from './layout.js';
import { decideSound, groupMuted, groupKey, PLAZA } from '../shared/signals.js';
import { RESUME_FAILED } from '../shared/reducer.js';
import { svg } from './glyphs.js';
import * as sound from './sound.js';
import * as badge from './badge.js';
import * as menu from './menu.js';
import * as scene from './scene/scene.js';
import * as hit from './hit.js';
import * as resize from './resize.js';
import * as settings from './settings.js';
import * as welcome from './welcome.js';
import * as tips from './tips.js';
import { setLang, t as tr } from '../shared/i18n.js';
import { pick as panelPick, closesOnBlur } from '../shared/panel-rule.js';
import * as motion from './motion.js';
import { closeAsk, errorText, deadKind } from '../shared/life.js';
import * as ask from './ask.js';
import * as find from './find.js';

const api = window.api;
const msgEl = document.querySelector('#msg span');

let snap = null, list = [], flash = null, auto = false;
let walk = null; // Ctrl+Shift+A's walk through the attention queue (order.js nextNeedsYou)
let hotkeyOk = true; // b3: Windows gave us the summon hotkey (boot, then each Opciones answer): a tip never teaches a dead one
let updateFace = false; // Task 35: an update found, downloading or ready (main says so): the tray's update face
let lastGeo = null; // a 'geometry' that lands before snap exists (between the snapshot reply and boot's assignment)
const soundMem = { lastAny: 0 }, sounds = { decided: 0, played: 0, log: [] }; // log: the last decisions (the driver's)
const states = {}; // id -> reducer record (+alive); accepts ids it doesn't know yet
const waking = new Set();
const exited = new Set(); // stream l: terminals whose process exited by itself (the line says "La sesión terminó"), until woken
const subs = new Set();
const showMs = []; // the last 50 show() durations; read and cleared by __t.showMs()
const openMs = []; // the same for openPanel() (closed -> open, until the next frame), read and cleared by __t.openMs()

// update: the strip's dot; split: the two terminals the split shows (spec 2026-12-07-worktree-split), or none
const model = () => ({ ...snap, list, states, active: T.active(), update: updateFace, split: T.panes() });
function onChange(cb) { subs.add(cb); return () => subs.delete(cb); }
function changed(id = null) { if (!snap) return; welcome.sync(); renderMsg(); badge.update(api, blocking(states), !!snap.ui.muted, updateFace); for (const cb of subs) cb(id); settings.refresh(); pushPanel(); }
// where the keyboard goes back after anything: Opciones while it shows, the welcome card while there's no terminal (Task
// 34), else the active terminal
// (the project picker while it shows: its search box, groups design 2.3; an open question keeps it; the search box has it
// while it's open)
// (the quick switcher while it shows: its search box, a1)
const focusBack = () => (settings.isOpen() ? settings.focus() : pk?.isOpen() ? pk.focus() : sw?.isOpen() ? sw.focus() : !snap?.terminals.length ? welcome.focus() : ask.open() ? null : find.isOpen() ? find.focus() : T.focusActive());

const relist = () => { list = ordered(snap.groups, snap.terminals); };
const activeTerm = () => snap.terminals.find((t) => t.id === T.active());

// btns (stream l): [{ k, label, run }] after the text, clickable (#msg passes the mouse elsewhere). Rebuilt only when
// something in it changed: a focused button (Tab from a dead terminal) keeps the keyboard across repaints
let msgKey = '';
function showMsg(text, isError, btns = []) {
  const key = JSON.stringify([text, !!isError, btns.map((b) => b.k + b.label)]);
  if (key === msgKey) return;
  msgKey = key;
  const bs = btns.map((b) => {
    const e = document.createElement('button');
    e.className = 'line-btn'; e.dataset.k = b.k; e.append(bare(b.label)); e.tabIndex = -1;
    if (b.title) e.title = b.title;
    e.addEventListener('click', () => b.run());
    return e;
  });
  msgEl.replaceChildren(...(isError ? [svg('error')] : []), bare(text), ...bs); // the pixel x, in currentColor (--error)
  msgEl.parentElement.hidden = !text;
  msgEl.parentElement.classList.toggle('error', !!isError);
  msgEl.classList.toggle('btns', bs.length > 0);
}
// the line's buttons from the keyboard: Tab from the dead terminal lands on the first; Left / Right (and Tab) walk them,
// Enter / Space press one, Esc goes back to the terminal
const msgBtns = () => [...msgEl.querySelectorAll('.line-btn')];
msgEl.addEventListener('keydown', (e) => {
  const bs = msgBtns(), i = bs.indexOf(document.activeElement);
  if (i < 0) return;
  const d = e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? -1 : 0;
  if (d) { e.preventDefault(); bs[(i + d + bs.length) % bs.length].focus(); }
  else if (e.key === 'Escape') { e.preventDefault(); focusBack(); }
});

// one line in the terminal area: a failed action; the active terminal without a process (stream l): exited ("La sesión
// terminó · Enter la retoma"), asleep, or failed with its buttons; how to pick one; or, with no terminal and the welcome
// card gone for good (tipsSeen), the one-line empty state (kept minimal: the new-terminal flow may replace it)
function renderMsg() {
  const id = T.active(), s = states[id];
  if (flash) return showMsg(tr(flash), true); // main's errors come translated; a code (or a raw message) goes through t
  const dead = deadKind(s, { exited: exited.has(id), waking: waking.has(id) });
  if (dead === 'error') {
    // Enter (or any key) = what Ctrl+n did: a fresh restart for a failed resume, else a wake that retries (goId)
    // a failed resume: no Reintentar (the same --resume fails again), Empezar de cero takes Enter
    return showMsg(errorText(s.error), true, [
      ...(s.error === RESUME_FAILED ? [] : [{ k: 'retry', label: tr('err.btnRetry'), title: 'Enter', run: () => actions.retry(id) }]),
      { k: 'fresh', label: tr('err.btnFresh'), title: s.error === RESUME_FAILED ? 'Enter' : '', run: () => actions.fresh(id) },
      { k: 'close', label: tr('err.btnClose'), title: 'Ctrl+Shift+W', run: () => actions.close(id) },
    ]);
  }
  if (dead) return showMsg(tr(`dead.${dead}`), false);
  if (!snap.terminals.length && !welcome.isShown()) {
    return showMsg(tr('empty.none'), false, [
      // both open the picker (groups design 2.A): Recientes only once the picker's own history has a folder
      { k: 'new', label: tr('empty.new'), run: () => actions.newPick('well') },
      ...(Object.keys(snap.ui.projects ?? {}).length ? [{ k: 'recent', label: tr('empty.recent'), run: () => actions.newPick('well') }] : []),
    ]);
  }
  showMsg(id || !snap.terminals.length ? '' : tr('hint.pick'), false);
}
// a key typed into a terminal without a process (stream l): never dropped in silence. Enter or any key wakes it (goId:
// --resume, or a retry / a fresh start for an error), Tab goes to the line's buttons; escape sequences (focus and mouse
// reports, arrows) wake nothing. -> true = handled here, nothing goes to main
function deadKey(id, d) {
  const s = states[id];
  if (!s || s.alive || waking.has(id) || id !== T.active()) return false;
  if (d === '\t' && msgBtns().length) { msgBtns()[0].focus(); return true; }
  if (!d.startsWith('\x1b')) actions.goId(id);
  return true;
}

// ---- the panel = the terminal's own window (spec 2026-12-07-terminal-window): open = main shows it + the WebGL context +
// the keyboard; close = main hides it (the terminals go on; Windows hands the foreground to the window before). Not saved:
// hidden at boot, except with no terminal at all (the first run: its hint is in the panel, and there is no villager to
// click). Opening or closing never resizes a PTY ----
let panelOpen = false, fakeFocus = null; // fakeFocus: the driver's stand-in for document.hasFocus() (AUTO never has focus)
let hiddenNow = false; // main hid the island (tray, a fullscreen app): its tips wait for 'shown'
const hasFocus = () => fakeFocus ?? document.hasFocus();
// focus: false = shown without taking the window's focus (the first run's panel at boot: launching never steals it)
function openPanel({ focus = true } = {}) {
  if (!panelOpen) {
    const t0 = performance.now();
    panelOpen = true;
    document.body.classList.add('open');
    T.attachGL();
    requestAnimationFrame(() => { if (openMs.push(performance.now() - t0) > 50) openMs.shift(); });
    changed(); // main hears panelState
  }
  api.send('termShow', { focus }); // shown (again: maybe minimized or behind) and, unless focus false, the keyboard
  focusBack();
}
function closePanel() {
  if (!panelOpen) return;
  settings.hide(); // the next open is the terminal's
  hidePicker();
  hideSwitcher();
  panelOpen = false;
  document.body.classList.remove('open');
  api.send('termHide');
  T.detachGL();
  changed();
}
// main caches { open, active, focused } (it can't ask the renderer): pushed on every change, deduped. focused = the
// terminal's window has the keyboard
let panelSent = '';
function pushPanel() {
  const s = { open: panelOpen, active: T.active(), focused: panelOpen && hasFocus(), closing: false };
  const k = JSON.stringify(s);
  if (k !== panelSent) { panelSent = k; api.send('panelState', s); }
}

// switch to `id` and wake it; open = the panel opens on it too (every action that ends in a terminal, spec §7)
// wake: false = show it as it is (stream l: the next one after a close, never woken by it); fresh: true / false overrides
// the failed-resume rule (the error line's Empezar de cero / Reintentar)
let prevActive = null; // the terminal active before the last switch
async function goId(id, { open = true, wake = true, fresh: fresh0 } = {}) {
  if (!snap.terminals.some((t) => t.id === id)) return;
  if (open) { settings.hide(); hidePicker(); hideSwitcher(); } // going to a terminal leaves Opciones, the picker and the switcher
  const fresh = !T.view(id); // a new view on a live PTY (after a renderer crash) needs the program to repaint
  T.ensureView(id, snap.terminals.find((t) => t.id === id).kind);
  const t0 = performance.now();
  if (T.active() && T.active() !== id) prevActive = T.active(); // Ctrl+Shift+D splits with it
  T.show(id);
  if (open) openPanel(); // after show: the context goes straight to the new active view
  // spec risk 5: the driver checks every switch < 50 ms, until the next frame (registered after show: after xterm's draw)
  requestAnimationFrame(() => { if (showMs.push(performance.now() - t0) > 50) showMs.shift(); });
  changed();
  const s = states[id];
  // alive = just show it (an 'error' from StopFailure is a live claude)
  if (s?.alive || waking.has(id)) { if (fresh && s?.alive) api.send('nudge', id); return; }
  if (!wake) return;
  waking.add(id);
  changed(id); // the dead line goes while it wakes
  try {
    const { cols, rows } = T.size();
    const fresh = fresh0 ?? (s?.state === 'error' && s.error === RESUME_FAILED);
    const r = await api.invoke(fresh ? 'restart' : 'wake', id, cols, rows);
    if (r?.error && states[id]?.state !== 'error') flash = r.error;
    else if (fresh && r?.ok) { T.view(id)?.term.reset(); layout.note(tr('notice.notResumed'), id); } // like choose.restart; the notice makes it visible
    else if (r?.noSession) layout.note(tr('notice.notResumed'), id); // stream l: a claude without its sessionId starts anew
    if (r?.ok) exited.delete(id);
  } finally { waking.delete(id); }
}

// a new claude beside t (Ctrl+Shift+N, the new-terminal hotkey): its group, in a shell's real folder (its prompt says
// where it cd'd: main's cwdOf), else where the terminal started
async function beside(t) {
  const cwd = t.kind === 'shell' ? (await api.invoke('cwdOf', t.id)) ?? t.cwd : t.cwd;
  return create({ group: t.group, cwd, kind: 'claude' });
}

// a terminal main just made (create, reopen): in the model, its view shown, the panel open on it
function adopt(r) {
  snap.terminals.push(r.terminal);
  states[r.terminal.id] = r.state;
  if (r.projects) snap.ui.projects = r.projects; // the folder's count, date and group (the picker's next order)
  relist();
  T.ensureView(r.terminal.id, r.terminal.kind);
  T.show(r.terminal.id);
  openPanel();
  if (r.noSession) layout.note(tr('notice.notResumed'), r.terminal.id); // stream l: no sessionId to resume: a new one
}
// a routine run main started by itself (spec 2026-12-10-routines): in the model and drawn, never shown nor focused
function adoptQuiet(r) {
  if (!r?.terminal || snap.terminals.some((t) => t.id === r.terminal.id)) return;
  snap.terminals.push(r.terminal);
  states[r.terminal.id] = r.state;
  if (r.projects) snap.ui.projects = r.projects;
  relist();
  T.ensureView(r.terminal.id, r.terminal.kind);
  changed(r.terminal.id);
}
async function create(o) {
  const { cols, rows } = T.size();
  const r = await api.invoke('create', o, cols, rows);
  if (r?.error) { flash = r.error; return r; }
  adopt(r);
  tips.want('first-terminal');
  return r;
}

async function set(section, o) {
  const old = Object.fromEntries(Object.keys(o).map((k) => [k, snap[section][k]]));
  Object.assign(snap[section], o);
  try { return await api.invoke('patch', { [section]: o }); }
  catch (e) { Object.assign(snap[section], old); throw e; } // main didn't take it: the UI must not lie
}

// an Opciones row: the patch, then what it changes here at once (spec §14.2: no Save, the language without a restart)
async function setUi(o) {
  const r = await set('ui', o);
  if (Object.hasOwn(o, 'language') && r?.lang) { setLang(r.lang); layout.relabel(); welcome.relabel(); }
  if (Object.hasOwn(o, 'fontSize')) fontTo(o.fontSize); // live on every view, then one fit (= one PTY resize)
  T.applyOptions(snap.ui); // Opciones > Terminal: font, cursor, scrollback, live (a new font refits once)
  changed();
  return r;
}

// a native menu, the folder dialog or a confirm blurs the window while it shows: with ui.closeOnBlur the panel would
// close under its own menu (26a review). A blur while one is in flight is set aside; once the last settles, the focus is
// read again and the panel closes only if it really went elsewhere (Task 33a Step 5b)
let modal = 0, modalBlur = false;
async function modalInvoke(ch, ...a) {
  modal++;
  try { return await api.invoke(ch, ...a); } finally {
    if (--modal === 0 && modalBlur) {
      modalBlur = false;
      setTimeout(() => { if (blurCloses() && panelOpen && !hasFocus()) closePanel(); pushPanel(); }, 0);
    }
  }
}

// the same for group / terminal records: changes = [{ id, ...keys }]
async function setItems(kind, changes) {
  const undo = [];
  for (const { id, ...o } of changes) {
    const x = snap[kind].find((v) => v.id === id);
    if (x) { undo.push([x, Object.fromEntries(Object.keys(o).map((k) => [k, x[k]]))]); Object.assign(x, o); }
  }
  relist();
  try { await api.invoke('patch', { [kind]: changes }); }
  catch (e) { for (const [x, old] of undo) Object.assign(x, old); relist(); throw e; }
}

// killing a working terminal asks first (close, restart): main's async dialog (a sync one stalls the mouse hook)
const stopOk = async (id, key) => states[id]?.state !== 'working' || modalInvoke('confirm', key);
// closing asks when work would be lost (stream l): working, waiting on you (attn), a shell running a command
async function closeOk(id) {
  const t = snap.terminals.find((x) => x.id === id), s = states[id];
  const busy = t?.kind === 'shell' && s?.alive ? await api.invoke('shellBusy', id) : false;
  const key = closeAsk({ state: s?.state, kind: t?.kind, busy });
  return !key || modalInvoke('confirm', key);
}

// ---- the project picker (groups design 2.A): in the panel, over the terminal. Opening it opens the panel; Esc goes back
// to the terminal, or closes the panel again when it was closed ----
let pk = null, pickWasOpen = false;
const pickerBox = document.getElementById('picker');
function openPicker(o) {
  settings.hide();
  hideSwitcher();
  if (!pk.isOpen()) pickWasOpen = panelOpen;
  pickerBox.hidden = false;
  pk.show(o);
  openPanel(); // its focusBack lands in the search box
}
function hidePicker() { if (!pk?.isOpen()) return; pk.hide(); pickerBox.hidden = true; }
const cancelPicker = () => actions.run(() => { hidePicker(); if (!pickWasOpen) closePanel(); });

// ---- the quick switcher (a1): in the panel like the picker; Enter goes to the terminal (waking it), Esc goes back, or
// closes the panel again when it was closed ----
let sw = null, swWasOpen = false;
const switcherBox = document.getElementById('switcher');
function openSwitcher() {
  settings.hide();
  hidePicker();
  if (!sw.isOpen()) swWasOpen = panelOpen;
  switcherBox.hidden = false;
  sw.show();
  openPanel(); // its focusBack lands in the search box
}
function hideSwitcher() { if (!sw?.isOpen()) return; sw.hide(); switcherBox.hidden = true; }
const cancelSwitcher = () => actions.run(() => { hideSwitcher(); if (!swWasOpen) closePanel(); });
// a group made by the person (groups design 3.A): named at once, the rename box over its strip name, prefilled and selected
async function newGroup(name, fill) {
  const r = await api.invoke('createGroup', name);
  if (r?.error) { flash = r.error; return null; }
  snap.groups.push(r.group);
  relist();
  await fill?.(r.group);
  changed();
  return r.group;
}
async function nameIt(g) {
  openPanel(); // the rename box needs its anchor on screen (the strip)
  changed();
  const name = await menu.rename('group', g.id, g.name);
  if (name && name !== g.name) await setItems('groups', [{ id: g.id, name }]);
}
const chosen = (c) => actions.run(async () => {
  hidePicker();
  let group = c.group ?? null, g = null;
  if (c.newGroup) { g = await newGroup(c.newGroup); if (!g) return; group = g.id; }
  await create({ group, cwd: c.cwd, kind: c.kind, ...(c.worktree ? { worktree: true } : {}) });
  if (g) await nameIt(g);
});
// the terminals of no group (the plaza's)
const loose = () => snap.terminals.filter((t) => !snap.groups.some((g) => g.id === t.group));

// a context-menu choice -> what it does. id = the group or terminal the menu was opened on
const choose = {
  // spec 2026-12-10-routines: Opciones' routine page on a new draft with this terminal's folder (a worktree's repo), group and name
  routineFrom: async (id) => {
    const t = snap.terminals.find((x) => x.id === id);
    if (!t) return;
    hideSwitcher();
    openPanel();
    await settings.editRoutine(null, { cwd: t.worktree?.repo ?? t.cwd, group: t.group, name: t.label ?? '' });
  },
  // a hall (groups design 3.x): the picker with that group fixed (Tab still changes it), or a claude in its last folder
  newHere: (g) => openPicker({ fixed: g }),
  newClaude: (g, cwd) => create({ group: g, cwd, kind: 'claude' }),
  // a terminal's menu: beside the active one, the split off, a claude in a new worktree of its repo
  side: (id) => raw.side(id),
  unsplit: () => raw.unsplit(),
  worktree: (id) => { const t = snap.terminals.find((x) => x.id === id); return t && create({ group: t.group, cwd: t.worktree?.repo ?? t.cwd, kind: 'claude', worktree: true }); },
  // the plaza (the well's right-click): the picker, sin grupo; its loose ones into a new group, named at once
  newPick: () => openPicker({ context: null }),
  groupLoose: async () => {
    const ls = loose().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!ls.length) return;
    const g = await newGroup(nameFor(snap.groups, ls[0].cwd), async (grp) => { for (const t of ls) await setItems('terminals', moveTo(snap.terminals, t.id, grp.id)); });
    if (g) await nameIt(g);
  },
  renameGroup: async (g) => {
    openPanel(); // the rename box needs its anchor on screen (the strip)
    const name = await menu.rename('group', g, snap.groups.find((x) => x.id === g)?.name ?? '');
    if (name) await setItems('groups', [{ id: g, name }]); // a group name can't be empty: empty = cancel
  },
  color: (g, color) => setItems('groups', [{ id: g, color }]),
  // groups design 3.C: with terminals it asks first (main's dialog): keep them open without a group (the default), or
  // close them through the normal close path (a working one asks); whatever is left goes loose
  deleteGroup: async (g) => {
    const mine = snap.terminals.filter((t) => t.group === g).map((t) => t.id);
    const mode = mine.length ? await modalInvoke('askDelete', g) : 'loose';
    if (!mode) return;
    if (mode === 'close') for (const id of mine) await raw.close(id);
    const r = await api.invoke('deleteGroup', g);
    if (r?.error) { flash = r.error; return; }
    for (const u of r.terminals ?? []) Object.assign(snap.terminals.find((t) => t.id === u.id) ?? {}, u);
    snap.groups = snap.groups.filter((x) => x.id !== g);
    relist();
  },
  newGroup: async () => { const g = await newGroup(null); if (g) await nameIt(g); },
  frame: () => resize.enter(), // "Ajustar tamaño": the size frame until Enter, Esc or a click outside (Task 27b)
  // Ctrl+= / Ctrl+- / Ctrl+0 (keys.js): the font a step up or down, 0 = the default 14, through setUi (fontTo, one patch)
  zoom: (dir) => { const n = dir ? Math.max(8, Math.min(32, T.fontSize() + dir)) : 14; if (n !== T.fontSize()) return setUi({ fontSize: n }); },
  settings: () => raw.settings(),
  feedback: () => raw.settings('feedback'), // the tray's "Enviar comentarios": Opciones on its feedback page
  rename: async (id) => {
    const t = snap.terminals.find((x) => x.id === id), shown = t && label(t, list);
    if (t) openPanel(); // its anchor: the title bar or its strip mark
    const s = t ? await menu.rename('terminal', id, shown) : null;
    if (s !== null && s !== shown) await setItems('terminals', [{ id, label: s || null }]); // empty = back to the folder name
  },
  move: (id, g) => setItems('terminals', moveTo(snap.terminals, id, g)), // g null: sin grupo (the plaza)
  // "Mover a ▸ Nuevo grupo…" (groups design 1.C): a group named after its folder, it moves in, then the name box
  moveNew: async (id) => {
    const t = snap.terminals.find((x) => x.id === id);
    if (!t) return;
    const g = await newGroup(nameFor(snap.groups, t.cwd), (grp) => setItems('terminals', moveTo(snap.terminals, id, grp.id)));
    if (g) await nameIt(g);
  },
  restart: async (id) => {
    const t = snap.terminals.find((x) => x.id === id);
    if (!t || !(await stopOk(id, 'confirm.restart'))) return;
    const v = T.ensureView(id, t.kind); // a view before the first byte: data without a view is dropped
    const { cols, rows } = T.size();
    const r = await api.invoke('restart', id, cols, rows);
    if (r?.error) { flash = r.error; return; }
    v.term.reset(); // the old session's screen goes only once the new one really started
    return goId(id); // opens the panel too
  },
  close: (id) => raw.close(id),
  // Dormir (stream l): the PTY goes, the record and its sessionId stay; a working one asks first
  sleep: async (id) => {
    if (states[id]?.state === 'working' && !(await modalInvoke('confirm', 'confirm.sleep'))) return;
    await api.invoke('sleep', [id]);
  },
  sleepGroup: async (g) => { // g null: the plaza's loose ones ("Dormir las sueltas")
    const ids = (g ? snap.terminals.filter((t) => t.group === g) : loose()).filter((t) => states[t.id]?.alive).map((t) => t.id);
    if (ids.some((id) => states[id]?.state === 'working') && !(await modalInvoke('confirm', 'confirm.sleepGroup'))) return;
    await api.invoke('sleep', ids);
  },
  reopen: () => raw.reopen(),
  mute: () => raw.toggleMute(),
  town: () => raw.toggleTown(),
  // "Silenciar el grupo" / "Silenciar las sueltas" (stream s): in or out of ui.mutedGroups (key: the group's id, or 'plaza')
  muteGroup: (_id, key) => toggleKey('mutedGroups', key),
  // F21: a click on a group's name in the strip folds it to one mark, another unfolds it (ui.foldedGroups, the same keys)
  foldGroup: (key) => toggleKey('foldedGroups', key),
  // the island menu's Ocultar: the first time its tip shows before the island goes (Task 34); main hides it
  hide: async () => { await tips.beforeHide(); api.send('hideIsland'); },
};

// in or out of a ui list of group keys; a deleted group's key drops on the way (main's patch rejects unknown ids)
const toggleKey = (k, key) => {
  const m = (snap.ui[k] ?? []).filter((x) => x === PLAZA || snap.groups.some((g) => g.id === x));
  return setUi({ [k]: m.includes(key) ? m.filter((x) => x !== key) : [...m, key] });
};

const raw = {
  go: (n) => { const t = goTarget(list, n); return t && goId(t.id); }, // Ctrl+9: the last one (as in browsers)
  goId: (id) => goId(id),
  wake: (id) => goId(id, { open: false }), // switch and wake, the panel stays as it is (boot)
  // a click on a villager or its strip mark: open / switch / close / focus (the rule: shared/panel-rule.js). focused =
  // at the press, before the press itself asked main for the focus
  pick: (id) => {
    const s = states[id];
    const r = panelPick({ open: panelOpen, active: T.active(), id, focused: pressFocused, dead: !!s && !s.alive && !waking.has(id) });
    if (r === 'close') return closePanel();
    if (r === 'focus') return openPanel();
    return goId(id);
  },
  // Ctrl+Shift+A (a5): the attention queue's next one (spec 2026-12-11-attention); none left = a short note says so
  next: () => {
    const a = T.active(), id = nextNeedsYou(list, states, a, walk);
    // the walk goes on while it holds both ends; else a new one starts from the queue as it is now
    if (id && !(walk?.includes(a) && walk.includes(id))) walk = queue(list, states).map((t) => t.id);
    if (id) return goId(id);
    if (a) layout.note(tr('next.none'), a, 3000); else layout.plate(tr('next.none'), 3000);
  },
  // Ctrl+Tab (a2): every terminal, the dormant ones too: the one it lands on wakes (goId)
  cycle: (d) => { const id = nextAwake(list, states, T.active(), d, true); return id && goId(id); },
  // Ctrl+Shift+P (a1): the quick switcher; again closes it
  switcher: () => (sw.isOpen() ? cancelSwitcher() : openSwitcher()),
  // a strip drag (a4 + groups design 3.D): a mark dropped in a group (null: sin grupo) at an index; a group label at an index
  reorder: (id, group, index) => setItems('terminals', dropTo(snap.terminals, id, group, index)),
  reorderGroup: (id, index) => setItems('groups', reorderGroups(snap.groups, id, index)),
  // the split (spec 2026-12-07-worktree-split): `id` beside the active one (it takes the keyboard, woken like a switch);
  // with none active, just a switch
  side: async (id) => {
    const t = snap.terminals.find((x) => x.id === id);
    if (!t || id === T.active()) return null;
    T.ensureView(id, t.kind);
    if (T.active()) T.openSide(id);
    return goId(id);
  },
  unsplit: () => { T.unsplit(); changed(); },
  // Ctrl+Shift+D: the split off, or on with the terminal active before (else the next one)
  toggleSplit: () => {
    if (T.panes().length) return raw.unsplit();
    const a = T.active(), ok = (id) => id && id !== a && snap.terminals.some((t) => t.id === id);
    const other = ok(prevActive) ? prevActive : list.find((t) => t.id !== a)?.id;
    return other ? raw.side(other) : null;
  },
  newSame: () => { const t = activeTerm(); return t ? beside(t) : raw.newPick(); },
  // the picker (groups design 2.1): Ctrl+Shift+O with the active terminal's group as the fallback; 'well' (a click on
  // the well or the strip's "+") with none
  newPick: (from) => openPicker({ context: from === 'well' ? null : activeTerm()?.group ?? null }),
  create,
  close: async (id = T.active()) => {
    if (!id || !(await closeOk(id))) return;
    await modalInvoke('close', id); // the view goes away on 'removed'; a worktree's question may show (a dialog: the blur set aside)
  },
  // Ctrl+Shift+T (stream l): the last closed one again, in its group, resumed (main's reopen)
  reopen: async () => {
    const { cols, rows } = T.size();
    const r = await api.invoke('reopen', cols, rows);
    if (r?.error) { flash = r.error; return r; }
    adopt(r);
    return r;
  },
  // the error line's buttons (stream l): Reintentar = a wake (its --resume again), Empezar de cero = a fresh claude
  retry: (id) => goId(id, { fresh: false }),
  fresh: (id) => choose.restart(id),
  show: (id) => goId(id, { wake: false }), // the next one after a close, as it is
  toggleMute: () => set('ui', { muted: !snap.ui.muted }),
  // the town on or off (spec 2026-12-07 phase 2): main saves it and loads this page again (with the island or without)
  toggleTown: () => set('ui', { town: snap.ui.town === false }),
  // Ctrl+Shift+F: search the active terminal's scrollback (the box in the title bar takes the keyboard: focusBack)
  search: () => { if (!T.active()) return null; settings.hide(); openPanel(); return T.openFind(); },
  // Ctrl+Shift+R and the title bar's pop-out button: the active claude's last reply in its own window (main/card.js)
  card: () => {
    const t = activeTerm();
    if (!t) return null;
    if (t.kind !== 'claude') return layout.note(tr('card.onlyClaude'), t.id, 3000);
    return api.invoke('card', t.id);
  },
  // Ctrl+Shift+E: the active terminal's menu (rename, move, restart, close) at the title bar, no mouse needed
  termMenu: () => {
    const id = T.active();
    if (!id) return null;
    openPanel();
    const r = document.querySelector('#titlebar .tb-label').getBoundingClientRect();
    return raw.menu('terminal', id, r.left, r.bottom);
  },
  // Ctrl+Shift+G (groups design 3.D): the active terminal's group menu at the title bar; the plaza's for a loose one
  groupMenu: () => {
    const t = activeTerm();
    if (!t) return null;
    openPanel();
    const r = document.querySelector('#titlebar .tb-group').getBoundingClientRect(), g = snap.groups.some((x) => x.id === t.group);
    return raw.menu(g ? 'group' : 'plaza', g ? t.group : null, r.left, r.bottom);
  },
  // Ctrl+Shift+I (b5): the island menu at the title bar's ≡, no mouse needed
  islandMenu: () => {
    openPanel();
    const r = document.querySelector('#titlebar .tb-menu').getBoundingClientRect();
    return raw.menu('island', null, r.left, r.bottom);
  },
  // Opciones (Task 33a): Ctrl+Shift+, (again closes it), the island menu, the ≡ button, the tray. In the panel, over the terminal
  settings: async (tab) => {
    if (settings.isOpen() && tab === undefined) return settings.hide();
    hideSwitcher();
    openPanel();
    await settings.show(tab);
  },
  closeSettings: () => settings.hide(), // Esc in Opciones: the wrapper puts the keyboard back in the terminal
  // "traer Villagent" (the hotkey, a second launch, a tray click): main's steps (src/main/summon.js); 'show' was main's
  summon: async (steps) => {
    for (const s of Array.isArray(steps) ? steps : []) {
      if (s === 'close') closePanel();
      else if (s === 'open' || s === 'focus') openPanel();
      else if (s.startsWith('open:')) await goId(s.slice(5)); // switches, opens and asks for the keyboard
      // the new-terminal hotkey (groups design 4.1): a claude beside that one, the picker, or the welcome card
      else if (s.startsWith('new:')) { const t = snap.terminals.find((x) => x.id === s.slice(4)); if (t) await beside(t); }
      else if (s === 'pick') openPicker({ context: null });
      else if (s === 'welcome') openPanel();
    }
  },
  // a choice from a menu main showed by itself (the tray): the same as the island menu's
  choose: (c) => choose[c?.action]?.(c.id, c.value),
  // cancel included, it ends in the wrapper's focusActive (a rename resolves first: Enter / Esc / click away)
  menu: async (target, id, x, y, where = 'term') => {
    const c = await modalInvoke('menu', { target, id, x, y, where, split: T.panes() });
    return c && choose[c.action]?.(c.id, c.value);
  },
};

// every action: clear the last message, run, then focusActive() and repaint
const actions = Object.fromEntries(Object.entries(raw).map(([k, fn]) => [k, async (...a) => {
  if (!snap) return null; // before boot
  flash = null;
  try { return await fn(...a); } catch (e) { flash = e.message; console.error(e); } finally { focusBack(); changed(); }
}]));
const run = ([name, arg]) => actions[name](arg);
actions.run = async (fn) => { if (!snap) return null; flash = null; try { return await fn(); } catch (e) { flash = e.message; console.error(e); } finally { focusBack(); changed(); } };

// test hooks for the driver (src/main/auto.js, Task 9): defined before boot; wait on __t.ready
let bootDone;
window.__t = {
  idoc, // the island's document (island.js): the driver reads the town's nodes there
  $: (sel) => document.querySelector(sel) ?? idoc.querySelector(sel), // a selector in this page, else in the island's
  ready: new Promise((r) => { bootDone = r; }),
  // the split (spec 2026-12-07-worktree-split): its panes, direction, share, each pane's cols x rows and whether it shows
  split: () => { const p = T.panes(); return { panes: p, dir: T.splitDir(), ratio: T.splitRatio(), sizes: p.map((id) => [T.view(id)?.term.cols, T.view(id)?.term.rows]), shown: p.map((id) => T.view(id)?.el.style.display !== 'none') }; },
  setRatio: (r) => T.setRatio(r),
  side: (id) => actions.side(id),
  active: () => T.active(),
  dump: (id) => T.dump(id),
  select: (id, col, row, len) => T.view(id)?.term.select(col, row, len),
  cell: (id, col, row) => T.cellPoint(id, col, row), // a viewport cell's center (links: hover and Ctrl+click it)
  ask: () => ask.state(), // the in-panel question: lines, buttons (with client points), the check, the keyboard
  find: () => find.state(),
  unicode: (id) => T.view(id)?.term.unicode.activeVersion ?? null, // the search box: open, query, "n de m", the keyboard in it
  dropPaths: (paths) => { const v = T.view(T.active()); if (v) T.dropPaths(v, paths); }, // a drop's paths through the real paste
  msg: () => msgEl.parentElement.hidden ? null : msgEl.textContent,
  viewportY: (id) => T.view(id)?.term.buffer.active.viewportY ?? null,
  scrollLines: (id, n) => T.view(id)?.term.scrollLines(n),
  create: (o) => actions.create(o),
  showMs: () => showMs.splice(0),
  openMs: () => openMs.splice(0),
  // the panel: open / close it (true / false), and how it is: open, its client rect, WebGL contexts, the active view's one
  panel: (o) => {
    if (o === true) openPanel(); else if (o === false) closePanel();
    const r = document.getElementById('panel').getBoundingClientRect();
    return { open: panelOpen, rect: { x: r.x, y: r.y, width: r.width, height: r.height }, gl: T.glCount(), activeGl: !!T.view(T.active())?.webgl };
  },
  fit: () => T.fitState(),
  slow: (k) => motion.setSlow(k), // every transition k times slower (the driver samples and shoots them)
  fakeFocus: (v) => { fakeFocus = v; pushPanel(); }, // true / false stands in for document.hasFocus() (the close rule, main's cache); null = real
  villager: (i) => scene.point(i), // the i-th villager (0-based, Aldea order) as a client point, or null
  island: () => scene.islandPoint(), // a client point on bare island ground
  clear: () => scene.clearPoint(), // a client point where the scene draws nothing (click-through)
  alphaAt: (x, y) => scene.alphaAt(x, y), // the scene canvas's own alpha there (0..255, null off it)
  hitAt: (x, y) => scene.hit(x, y),
  groundAt: (x, y) => scene.groundAt(x, y), // a logical point: the canvas pixel, the ground's pixel, covered by a sprite?
  decideAt: (x, y) => hit.at(x, y), // click-through's answer there: { zone, sceneHit, on } (Task 25)
  dragging: () => hit.dragging(),
  panning: () => hit.panningNow(), // stream v: a drag on a cut town's ground in progress
  menu: (target, id) => actions.menu(target, id), // the real menu action (its choice from main's canned queue in AUTO)
  move: (id, g) => actions.choose({ action: 'move', id, value: g }), // "Mover a" without a menu (g null: sin grupo)
  frame: () => resize.state(), // the size frame: menu mode, the armed edge, a drag, the work-area window asked (Task 27b)
  at: (x, y) => scene.clientOf(x, y), // a logical scene point (as villagers() reports it) as a client point
  house: (gid) => scene.housePoint(gid),
  frames: () => scene.frameCount(),
  apprentices: () => scene.apprentices(), // Task 70: drawn, each parent's +N, each apprentice with a client point
  geometry: () => snap?.geometry ?? null, // main's last geometry (Task 23a)
  mode: () => (snap?.geometry?.window ? 'window' : 'overlay'), // a full island, or ui.windowMode at any size (spec §2, §6; Task 33a)
  settings: () => settings.state(), // Opciones: open, tab, the keyboard inside it, its rows (Task 33a)
  welcome: () => welcome.state(), // Task 34: shown, Claude Code's status as read, displays on the mini map, focus inside
  picker: () => ({ ...pk.state(), panel: pickerBox.hidden ? null : true, embedded: welcome.picker() }), // groups design 2.A: the panel's picker
  switcher: () => ({ ...sw.state(), panel: switcherBox.hidden ? null : true }), // a1: the quick switcher
  strip: () => strip.state(), // a3, a4, the overflow cue: the strip's names, marks, scroll and drag
  well: () => ({ point: scene.wellPoint(), ...scene.wellState() }), // groups design 2.F: the well's "+" as a client point, lit or not
  welcomeRead: () => welcome.reread(), // Task 34: the card reads main again (as Reintentar, which a found Claude doesn't show)
  tips: (on) => tips.enable(on), // Task 34: AUTO shows no tip unless the driver turns them on
  tip: () => tips.current(), // the plate up now: { id, text, rect } or null
  tipText: (id) => tips.textOf(id), // a tip's words now (the hotkey, the language)
  plate: (text, ms) => layout.plate(text, ms), // a plate on the island (layout.plate), for the review shots
  townTop: () => scene.townTop(), // the client y a plate over the island sits on (tips.place)
  setUi: (o) => setUi(o), // a ui patch through the renderer's own path (Task 33b: tipsSeen before "Volver a mostrarlos")
  fs: (v) => window.api.send('fs', !!v), // another app fullscreen or not: main's injected value (AUTO never probes, Task 29)
  setGeometry: (g) => onGeometry(g), // a fake one through the real path (main sends the real one again on its next change)
  vis: () => ({ ...vis }), // how many hidden / shown events arrived (Task 23b)
  close: (id) => actions.close(id), // the real close action, its confirm included
  scene: () => scene.info(),
  villagers: () => scene.villagers(),
  bubbles: () => scene.bubbles(), // the last frame's bubbles: { id, name, live } (live: the queue's head, the "!" that moves)
  // a villager's `home` sampled every 25 ms until it's dormido and out again (scene-exit-home): every value seen
  watchHome: (id) => {
    const seen = homeWatch[id] = [];
    const t = setInterval(() => {
      const v = scene.villagers().find((x) => x.id === id), h = v?.home ?? null;
      if (seen.at(-1) !== h) seen.push(h);
      if (seen.length > 1 && v?.st === 'dormido' && !h) clearInterval(t);
    }, 25);
    setTimeout(() => clearInterval(t), 20000);
  },
  homeSeen: (id) => homeWatch[id] ?? [],
  sceneAt: (w, h, d) => scene.sceneAt(w, h, d),
  shotInfo: () => scene.shotInfo(), // the last sceneAt's scale, scroll, villagers and houses (Task 52)
  ambient: () => scene.ambientInfo(),
  ui: (o) => set('ui', o), // a ui setting through the real path (snap and main's patch), as a settings row would
  clock: (iso) => scene.setClock(iso), // Task 52: the scene's clock fixed at an ISO time (null: the system's), its { moment, season } // Task 51: the ambient actors and the next gust and bird
  villageDebug: () => scene.debugTally(), // Task 53: every bake's check() and lint() faults (null without ALDEA_VILLAGE_DEBUG)
  shot: () => scene.shot(), // Task 68: the canvas now (no refit)
  themeInfo: () => scene.themeInfo(), // stream x: the world theme, its pieces, the layout's faults, theme.css's roles
  themePixels: () => scene.themePixels(), // stream x: the "!" bubble and a villager drawn alone (never recolored)
  seed: (n) => scene.reseed(n), // Task 68: the same town on another village seed (review renders)
  growFrames: (on) => scene.record(on), // Task 68: arm (true) / take (false) the canvas at each stage of the next change
  // the visual review gate only: a fake reducer record through the same path as main's 'state' (AUTO only, like all of __t)
  fakeState: (r) => { states[r.id] = r; changed(r.id); },
  sounds: () => ({ ...sounds, log: sounds.log.slice() }),
  termOpts: (id) => T.optionsOf(id ?? T.active()), // stream s: Opciones > Terminal as xterm holds it
  badge: (n) => (n === undefined ? badge.lastBadge() : badge.render(n)),
  trayFace: (n, muted, upd) => badge.trayFace(n, muted, upd), // the tray's face for n pending: { face, images: 16|20|24|32 } (Task 28b)
  // renders both voices offline (silent): proof the synthesis runs, plus the real context's state, never played
  sound: async () => {
    const out = {};
    for (const [name, voice] of Object.entries(sound.VOICES)) {
      const c = new OfflineAudioContext(1, 44100, 44100);
      voice(c, 0);
      out[name] = Math.max(...(await c.startRendering()).getChannelData(0).map(Math.abs));
    }
    const real = sound.audio();
    await real.resume();
    return { peak: out, state: real.state };
  },
};

// spec §4.3: a sound when a terminal enters attn/listo out of sight, at ui.volume; hidden it still sounds (it's the only
// channel left), except over a fullscreen app with ui.muteFullscreen (overlay spec §9). AUTO never plays one (Task 7 fix)
let reasons = []; // why main hides the island now ('tray', 'fullscreen')
function signal(r) {
  const prev = states[r.id]?.state;
  states[r.id] = r;
  if (r.alive) exited.delete(r.id);
  if (!snap) return;
  if (r.state === 'attn' && prev !== 'attn') tips.want('first-attn');
  // stream s: its group muted ("Silenciar el grupo"), and "Sonar por" (listo only with 'both'); a burst is one sound
  const t = snap.terminals.find((x) => x.id === r.id);
  const muted = !!snap.ui.muted || (!!snap.ui.muteFullscreen && reasons.includes('fullscreen')) || groupMuted(snap.ui, snap.groups, t);
  const s = decideSound(prev, r.state, { id: r.id, now: Date.now(), isActive: r.id === T.active(), windowFocused: document.hasFocus(), muted, listo: snap.ui.soundOn === 'both' }, soundMem);
  if (prev !== r.state && (r.state === 'attn' || r.state === 'listo') && sounds.log.push({ id: r.id, state: r.state, sound: s, group: t ? groupKey(t, snap.groups) : null }) > 50) sounds.log.shift();
  if (!s) return;
  sounds.decided++;
  if (auto) return;
  sounds.played++;
  try { sound.play(s, snap.ui.volume); } catch (e) { console.error(e); } // a broken audio device must not stop the repaint
}
api.on('reasons', (r) => { reasons = Array.isArray(r) ? r : []; });
api.on('update', (on) => { updateFace = !!on; changed(); });
// a ui value main changed by itself (the tray's window mode): the model follows, an open Opciones too
api.on('ui', (o) => { if (snap && o && typeof o === 'object') { Object.assign(snap.ui, o); changed(); } });
api.on('state', (r) => { signal(r); changed(r.id); });
// the island and the panel inside the window (Task 23a); layout.js places the chrome and the scene from it (Task 24)
const vis = { hidden: 0, shown: 0 };
const homeWatch = {}; // __t.watchHome's samples per terminal (AUTO only)
// the island hidden (tray, a fullscreen app) or back: the town's business (scene.js); the terminal's window is its own
api.on('hidden', () => { vis.hidden++; hiddenNow = true; });
api.on('shown', () => { vis.shown++; hiddenNow = false; tips.flush(); });
// the first island drag that landed: its tip once the new geometry is in (Task 34)
api.on('magnet', (m) => { if (m?.drop) setTimeout(() => tips.want('first-drag'), 300); });
function onGeometry(g) {
  hit.geometry(snap?.geometry ?? lastGeo, g); // an in-stage drop lands from where it shows; a carry drops the page's translate
  lastGeo = g;
  if (snap) { snap.geometry = g; changed(); }
  // main may be holding the window invisible for this one (the stage's re-rect, a carry: spec §3.2(b)): laid out, two
  // frames, then 'staged' (main ignores it when nothing is veiled)
  requestAnimationFrame(() => requestAnimationFrame(() => api.send('staged')));
}
api.on('geometry', onGeometry);
api.on('summon', (steps) => actions.summon(steps));
api.on('adopt', (r) => adoptQuiet(r));
api.on('routines', (list) => { if (snap && Array.isArray(list)) snap.routines = list; settings.onRoutines(list); }); // a run's result; the switcher's list
api.on('projects', (p) => picker.onProjects(p?.claude)); // a fresh scan of Claude Code's projects landed
api.on('menu', (c) => actions.choose(c));
// a no-op reducer step sends no 'state': mark it dead here so go() wakes it
api.on('exit', ({ id }) => { if (states[id]) states[id] = { ...states[id], alive: false }; exited.add(id); changed(id); });
// main's notices (stream l): Claude's hooks never arrived (once a run), with the README's hooks section
api.on('notice', (k) => { if (k === 'hooks') layout.plate(tr('notice.noHooks'), 15000, { k: 'help', label: tr('notice.noHooks.help'), run: () => api.invoke('help') }); });
api.on('removed', ({ id }) => {
  if (!snap) return;
  // closed: no next one (it would open the panel); the next click picks one. Open: the next awake one, else the next in
  // order as it is (stream l: never woken by a close, never an empty panel); the last one leaves the empty state
  const i = list.findIndex((t) => t.id === id), rest = list.filter((t) => t.id !== id);
  // the split (spec 2026-12-07-worktree-split): the other pane, already on screen, takes over
  const pane = T.panes().includes(id) ? T.panes().find((p) => p !== id) : null;
  const was = T.active() === id && panelOpen, next = was ? pane ?? nextAwake(list, states, id, 1) : null; // never wakes a dormido
  const near = was && !next ? rest[Math.min(Math.max(i, 0), rest.length - 1)]?.id : null;
  snap.terminals = snap.terminals.filter((t) => t.id !== id);
  delete states[id];
  exited.delete(id);
  T.dispose(id);
  relist();
  if (next) actions.goId(next); else if (near) actions.show(near); else changed();
});
// Aldea keys when xterm doesn't have focus (first run, nothing active). xterm doesn't stop propagation:
// without the defaultPrevented guard every key fires twice. A text box (8b's rename) keeps its keys.
document.addEventListener('keydown', (ev) => {
  if (ev.defaultPrevented) return;
  const t = ev.target;
  // (the picker's search box is no text to protect from them: Aldea keys work there too, its own keys never get here)
  if ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !t.classList.contains('xterm-helper-textarea') && !t.classList.contains('pk-input')) return;
  const k = aldeaKey(ev);
  if (k) { ev.preventDefault(); if (fires(ev, k)) run(k); }
});
// Ctrl+wheel over the terminal (spec §8, Task 26c): the font size, live on every view, 8-32; the fit (= the one PTY
// resize) and the patch wait for 150 ms without a notch. Capture phase: xterm never scrolls on it, Chromium never zooms.
// A trackpad pinch arrives as Ctrl+wheel too, in many small deltas: they add up and one step is taken per 50 (a mouse
// notch, ~100, is one step); a delta of 0 (a sideways swipe) does nothing
let fontTimer = 0, fontAcc = 0;
// the font size on every view; fit = refit now (Opciones), else the wheel's timer refits once the notches stop
function fontTo(n, fit = true) {
  T.setDragging(true, 'font');
  T.setFontSize(n);
  if (fit) T.setDragging(false, 'font');
}
document.getElementById('terms').addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !snap) return;
  e.preventDefault(); e.stopPropagation();
  if (!e.deltaY) return;
  fontAcc += e.deltaY;
  if (Math.abs(fontAcc) < 50) return;
  const n = Math.max(8, Math.min(32, T.fontSize() + (fontAcc < 0 ? 1 : -1)));
  fontAcc = 0;
  if (n === T.fontSize()) return;
  fontTo(n, false);
  clearTimeout(fontTimer);
  fontTimer = setTimeout(() => {
    fontAcc = 0;
    T.setDragging(false, 'font'); // one fit at the new cell size
    set('ui', { fontSize: n }).catch((err) => console.error(err));
  }, 150);
}, { capture: true, passive: false });
// clicks on gaps, the title bar or the strip never take the keyboard away from the terminal (spec §4.1)
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.term, input, button, textarea')) e.preventDefault(); });
window.addEventListener('focus', () => { if (!menu.renaming()) focusBack(); pushPanel(); }); // back from another window: an open rename keeps the keyboard
// Esc never closes the panel (it's Claude's); losing the focus does per ui.closeOnBlur (spec §7; stream w: auto = on a
// landscape monitor), never mid-rename or mid-grip. A blur under our own menu or dialog waits for it to settle (modalInvoke)
function blurCloses() { return closesOnBlur({ setting: snap?.ui.closeOnBlur, vertical: !!snap?.geometry?.vertical, busy: menu.renaming() }); }
window.addEventListener('blur', () => {
  if (modal) modalBlur = true;
  else if (blurCloses() && panelOpen) closePanel();
  pushPanel();
});
// click-through and the island drag (overlay spec §3, §4): hit.js. Every mode passes clicks through where nothing is
// drawn (a full island too: transparent around it, stream u) but ui.windowMode, the opaque fallback; a full one can't be dragged
// click-through and the island drag: only with an island's window (no town: nothing to pass through)
if (iwin) hit.init({ api, through: () => !snap?.geometry?.opaque, noDrag: () => !!snap?.geometry?.full, stage: () => !!snap?.geometry?.stage });
// pressFocused = whether the terminal's window had the keyboard before a press in it (the villager rule reads it). A
// press on the island is a person's input right now: main may then force the terminal's foreground past Windows' lock
let pressFocused = false;
document.addEventListener('pointerdown', () => { pressFocused = hasFocus(); }, true);
idoc.addEventListener('pointerdown', () => { pressFocused = hasFocus(); api.send('press'); }, true);

// boot: only ui.active wakes (open question 2)
// the chrome's letters, loaded with the snapshot and awaited before anything is laid out or measured (strip.js cuts the
// group names on their real widths; font-display: block in theme.css): never a fallback frame, never a stale cut
const fonts = Promise.all([document, idoc].flatMap((d) => ['16px "Pixel Operator"', '16px "Pixel Operator Mono"'].map((f) => d.fonts.load(f)))).catch(() => {});
try {
  const boot = await api.invoke('snapshot');
  await fonts;
  auto = !!boot.auto;
  updateFace = !!boot.update; // a reloaded renderer keeps the tray's update face
  setLang(boot.lang); // before anything renders a word
  hotkeyOk = boot.hotkey?.ok !== false;
  T.init({ api, build: boot.build, fontSize: boot.ui.fontSize, onAction: run, intercept: deadKey, ui: () => snap?.ui ?? {}, setUi, onPane: (id) => actions.goId(id),
    done: (err) => { if (err) flash = err; focusBack(); changed(); } }); // a link or a paste confirm ended: its error, the keyboard back
  for (const r of boot.states) states[r.id] = r;
  snap = { groups: boot.groups, terminals: boot.terminals, layout: boot.layout, ui: boot.ui, geometry: lastGeo ?? boot.geometry, art: boot.art, villageDebug: !!boot.villageDebug, clock: boot.clock ?? null };
  relist();
  T.applyOptions(snap.ui); // Opciones > Terminal's saved font, cursor and scrollback (no view yet: nothing to refit)
  motion.init({ motion: () => snap?.ui.motion }); // body.still: the system's Animation effects off, or ui.motion false
  pk = picker.create({ model, api, onChoose: chosen, onCancel: cancelPicker });
  pickerBox.append(pk.el);
  // a routine from the switcher runs and goes to its new terminal (a run still working: main already went there)
  sw = switcher.create({ model, onGo: (id) => actions.goId(id), onCancel: cancelSwitcher, onRun: async (id) => {
    hideSwitcher();
    const r = (await api.invoke('settings', 'routineRun', id))?.result?.routineRan;
    // the invoke's answer can land before main's 'adopt': adopt it here first (twice is a no-op)
    if (r?.ok) { if (r.adopt) adoptQuiet(r.adopt); await actions.goId(r.id); } else if (r?.error) flash = r.error;
  } });
  switcherBox.append(sw.el);
  welcome.init({ model, api, actions, onChoose: chosen }); // first: changed() syncs the card from here on
  tips.init({ model, setUi, hidden: () => hiddenNow, enabled: !auto && !!iwin, hotkeyOk: () => hotkeyOk }); // the tips sit on the island
  layout.init({ model, onChange, actions, T, closePanel }); // the × closes straight, never through the villager rule
  onChange(() => hit.redecide()); // a geometry change or a collapse moves things under a still pointer
  resize.init({ model, api, redecide: hit.redecide });
  menu.init({ model, actions });
  settings.init({
    // every op answers with main's info: whether Windows holds the summon hotkey now (the tips read it, b3)
    model, patch: setUi, op: async (name, arg) => { const r = await api.invoke('settings', name, arg); if (r?.hotkey) hotkeyOk = r.hotkey.ok !== false; return r; },
    close: () => actions.closeSettings(), sendFeedback: (d) => api.sendFeedback(d),
    blip: (v) => { if (!auto && !snap.ui.muted) try { sound.play('soft', v); } catch (e) { console.error(e); } }, // AUTO never sounds
  });
  // the first run: the welcome card lives in the panel; a reload (the town switched, a crash) finds the window showing
  if (!snap.terminals.length || boot.termShown) openPanel({ focus: false });
  if (boot.hotkey && !boot.hotkey.ok) layout.plate(tr('hotkey.busy', boot.hotkey.accel)); // once, on the island (spec §8)
  if (boot.ui.active) await actions.wake(boot.ui.active); else changed();
  if (boot.updatedTo) layout.plate(tr('notice.updated', boot.updatedTo), 8000); // Task 35 Step 6: once, on the island
  // stream l (d7): aldea.json couldn't be read: the copy is in the data folder, never a silent fresh start
  if (boot.badConfig) layout.plate(tr('notice.badConfig'), 15000, { k: 'folder', label: tr('notice.openFolder'), run: () => api.invoke('settings', 'data') });
} catch (e) {
  console.error(e);
  showMsg(`${tr('boot.failed')}: ${e.message}`, true);
} finally {
  bootDone();
  if (!auto) delete window.__t; // test hooks exist only for the AUTO driver
}

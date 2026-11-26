// Boot, state cache and actions. Every action ends with the keyboard back in the active terminal (spec §4.1).
//
// 8b contract: app.js is the ONLY entry and nothing imports it (top-level await + an import cycle = TDZ errors).
// app.js imports layout.js (which owns strip.init) and, after boot, calls `layout.init({ model, onChange, actions, T })`:
//   model()      -> { groups, terminals, layout, ui, list, states, active }
//   onChange(cb) -> unsubscribe; cb(id) = that terminal's state changed, cb(null) = anything else
//   actions      -> go(n), goId(id), next, cycle(d), newSame, newPick, create(o), close(id?), toggleCollapse, toggleMute,
//                   menu(target, id, x, y) (the context menu and its choice, Task 12)
//   T            -> terminals.js (setDragging, fitVisible, focusActive, active...)
import { ordered, label, numberOf, nextNeedsYou, cycle as nextAwake } from '../shared/order.js';
import { moveTo } from '../shared/groups.js';
import { aldeaKey, fires } from './keys.js';
import * as T from './terminals.js';
import * as layout from './layout.js';
import { decideSound, pendingCount } from '../shared/signals.js';
import { RESUME_FAILED } from '../shared/reducer.js';
import { svg } from './glyphs.js';
import * as sound from './sound.js';
import * as badge from './badge.js';
import * as menu from './menu.js';
import * as scene from './scene/scene.js';
import { setLang, t as tr } from '../shared/i18n.js';

const api = window.api;
const msgEl = document.querySelector('#msg span');

let snap = null, list = [], flash = null, auto = false;
let lastGeo = null; // a 'geometry' that lands before snap exists (between the snapshot reply and boot's assignment)
const soundMem = { byTerm: {}, lastAny: 0 }, sounds = { decided: 0, played: 0 };
const states = {}; // id -> reducer record (+alive); accepts ids it doesn't know yet
const waking = new Set();
const subs = new Set();
const showMs = []; // the last 50 show() durations; read and cleared by __t.showMs()

const model = () => ({ ...snap, list, states, active: T.active() });
function onChange(cb) { subs.add(cb); return () => subs.delete(cb); }
function changed(id = null) { if (!snap) return; renderMsg(); badge.update(api, pendingCount(states)); for (const cb of subs) cb(id); }

const relist = () => { list = ordered(snap.groups, snap.terminals); };
const activeTerm = () => snap.terminals.find((t) => t.id === T.active());
const firstGroup = () => [...snap.groups].sort((a, b) => a.order - b.order)[0]?.id;

function showMsg(text, isError) {
  msgEl.replaceChildren(...(isError ? [svg('error')] : []), text); // the pixel x, in currentColor (--error)
  msgEl.parentElement.hidden = !text;
  msgEl.parentElement.classList.toggle('error', !!isError);
}

// one line in the terminal area: a failed action, the active terminal's spawn error (and what to do), or the first-run hint
function renderMsg() {
  const id = T.active(), s = states[id];
  if (flash) return showMsg(tr(flash), true); // main's errors come translated; a code (or a raw message) goes through t
  if (s?.state === 'error' && !s.alive) {
    // go() on it: a fresh restart for a failed resume, else a wake that retries (goId)
    const n = numberOf(list, id), how = n ? tr('err.byKey', n) : tr('err.byClick');
    return showMsg(`${tr(s.error)} · ${s.error === RESUME_FAILED ? tr('err.fresh', how) : tr('err.retry', how)} · ${tr('err.close')}`, true);
  }
  showMsg(id ? '' : snap.terminals.length ? tr('hint.pick') : tr('hint.first'), false);
}

async function goId(id) {
  if (!snap.terminals.some((t) => t.id === id)) return;
  const fresh = !T.view(id); // a new view on a live PTY (after a renderer crash) needs the program to repaint
  T.ensureView(id, snap.terminals.find((t) => t.id === id).kind);
  const t0 = performance.now();
  T.show(id);
  // spec risk 5: the driver checks every switch < 50 ms, until the next frame (registered after show: after xterm's draw)
  requestAnimationFrame(() => { if (showMs.push(performance.now() - t0) > 50) showMs.shift(); });
  changed();
  const s = states[id];
  // alive = just show it (an 'error' from StopFailure is a live claude)
  if (s?.alive || waking.has(id)) { if (fresh && s?.alive) api.send('nudge', id); return; }
  waking.add(id);
  try {
    const { cols, rows } = T.size();
    const fresh = s?.state === 'error' && s.error === RESUME_FAILED;
    const r = await api.invoke(fresh ? 'restart' : 'wake', id, cols, rows);
    if (r?.error && states[id]?.state !== 'error') flash = r.error;
    else if (fresh && r?.ok) { T.view(id)?.term.reset(); layout.note(tr('notice.notResumed'), id); } // like choose.restart; the notice makes it visible
  } finally { waking.delete(id); }
}

async function create(o) {
  const { cols, rows } = T.size();
  const r = await api.invoke('create', o, cols, rows);
  if (r?.error) { flash = r.error; return r; }
  snap.terminals.push(r.terminal);
  states[r.terminal.id] = r.state;
  relist();
  T.ensureView(r.terminal.id, r.terminal.kind);
  T.show(r.terminal.id);
  return r;
}

async function set(section, o) {
  const old = Object.fromEntries(Object.keys(o).map((k) => [k, snap[section][k]]));
  Object.assign(snap[section], o);
  try { await api.invoke('patch', { [section]: o }); }
  catch (e) { Object.assign(snap[section], old); throw e; } // main didn't take it: the UI must not lie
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
const stopOk = async (id, key) => states[id]?.state !== 'working' || api.invoke('confirm', key);

// a context-menu choice -> what it does. id = the group or terminal the menu was opened on
const choose = {
  newClaude: async (g) => { const cwd = await api.invoke('pickFolder'); return cwd && create({ group: g, cwd, kind: 'claude' }); },
  recent: (g, cwd) => create({ group: g, cwd, kind: 'claude' }),
  newShell: (g, cwd) => create({ group: g, cwd, kind: 'shell' }),
  renameGroup: async (g) => {
    const name = await menu.rename('group', g, snap.groups.find((x) => x.id === g)?.name ?? '');
    if (name) await setItems('groups', [{ id: g, name }]); // a group name can't be empty: empty = cancel
  },
  color: (g, color) => setItems('groups', [{ id: g, color }]),
  deleteGroup: async (g) => {
    const r = await api.invoke('deleteGroup', g);
    if (r?.error) flash = r.error; else snap.groups = snap.groups.filter((x) => x.id !== g);
  },
  newGroup: async () => { const r = await api.invoke('createGroup'); if (r?.group) snap.groups.push(r.group); },
  rename: async (id) => {
    const t = snap.terminals.find((x) => x.id === id), shown = t && label(t, list);
    const s = t ? await menu.rename('terminal', id, shown) : null;
    if (s !== null && s !== shown) await setItems('terminals', [{ id, label: s || null }]); // empty = back to the folder name
  },
  move: (id, g) => setItems('terminals', moveTo(snap.terminals, id, g)),
  restart: async (id) => {
    const t = snap.terminals.find((x) => x.id === id);
    if (!t || !(await stopOk(id, 'confirm.restart'))) return;
    const v = T.ensureView(id, t.kind); // a view before the first byte: data without a view is dropped
    const { cols, rows } = T.size();
    const r = await api.invoke('restart', id, cols, rows);
    if (r?.error) { flash = r.error; return; }
    v.term.reset(); // the old session's screen goes only once the new one really started
    return goId(id);
  },
  close: (id) => raw.close(id),
  village: (_, v) => set('layout', { village: v }),
  mute: () => raw.toggleMute(),
};

const raw = {
  go: (n) => list[n - 1] && goId(list[n - 1].id),
  goId,
  next: () => { const id = nextNeedsYou(list, states); return id && goId(id); },
  cycle: (d) => { const id = nextAwake(list, states, T.active(), d); return id && goId(id); },
  newSame: () => { const t = activeTerm(); return t ? create({ group: t.group, cwd: t.cwd, kind: 'claude' }) : raw.newPick(); },
  newPick: async () => {
    const cwd = await api.invoke('pickFolder');
    return cwd && create({ group: activeTerm()?.group ?? firstGroup(), cwd, kind: 'claude' });
  },
  create,
  close: async (id = T.active()) => {
    if (!id || !(await stopOk(id, 'confirm.close'))) return;
    await api.invoke('close', id); // the view goes away on 'removed'
  },
  toggleCollapse: () => set('layout', { collapsed: !snap.layout.collapsed }),
  toggleMute: () => set('ui', { muted: !snap.ui.muted }),
  // cancel included, it ends in the wrapper's focusActive (a rename resolves first: Enter / Esc / click away)
  menu: async (target, id, x, y) => {
    const c = await api.invoke('menu', { target, id, x, y });
    return c && choose[c.action]?.(c.id, c.value);
  },
};

// every action: clear the last message, run, then focusActive() and repaint
const actions = Object.fromEntries(Object.entries(raw).map(([k, fn]) => [k, async (...a) => {
  if (!snap) return null; // before boot
  flash = null;
  try { return await fn(...a); } catch (e) { flash = e.message; console.error(e); } finally { T.focusActive(); changed(); }
}]));
const run = ([name, arg]) => actions[name](arg);

// test hooks for the driver (src/main/auto.js, Task 9): defined before boot; wait on __t.ready
let bootDone;
window.__t = {
  ready: new Promise((r) => { bootDone = r; }),
  active: () => T.active(),
  dump: (id) => T.dump(id),
  select: (id, col, row, len) => T.view(id)?.term.select(col, row, len),
  viewportY: (id) => T.view(id)?.term.buffer.active.viewportY ?? null,
  scrollLines: (id, n) => T.view(id)?.term.scrollLines(n),
  create: (o) => actions.create(o),
  showMs: () => showMs.splice(0),
  villager: (i) => scene.point(i), // the i-th villager (0-based, Aldea order) as a client point, or null
  island: () => scene.islandPoint(), // a client point on bare island ground
  clear: () => scene.clearPoint(), // a client point where the scene draws nothing (click-through)
  alphaAt: (x, y) => scene.alphaAt(x, y), // the scene canvas's own alpha there (0..255, null off it)
  hitAt: (x, y) => scene.hit(x, y),
  at: (x, y) => scene.clientOf(x, y), // a logical scene point (as villagers() reports it) as a client point
  house: (gid) => scene.housePoint(gid),
  frames: () => scene.frameCount(),
  geometry: () => snap?.geometry ?? null, // main's last geometry (Task 23a)
  setGeometry: (g) => onGeometry(g), // a fake one through the real path (main sends the real one again on its next change)
  vis: () => ({ ...vis }), // how many hidden / shown events arrived (Task 23b)
  close: (id) => actions.close(id), // the real close action, its confirm included
  scene: () => scene.info(),
  villagers: () => scene.villagers(),
  sceneAt: (w, h, d) => scene.sceneAt(w, h, d),
  // the visual review gate only: a fake reducer record through the same path as main's 'state' (AUTO only, like all of __t)
  fakeState: (r) => { states[r.id] = r; changed(r.id); },
  sounds: () => ({ ...sounds }),
  badge: (n) => (n === undefined ? badge.lastBadge() : badge.render(n)),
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

// spec §4.3: a sound when a terminal enters attn/listo out of sight. AUTO never plays one (Task 7 fix)
function signal(r) {
  const prev = states[r.id]?.state;
  states[r.id] = r;
  if (!snap) return;
  const s = decideSound(prev, r.state, { id: r.id, now: Date.now(), isActive: r.id === T.active(), windowFocused: document.hasFocus(), muted: !!snap.ui.muted }, soundMem);
  if (!s) return;
  sounds.decided++;
  if (auto) return;
  sounds.played++;
  try { sound.play(s); } catch (e) { console.error(e); } // a broken audio device must not stop the repaint
}
api.on('state', (r) => { signal(r); changed(r.id); });
// the island and the panel inside the window (Task 23a); layout.js places the chrome and the scene from it (Task 24)
const vis = { hidden: 0, shown: 0 };
api.on('hidden', () => { vis.hidden++; });
api.on('shown', () => { vis.shown++; });
function onGeometry(g) { lastGeo = g; if (snap) { snap.geometry = g; changed(); } }
api.on('geometry', onGeometry);
// a no-op reducer step sends no 'state': mark it dead here so go() wakes it
api.on('exit', ({ id }) => { if (states[id]) states[id] = { ...states[id], alive: false }; changed(id); });
api.on('removed', ({ id }) => {
  if (!snap) return;
  const next = T.active() === id ? nextAwake(list, states, id, 1) : null; // never wakes a dormido
  snap.terminals = snap.terminals.filter((t) => t.id !== id);
  delete states[id];
  T.dispose(id);
  relist();
  if (next) actions.goId(next); else changed();
});
// Aldea keys when xterm doesn't have focus (first run, nothing active). xterm doesn't stop propagation:
// without the defaultPrevented guard every key fires twice. A text box (8b's rename) keeps its keys.
document.addEventListener('keydown', (ev) => {
  if (ev.defaultPrevented) return;
  const t = ev.target;
  if ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !t.classList.contains('xterm-helper-textarea')) return;
  const k = aldeaKey(ev);
  if (k) { ev.preventDefault(); if (fires(ev, k)) run(k); }
});
// clicks on gaps, the title bar or the strip never take the keyboard away from the terminal (spec §4.1)
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.term, input, button, textarea')) e.preventDefault(); });
window.addEventListener('focus', () => { if (!menu.renaming()) T.focusActive(); }); // back from another window: an open rename keeps the keyboard
// click-through (overlay spec §3): main ignores the mouse until the pointer is over something of ours, then takes it.
// ponytail: anything but the bare page is ours, and over the scene only what it draws (its hit: villager, building,
// sign or island ground; null passes through). Task 25's hit.js (zones, per-frame re-decide) replaces this.
// ours = a press that began in this document (it only gets one while interactive), never another app's drag passing over
let hitOn = false, last = null, pressed = false;
function decideHit() {
  if (!last) return;
  // a drag of ours in progress keeps the mouse even off our pixels (spec §3 rule 1)
  const el = document.elementFromPoint(last.x, last.y);
  const on = pressed || (!!el && el !== document.body && el !== document.documentElement
    && (!el.closest('#scene') || !!scene.hit(last.x, last.y)));
  if (on !== hitOn) { hitOn = on; api.send('hit', on); }
}
document.addEventListener('mousemove', (e) => { last = { x: e.clientX, y: e.clientY }; decideHit(); });
document.addEventListener('mousedown', () => { pressed = true; }, true);
addEventListener('mouseup', () => { pressed = false; decideHit(); }, true);
addEventListener('blur', () => { pressed = false; });
// main went back to ignoring (a rearm, back to overlay mode): forget the cached hit and re-decide where the pointer is,
// or the first click after a dialog lands in the app underneath
api.on('rearm', () => { hitOn = false; decideHit(); });
// the overlay never takes the keyboard by itself (spec §8): a press on the terminal block asks for it
for (const id of ['titlebar', 'terms']) document.getElementById(id).addEventListener('mousedown', () => api.send('panelFocus', true));

// boot: only ui.active wakes (open question 2)
try {
  const boot = await api.invoke('snapshot');
  auto = !!boot.auto;
  setLang(boot.lang); // before anything renders a word
  T.init({ api, build: boot.build, fontSize: boot.ui.fontSize, onAction: run });
  for (const r of boot.states) states[r.id] = r;
  snap = { groups: boot.groups, terminals: boot.terminals, layout: boot.layout, ui: boot.ui, geometry: lastGeo ?? boot.geometry };
  relist();
  layout.init({ model, onChange, actions, T });
  menu.init({ model, actions });
  if (boot.ui.active) await actions.goId(boot.ui.active); else changed();
} catch (e) {
  console.error(e);
  showMsg(`${tr('boot.failed')}: ${e.message}`, true);
} finally {
  bootDone();
  if (!auto) delete window.__t; // test hooks exist only for the AUTO driver
}

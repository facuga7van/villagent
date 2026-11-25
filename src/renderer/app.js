// Boot, state cache and actions. Every action ends with the keyboard back in the active terminal (spec §4.1).
//
// 8b contract: app.js is the ONLY entry and nothing imports it (top-level await + an import cycle = TDZ errors).
// app.js imports layout.js (which owns strip.init) and, after boot, calls `layout.init({ model, onChange, actions, T })`:
//   model()      -> { groups, terminals, layout, ui, list, states, active }
//   onChange(cb) -> unsubscribe; cb(id) = that terminal's state changed, cb(null) = anything else
//   actions      -> go(n), goId(id), next, cycle(d), newSame, newPick, create(o), close, toggleCollapse, toggleMute, setVillage(f)
//   T            -> terminals.js (setDragging, fitVisible, focusActive, active...)
import { ordered, nextNeedsYou, cycle as nextAwake } from '../shared/order.js';
import { aldeaKey, fires } from './keys.js';
import * as T from './terminals.js';
import * as layout from './layout.js';

const api = window.api;
const RESUME_FAILED = 'no se pudo retomar la sesión'; // same literal main.js sends on a failed --resume
const HINT = 'Ctrl+Shift+O: nueva terminal · click derecho en la aldea: grupos';
const PICK = 'Ctrl+1..9: ir a una terminal · Ctrl+Shift+O: nueva terminal';
const msgEl = document.querySelector('#msg span');

let snap = null, list = [], flash = null;
const states = {}; // id -> reducer record (+alive); accepts ids it doesn't know yet
const waking = new Set();
const subs = new Set();
const showMs = []; // the last 50 show() durations; read and cleared by __t.showMs()

const model = () => ({ ...snap, list, states, active: T.active() });
function onChange(cb) { subs.add(cb); return () => subs.delete(cb); }
function changed(id = null) { if (!snap) return; renderMsg(); for (const cb of subs) cb(id); }

const relist = () => { list = ordered(snap.groups, snap.terminals); };
const activeTerm = () => snap.terminals.find((t) => t.id === T.active());
const firstGroup = () => [...snap.groups].sort((a, b) => a.order - b.order)[0]?.id;

function showMsg(text, isError) {
  msgEl.textContent = text;
  msgEl.parentElement.hidden = !text;
  msgEl.parentElement.classList.toggle('error', !!isError);
}

// one line in the terminal area: a failed action, the active terminal's spawn error, or the first-run hint
function renderMsg() {
  const s = states[T.active()];
  const err = flash ?? (s?.state === 'error' && !s.alive ? `× ${s.error}` : null);
  showMsg(err ? `${err} · Ctrl+Shift+W: cerrar` : T.active() ? '' : snap.terminals.length ? PICK : HINT, err);
}

async function goId(id) {
  if (!snap.terminals.some((t) => t.id === id)) return;
  T.ensureView(id, snap.terminals.find((t) => t.id === id).kind);
  const t0 = performance.now();
  T.show(id);
  // spec risk 5: the driver checks every switch < 50 ms, until the next frame (registered after show: after xterm's draw)
  requestAnimationFrame(() => { if (showMs.push(performance.now() - t0) > 50) showMs.shift(); });
  changed();
  const s = states[id];
  // alive = just show it (an 'error' from StopFailure is a live claude)
  if (s?.alive || waking.has(id)) return;
  waking.add(id);
  try {
    const { cols, rows } = T.size();
    const r = await api.invoke(s?.state === 'error' && s.error === RESUME_FAILED ? 'restart' : 'wake', id, cols, rows);
    if (r?.error && states[id]?.state !== 'error') flash = r.error;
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
  close: async () => {
    const id = T.active();
    if (!id) return;
    if (states[id]?.state === 'working' && !window.confirm('Esta terminal está trabajando. ¿Cerrarla igual?')) return;
    await api.invoke('close', id); // the view goes away on 'removed'
  },
  toggleCollapse: () => set('layout', { collapsed: !snap.layout.collapsed }),
  toggleMute: () => set('ui', { muted: !snap.ui.muted }),
  setVillage: (f) => set('layout', { villageHeight: f, collapsed: false }), // the divider's release (layout.js)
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
  villager: () => null, // the scene arrives in Chunk 3
  frames: () => null,
};

api.on('state', (r) => { states[r.id] = r; changed(r.id); });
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
window.addEventListener('focus', () => T.focusActive());

// boot: only ui.active wakes (open question 2)
try {
  const boot = await api.invoke('snapshot');
  T.init({ api, build: boot.build, fontSize: boot.ui.fontSize, onAction: run });
  for (const r of boot.states) states[r.id] = r;
  snap = { groups: boot.groups, terminals: boot.terminals, layout: boot.layout, ui: boot.ui };
  relist();
  layout.init({ model, onChange, actions, T });
  if (boot.ui.active) await actions.goId(boot.ui.active); else changed();
} catch (e) {
  console.error(e);
  showMsg(`× Aldea no pudo arrancar: ${e.message}`, true);
} finally { bootDone(); }

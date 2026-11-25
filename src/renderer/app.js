// Boot, state cache and actions. Every action ends with the keyboard back in the active terminal (spec §4.1).
import { ordered, nextNeedsYou, cycle as nextAwake } from '../shared/order.js';
import * as T from './terminals.js';

const api = window.api;
const RESUME_FAILED = 'no se pudo retomar la sesión'; // same literal main.js sends on a failed --resume
const HINT = 'Ctrl+Shift+O: nueva terminal · click derecho en la aldea: grupos';
const PICK = 'Ctrl+1..9: ir a una terminal · Ctrl+Shift+O: nueva terminal';
const msgEl = document.querySelector('#msg span');

let snap = null, list = [], flash = null;
const states = {}; // id -> reducer record (+alive); accepts ids it doesn't know yet
const waking = new Set();
const subs = new Set();

// for 8b (title bar, strip, scene): read the model, subscribe to changes (id = one terminal's state, null = anything)
export const model = () => ({ ...snap, list, states, active: T.active() });
export function onChange(cb) { subs.add(cb); return () => subs.delete(cb); }
function changed(id = null) { if (!snap) return; renderMsg(); for (const cb of subs) cb(id); }

const relist = () => { list = ordered(snap.groups, snap.terminals); };
const activeTerm = () => snap.terminals.find((t) => t.id === T.active());
const firstGroup = () => [...snap.groups].sort((a, b) => a.order - b.order)[0]?.id;

// one line in the terminal area: a failed action, the active terminal's spawn error, or the first-run hint
function renderMsg() {
  const s = states[T.active()];
  const err = flash ?? (s?.state === 'error' && !s.alive ? `× ${s.error}` : null);
  const text = err ? `${err} · Ctrl+Shift+W: cerrar` : T.active() ? '' : snap.terminals.length ? PICK : HINT;
  msgEl.textContent = text;
  msgEl.parentElement.hidden = !text;
  msgEl.parentElement.classList.toggle('error', !!err);
}

async function goId(id) {
  if (!snap.terminals.some((t) => t.id === id)) return;
  T.ensureView(id);
  T.show(id);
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
  T.ensureView(r.terminal.id);
  T.show(r.terminal.id);
  return r;
}

function toggle(section, key) {
  snap[section][key] = !snap[section][key];
  return api.invoke('patch', { [section]: { [key]: snap[section][key] } });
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
  toggleCollapse: () => toggle('layout', 'collapsed'),
  toggleMute: () => toggle('ui', 'muted'),
};

// every action: clear the last message, run, then focusActive() and repaint
export const actions = Object.fromEntries(Object.entries(raw).map(([k, fn]) => [k, async (...a) => {
  flash = null;
  try { return await fn(...a); } catch (e) { flash = e.message; console.error(e); } finally { T.focusActive(); changed(); }
}]));

api.on('state', (r) => { states[r.id] = r; changed(r.id); });
// a no-op reducer step sends no 'state': mark it dead here so go() wakes it
api.on('exit', ({ id }) => { if (states[id]) states[id] = { ...states[id], alive: false }; changed(id); });
api.on('removed', ({ id }) => {
  const next = T.active() === id ? nextAwake(list, states, id, 1) : null; // never wakes a dormido
  snap.terminals = snap.terminals.filter((t) => t.id !== id);
  delete states[id];
  T.dispose(id);
  relist();
  if (next) actions.goId(next); else changed();
});
window.addEventListener('focus', () => T.focusActive());

// boot: only ui.active wakes (open question 2)
const s = await api.invoke('snapshot');
snap = { groups: s.groups, terminals: s.terminals, layout: s.layout, ui: s.ui };
for (const r of s.states) states[r.id] = r;
relist();
T.init({ api, build: s.build, fontSize: s.ui.fontSize, onAction: ([name, arg]) => actions[name](arg) });
if (s.ui.active) await actions.goId(s.ui.active); else changed();

// test hooks for the driver (src/main/auto.js, Task 9)
window.__t = {
  active: () => T.active(),
  dump: (id) => T.dump(id),
  select: (id, col, row, len) => T.view(id)?.term.select(col, row, len),
  viewportY: (id) => T.view(id)?.term.buffer.active.viewportY ?? null,
  scrollLines: (id, n) => T.view(id)?.term.scrollLines(n),
  create: (o) => actions.create(o),
  villager: () => null, // the scene arrives in Chunk 3
  frames: () => null,
};

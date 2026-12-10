// Opciones (overlay spec §14.2; Tasks 33a/33b): drawn in the panel in place of the terminal (the views stay alive under
// it). The rows and what a key does to them are pure (src/shared/settings.js, src/shared/accel.js); this file draws them
// as a pixel HUD and sends the changes. Everything applies at once, no Save. Never imports app.js: it gets everything in
// init(). Keys: Tab walks the tab bar and every control; Left/Right switch tabs on the bar and change a choice, the
// volume or the font size; Up/Down walk the rows; Space/Enter press; Esc closes (this isn't a terminal, spec §14.2)
import { bare } from './crisp.js';
import { TABS, PAGES, rows, stepValue, nextStop, volumeAt } from '../shared/settings.js';
import { emptyDraft, isDraft } from '../shared/feedback.js';
import { accelOf, accelLabel } from '../shared/accel.js';
import { svg } from './glyphs.js';
import { t as tr } from '../shared/i18n.js';
import { DUR } from '../shared/motion.js';
import * as motion from './motion.js';
import { parseClaudeArgs } from '../shared/term-opts.js';
import { whenOf, WHEN } from '../shared/routines.js';

let M, patch, op, onClose, blip;
let el, bar, body, tab = 'general', shown = false, info = {}, drawn = '', lastFocus = null, poll = 0, drawing = false;
// the hotkey rows (Task 33b; groups design 4.A): which one listens for a combination (false | 'hotkey' | 'hotkeyNew'), and
// main's answer to the last try ({ row, key, args } | null)
let recording = false, hotkeyNote = null;
const KEY_ROW = '[data-row="hotkey"], [data-row="hotkeyNew"]';
// the feedback page: the draft as typed (the source of truth here; ui.feedback is its copy in aldea.json, kept 300 ms after
// the last key), the last send's state (null | 'sending' | 'sent' | a failure reason) and main's send
let fb = emptyDraft(), fbState = null, keepTimer = 0, sendFb;
// Opciones > Terminal's claude arguments as typed (stream s): checked on every key (the note says what's refused), stored
// 400 ms after the last key only when valid (main checks them again)
let argsText = '', argsTimer = 0;
// the routine page (spec 2026-12-10-routines): the draft being edited (null: none) and the last answer under a button
// ({ row, key, args, warn, ok }). Nothing is stored until Guardar: a routine is one record, checked whole by main
let rd = null, rdNote = null;

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) { if (tag === 'button') e.append(bare(text)); else e.textContent = text; } return e; }; // a button paints a background (hover, chosen): its words in a bare span
const now = () => rows(tab, M().ui, { ...info, recording, hotkeyNote, feedback: fbState, routine: rd, groups: M().groups, routineNote: rdNote });
const barTab = () => (tab === 'feedback' ? 'about' : tab === 'routine' ? 'routines' : tab); // a page with no tab: its parent's

// model() -> app's model; patch(ui) -> Promise (main stores it); op(name, arg) -> Promise<info> (main's settings ops);
// close() -> app closes Opciones (and puts the keyboard back in the terminal); blip(volume) -> the soft sound;
// sendFeedback(draft) -> Promise<{ ok } | { ok: false, reason }> (main posts it)
export function init(o) {
  ({ model: M, patch, op, close: onClose, blip, sendFeedback: sendFb } = o);
  if (isDraft(M().ui.feedback)) fb = { ...M().ui.feedback };
  el = document.getElementById('settings');
  bar = h('div', 'st-tabs');
  bar.setAttribute('role', 'tablist');
  body = h('div', 'st-body');
  body.setAttribute('role', 'tabpanel');
  el.replaceChildren(bar, body);
  el.addEventListener('keydown', onKey);
  el.addEventListener('focusin', (e) => { lastFocus = e.target; });
  // the keyboard left the hotkey row while it listened (a click elsewhere, another window): the old one stays
  el.addEventListener('focusout', (e) => { if (recording && !drawing && e.target.closest(KEY_ROW)) stopRecording(null); });
}

export const isOpen = () => shown;
export const state = () => ({ open: shown, tab, recording: recording === 'hotkey' || recording, focusIn: !!el && el.contains(document.activeElement), rows: shown ? now() : [] });

// opens on `to` (default: the last tab), main's info read fresh (Iniciar con Windows is Windows' own setting). While
// Acerca de shows, the info is read once a second (a download's progress)
export async function show(to = tab) {
  if (PAGES.includes(to)) tab = to;
  const again = shown, leaving = el.classList.contains('leaving');
  // fading out: it comes back from the opacity it shows now (no rise: it never went down); else in, up 3 --px (spec §5.11)
  const from = leaving ? parseFloat(motion.current(el, 'opacity')) : 0;
  shown = true;
  el.hidden = false;
  el.classList.remove('leaving');
  if (!again) motion.fade('settings', el, true, { dur: DUR.short, rise: leaving ? 0 : 3, from });
  hotkeyNote = null;
  if (!again) argsText = M().ui.claudeArgs ?? '';
  if (fbState !== 'sending') fbState = null; // a send's answer shows until Opciones closes
  draw();
  focusPage();
  clearInterval(poll);
  poll = setInterval(async () => { if (shown && tab === 'about') { info = (await op('info')) ?? info; refresh(); } }, 1000);
  info = (await op('info')) ?? {};
  refresh();
}

export function hide() {
  if (!shown) return;
  if (recording) stopRecording(null);
  if (keepTimer) keepDraft(); // what was typed in the last 300 ms
  if (argsTimer) keepArgs();
  shown = false;
  lastFocus = null;
  clearInterval(poll);
  // out: 100 ms of opacity, the mouse already through it; the keyboard went back at once (the caller's focusBack)
  el.classList.add('leaving');
  motion.fade('settings', el, false, { dur: 100, from: parseFloat(motion.current(el, 'opacity')) || 0 }).then(() => { if (!shown) { el.hidden = true; el.classList.remove('leaving'); } });
}

// the keyboard back where it was in Opciones (after an action, a menu, the window's focus coming back)
export function focus() {
  if (lastFocus?.isConnected && !lastFocus.disabled) lastFocus.focus({ preventScroll: true });
  else focusPage();
}
const focusTab = () => bar.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
// a page's first stop when it opens: the tab, or the message box on the feedback page (it's there to type)
const focusPage = () => (tab === 'feedback' ? body.querySelector('textarea')?.focus({ preventScroll: true }) : tab === 'routine' ? body.querySelector('input')?.focus({ preventScroll: true }) : focusTab());

// main's routines changed (a run's result, a save): the list and the page follow
export function onRoutines(list) { if (Array.isArray(list)) { info = { ...info, routines: list }; refresh(); } }
// the routine page on a draft: a stored routine's (id), or a new one (from: the terminal menu's folder, group and name)
const draftOf = (r) => ({ id: r.id, name: r.name, cwd: r.cwd, group: r.group, prompt: r.prompt, when: whenOf(r.days), days: r.days, time: r.time, mode: r.mode, on: r.on });
const blank = (from = {}) => ({ name: from.name ?? '', cwd: from.cwd ?? '', group: from.group ?? null, prompt: '', when: 'weekdays', days: [1, 2, 3, 4, 5], time: '09:00', mode: 'claude', on: true });
export function editRoutine(id, from) {
  const r = id && (info.routines ?? []).find((x) => x.id === id);
  rd = r ? draftOf(r) : blank(from);
  rdNote = null;
  return show('routine');
}

// the model changed (a patch landed, the tray toggled window mode, the language): redrawn only when what shows changed
export function refresh() { if (shown && key() !== drawn) draw(); }
const key = () => JSON.stringify([tr('set.title'), tab, now()]);

function draw() {
  const keep = document.activeElement?.closest?.('#settings') ? stopOf(document.activeElement) : null;
  drawn = key();
  drawing = true; // a redraw drops the focused element: never a focus loss
  bar.replaceChildren(...TABS.map((t) => {
    const b = h('button', 'st-tab', tr(`set.tab.${t}`));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(t === barTab()));
    b.tabIndex = t === barTab() ? 0 : -1;
    b.dataset.tab = t;
    b.addEventListener('click', () => setTab(t));
    return b;
  }), h('span', 'st-fill'), h('span', 'st-esc', tr('set.esc')));
  el.setAttribute('aria-label', tr('set.title'));
  body.replaceChildren(...now().map(rowEl));
  const to = keep === 'tabs' ? bar.querySelector('[aria-selected="true"]') : keep && body.querySelector(`[data-row="${keep}"] [data-stop]`);
  to?.focus({ preventScroll: true });
  drawing = false;
}

async function setTab(t) {
  tab = t;
  draw();
  focusPage();
  if (t === 'about' || t === 'island') { info = (await op('info')) ?? info; refresh(); } // the preset, the updater: main's now
}

// which row a focused element belongs to ('tabs' for the tab bar)
const stopOf = (e) => (e.closest('.st-tabs') ? 'tabs' : e.closest('[data-row]')?.dataset.row ?? null);

function rowEl(r) {
  const row = h('div', `st-row k-${r.kind}${r.disabled ? ' off' : ''}${r.muted ? ' muted' : ''}`);
  row.dataset.row = r.id;
  const label = h('div', 'st-label');
  if (r.label) label.append(h('span', 'st-name', tr(r.label, ...(r.labelArgs ?? []))));
  if (r.text) label.append(h('span', 'st-raw', r.text)); // release notes: data, as they come
  if (r.note) label.append(h('span', `st-note${r.warn ? ' warn' : ''}${r.ok ? ' ok' : ''}`, tr(r.note, ...(r.noteArgs ?? []))));
  row.append(label);
  const c = control(r);
  if (c) row.append(c);
  // the design pass: a toggle's whole row is its target (a hover fill shows it, settings.css)
  if (c && r.kind === 'toggle' && !r.disabled) row.addEventListener('click', (e) => { if (!e.target.closest('.st-toggle')) c.click(); });
  return row;
}

function button(cls, text, r, fn) {
  const b = h('button', `st-ctl ${cls}`, text);
  b.disabled = r.disabled;
  if (!r.disabled) b.dataset.stop = '';
  b.addEventListener('click', fn);
  return b;
}

function control(r) {
  if (r.kind === 'toggle') {
    const b = button('st-toggle', undefined, r, () => change(r, !r.value));
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(r.value));
    b.setAttribute('aria-label', tr(r.label));
    b.append(svg(r.value ? 'boxOn' : 'boxOff'));
    return b;
  }
  if (r.kind === 'choice') {
    const g = h('div', 'st-choice');
    g.setAttribute('role', 'radiogroup');
    g.setAttribute('aria-label', tr(r.label));
    for (const o of r.options) {
      const b = h('button', 'st-ctl st-opt', o.raw ? o.label : tr(o.label)); // raw: a group's own name
      const on = o.value === r.value;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1; // one Tab stop per group; Left/Right move inside it
      b.disabled = r.disabled;
      if (on && !r.disabled) b.dataset.stop = '';
      b.addEventListener('click', () => change(r, o.value));
      g.append(b);
    }
    if (!r.disabled && !g.querySelector('[data-stop]')) { g.firstChild.tabIndex = 0; g.firstChild.dataset.stop = ''; } // none chosen (a custom size)
    return g;
  }
  // a routine's days (spec 2026-12-10-routines): one button per day, each on or off; Tab reaches each
  if (r.kind === 'days') {
    const g = h('div', 'st-choice');
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', tr(r.label));
    for (const o of r.options) {
      const b = h('button', 'st-ctl st-opt', tr(o.label));
      b.setAttribute('role', 'checkbox');
      b.setAttribute('aria-checked', String(r.value.includes(o.value)));
      b.dataset.stop = '';
      b.addEventListener('click', () => change(r, o.value));
      g.append(b);
    }
    return g;
  }
  if (r.kind === 'slider') return slider(r);
  if (r.kind === 'stepper') return stepper(r);
  // the hotkey: a button that listens for the next combination (Space or Enter starts it, Esc cancels)
  if (r.kind === 'hotkey') {
    // a mouse click only (detail > 0): Space and Enter are onKey's, or the keyup of a captured Space would start it again
    const b = button(`st-key${r.recording ? ' rec' : ''}`, r.recording ? tr('set.hotkey.listening') : r.value || '-', r, (e) => { if (e.detail) change(r); });
    b.setAttribute('aria-label', `${tr(r.label)}: ${r.value}`);
    return b;
  }
  if (r.kind === 'button') return button('st-btn', tr(r.button), r, () => change(r));
  // the Atajos page (b1): the keys as they read, read-only; a stop each, so Up/Down walk (and scroll) the list
  if (r.kind === 'key') {
    const k = h('span', 'st-keys', r.value);
    k.tabIndex = 0; k.dataset.stop = '';
    return k;
  }
  if (r.kind === 'textarea' || r.kind === 'input') return field(r);
  return null; // text
}

// the feedback page's text boxes: what's typed goes to `fb` at once (a redraw makes them again from it) and to aldea.json
// once the keys stop. The message box takes the row's width under its label, with the characters left beside the label
function field(r) {
  if (r.rdraft) return routineField(r);
  if (!r.draft) return argsField(r);
  const area = r.kind === 'textarea', f = h(area ? 'textarea' : 'input', `st-field st-${r.kind}`);
  if (area) f.rows = 6; else { f.type = 'text'; f.autocomplete = 'email'; f.inputMode = 'email'; }
  f.spellcheck = false;
  f.maxLength = r.max;
  f.value = fb[r.draft];
  f.dataset.stop = '';
  f.setAttribute('aria-label', tr(r.label));
  const left = area ? h('span', 'st-note st-left') : null, count = () => { if (left) left.textContent = tr('fb.left', r.max - f.value.length); };
  count();
  f.addEventListener('input', () => {
    fb[r.draft] = f.value;
    count();
    clearTimeout(keepTimer);
    keepTimer = setTimeout(keepDraft, 300);
  });
  if (!area) return f;
  const both = document.createDocumentFragment();
  both.append(left, f);
  return both;
}

// the routine page's text boxes: what's typed goes to the draft (rd) only; Guardar sends it whole
function routineField(r) {
  const f = h('input', 'st-field st-input st-args');
  Object.assign(f, { type: 'text', spellcheck: false, maxLength: r.max, value: rd?.[r.rdraft] ?? '', disabled: r.disabled });
  if (!r.disabled) f.dataset.stop = '';
  f.setAttribute('aria-label', tr(r.label));
  f.addEventListener('input', () => { if (rd) rd[r.rdraft] = f.value; });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!e.repeat) routineOp(now().find((x) => x.save)); } });
  return f;
}

// the routine page's buttons: Elegir carpeta, Guardar, Correr ahora (saves first), Saltear hoy, Borrar (twice)
let rdBusy = false; // one press at a time: a double click on Guardar never makes two routines
async function routineOp(r) {
  if (!rd || !r || rdBusy) return;
  rdBusy = true;
  try { await routineStep(r); } finally { rdBusy = false; }
}
async function routineStep(r) {
  const say = (key, o = {}) => { rdNote = { row: r.id, key, ...o }; };
  if (r.pick) {
    const res = (await op('routinePick')) ?? info;
    info = res;
    const p = res.result?.picked;
    if (p) { rd.cwd = p; if (!rd.name.trim()) rd.name = p.split(/[\/]/).filter(Boolean).pop()?.slice(0, 60) ?? ''; }
    rdNote = null;
    draw();
    return;
  }
  if (r.save || r.run) {
    const res = (await op('routineSave', { ...rd })) ?? info;
    info = res;
    const err = res.result?.routineError;
    if (err) { rdNote = { row: r.id, key: err, args: [], warn: true }; draw(); return; }
    rd.id = res.result?.routineSaved ?? rd.id;
    if (r.save) { say('rt.saved', { ok: true }); draw(); return; }
  }
  if (r.run) {
    const res = (await op('routineRun', rd.id)) ?? info;
    info = res;
    const ran = res.result?.routineRan ?? {};
    if (ran.error) say('rt.runFail', { args: [ran.error], warn: true });
    else if (ran.jumped) return onClose(); // the last run still works: the panel went to it
    else say('rt.ran', { ok: true });
  } else if (r.skip) {
    info = (await op('routineSkip', rd.id)) ?? info;
    say('rt.skipped', { ok: true });
  } else if (r.del) {
    if (rdNote?.row !== 'rtDelete') { say('rt.deleteAsk', { warn: true }); draw(); return; }
    info = (await op('routineDelete', rd.id)) ?? info;
    rd = null; rdNote = null;
    return setTab('routines');
  }
  draw();
}

// the claude arguments box: what's typed stays here (argsText); each key checks it and its note says what's refused
function argsField(r) {
  const f = h('input', 'st-field st-input st-args');
  Object.assign(f, { type: 'text', spellcheck: false, maxLength: r.max, value: argsText });
  f.dataset.stop = '';
  f.setAttribute('aria-label', tr(r.label));
  f.addEventListener('input', () => {
    argsText = f.value;
    const p = parseClaudeArgs(f.value), note = f.closest('.st-row')?.querySelector('.st-note');
    if (note) { note.textContent = p.error ? tr(p.error, p.arg) : tr(r.note); note.classList.toggle('warn', !!p.error); }
    clearTimeout(argsTimer); argsTimer = 0;
    if (!p.error) argsTimer = setTimeout(keepArgs, 400);
  });
  return f;
}
function keepArgs() {
  clearTimeout(argsTimer); argsTimer = 0;
  if (parseClaudeArgs(argsText).error) return null;
  return patch({ claudeArgs: argsText.trim() });
}

function keepDraft() {
  clearTimeout(keepTimer); keepTimer = 0;
  return patch({ feedback: { ...fb } });
}

// Enviar: the draft is kept first (a crash mid-send loses nothing), main posts it; only a send that worked empties the
// message (the kind and the email stay for the next one). A failure keeps everything and says why
async function submit() {
  if (fbState === 'sending') return;
  fbState = 'sending';
  refresh();
  await keepDraft();
  const r = await sendFb({ ...fb }).catch(() => null);
  fbState = r?.ok ? 'sent' : r?.reason ?? 'server';
  if (r?.ok) { fb.message = ''; await keepDraft(); }
  refresh();
}

// the volume: a track of 100 sprite px (one per step of 1, so the fill is on the grid), a 3 px thumb, the number.
// It sounds on release (spec §14.2), never while dragging
function slider(r) {
  const s = h('div', 'st-ctl st-slider');
  s.setAttribute('role', 'slider');
  s.setAttribute('aria-label', tr(r.label));
  for (const [k, v] of [['min', r.min], ['max', r.max], ['now', r.value]]) s.setAttribute(`aria-value${k}`, String(v));
  s.tabIndex = 0;
  s.dataset.stop = '';
  const track = h('span', 'st-track');
  track.append(h('span', 'st-fill-bar'), h('span', 'st-thumb'));
  s.append(track, h('span', 'st-num', String(r.value)));
  showNum(s, r.value);
  let v = r.value, drag = false;
  const at = (e) => { const b = track.getBoundingClientRect(); return volumeAt(e.clientX - b.left, b.width); };
  s.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = true; s.setPointerCapture(e.pointerId); v = at(e); showNum(s, v); });
  s.addEventListener('pointermove', (e) => { if (drag) { v = at(e); showNum(s, v); } });
  const end = () => { if (!drag) return; drag = false; if (v !== r.value) change(r, v); blip(v); };
  s.addEventListener('pointerup', end);
  s.addEventListener('lostpointercapture', end);
  return s;
}

// the font size: [-] n [+]; the buttons are the mouse's, the keyboard steps the whole control with Left/Right
function stepper(r) {
  const s = h('div', 'st-ctl st-stepper');
  s.setAttribute('role', 'spinbutton');
  s.setAttribute('aria-label', tr(r.label));
  for (const [k, v] of [['min', r.min], ['max', r.max], ['now', r.value]]) s.setAttribute(`aria-value${k}`, String(v));
  s.tabIndex = 0;
  s.dataset.stop = '';
  const step = (d, glyph, title) => {
    const b = h('button', 'st-step');
    b.tabIndex = -1;
    b.title = tr(title);
    b.disabled = r.value + d < r.min || r.value + d > r.max;
    b.append(svg(glyph));
    b.addEventListener('click', () => change(r, r.value + d));
    return b;
  };
  s.append(step(-1, 'minus', 'set.smaller'), h('span', 'st-num', String(r.value)), step(1, 'plus', 'set.bigger'));
  return s;
}

const showNum = (s, v) => { s.style.setProperty('--vol', v); s.querySelector('.st-num').textContent = String(v); s.setAttribute('aria-valuenow', String(v)); };

// the hotkey capture (Task 33b): main lets go of every global shortcut while the row listens (so the current one can be
// chosen again and none fires), then registers what was pressed: { ok } or { taken } (the old one is back)
async function startRecording(row = 'hotkey') {
  recording = row; hotkeyNote = null;
  refresh();
  info = (await op('hotkeyPause')) ?? info;
}
async function stopRecording(accel, note = null) {
  const row = recording || 'hotkey';
  recording = false;
  hotkeyNote = note && { row, ...note };
  const tried = accel;
  const r = accel ? await op(row === 'hotkey' ? 'hotkeySet' : 'newSet', accel) : await op('hotkeyCancel');
  if (r) info = r;
  if (r?.result === 'taken') hotkeyNote = { row, key: 'set.hotkey.taken', args: [accelLabel(tried), accelLabel(M().ui[row])] };
  refresh();
}

// a key repeat on a number (volume, font size) patches once the keys stop (300 ms); the volume then sounds.
// pending: stepped by keys, not patched yet (rows() still has the old value)
let numTimer = 0, pending = null;
async function change(r, v) {
  if (r.disabled) return;
  if (r.kind === 'hotkey') return recording ? stopRecording(null) : startRecording(r.id);
  if (r.go) return setTab(r.go);
  if (r.send) return submit();
  if (r.edit) return editRoutine(r.edit === 'new' ? null : r.edit);
  if (r.pick || r.save || r.run || r.skip || r.del) return routineOp(r);
  if (r.rdraft) {
    if (!rd) return;
    // a day toggles in the list; picking Algunos días starts from the days the last choice meant
    if (r.rdraft === 'days') rd.days = rd.days?.includes(v) ? rd.days.filter((x) => x !== v) : [...(rd.days ?? []), v];
    else if (r.rdraft === 'when' && v === 'custom') { rd.days = [...(WHEN[rd.when] ?? rd.days ?? [])]; rd.when = v; }
    else rd[r.rdraft] = v;
    rdNote = null;
    return draw();
  }
  if (r.draft) { fb[r.draft] = v; await keepDraft(); }
  else if (r.op) info = (await op(r.op, v)) ?? info;
  else if (r.put) await patch(r.put);
  else if (r.kind === 'slider' || r.kind === 'stepper') {
    clearTimeout(numTimer); pending = null;
    await patch({ [r.ui]: v });
  } else await patch({ [r.ui]: r.invert ? !v : v });
  refresh();
}

function onKey(e) {
  if (e.isComposing) return;
  const t = e.target, stop = (fn) => { e.preventDefault(); e.stopPropagation(); fn?.(); };
  // listening: every key is the hotkey's (Aldea keys included), Esc cancels, a modifier alone waits for the rest
  if (recording && t.closest(KEY_ROW)) {
    return stop(() => {
      if (e.key === 'Escape') return stopRecording(null);
      if (e.repeat) return;
      const a = accelOf(e);
      if (a?.error) stopRecording(null, { key: a.error });
      else if (a) stopRecording(a.accel);
    });
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return; // Aldea keys (Ctrl+...) go on to app.js
  if (e.key === 'Escape') return stop(onClose);
  // a text box keeps its keys (Space, arrows, Home/End); the one-line email box lets Up/Down walk the rows
  if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  if ((e.key === 'Enter' || e.key === ' ') && t.closest(KEY_ROW)) return stop(() => startRecording(t.closest(KEY_ROW).dataset.row));
  if (t.closest('.st-tabs')) {
    const i = TABS.indexOf(barTab());
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') return stop(() => setTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]));
    if (e.key === 'ArrowDown') return stop(() => body.querySelector('[data-stop]')?.focus());
    return;
  }
  const rowId = t.closest('[data-row]')?.dataset.row;
  const r = now().find((x) => x.id === rowId);
  if (!r) return;
  if (pending?.row === r.id) r.value = pending.v; // the next key steps from the value on screen
  const v = stepValue(r, e.key);
  if (v !== undefined) {
    return stop(() => {
      if (r.kind !== 'slider' && r.kind !== 'stepper') return change(r, v);
      clearTimeout(numTimer);
      showNum(t, v); // live on screen, one patch when the keys stop
      pending = { row: r.id, v };
      numTimer = setTimeout(() => { pending = null; patch({ [r.ui]: v }).then(refresh); if (r.kind === 'slider') blip(v); }, 300);
    });
  }
  const stops = [...body.querySelectorAll('[data-stop]')], i = stops.findIndex((s) => s.closest('[data-row]').dataset.row === rowId);
  if (e.key === 'ArrowUp' && i === 0) return stop(focusTab);
  const n = nextStop(i, stops.length, e.key);
  if (n !== null) stop(() => stops[n].focus());
}

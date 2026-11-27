// Opciones (overlay spec §14.2; Tasks 33a/33b): drawn in the panel in place of the terminal (the views stay alive under
// it). The rows and what a key does to them are pure (src/shared/settings.js, src/shared/accel.js); this file draws them
// as a pixel HUD and sends the changes. Everything applies at once, no Save. Never imports app.js: it gets everything in
// init(). Keys: Tab walks the tab bar and every control; Left/Right switch tabs on the bar and change a choice, the
// volume or the font size; Up/Down walk the rows; Space/Enter press; Esc closes (this isn't a terminal, spec §14.2)
import { TABS, rows, stepValue, nextStop, volumeAt } from '../shared/settings.js';
import { accelOf } from '../shared/accel.js';
import { svg } from './glyphs.js';
import { t as tr } from '../shared/i18n.js';

let M, patch, op, onClose, blip;
let el, bar, body, tab = 'general', shown = false, info = {}, drawn = '', lastFocus = null, poll = 0, drawing = false;
// the hotkey row (Task 33b): listening for a combination, and main's answer to the last one ({ key, args } | null)
let recording = false, hotkeyNote = null;

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const now = () => rows(tab, M().ui, { ...info, recording, hotkeyNote });

// model() -> app's model; patch(ui) -> Promise (main stores it); op(name, arg) -> Promise<info> (main's settings ops);
// close() -> app closes Opciones (and puts the keyboard back in the terminal); blip(volume) -> the soft sound
export function init(o) {
  ({ model: M, patch, op, close: onClose, blip } = o);
  el = document.getElementById('settings');
  bar = h('div', 'st-tabs');
  bar.setAttribute('role', 'tablist');
  body = h('div', 'st-body');
  body.setAttribute('role', 'tabpanel');
  el.replaceChildren(bar, body);
  el.addEventListener('keydown', onKey);
  el.addEventListener('focusin', (e) => { lastFocus = e.target; });
  // the keyboard left the hotkey row while it listened (a click elsewhere, another window): the old one stays
  el.addEventListener('focusout', (e) => { if (recording && !drawing && e.target.closest('[data-row="hotkey"]')) stopRecording(null); });
}

export const isOpen = () => shown;
export const state = () => ({ open: shown, tab, recording, focusIn: !!el && el.contains(document.activeElement), rows: shown ? now() : [] });

// opens on `to` (default: the last tab), main's info read fresh (Iniciar con Windows is Windows' own setting). While
// Acerca de shows, the info is read once a second (a download's progress)
export async function show(to = tab) {
  if (TABS.includes(to)) tab = to;
  shown = true;
  el.hidden = false;
  hotkeyNote = null;
  draw();
  focusTab();
  clearInterval(poll);
  poll = setInterval(async () => { if (shown && tab === 'about') { info = (await op('info')) ?? info; refresh(); } }, 1000);
  info = (await op('info')) ?? {};
  refresh();
}

export function hide() {
  if (!shown) return;
  if (recording) stopRecording(null);
  shown = false;
  el.hidden = true;
  lastFocus = null;
  clearInterval(poll);
}

// the keyboard back where it was in Opciones (after an action, a menu, the window's focus coming back)
export function focus() {
  if (lastFocus?.isConnected && !lastFocus.disabled) lastFocus.focus({ preventScroll: true });
  else focusTab();
}
const focusTab = () => bar.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });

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
    b.setAttribute('aria-selected', String(t === tab));
    b.tabIndex = t === tab ? 0 : -1;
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
  focusTab();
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
  if (r.note) label.append(h('span', `st-note${r.warn ? ' warn' : ''}`, tr(r.note, ...(r.noteArgs ?? []))));
  row.append(label);
  const c = control(r);
  if (c) row.append(c);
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
      const b = h('button', 'st-ctl st-opt', tr(o.label));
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
  if (r.kind === 'slider') return slider(r);
  if (r.kind === 'stepper') return stepper(r);
  // the hotkey: a button that listens for the next combination (Space or Enter starts it, Esc cancels)
  if (r.kind === 'hotkey') {
    // a mouse click only (detail > 0): Space and Enter are onKey's, or the keyup of a captured Space would start it again
    const b = button(`st-key${r.recording ? ' rec' : ''}`, r.recording ? tr('set.hotkey.listening') : r.value || '-', r, (e) => { if (e.detail) change(r); });
    b.setAttribute('aria-label', `${tr('set.hotkey.change')}: ${r.value}`);
    return b;
  }
  if (r.kind === 'button') return button('st-btn', tr(r.button), r, () => change(r));
  return null; // text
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
async function startRecording() {
  recording = true; hotkeyNote = null;
  refresh();
  info = (await op('hotkeyPause')) ?? info;
}
async function stopRecording(accel, note = null) {
  recording = false;
  hotkeyNote = note;
  const tried = accel;
  const r = accel ? await op('hotkeySet', accel) : await op('hotkeyCancel');
  if (r) info = r;
  if (r?.result === 'taken') hotkeyNote = { key: 'set.hotkey.taken', args: [tried, M().ui.hotkey] };
  refresh();
}

// a key repeat on a number (volume, font size) patches once the keys stop (300 ms); the volume then sounds.
// pending: stepped by keys, not patched yet (rows() still has the old value)
let numTimer = 0, pending = null;
async function change(r, v) {
  if (r.disabled) return;
  if (r.kind === 'hotkey') return recording ? stopRecording(null) : startRecording();
  if (r.op) info = (await op(r.op, v)) ?? info;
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
  if (recording && t.closest('[data-row="hotkey"]')) {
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
  if ((e.key === 'Enter' || e.key === ' ') && t.closest('[data-row="hotkey"]')) return stop(startRecording);
  if (t.closest('.st-tabs')) {
    const i = TABS.indexOf(tab);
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

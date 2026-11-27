// Opciones (overlay spec §14.2; Tasks 33a/33b): drawn in the panel in place of the terminal (the views stay alive under
// it). The rows and what a key does to them are pure (src/shared/settings.js); this file draws them as a pixel HUD and
// sends the changes. Everything applies at once, no Save. Never imports app.js: it gets everything in init().
// Keys: Tab walks the tab bar and every control; Left/Right switch tabs on the bar and change a choice or the volume;
// Up/Down walk the rows; Space/Enter press; Esc closes (this isn't a terminal, spec §14.2)
import { TABS, rows, stepValue, nextStop, volumeAt } from '../shared/settings.js';
import { svg } from './glyphs.js';
import { t as tr } from '../shared/i18n.js';

let M, patch, op, onClose, blip;
let el, bar, body, tab = 'general', shown = false, info = {}, drawn = '', lastFocus = null;

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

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
}

export const isOpen = () => shown;
export const state = () => ({ open: shown, tab, focusIn: !!el && el.contains(document.activeElement), rows: shown ? rows(tab, M().ui, info) : [] });

// opens on `to` (default: the last tab), main's info read fresh (Iniciar con Windows is Windows' own setting)
export async function show(to = tab) {
  if (TABS.includes(to)) tab = to;
  shown = true;
  el.hidden = false;
  draw();
  focusTab();
  info = (await op('info')) ?? {};
  refresh();
}

export function hide() {
  if (!shown) return;
  shown = false;
  el.hidden = true;
  lastFocus = null;
}

// the keyboard back where it was in Opciones (after an action, a menu, the window's focus coming back)
export function focus() {
  if (lastFocus?.isConnected && !lastFocus.disabled) lastFocus.focus({ preventScroll: true });
  else focusTab();
}
const focusTab = () => bar.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });

// the model changed (a patch landed, the tray toggled window mode, the language): redrawn only when what shows changed
export function refresh() { if (shown && key() !== drawn) draw(); }
const key = () => JSON.stringify([tr('set.title'), tab, rows(tab, M().ui, info)]);

function draw() {
  const keep = document.activeElement?.closest?.('#settings') ? stopOf(document.activeElement) : null;
  drawn = key();
  bar.replaceChildren(...TABS.map((t) => {
    const b = h('button', 'st-tab', tr(`set.tab.${t}`));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(t === tab));
    b.tabIndex = t === tab ? 0 : -1;
    b.dataset.tab = t;
    b.addEventListener('click', () => { tab = t; draw(); focusTab(); });
    return b;
  }), h('span', 'st-fill'), h('span', 'st-esc', tr('set.esc')));
  el.setAttribute('aria-label', tr('set.title'));
  const list = rows(tab, M().ui, info);
  body.replaceChildren(...(list.length ? list.map(rowEl) : [h('div', 'st-soon', tr('set.soon'))]));
  if (keep) (body.querySelector(`[data-row="${keep}"] [data-stop]`) ?? (keep === 'tabs' ? bar.querySelector('[aria-selected="true"]') : null))?.focus({ preventScroll: true });
}

// which row a focused element belongs to ('tabs' for the tab bar)
const stopOf = (e) => (e.closest('.st-tabs') ? 'tabs' : e.closest('[data-row]')?.dataset.row ?? null);

function rowEl(r) {
  const row = h('div', `st-row k-${r.kind}${r.disabled ? ' off' : ''}`);
  row.dataset.row = r.id;
  const label = h('div', 'st-label');
  label.append(h('span', 'st-name', tr(r.label)));
  if (r.note) label.append(h('span', `st-note${r.warn ? ' warn' : ''}`, tr(r.note)));
  row.append(label, control(r));
  return row;
}

function control(r) {
  if (r.kind === 'toggle') {
    const b = h('button', 'st-ctl st-toggle');
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(r.value));
    b.setAttribute('aria-label', tr(r.label));
    b.disabled = r.disabled;
    if (!r.disabled) b.dataset.stop = '';
    b.append(svg(r.value ? 'boxOn' : 'boxOff'));
    b.addEventListener('click', () => change(r, !r.value));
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
      if (on) b.dataset.stop = '';
      b.addEventListener('click', () => change(r, o.value));
      g.append(b);
    }
    if (!g.querySelector('[data-stop]')) { g.firstChild.tabIndex = 0; g.firstChild.dataset.stop = ''; } // none chosen (a custom size)
    return g;
  }
  if (r.kind === 'slider') return slider(r);
  if (r.kind === 'hotkey') return h('span', 'st-key', r.value || '-');
  return h('span');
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
  const num = h('span', 'st-num', String(r.value));
  s.append(track, num);
  const show = (v) => { s.style.setProperty('--vol', v); num.textContent = String(v); s.setAttribute('aria-valuenow', String(v)); };
  show(r.value);
  let v = r.value, drag = false;
  const at = (e) => { const b = track.getBoundingClientRect(); return volumeAt(e.clientX - b.left, b.width); };
  s.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = true; s.setPointerCapture(e.pointerId); v = at(e); show(v); });
  s.addEventListener('pointermove', (e) => { if (drag) { v = at(e); show(v); } });
  const end = () => { if (!drag) return; drag = false; if (v !== r.value) change(r, v); blip(v); };
  s.addEventListener('pointerup', end);
  s.addEventListener('lostpointercapture', end);
  return s;
}

// a key repeat on the volume patches once the keys stop (300 ms), then sounds. pendingVol: stepped by keys, not patched
// yet (rows() still has the old value)
let volTimer = 0, pendingVol = null;
async function change(r, v) {
  if (r.disabled) return;
  if (r.op) info = (await op(r.op, v)) ?? info;
  else if (r.kind === 'slider') {
    clearTimeout(volTimer); pendingVol = null;
    await patch({ [r.ui]: v });
  } else await patch({ [r.ui]: r.invert ? !v : v });
  refresh();
}

function onKey(e) {
  if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return; // Aldea keys (Ctrl+...) go on to app.js
  const t = e.target, stop = (fn) => { e.preventDefault(); e.stopPropagation(); fn?.(); };
  if (e.key === 'Escape') return stop(onClose);
  if (t.closest('.st-tabs')) {
    const i = TABS.indexOf(tab);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') return stop(() => { tab = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; draw(); focusTab(); });
    if (e.key === 'ArrowDown') return stop(() => body.querySelector('[data-stop]')?.focus());
    return;
  }
  const rowId = t.closest('[data-row]')?.dataset.row;
  const r = rows(tab, M().ui, info).find((x) => x.id === rowId);
  if (!r) return;
  if (pendingVol?.row === r.id) r.value = pendingVol.v; // stepped by keys and not patched yet: the next key steps from here
  const v = stepValue(r, e.key);
  if (v !== undefined) {
    return stop(() => {
      if (r.kind === 'slider') { // live on screen, one patch when the keys stop
        clearTimeout(volTimer);
        t.style.setProperty('--vol', v); t.querySelector('.st-num').textContent = String(v); t.setAttribute('aria-valuenow', String(v));
        pendingVol = { row: r.id, v };
        volTimer = setTimeout(() => { pendingVol = null; patch({ [r.ui]: v }).then(refresh); blip(v); }, 300);
      } else change(r, v);
    });
  }
  const stops = [...body.querySelectorAll('[data-stop]')], i = stops.findIndex((s) => s.closest('[data-row]').dataset.row === rowId);
  if (e.key === 'ArrowUp' && i === 0) return stop(focusTab);
  const n = nextStop(i, stops.length, e.key);
  if (n !== null) stop(() => stops[n].focus());
}

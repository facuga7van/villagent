// The welcome card (overlay spec §14.1, Task 34): in the terminal area while there is no terminal at all, in place of the
// old hint line. Three steps: where the island goes (2+ displays: a pixel mini map, a click = "Mover a"), Claude Code
// (found / old / npm only / missing, with what to do, the official guide and "Reintentar"), and the first terminal: the
// project picker embedded (groups design 2.4: the search, the first projects, "Abrir carpeta..."; its foot teaches the well
// and Ctrl+Shift+O); without Claude, "Abrir una shell". Gone once a terminal exists. Never imports app.js.
import { bare } from './crisp.js';
import { svg } from './glyphs.js';
import * as pickerMod from './picker.js';
import { t as tr } from '../shared/i18n.js';
import * as motion from './motion.js';

let M, api, A, el, pick = null;
let claude = null, screens = [], shown = false, asking = 0;
// stream s: "Iniciar con Windows" (main's login info: { available, on }; the installed build only), the install shell's id
// (audit first item 14: when it exits or closes, the card comes back and reads Claude Code again) and that comeback
let login = null, installId = null, again = false;
const MAP_W = 120, MAP_H = 44; // the mini map's box, in sprite px

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) { if (tag === 'button') e.append(bare(text)); else e.textContent = text; } return e; }; // a button paints a background (hover, chosen): its words in a bare span
const px = (n) => `calc(${n} * var(--px))`;

// model() -> app's model; api -> window.api; actions -> app's actions (create); onChoose -> app's picker choice (a new
// terminal, sin grupo by default: the first run has no group, groups design 1.B)
export function init(o) {
  ({ model: M, api, actions: A } = o);
  el = document.getElementById('welcome');
  pick = pickerMod.create({ model: M, api, embedded: true, onChoose: o.onChoose });
}

export const isShown = () => shown;
export const reread = () => read();
export const state = () => ({ shown, claude: claude && { ...claude }, screens: screens.length, focusIn: !!el && el.contains(document.activeElement), picker: !!pick?.el.isConnected, login, installId });
// the embedded picker's state (AUTO), null while it isn't on the card
export const picker = () => (shown && pick?.el.isConnected ? pick.state() : null);

// app's changed(): shows while there are no terminals; the first show (and every "Reintentar") reads main again
export function sync() {
  installDone();
  // stream l (d6): once a tip was seen this isn't a first run: closing the last terminal leaves app.js's empty line instead
  // (the install shell's comeback is the card's own: again)
  const want = !M().terminals.length && (again || !M().ui.tipsSeen?.length);
  if (want === shown) return;
  shown = want;
  if (want) again = false;
  // the first terminal: the card fades out in 120 ms (the keyboard is already in xterm: app's focusBack)
  if (!want) { el.style.pointerEvents = 'none'; motion.fade('welcome', el, false, { dur: 120 }).then(() => { if (!shown) el.hidden = true; el.style.pointerEvents = ''; }); return; }
  motion.stop('welcome');
  el.hidden = false;
  pick.show({ context: null });
  draw(); read();
}

// main's answers, fresh: Claude Code (the registry's PATH, so an install shows without a restart) and the displays
async function read() {
  const n = ++asking;
  claude = null;
  draw();
  const [c, d, s] = await Promise.all([api.invoke('claude'), api.invoke('displays'), api.invoke('settings', 'info')]);
  if (n !== asking) return; // a newer read is on its way
  claude = c; screens = Array.isArray(d) ? d : []; login = s?.login ?? null;
  draw();
}

// the language changed (Opciones): the words again
export function relabel() { if (shown) draw(); }

// the keyboard in the picker's search box, else on the card's first button (app's focusBack while it shows and Opciones doesn't)
export function focus() {
  if (!shown || el.contains(document.activeElement)) return;
  if (pick.el.isConnected) pick.focus(); else el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

function button(text, fn, cls = '') {
  const b = h('button', `wc-btn${cls}`, text);
  b.addEventListener('click', fn);
  return b;
}

function step(n, title, ...body) {
  const s = h('section', 'wc-step');
  const head = h('div', 'wc-h');
  head.append(h('span', 'wc-n', String(n)), h('span', null, title));
  s.append(head, ...body);
  return s;
}

function draw() {
  const keep = el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const card = h('div', 'wc-card');
  card.append(h('div', 'wc-title', 'Villagent'), h('div', 'wc-sub', tr('wc.sub')));
  let n = 1;
  if (screens.length > 1) card.append(step(n++, tr('wc.where'), map(), h('div', 'wc-note', tr('wc.where.note'))));
  card.append(step(n++, 'Claude Code', ...claudeRows()));
  card.append(step(n, tr('wc.start'), ...startRows()));
  // audit public item 8: an app that lives in the tray should come back after a restart: asked here, the installed build only
  if (login?.available) card.append(loginRow());
  // no foot: the picker's own (.pk-keys) teaches the well and Ctrl+Shift+O; without Claude nothing offers them (stream l)
  el.replaceChildren(card);
  el.setAttribute('aria-label', 'Villagent');
  if (keep) el.querySelector(`[data-k="${keep}"]`)?.focus({ preventScroll: true });
}

// the monitors in their real arrangement, scaled into MAP_W x MAP_H sprite px, each rect whole sprite px with a 1 px gap
// (or 2: each side odd, so the 5x7 digit centers on whole pixels inside its frame, welcome.css)
const odd = (n) => (n % 2 ? n : n - 1);
function map() {
  const box = h('div', 'wc-map');
  const b = screens.map((s) => s.bounds);
  const x0 = Math.min(...b.map((r) => r.x)), y0 = Math.min(...b.map((r) => r.y));
  const W = Math.max(...b.map((r) => r.x + r.width)) - x0, H = Math.max(...b.map((r) => r.y + r.height)) - y0;
  const k = Math.min(MAP_W / W, MAP_H / H);
  box.style.width = px(Math.round(W * k)); box.style.height = px(Math.round(H * k));
  for (const s of screens) {
    const r = s.bounds, x = Math.round((r.x - x0) * k), y = Math.round((r.y - y0) * k);
    const d = h('button', `wc-screen${s.current ? ' on' : ''}`, String(s.n));
    d.dataset.k = `screen-${s.id}`;
    Object.assign(d.style, { left: px(x), top: px(y), width: px(odd(Math.round((r.x - x0 + r.width) * k) - x - 1)), height: px(odd(Math.round((r.y - y0 + r.height) * k) - y - 1)) });
    const name = tr(s.primary ? 'menu.displayPrimary' : 'menu.display', s.n, s.size);
    d.title = name;
    d.setAttribute('aria-label', name);
    d.setAttribute('aria-pressed', String(!!s.current));
    d.addEventListener('click', async () => { const r2 = await api.invoke('moveTo', s.id); if (Array.isArray(r2)) { screens = r2; draw(); } });
    box.append(d);
  }
  const cur = screens.find((s) => s.current);
  const wrap = h('div', 'wc-mapwrap');
  wrap.append(box, h('div', 'wc-note', cur ? tr('wc.where.now', tr(cur.primary ? 'menu.displayPrimary' : 'menu.display', cur.n, cur.size)) : ''));
  return wrap;
}

// "Iniciar con Windows" as Opciones' toggle: the box glyph and its words, main's existing login op
function loginRow() {
  const b = h('button', 'wc-check');
  b.dataset.k = 'login';
  b.setAttribute('role', 'checkbox');
  b.setAttribute('aria-checked', String(!!login.on));
  b.append(svg(login.on ? 'boxOn' : 'boxOff'), h('span', null, tr('set.login')));
  b.addEventListener('click', async () => { const r = await api.invoke('settings', 'login', !login.on); if (r?.login) { login = r.login; draw(); } });
  return b;
}

// the button that runs `claude install` / `claude update` in a new shell in the home folder (main types it once the
// prompt shows); the card goes while it runs (a terminal exists) and comes back when that shell exits or is closed
function runButton(run) {
  const b = button(tr(`wc.run.${run}`), async () => {
    const r = await A.create({ group: null, cwd: claude.home, kind: 'shell', run });
    if (r?.terminal) installId = r.terminal.id;
  }, ' main');
  b.dataset.k = 'run';
  return b;
}
// the install shell exited (its process gone) or was closed: it goes, and the card comes back reading Claude Code again
function installDone() {
  if (!installId) return;
  const id = installId, t = M().terminals.find((x) => x.id === id), s = M().states[id];
  if (t && (!s || s.alive !== false)) return;
  installId = null; again = true;
  if (t) A.close(id);
}

function status(glyph, cls, text) {
  const s = h('div', `wc-status ${cls}`);
  s.append(svg(glyph), h('span', null, text));
  return s;
}

function claudeRows() {
  if (!claude) return [status('idle', 's-idle', tr('wc.claude.looking'))];
  const retry = button(tr('wc.retry'), () => read());
  retry.dataset.k = 'retry';
  const guide = button(tr('wc.guide'), () => api.invoke('guide'));
  guide.dataset.k = 'guide';
  const btns = (...b) => { const r = h('div', 'wc-btns'); r.append(...b); return r; };
  const v = claude.version;
  if (claude.status === 'ok' && claude.old) {
    return [status('attn', 's-attn', tr('wc.claude.old', v, claude.min)), h('div', 'wc-note', tr('wc.claude.old.note')), btns(runButton('update'), retry), h('div', 'wc-note', tr('wc.run.note'))];
  }
  if (claude.status === 'ok') return [status('listo', 's-listo', v ? tr('wc.claude.okV', v) : tr('wc.claude.ok'))];
  if (claude.status === 'cmd') return [status('attn', 's-attn', tr('wc.claude.cmd')), h('div', 'wc-note', tr('wc.claude.cmd.note')), btns(runButton('install'), guide, retry), h('div', 'wc-note', tr('wc.run.note'))];
  return [status('error', 's-error', tr('wc.claude.missing')), h('div', 'wc-note', tr('wc.claude.missing.note')), btns(guide, retry)];
}

function startRows() {
  if (claude && claude.status !== 'ok') {
    const b = button(tr('wc.shell'), () => A.create({ group: null, cwd: claude.home, kind: 'shell' }), ' main');
    b.dataset.k = 'shell';
    return [h('div', 'wc-note', tr('wc.shell.note')), b];
  }
  pick.refresh();
  return [h('div', 'wc-note', tr('wc.pick.note')), pick.el];
}

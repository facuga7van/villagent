// The demo terminal: a scripted Claude Code session per villager that drives that villager through the real states
// (Read at the shelf, Edit at the table, Bash at the anvil, a subagent's apprentice, the "!" while it waits for you, the
// check when it's done). Sessions keep running when the window closes, like the app's terminals: open the villager
// again and the transcript is where Claude left it.
import * as town from './town.js';
import { t, current } from './i18n.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const L = (en, es) => ({ en, es });
const tx = (v) => (typeof v === 'string' ? v : v[current()] ?? v.en);

// a step: you (typed prompt), tool (a line, the villager's state while it runs, its output), diff, ask (waits), say, done
const SCRIPTS = [
  [
    { you: L('fix the failing login test', 'arregla el test de login que falla') },
    { tool: 'Read(test/login.test.js)', st: { state: 'working', tool: 'Read' }, out: L('Read 48 lines', '48 líneas leídas'), ms: 1600 },
    { tool: 'Search(pattern: "expiresAt", path: "src")', st: { state: 'working', tool: 'Grep' }, out: L('Found 3 matches', '3 coincidencias'), ms: 1400 },
    { tool: 'Update(src/session.js)', st: { state: 'working', tool: 'Edit' }, diff: ['-  return Date.now() > session.expiresAt', '+  return Date.now() > session.expiresAt * 1000'], ms: 1800 },
    { ask: L('Run npm test?', '¿Ejecutar npm test?') },
    { tool: 'Bash(npm test)', st: { state: 'working', tool: 'Bash' }, run: true, out: L('24 passed, 0 failed', '24 pasaron, 0 fallaron'), ms: 2400 },
    { done: L('Fixed. expiresAt is stored in seconds and the check compared it with milliseconds.', 'Listo. expiresAt se guarda en segundos y se comparaba con milisegundos.') },
  ],
  [
    { you: L('explain how the auth flow works', 'explica cómo funciona el flujo de auth') },
    { tool: 'Agent(Explore the auth module)', st: { state: 'working', tool: 'Agent', apprentices: [{ id: 'a1', desc: 'explore auth' }] }, out: L('Subagent started', 'Subagente iniciado'), ms: 1600 },
    { tool: 'Agent(Find every token check)', st: { state: 'working', tool: 'Agent', apprentices: [{ id: 'a1', desc: 'explore auth' }, { id: 'a2', desc: 'token checks' }] }, out: L('Subagent started', 'Subagente iniciado'), ms: 2600 },
    { tool: 'Fetch(oauth.net/2/refresh-tokens)', st: { state: 'working', tool: 'WebFetch' }, out: L('Received 12 KB', '12 KB recibidos'), ms: 1800 },
    { tool: 'Write(docs/AUTH.md)', st: { state: 'working', tool: 'Write' }, out: L('Wrote 31 lines', '31 líneas escritas'), ms: 1600 },
    { done: L('Login issues a short token, a middleware checks it on every request, and refresh renews it. The details are in docs/AUTH.md.', 'El login emite un token corto, un middleware lo verifica en cada pedido y refresh lo renueva. El detalle quedó en docs/AUTH.md.') },
  ],
  [
    { you: L('add a dark mode toggle to settings', 'agrega un modo oscuro en ajustes') },
    { tool: 'Read(src/settings.js)', st: { state: 'working', tool: 'Read' }, out: L('Read 112 lines', '112 líneas leídas'), ms: 1400 },
    { tool: 'Write(src/theme.css)', st: { state: 'working', tool: 'Write' }, out: L('Wrote 18 lines', '18 líneas escritas'), ms: 1500 },
    { tool: 'Bash(npm run build)', st: { state: 'working', tool: 'Bash' }, run: true, ms: 1800 },
    { fail: L('Build failed: unexpected "}" in src/theme.css:12', 'Falló el build: "}" inesperada en src/theme.css:12'), st: { state: 'error' }, ms: 2600 },
    { tool: 'Update(src/theme.css)', st: { state: 'working', tool: 'Edit' }, diff: ['-  }}', '+  }'], ms: 1500 },
    { ask: L('Run npm run build again?', '¿Ejecutar npm run build otra vez?') },
    { tool: 'Bash(npm run build)', st: { state: 'working', tool: 'Bash' }, run: true, out: L('Built in 1.9s', 'Compilado en 1,9 s'), ms: 2200 },
    { done: L('Settings has a Dark mode switch now, saved with the other preferences.', 'Ajustes ya tiene un interruptor de modo oscuro, guardado con las demás preferencias.') },
  ],
];

const sessions = new Map(); // terminal id -> { box, n (script), running, wait }
let win, body, title, chip, opener = null, shown = null;
export const showing = () => shown;
export const busy = (id) => sessions.get(id)?.running;

export function init() {
  win = document.getElementById('term'); body = document.getElementById('term-body');
  title = document.getElementById('term-title'); chip = document.getElementById('term-chip');
  document.getElementById('term-x').addEventListener('click', close);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown) close(); });
}

// open (or bring back) id's session; from = the client point of its villager (the window grows from that side)
export function open(id, from, viaKeyboard = false) {
  const term = town.terminals().find((x) => x.id === id);
  if (!term) return;
  opener = viaKeyboard ? document.activeElement : null;
  shown = id;
  title.textContent = `${term.group.name} · ${term.label}`;
  chip.style.background = term.group.color;
  let s = sessions.get(id);
  if (!s) { s = { box: el('div'), n: [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % SCRIPTS.length, running: false }; sessions.set(id, s); }
  body.replaceChildren(s.box);
  // in the hero (wide screens) the window sits over the stage, on the side away from its villager: never over the CTA
  const st = document.getElementById('stage').getBoundingClientRect(), hero = document.documentElement.dataset.ch === '0' && innerWidth >= 900;
  win.classList.toggle('over', hero);
  win.style.left = '';
  win.hidden = false;
  if (hero) win.style.left = `${Math.round(from && from.x > st.left + st.width / 2 ? st.left : st.right - win.offsetWidth)}px`;
  if (from) { const r = win.getBoundingClientRect(); win.style.setProperty('--from', `${from.x > r.left + r.width / 2 ? '100%' : '0%'} 50%`); }
  win.classList.remove('open'); void win.offsetWidth; win.classList.add('open');
  town.setActive(id);
  if (!s.running && !s.box.childElementCount) run(id, s);
  body.scrollTop = body.scrollHeight;
  if (viaKeyboard) document.getElementById('term-x').focus();
}
// refocus: back to what opened it (a strip mark is rebuilt on every change: the one with the same id)
export function close(refocus = true) {
  if (!shown) return;
  win.hidden = true; shown = null; town.setActive(null);
  const back = opener?.isConnected ? opener : opener?.dataset.id && document.querySelector(`#strip-bar button[data-id="${opener.dataset.id}"]`);
  if (refocus) back?.focus();
  opener = null;
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, reduce.matches ? Math.min(ms, 500) : ms));
function line(s, cls, text) { const p = el('div', cls, text); s.box.append(p); if (shown && body.contains(s.box)) body.scrollTop = body.scrollHeight; return p; }
async function type(s, text) {
  const p = line(s, 'you', ''), caret = el('span', 'caret');
  if (reduce.matches) { p.textContent = text; return; }
  p.append(caret);
  for (const ch of text) { caret.before(ch); await sleep(28 + Math.random() * 40); }
  caret.remove();
}

async function run(id, s) {
  s.running = true;
  const script = SCRIPTS[s.n];
  town.state(id, 'idle');
  for (const step of script) {
    if (step.you) { await sleep(500); await type(s, tx(step.you)); await sleep(500); }
    if (step.tool) {
      town.state(id, step.st);
      line(s, step.run ? 'tool run' : 'tool', step.tool);
      await sleep(step.ms * 0.6);
      for (const d of step.diff ?? []) line(s, d[0] === '+' ? 'add' : 'del', d);
      if (step.out) line(s, 'out', `⎿ ${tx(step.out)}`);
      await sleep(step.ms * 0.4);
    }
    if (step.fail) { town.state(id, step.st); line(s, 'del', `⎿ ${tx(step.fail)}`); await sleep(step.ms); }
    if (step.ask && !(await ask(id, s, tx(step.ask)))) {
      line(s, 'out', current() === 'es' ? 'De acuerdo, no lo ejecuto.' : 'Okay, I will not run it.');
      town.state(id, 'idle');
      break;
    }
    if (step.done) { town.state(id, 'listo'); line(s, 'done', tx(step.done)); }
  }
  s.running = false;
  const again = el('div', 'again'), b = el('button', 'btn ghost', t('term.again'));
  b.type = 'button';
  b.addEventListener('click', () => { again.remove(); s.n = (s.n + 1) % SCRIPTS.length; line(s, 'out', ''); run(id, s); });
  again.append(b); s.box.append(again);
  if (shown === id) body.scrollTop = body.scrollHeight;
}

// a permission prompt: the villager raises its "!" until the visitor answers here
function ask(id, s, q) {
  town.state(id, 'attn');
  const box = el('div', 'ask'), row = el('div', 'row'), yes = el('button', 'btn', t('term.allow')), no = el('button', 'btn ghost', t('term.deny'));
  yes.type = no.type = 'button';
  row.append(yes, no, el('span', 'wait', t('term.waiting')));
  box.append(el('p', null, q), row);
  s.box.append(box);
  if (shown === id) { body.scrollTop = body.scrollHeight; if (document.activeElement?.closest('#term')) yes.focus(); }
  return new Promise((ok) => {
    const answer = (v) => { box.replaceWith(el('div', 'out', `${q} ${v ? t('term.allow') : t('term.deny')}`)); ok(v); };
    yes.addEventListener('click', () => answer(true));
    no.addEventListener('click', () => answer(false));
  });
}

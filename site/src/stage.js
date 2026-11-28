// The story's stage: the live village pinned beside the chapters. Each chapter is a whole town snapshot (so scrolling
// back up restores it) plus a little life that keeps it moving; the demo terminal owns its villager while it runs.
import * as town from './town.js';
import * as term from './term.js';
import * as sky from './sky.js';
import * as lens from './lens.js';
import { t, current } from './i18n.js';
import { svg } from '../../src/renderer/glyphs.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const G = { p: ['g1', 'Personal', '#E69F00', 'granja'], c: ['g2', 'Colmena', '#56B4E9', 'deposito'], h: ['g3', 'horno', '#009E73', 'forja'], k: ['g4', 'campanas', '#F0E442', 'correo'] };
// two neighborhoods until chapter 5 builds the third (the small town floats whole in the stage of a 800 px tall screen at
// 2 px per art pixel); chapter 1 closes and reopens a terminal, chapter 5 takes the new neighborhood away and builds it again
const T2 = [['t1', 'g1', 'tejedores'], ['t2', 'g1', 'aldea'], ['t3', 'g1', 'notas'], ['t4', 'g2', 'colmena'], ['t5', 'g2', 'colmena-web']];
const T3 = [...T2, ['t6', 'g3', 'horno'], ['t7', 'g3', 'horno-api']];
const TWO = { groups: [G.p, G.c], terms: T2 }, THREE = { groups: [G.p, G.c, G.h], terms: T3 };
const W = (tool) => ({ state: 'working', tool });
const TOOLS = ['Bash', 'Edit', 'Read', 'WebFetch', 'Grep', 'Write'];

// m: the chapter's time of day (a day goes by as the story scrolls; the last chapter starts on the visitor's own clock)
const CHAPTERS = [
  { m: 'dusk', town: TWO, st: { t1: W('Bash'), t2: 'attn', t3: 'listo', t4: W('Read'), t5: W('Edit') }, life: 'mixed' },
  { m: 'night', town: TWO, st: { t1: 'idle', t2: 'idle', t3: 'idle', t4: W('Read'), t5: 'idle' }, life: 'door' },
  { m: 'morning', town: TWO, st: { t1: W('Bash'), t2: W('Edit'), t3: W('Read'), t4: W('WebFetch'), t5: W('Grep') }, life: 'tools' },
  { m: 'day', town: TWO, st: { t1: W('Bash'), t2: 'attn', t3: W('Read'), t4: 'attn', t5: W('Edit') }, life: 'look' },
  { m: 'dusk', town: TWO, st: { t1: 'listo', t2: 'dormido', t3: 'error', t4: 'listo', t5: 'dormido' }, life: 'look' },
  { m: 'night', town: THREE, st: { t1: W('Edit'), t2: 'idle', t3: 'listo', t4: W('Read'), t5: 'idle', t6: W('Bash'), t7: 'idle' }, life: 'grow' },
  { m: 'morning', town: THREE, st: { t1: { ...W('Agent'), apprentices: [{ id: 'a1', desc: 'explore' }, { id: 'a2', desc: 'tests' }] }, t2: 'idle', t3: 'idle', t4: { ...W('Agent'), apprentices: [{ id: 'a3', desc: 'review' }] }, t5: 'listo', t6: W('Bash'), t7: 'dormido' }, life: 'crew' },
  { m: null, town: THREE, st: { t1: W('Bash'), t2: 'listo', t3: 'idle', t4: W('Read'), t5: 'attn', t6: 'idle', t7: W('Edit') }, life: 'clock' },
];
// what each chapter's lens looks at: { id, text } (null: keep looking where it was)
const ids = (f) => town.terminals().filter((x) => f(town.stateOf(x.id))).map((x) => x.id);
const pickOf = (list) => (list.length ? list[tick % list.length] : null);
const LENS = [
  null,
  () => (town.stateOf('t3') ? say('t3') : { id: 't3', text: `Personal · notas · ${stateLabel('gone')}` }),
  () => say(pickOf(ids((s) => s?.state === 'working'))),
  () => say(pickOf(ids((s) => s?.state === 'attn'))),
  () => say(pickOf(ids((s) => ['listo', 'error', 'dormido'].includes(s?.state)))),
  () => say(town.stateOf('t6') ? 't6' : 't4'),
  () => say('t1'),
  () => say('t1'),
];
function say(id) {
  const x = id && town.terminals().find((y) => y.id === id), s = x && town.stateOf(id);
  return x ? { id, text: `${x.group.name} · ${x.label} · ${stateLabel(s?.state)}${s?.state === 'working' && s.tool ? ` ${s.tool}` : ''}` } : null;
}
// the town a chapter shows at life tick k: chapter 1 without t3 on odd ticks, chapter 5 without horno on odd ticks
function townAt(n, k) {
  if (n === 1 && k % 2) return { groups: TWO.groups, terms: T2.filter((x) => x[0] !== 't3') };
  if (n === 5 && k % 2) return TWO;
  return CHAPTERS[n].town;
}

let ch = -1, lifeTimer = 0, tick = 0, stage, strip, picked = { m: null, s: null }, visible = true, mounted = false;
const story = () => document.getElementById('story');

export async function init() {
  stage = document.getElementById('stage');
  strip = document.getElementById('strip-bar');
  // each chapter gets a live close-up under its text (wide screens; CSS hides it on small ones)
  for (const a of document.querySelectorAll('.chapter')) {
    const f = document.createElement('figure');
    f.className = 'lens'; f.setAttribute('aria-hidden', 'true');
    f.innerHTML = '<canvas></canvas><figcaption></figcaption>';
    a.append(f);
  }
  apply(0, true);
  const host = document.getElementById('town');
  const boxSize = () => town.setSize(innerWidth < 900 ? 'chico' : innerWidth < 1280 ? 'normal' : 'grande', innerWidth < 600 ? 16 : 24);
  boxSize(); addEventListener('resize', boxSize);
  await town.mount(host, current());
  mounted = true;
  showLight(town.setClock(iso(CHAPTERS[ch].m, null)));
  pixel();
  host.classList.add('ready', 'float');
  document.getElementById('poster').classList.add('gone');
  town.onPick((id) => pick(id, false));
  // the chapters: the one crossing the middle of the viewport owns the stage
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) apply(+e.target.dataset.ch); }, { rootMargin: '-50% 0px -50% 0px' });
  for (const c of document.querySelectorAll('[data-ch]')) io.observe(c);
  // pause the life and the sky while the story is off screen
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; lens.setVisible(visible); if (visible) life(); else clearTimeout(lifeTimer); }, { rootMargin: '0px' }).observe(story());
  // the demo terminal belongs to the story: it closes once the story no longer reaches the middle of the screen
  new IntersectionObserver(([e]) => { if (!e.isIntersecting) term.close(false); }, { rootMargin: '-50% 0px -50% 0px' }).observe(story());
  // the sky goes on under the rest of the page: the story's light while it shows, then the night
  new IntersectionObserver(([e]) => sky.setMoment(e.isIntersecting ? currentMoment : 'deep'), { rootMargin: '0px 0px -40% 0px' }).observe(story());
  setInterval(tickClock, 15000); tickClock();
  // a picked moment holds until "auto" gives the light back to the chapters
  document.getElementById('moments').addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (m === 'auto') { picked = { m: null, s: null }; showLight(town.setClock(ch === 7 ? null : iso(CHAPTERS[ch].m, null))); } else if (m) { picked.m = m; clock(); }
  });
  document.getElementById('seasons').addEventListener('click', (e) => { const s = e.target.closest('[data-s]')?.dataset.s; if (s) { picked.s = s; clock(); } });
  addEventListener('resize', pixel);
  hintLoop();
}

// "Click a villager": a label beside the villager that needs you (else the first one), until the first pick
let hintTimer = 0, hinted = false;
function hintLoop() {
  const hint = document.getElementById('hint');
  clearTimeout(hintTimer);
  if (hinted) return;
  hint.classList.toggle('on', ch === 0 && visible);
  if (ch !== 0) { hintTimer = setTimeout(hintLoop, 400); return; }
  const list = town.terminals(), target = list.find((x) => town.stateOf(x.id)?.state === 'attn' && !term.busy(x.id)) ?? list[0];
  const p = target && town.pointOf(target.id), r = stage.getBoundingClientRect();
  if (p && visible) {
    // beside it (right, else left) when it fits inside the stage; else under its feet, centred
    const w = hint.offsetWidth, h = hint.offsetHeight, x = p.x - r.left, y = p.y - r.top;
    const right = x + 22 + w < r.width, left = x - 22 - w >= 0;
    hint.classList.toggle('flip', !right && left);
    hint.classList.toggle('under', !right && !left);
    hint.style.left = `${Math.round(right ? x + 22 : left ? x - 22 - w : Math.max(0, Math.min(r.width - w, x - w / 2)))}px`;
    hint.style.top = `${Math.round(right || left ? y - h / 2 : y + 28)}px`;
  }
  hintTimer = setTimeout(hintLoop, 300);
}

// one art pixel in CSS px (the bob and the pop move whole art pixels)
function pixel() { const i = town.sceneInfo(); if (i?.S) document.getElementById('scene')?.style.setProperty('--spx', `${i.S / i.dpr}px`); }

function apply(n, first = false) {
  if (n === ch) return;
  ch = n;
  document.documentElement.dataset.ch = n; // the demo terminal reads it (in the hero it keeps clear of the CTA)
  for (const c of document.querySelectorAll('[data-ch]')) c.classList.toggle('on', +c.dataset.ch === n);
  story().classList.toggle('c7', n === 7);
  tick = 0;
  setTown();
  if (!first) setTimeout(pixel, 900);
  if (!picked.m && !picked.s && mounted) showLight(town.setClock(n === 7 ? null : iso(CHAPTERS[n].m, null)));
  const a = document.querySelector(`.chapter[data-ch="${n}"] .lens`);
  lens.show(a, LENS[n]);
  renderStrip();
  if (mounted) life();
}
// the chapter's town and states at the current tick; a villager whose demo session runs keeps its own state
function setTown() {
  const C = CHAPTERS[ch], T = townAt(ch, tick), st = { ...C.st };
  for (const tm of T.terms) if (term.busy(tm[0])) st[tm[0]] = town.stateOf(tm[0]) ?? st[tm[0]];
  if (term.showing() && !T.terms.some((x) => x[0] === term.showing())) term.close();
  town.set(T, st);
}

// the chapter's own motion, a few seconds apart; never on a villager the demo terminal drives
function life() {
  clearTimeout(lifeTimer);
  const C = CHAPTERS[ch];
  if (!visible || !C?.life || reduce.matches) return;
  const ms = { clock: 2600, door: 5200, grow: 6500 }[C.life] ?? 3400;
  lifeTimer = setTimeout(() => { tick++; step(C.life); renderStrip(); life(); }, ms);
}
const free = (ids) => ids.filter((id) => !term.busy(id));
function step(kind) {
  if (kind === 'look') return;
  if (kind === 'door' || kind === 'grow') return setTown();
  const ids = free(townAt(ch, tick).terms.map((x) => x[0]));
  if (kind === 'tools') for (const [i, id] of ids.entries()) { if ((i + tick) % 3 === 0) town.state(id, W(TOOLS[(i + tick) % TOOLS.length])); }
  if (kind === 'mixed') {
    const id = ids[(tick * 5 + 2) % ids.length], cur = town.stateOf(id)?.state;
    const next = cur === 'attn' ? 'listo' : cur === 'listo' ? 'idle' : cur === 'working' ? 'attn' : cur === 'dormido' ? 'dormido' : W(TOOLS[tick % TOOLS.length]);
    town.state(id, next);
  }
  if (kind === 'crew') {
    const crews = [[{ id: 'a1', desc: 'explore' }], [{ id: 'a1', desc: 'explore' }, { id: 'a2', desc: 'tests' }], [{ id: 'a1', desc: 'explore' }, { id: 'a2', desc: 'tests' }, { id: 'a5', desc: 'docs' }, { id: 'a6', desc: 'lint' }]];
    if (!term.busy('t1')) town.state('t1', { ...W('Agent'), apprentices: crews[tick % 3] });
    if (!term.busy('t4')) town.state('t4', tick % 2 ? W('Read') : { ...W('Agent'), apprentices: [{ id: 'a3', desc: 'review' }] });
  }
  if (kind === 'clock' && !picked.m && !picked.s) {
    const m = ['morning', 'day', 'dusk', 'night'][tick % 4];
    showLight(town.setClock(iso(m, null)));
  }
}

// a moment and a season as the scene's clock: today at that hour; a season picks its month in the southern calendar
function iso(m, s) {
  const d = new Date(), hour = { morning: 7, day: 13, dusk: 19, night: 23 }[m ?? 'day'];
  const month = s ? { summer: 0, autumn: 3, winter: 6, spring: 9 }[s] : d.getMonth();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(month + 1)}-15T${p(hour)}:00:00`;
}
function clock() {
  const cur = town.setClock(null);
  const m = picked.m ?? cur.moment, l = town.setClock(iso(m, picked.s), picked.s ? 'south' : 'auto');
  showLight(l);
}
let currentMoment = 'dusk';
function showLight(l) {
  if (!l) return;
  currentMoment = l.moment;
  sky.setMoment(l.moment);
  for (const b of document.querySelectorAll('#moments [data-m]')) b.setAttribute('aria-pressed', String(b.dataset.m === (picked.m ?? 'auto')));
  for (const b of document.querySelectorAll('#seasons [data-s]')) b.setAttribute('aria-pressed', String(b.dataset.s === l.season));
}

// a villager (or its strip mark) picked: its demo terminal opens, or closes when it's the one showing
export function pick(id, viaKeyboard) {
  hinted = true; clearTimeout(hintTimer);
  document.getElementById('hint').classList.add('gone');
  if (term.showing() === id) { term.close(); return; }
  term.open(id, town.pointOf(id), viaKeyboard);
  renderStrip();
}

// the strip, the app's bar of marks: group name, then each terminal's glyph and number; the pending count at the end
export function renderStrip() {
  if (!strip) return;
  const list = town.terminals(), byGroup = new Map();
  for (const x of list) { if (!byGroup.has(x.group.id)) byGroup.set(x.group.id, []); byGroup.get(x.group.id).push(x); }
  const kids = [];
  let n = 0, pending = 0;
  for (const xs of byGroup.values()) {
    const g = document.createElement('span'); g.className = 'g';
    const name = document.createElement('span'); name.className = 'gname'; name.textContent = xs[0].group.name; name.style.color = xs[0].group.color;
    g.append(name);
    for (const x of xs) {
      n++;
      const st = town.stateOf(x.id)?.state ?? 'dormido', b = document.createElement('button');
      if (st === 'attn') pending++;
      b.type = 'button'; b.dataset.st = st; b.dataset.id = x.id;
      b.classList.toggle('active', term.showing() === x.id);
      b.setAttribute('aria-label', `${n} · ${x.group.name} · ${x.label} · ${stateLabel(st)}`);
      b.append(svg(['attn', 'listo', 'working', 'idle', 'dormido', 'error'].includes(st) ? st : 'idle'), String(n));
      g.append(b);
    }
    kids.push(g);
  }
  // rebuilt on every change of the town: the keyboard focus stays on the same terminal's mark
  const had = strip.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  strip.replaceChildren(...kids);
  if (had) strip.querySelector(`button[data-id="${had}"]`)?.focus({ preventScroll: true });
  // the taskbar's tray icon: the pending count on the house, like the app's tray face
  const c = document.getElementById('tb-count');
  c.textContent = pending > 9 ? '9+' : String(pending); c.hidden = !pending;
  document.getElementById('tb-tray').setAttribute('aria-label', t('strip.pending', pending));
}
const stateLabel = (st) => ({ en: { attn: 'needs you', listo: 'done', working: 'working', idle: 'free', dormido: 'asleep', error: 'error', gone: 'closed, walked home' }, es: { attn: 'te necesita', listo: 'terminó', working: 'trabajando', idle: 'libre', dormido: 'dormido', error: 'error', gone: 'cerrada, volvió a casa' } })[current()][st] ?? st;
// the taskbar clock: the visitor's own time
function tickClock() { const d = new Date(), el = document.getElementById('tb-clock'); el.textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; el.dateTime = d.toISOString(); }

export function bindStrip() {
  strip.addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b) pick(b.dataset.id, e.detail === 0); });
}

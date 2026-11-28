// The story's stage: the live village pinned beside the chapters. Each chapter is a whole town snapshot (so scrolling
// back up restores it) plus a little life that keeps it moving; the demo terminal owns its villager while it runs.
import * as town from './town.js';
import * as term from './term.js';
import * as sky from './sky.js';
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

const CHAPTERS = [
  { town: TWO, st: { t1: W('Bash'), t2: 'attn', t3: 'listo', t4: W('Read'), t5: W('Edit') }, life: 'mixed' },
  { town: TWO, st: { t1: 'idle', t2: 'idle', t3: 'idle', t4: W('Read'), t5: 'idle' }, life: 'door' },
  { town: TWO, st: { t1: W('Bash'), t2: W('Edit'), t3: W('Read'), t4: W('WebFetch'), t5: W('Grep') }, life: 'tools' },
  { town: TWO, st: { t1: W('Bash'), t2: 'attn', t3: W('Read'), t4: 'attn', t5: W('Edit') } },
  { town: TWO, st: { t1: 'listo', t2: 'dormido', t3: 'error', t4: 'listo', t5: 'dormido' } },
  { town: THREE, st: { t1: W('Edit'), t2: 'idle', t3: 'listo', t4: W('Read'), t5: 'idle', t6: W('Bash'), t7: 'idle' }, life: 'grow' },
  { town: THREE, st: { t1: { ...W('Agent'), apprentices: [{ id: 'a1', desc: 'explore' }, { id: 'a2', desc: 'tests' }] }, t2: 'idle', t3: 'idle', t4: { ...W('Agent'), apprentices: [{ id: 'a3', desc: 'review' }] }, t5: 'listo', t6: W('Bash'), t7: 'dormido' }, life: 'crew' },
  { town: THREE, st: { t1: W('Bash'), t2: 'listo', t3: 'idle', t4: W('Read'), t5: 'attn', t6: 'idle', t7: W('Edit') }, life: 'clock' },
];
// the town a chapter shows at life tick k: chapter 1 without t3 on odd ticks, chapter 5 without horno on odd ticks
function townAt(n, k) {
  if (n === 1 && k % 2) return { groups: TWO.groups, terms: T2.filter((x) => x[0] !== 't3') };
  if (n === 5 && k % 2) return TWO;
  return CHAPTERS[n].town;
}

let ch = -1, lifeTimer = 0, tick = 0, stage, strip, picked = { m: null, s: null }, visible = true, mounted = false;

export async function init() {
  stage = document.getElementById('stage');
  strip = document.getElementById('strip-bar');
  apply(0, true);
  const host = document.getElementById('town');
  const boxSize = () => town.setSize(innerWidth < 900 ? 'chico' : innerWidth < 1280 ? 'normal' : 'grande', innerWidth < 600 ? 16 : 24);
  boxSize(); addEventListener('resize', boxSize);
  await town.mount(host, current());
  mounted = true;
  const light = town.setClock(null);
  showLight(light);
  pixel();
  host.classList.add('ready', 'float');
  document.getElementById('poster').classList.add('gone');
  town.onPick((id) => pick(id, false));
  // the chapters: the one crossing the middle of the viewport owns the stage
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) apply(+e.target.dataset.ch); }, { rootMargin: '-50% 0px -50% 0px' });
  for (const c of document.querySelectorAll('[data-ch]')) io.observe(c);
  // pause the life and the sky while the story is off screen
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sky.setVisible(visible); if (visible) life(); else clearTimeout(lifeTimer); }, { rootMargin: '0px' }).observe(document.getElementById('story'));
  document.getElementById('moments').addEventListener('click', (e) => { const m = e.target.closest('[data-m]')?.dataset.m; if (m) { picked.m = m; clock(); } });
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
    const w = hint.offsetWidth, right = p.x - r.left + 22 + w < r.width;
    hint.classList.toggle('flip', !right);
    hint.style.left = `${Math.round(right ? p.x - r.left + 22 : p.x - r.left - 22 - w)}px`;
    hint.style.top = `${Math.round(p.y - r.top - hint.offsetHeight / 2)}px`;
  }
  hintTimer = setTimeout(hintLoop, 300);
}

// one art pixel in CSS px (the bob and the pop move whole art pixels)
function pixel() { const i = town.sceneInfo(); if (i?.S) document.getElementById('scene')?.style.setProperty('--spx', `${i.S / i.dpr}px`); }

function apply(n, first = false) {
  if (n === ch) return;
  ch = n;
  for (const c of document.querySelectorAll('[data-ch]')) c.classList.toggle('on', +c.dataset.ch === n);
  stage.classList.toggle('c7', n === 7);
  tick = 0;
  setTown();
  if (!first) setTimeout(pixel, 900);
  if (n !== 7 && !picked.m && !picked.s && mounted) showLight(town.setClock(null));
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
function showLight(l) {
  if (!l) return;
  sky.setMoment(l.moment);
  for (const b of document.querySelectorAll('#moments [data-m]')) b.setAttribute('aria-pressed', String(b.dataset.m === l.moment));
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
      b.setAttribute('aria-label', `${x.group.name} · ${x.label} · ${stateLabel(st)}`);
      b.append(svg(['attn', 'listo', 'working', 'idle', 'dormido', 'error'].includes(st) ? st : 'idle'), String(n));
      g.append(b);
    }
    kids.push(g);
  }
  const pend = document.createElement('span'); pend.className = `pend${pending ? ' some' : ''}`;
  pend.textContent = t('strip.pending', pending);
  kids.push(pend);
  strip.replaceChildren(...kids);
}
const stateLabel = (st) => ({ en: { attn: 'needs you', listo: 'done', working: 'working', idle: 'free', dormido: 'asleep', error: 'error' }, es: { attn: 'te necesita', listo: 'listo', working: 'trabajando', idle: 'libre', dormido: 'dormido', error: 'error' } })[current()][st] ?? st;

export function bindStrip() {
  strip.addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b) pick(b.dataset.id, e.detail === 0); });
}

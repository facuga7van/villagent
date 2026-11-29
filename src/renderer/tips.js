// The first-time tips (overlay spec §14.1, Task 34): a pixel plate on the island, once in a lifetime each (ui.tipsSeen;
// Acerca de's "Volver a mostrarlos" empties it). b3 (audit first-run item 4): it counts as seen only once seen: a click
// ends it at once, the mouse over it counts, and else it stays until the next press on the island, 6 s at least. Which one shows is pure (shared/tips.js);
// this file draws it. None in AUTO unless the driver turns them on (__t.tips(true)). Never imports app.js.
import { bare } from './crisp.js';
import { createTips } from '../shared/tips.js';
import { t as tr } from '../shared/i18n.js';
import { accelLabel } from '../shared/accel.js';
import { townTop, townBottom, onLaid } from './scene/scene.js';
import { sceneBox } from '../shared/panel-rule.js';
import * as motion from './motion.js';

export const TIP_MS = 6000, HIDE_MS = 5000; // first-hide holds the island back: shorter (5 s: it reads three ways back)
let M, setUi, isHidden, keyOk = () => true, on = false, timer = 0, ended = null;
let touched = false, armed = false; // b3: someone saw the plate up now (the mouse over it, a press); its 6 s are over
const q = createTips();
const el = document.getElementById('tip');
const seen = () => M().ui.tipsSeen ?? [];
// where a plate goes: over the scene's box (the island, or what the open panel leaves of a full one)
const box = () => { const g = M?.().geometry; return g?.island && sceneBox(g, document.body.classList.contains('open')); };

// model() -> app's model; setUi(o) -> the ui patch; hidden() -> the island is hidden now (a tip waits for 'shown');
// hotkeyOk() -> Windows gave us the summon hotkey (a tip never teaches one that doesn't work)
export function init(o) {
  ({ model: M, setUi, hidden: isHidden } = o);
  keyOk = o.hotkeyOk ?? keyOk;
  on = !!o.enabled;
  el.addEventListener('click', (e) => { e.stopPropagation(); end(true); });
  el.addEventListener('mouseenter', () => { touched = true; });
  // the next press on the island after its 6 s ends it, seen (one before them: it goes at 6 s)
  document.addEventListener('pointerdown', (e) => {
    if (el.hidden || e.target.closest('#tip')) return;
    touched = true;
    if (armed) out(el, 'tip', () => end(true));
  }, true);
}
export const enable = (v) => { on = !!v; if (!on) { clearTimeout(timer); el.hidden = true; report(); } };
export const current = () => (el.hidden ? null : { id: q.current(), text: el.textContent, rect: el.getBoundingClientRect().toJSON() });

function apply(r) {
  if (!r) return;
  if (r.seen.length !== seen().length) setUi({ tipsSeen: r.seen }).catch((e) => console.error(e));
  if (r.show) draw(r.show);
}

export function want(id) { if (on) apply(q.want(id, seen(), !isHidden())); }
export function flush() { if (on) apply(q.flush(seen())); } // the island shows again

// b3: the global hotkey only when Windows gave it to us; the attn tip teaches it only when it goes to a waiting one (r1)
export function textOf(id) {
  const ui = M().ui, key = keyOk() && ui.hotkey ? accelLabel(ui.hotkey) : null;
  if (id === 'first-terminal') return key ? tr('tip.terminal.key', key) : tr('tip.terminal');
  if (id === 'first-hide') return key ? tr('tip.hide.key', key) : tr('tip.hide');
  if (id === 'first-attn') return key && ui.summonTo !== 'last' ? tr('tip.attn', key) : tr('tip.attn.nokey');
  return tr('tip.drag');
}

// a plate over the island (a tip, layout.plate's): centered across the box, GAP px over the topmost thing the town draws
// (scene.townTop). Stream w: the box is the town itself (placement's townBox), so the plate goes past the box, up to the
// work area's edge (geometry.area), as wide as 180 art px (at most 2 lines), and main adds it to the window's shape
// (report). No room over the town (docked at the top): GAP px under it; no room there either, at the work area's top
const GAP = 8;
export function place(p, i) {
  const a = M?.().geometry?.area ?? { x: 0, y: 0, width: innerWidth, height: innerHeight }, top = townTop();
  p.style.maxWidth = `min(${Math.max(120, a.width - 16)}px, calc(180 * var(--px)))`;
  const dev = (v) => Math.round(v * devicePixelRatio) / devicePixelRatio; // whole device pixels: crisp at 125 % too
  const x = Math.min(Math.max(a.x + 8, i.x + (i.width - p.offsetWidth) / 2), a.x + a.width - 8 - p.offsetWidth);
  p.style.left = `${dev(x)}px`;
  const h = p.offsetHeight, low = townBottom();
  const y = top === null ? i.y + GAP : top - GAP - h >= a.y ? top - GAP - h : low !== null && low + GAP + h <= a.y + a.height ? low + GAP : a.y;
  p.style.top = `${dev(y)}px`;
  report();
}
// the plates up, to main (the window's shape keeps them: a plate past the island's box would be cut). Their pop moves them
// 3 --px low and 1 over: the rect grows by 4 --px each way
const plates = () => [el, document.getElementById('plate')].filter((p) => p && !p.hidden);
let sent = '';
export function report() {
  const k = 4 * (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 2);
  const rs = plates().map((p) => { const r = p.getBoundingClientRect(); return { x: Math.floor(r.left - k), y: Math.floor(r.top - k), width: Math.ceil(r.width + 2 * k), height: Math.ceil(r.height + 2 * k) }; });
  const s = JSON.stringify(rs);
  if (s !== sent) { sent = s; window.api.send('plates', rs); }
}

// the town grew or moved under a plate that's up (its first terminal's house, a bigger box): the plate follows it
onLaid(() => {
  const i = box();
  if (i) for (const p of [el, document.getElementById('plate')]) if (!p.hidden) place(p, i);
});

function draw(id) {
  const i = box();
  el.replaceChildren(bare(textOf(id)));
  el.dataset.id = id;
  el.hidden = false;
  if (i) place(el, i);
  motion.pop('tip', el, IN); // in: 3 frames (spec §5.11)
  clearTimeout(timer);
  touched = false; armed = false;
  // first-hide holds the island back (the person just chose Ocultar: seen); the rest wait for someone to have seen them
  const hide = id === 'first-hide';
  timer = setTimeout(() => { if (hide || touched) out(el, 'tip', () => end(true)); else armed = true; }, hide ? HIDE_MS : TIP_MS);
}
// a plate's pop (the "!"'s grammar, in --px): in = 3 low, 1 over, in place; out = 1 up, then gone. A click ends one at
// once (the person asked it to go)
export const IN = [3, -1, 0];
export function out(p, slot, done) { motion.pop(slot, p, [-1], -1).then((ok) => { if (ok) done(); }); }

function end(viewed) {
  if (el.hidden) return;
  clearTimeout(timer);
  armed = false;
  motion.stop('tip');
  el.hidden = true;
  report();
  const done = ended; ended = null;
  done?.();
  apply(q.done(seen(), viewed));
}

// the island menu's Ocultar: the first time, "Villagent sigue en la bandeja" shows first (3 s or a click), then it hides
export async function beforeHide() {
  // ponytail: another plate up = no first-hide this time (still unseen: the next hide shows it); a queue jump if it matters
  if (!on || seen().includes('first-hide') || q.current()) return;
  const r = q.want('first-hide', seen(), true);
  if (!r?.show) return;
  await new Promise((res) => { ended = res; apply(r); });
}

// The first-time tips (overlay spec §14.1, Task 34): a pixel plate on the island, gone after 6 s or a click, once in a
// lifetime each (ui.tipsSeen; Acerca de's "Volver a mostrarlos" empties it). Which one shows is pure (shared/tips.js);
// this file draws it. None in AUTO unless the driver turns them on (__t.tips(true)). Never imports app.js.
import { createTips } from '../shared/tips.js';
import { t as tr } from '../shared/i18n.js';
import { townTop, onLaid } from './scene/scene.js';
import { sceneBox } from '../shared/panel-rule.js';
import * as motion from './motion.js';

export const TIP_MS = 6000, HIDE_MS = 3000; // first-hide holds the island back: shorter
let M, setUi, isHidden, on = false, timer = 0, ended = null;
const q = createTips();
const el = document.getElementById('tip');
const seen = () => M().ui.tipsSeen ?? [];
// where a plate goes: over the scene's box (the island, or what the open panel leaves of a full one)
const box = () => { const g = M?.().geometry; return g?.island && sceneBox(g, document.body.classList.contains('open')); };

// model() -> app's model; setUi(o) -> the ui patch; hidden() -> the island is hidden now (a tip waits for 'shown')
export function init(o) {
  ({ model: M, setUi, hidden: isHidden } = o);
  on = !!o.enabled;
  el.addEventListener('click', (e) => { e.stopPropagation(); end(); });
}
export const enable = (v) => { on = !!v; if (!on) { clearTimeout(timer); el.hidden = true; } };
export const current = () => (el.hidden ? null : { id: q.current(), text: el.textContent, rect: el.getBoundingClientRect().toJSON() });

function apply(r) {
  if (!r) return;
  if (r.seen.length !== seen().length) setUi({ tipsSeen: r.seen }).catch((e) => console.error(e));
  if (r.show) draw(r.show);
}

export function want(id) { if (on) apply(q.want(id, seen(), !isHidden())); }
export function flush() { if (on) apply(q.flush(seen())); } // the island shows again

export function textOf(id) {
  const key = M().ui.hotkey;
  if (id === 'first-terminal') return key ? tr('tip.terminal.key', key) : tr('tip.terminal');
  if (id === 'first-hide') return key ? tr('tip.hide.key', key) : tr('tip.hide');
  return tr(id === 'first-attn' ? 'tip.attn' : 'tip.drag');
}

// a plate over the island (a tip, layout.plate's): centered across the box, GAP px over the topmost thing the town draws
// (scene.townTop), never above the box's top (the window's shape). A compact plate first; too tall for the air over the
// town, as wide as the island (fewer lines); still too tall, at the box's top, over the town's top as little as it can
const GAP = 8;
export function place(p, i) {
  const top = townTop(), room = top === null ? Infinity : top - GAP - i.y;
  p.style.maxWidth = `min(${Math.max(120, i.width - 16)}px, calc(180 * var(--px)))`;
  if (p.offsetHeight > room) p.style.maxWidth = `${Math.max(120, i.width - 16)}px`;
  const dev = (v) => Math.round(v * devicePixelRatio) / devicePixelRatio; // whole device pixels: crisp at 125 % too
  p.style.left = `${dev(i.x + Math.max(0, (i.width - p.offsetWidth) / 2))}px`;
  p.style.top = `${dev(top === null ? i.y + GAP : Math.max(i.y, top - GAP - p.offsetHeight))}px`;
}

// the town grew or moved under a plate that's up (its first terminal's house, a bigger box): the plate follows it
onLaid(() => {
  const i = box();
  if (i) for (const p of [el, document.getElementById('plate')]) if (!p.hidden) place(p, i);
});

function draw(id) {
  const i = box();
  el.textContent = textOf(id);
  el.dataset.id = id;
  el.hidden = false;
  if (i) place(el, i);
  motion.pop('tip', el, IN); // in: 3 frames (spec §5.11)
  clearTimeout(timer);
  timer = setTimeout(() => out(el, 'tip', end), id === 'first-hide' ? HIDE_MS : TIP_MS);
}
// a plate's pop (the "!"'s grammar, in --px): in = 3 low, 1 over, in place; out = 1 up, then gone. A click ends one at
// once (the person asked it to go)
export const IN = [3, -1, 0];
export function out(p, slot, done) { motion.pop(slot, p, [-1], -1).then((ok) => { if (ok) done(); }); }

function end() {
  if (el.hidden) return;
  clearTimeout(timer);
  motion.stop('tip');
  el.hidden = true;
  const done = ended; ended = null;
  done?.();
  apply(q.done(seen()));
}

// the island menu's Ocultar: the first time, "Villagent sigue en la bandeja" shows first (3 s or a click), then it hides
export async function beforeHide() {
  // ponytail: another plate up = no first-hide this time (still unseen: the next hide shows it); a queue jump if it matters
  if (!on || seen().includes('first-hide') || q.current()) return;
  const r = q.want('first-hide', seen(), true);
  if (!r?.show) return;
  await new Promise((res) => { ended = res; apply(r); });
}

// The first-time tips (overlay spec §14.1, Task 34): a pixel plate on the island, gone after 6 s or a click, once in a
// lifetime each (ui.tipsSeen; Acerca de's "Volver a mostrarlos" empties it). Which one shows is pure (shared/tips.js);
// this file draws it. None in AUTO unless the driver turns them on (__t.tips(true)). Never imports app.js.
import { createTips } from '../shared/tips.js';
import { t as tr } from '../shared/i18n.js';

export const TIP_MS = 6000, HIDE_MS = 3000; // first-hide holds the island back: shorter
let M, setUi, isHidden, on = false, timer = 0, ended = null;
const q = createTips();
const el = document.getElementById('tip');
const seen = () => M().ui.tipsSeen ?? [];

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

function textOf(id) {
  const key = M().ui.hotkey;
  if (id === 'first-terminal') return key ? tr('tip.terminal.key', key) : tr('tip.terminal');
  if (id === 'first-hide') return key ? tr('tip.hide.key', key) : tr('tip.hide');
  return tr(id === 'first-attn' ? 'tip.attn' : 'tip.drag');
}

// at the top of the island's box, centered (the window always has that room, as layout.plate's)
function draw(id) {
  const i = M().geometry?.island;
  el.textContent = textOf(id);
  el.dataset.id = id;
  el.hidden = false;
  if (i) {
    el.style.maxWidth = `min(${Math.max(120, i.width - 16)}px, calc(180 * var(--px)))`; // a compact plate, never wider than the island
    el.style.left = `${Math.round(i.x + Math.max(0, (i.width - el.offsetWidth) / 2))}px`;
    el.style.top = `${Math.round(i.y + 8)}px`;
  }
  clearTimeout(timer);
  timer = setTimeout(end, id === 'first-hide' ? HIDE_MS : TIP_MS);
}

function end() {
  if (el.hidden) return;
  clearTimeout(timer);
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

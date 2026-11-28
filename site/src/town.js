// The live village: Villagent's own scene (src/renderer/scene/scene.js) on a model this module owns. The app feeds it
// from terminals and Claude Code hooks; here chapters and the demo terminal call set() and state().
// scene.js is a singleton bound to #scene / #scene-tip / #strip, so there is ONE live village per page.
import { ordered } from '../../src/shared/order.js';
import { setLang } from '../../src/shared/i18n.js';

window.requestIdleCallback ??= (cb) => setTimeout(cb, 1); // Safari: the scene prewarms palette swaps when idle
window.api ??= { on() {}, send() {} }; // the app's preload bridge: the scene only reports sizes and listens for hide/show

let scene = null, groups = [], terms = [], list = [], states = {}, active = null, clock = null, size = 'grande', hemisphere = 'auto';
const subs = new Set(), picks = new Set();
const model = () => ({
  groups, terminals: terms, list, states, active, clock,
  ui: { motion: true, villagerSize: size, ambience: true, hemisphere },
  layout: { collapsed: false },
  geometry: { full: true }, // full screen: the town centered in the box, nothing drawn around it, growth in place
  art: 'ok',
});
const watchers = new Set();
const changed = () => { for (const cb of subs) cb(null); for (const fn of watchers) fn(); };
export const onChange = (fn) => watchers.add(fn); // the page's own views of the model (the strip)

// town = { groups: [[id, name, color, building]], terms: [[id, group, label]] }; st = { id: state | { state, tool, apprentices } }
export function set(town, st = {}) {
  groups = town.groups.map(([id, name, color, building], order) => ({ id, name, color, building, order }));
  const n = {};
  terms = town.terms.map(([id, group, label]) => ({ id, group, label, kind: 'claude', order: (n[group] = (n[group] ?? -1) + 1) }));
  list = ordered(groups, terms);
  states = {};
  for (const t of terms) states[t.id] = rec(st[t.id] ?? 'idle');
  if (scene) changed();
}
const rec = (s) => (typeof s === 'string' ? { state: s, since: Date.now() } : { since: Date.now(), ...s });

// one terminal's state now (the demo terminal drives its villager)
export function state(id, s) {
  if (!terms.some((t) => t.id === id)) return;
  states = { ...states, [id]: rec(s) };
  if (scene) changed();
}
export const stateOf = (id) => states[id];
export const terminals = () => list.map((t) => ({ ...t, group: groups.find((g) => g.id === t.group) }));
export function setActive(id) { active = id; if (scene) changed(); }
// iso: the scene's clock fixed (null: the visitor's own); hemi: 'auto' (the visitor's zone) or 'south' to pick a season by month
export function setClock(iso, hemi = 'auto') { clock = iso; hemisphere = hemi; return scene?.setClock(iso); }
export function setSize(s, floorDip = 24) { globalThis.__villagentFloorDip = floorDip; if (s !== size) { size = s; scene?.reflow(); } }
export const onPick = (fn) => picks.add(fn);
export const pointOf = (id) => { const i = list.findIndex((t) => t.id === id); return i >= 0 ? scene?.point(i) : null; };
export const sceneInfo = () => scene?.info();

// mounts the scene into `host` (sized by CSS); lang: 'en' | 'es' for its tooltips
export async function mount(host, lang) {
  host.innerHTML = '<div id="scene"><canvas aria-hidden="true"></canvas></div>';
  const wrap = host.firstChild;
  const tip = Object.assign(document.createElement('div'), { id: 'scene-tip', hidden: true, className: 'scene-tip' });
  const strip = Object.assign(document.createElement('div'), { id: 'strip', hidden: true });
  document.body.append(tip, strip);
  setLang(lang);
  scene = await import('../../src/renderer/scene/scene.js');
  await scene.init({ model, onChange: (cb) => { subs.add(cb); return () => subs.delete(cb); }, actions: { pick: (id) => { for (const fn of picks) fn(id); } } });
  // hover: the app's hit.js asks the scene once per mouse move; here the same, over the canvas only
  wrap.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') scene.hover(scene.hit(e.clientX, e.clientY)); });
  wrap.addEventListener('pointerleave', () => scene.hover(null));
  return scene;
}
export const lang = (l) => { setLang(l); if (scene) changed(); };

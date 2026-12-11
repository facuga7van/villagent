// The reply card's page (main/card.js; its preload: card-preload.cjs). Main sends { reply, state, title, font, pinned,
// lang } as they change; the page lays the reply out once per change and never on a resize (CSS reflows it).
import { t as tr, setLang } from '../shared/i18n.js';
import { render } from '../shared/markdown.js';
import { svg, stateOf, stateWord } from './glyphs.js';
import { scaleMetrics } from '../shared/chrome-scale.js';
import { bare } from './crisp.js';

const $ = (id) => document.getElementById(id);
const bar = $('bar'), st = $('st'), nameEl = $('name'), content = $('content'), chip = $('chip'), foot = $('foot');
let shown, pending = null, state = null, font = 16, pinned = true, F = { min: 10, max: 40, def: 16 };

// the chrome's pixels as layout.js sets them (one sprite px = 2 CSS px on whole device px), again on a DPI change
function snapPx() {
  const d = devicePixelRatio || 1, m = scaleMetrics(d, 2), s = document.documentElement.style, len = (n) => `${n / d}px`;
  for (const [k, v] of [['--px', m.art], ['--dpx', 1], ['--lpx', m.letter], ['--ipx', m.glyph], ['--ui-size', 16 * m.letter], ['--ui-line', m.line],
    ['--cap-in', m.capIn], ['--cap-out', m.capOut], ['--capt-in', m.capTightIn], ['--capt-out', m.capTightOut], ['--glyph-top', m.glyphTop], ['--glyph-bottom', m.glyphBottom]]) s.setProperty(k, len(v));
  matchMedia(`(resolution: ${d}dppx)`).addEventListener('change', snapPx, { once: true });
}

const btns = {};
function buildBar() {
  for (const b of Object.values(btns)) b.remove();
  const btn = (name, glyph, fn) => {
    const b = document.createElement('button');
    b.className = `btn b-${name}`; b.type = 'button'; b.tabIndex = -1;
    b.append(svg(glyph));
    b.addEventListener('mousedown', (e) => e.preventDefault()); // a selection in the text stays
    b.addEventListener('click', fn);
    bar.append(b);
    return (btns[name] = b);
  };
  btn('pin', pinned ? 'pinOn' : 'pinOff', () => { pinned = !pinned; renderPin(); window.card.send('pin', pinned); });
  btn('smaller', 'fontDown', () => setFont(font - 1)).title = `${tr('card.smaller')} (Ctrl+-)`;
  btn('bigger', 'fontUp', () => setFont(font + 1)).title = `${tr('card.bigger')} (Ctrl+=)`;
  btn('panel', 'popout', () => window.card.send('panel')).title = tr('card.panel');
  btn('close', 'close', () => window.card.send('close')).title = `${tr('card.close')} (Esc)`;
  renderPin();
}
function renderPin() {
  const b = btns.pin;
  b.replaceChildren(svg(pinned ? 'pinOn' : 'pinOff'));
  b.classList.toggle('on', pinned);
  b.title = tr(pinned ? 'card.unpin' : 'card.pin');
}
function renderState() {
  const s = stateOf(state);
  st.replaceChildren(svg(s));
  st.title = state ? stateWord(state) : '';
  const say = s === 'working' ? 'card.working' : s === 'attn' ? 'card.attn' : null;
  foot.hidden = !say;
  // a "!" says what it asks (the attention queue's say: "Bash: npm test", the question)
  if (say) foot.replaceChildren(svg(s), bare(s === 'attn' && state?.say ? state.say : tr(say)));
}

// the reading size: the page applies it at once, main stores it (and gives it to the other cards)
const clampFont = (n) => Math.min(F.max, Math.max(F.min, Math.round(n)));
function applyFont(n) { font = clampFont(n); document.documentElement.style.setProperty('--read', `${font}px`); }
function setFont(n) { const v = clampFont(n); if (v === font) return; applyFont(v); window.card.send('font', v); }

// a reply laid out (null: the empty line). Links get their tooltip, inline code its own
function show(r) {
  shown = r ?? null; pending = null; chip.hidden = true;
  if (!r?.text) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = tr('card.empty'); content.replaceChildren(p); return; }
  content.innerHTML = render(r.text, { copy: tr('card.copy') }); // markdown.js escapes every character of the transcript
  for (const l of content.querySelectorAll('.lnk')) l.title = `${l.dataset.href}\n${tr('card.link')}`;
  for (const c of content.querySelectorAll('.ic')) c.title = tr('card.copyCode');
}
// the same reply growing: in place, the scroll kept. A new one: from its top, unless the person scrolled (the chip waits).
// null = nothing said in this session (main sends it for a new one, /clear): the empty line. While text in the card is
// selected nothing is replaced (the selection would go): the newest waits until the selection collapses
let held;
const selecting = () => { const sel = getSelection(); return !sel.isCollapsed && sel.rangeCount > 0 && content.contains(sel.getRangeAt(0).commonAncestorContainer); };
document.addEventListener('selectionchange', () => { if (held && !selecting()) { const h = held; held = undefined; onReply(h.r); } });
// gone to another app (the copy is done): what waited lands, the selection with it
addEventListener('blur', () => { if (held) getSelection().removeAllRanges(); });
function onReply(r) {
  if (selecting()) { held = { r }; return; }
  held = undefined;
  if (!r) { show(null); return; }
  if (!shown?.key || r.key === shown.key) { const y = content.scrollTop, same = r.key === shown?.key; show(r); content.scrollTop = same ? y : 0; return; }
  if (content.scrollTop > 2) { pending = r; chip.hidden = false; return; }
  show(r); content.scrollTop = 0;
}
chip.addEventListener('click', () => { if (pending) show(pending); content.scrollTop = 0; });

function relabel() {
  buildBar(); renderState();
  chip.replaceChildren(svg('up'), bare(tr('card.new')));
  if (shown !== undefined) { const y = content.scrollTop; show(shown); content.scrollTop = y; }
}

function update(p) {
  if (!p || typeof p !== 'object') return;
  if (p.limits) F = p.limits;
  if (typeof p.lang === 'string') { setLang(p.lang); relabel(); }
  if (typeof p.title === 'string') { nameEl.replaceChildren(bare(p.title)); nameEl.title = p.title; document.title = p.title; }
  if ('state' in p) { state = p.state; renderState(); }
  if (Number.isFinite(p.font)) applyFont(p.font);
  if (typeof p.pinned === 'boolean') { pinned = p.pinned; renderPin(); }
  if ('reply' in p) onReply(p.reply);
}

// keys: Esc closes, the reading size as the panel's (Ctrl+= / Ctrl+- / Ctrl+0, by the key's character or the numpad),
// Ctrl+A selects the text only. Ctrl held shows the links as clickable
addEventListener('keydown', (e) => {
  document.body.classList.toggle('ctrl', e.ctrlKey);
  if (e.isComposing) return;
  if (e.key === 'Escape') { e.preventDefault(); window.card.send('close'); return; }
  if (!e.ctrlKey || e.altKey || e.metaKey) return;
  const step = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' ? 1 : e.key === '-' || e.code === 'NumpadSubtract' ? -1 : !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0') ? 0 : null;
  if (step !== null) { e.preventDefault(); if (!e.repeat || step) setFont(step ? font + step : F.def); return; }
  if (e.code === 'KeyA') { e.preventDefault(); getSelection().selectAllChildren(content); }
});
addEventListener('keyup', (e) => document.body.classList.toggle('ctrl', e.ctrlKey));
addEventListener('blur', () => document.body.classList.remove('ctrl'));
addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (e.deltaY) setFont(font + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
// every copy goes through main's clipboard (AUTO's is a stand-in: a test never touches the real one)
document.addEventListener('copy', (e) => { e.preventDefault(); const s = getSelection().toString(); if (s) window.card.send('copy', s); });
const flash = (el, word) => { el.classList.add('done'); if (word) el.textContent = word; setTimeout(() => { el.classList.remove('done'); if (word) el.textContent = tr('card.copy'); }, 1200); };
content.addEventListener('click', (e) => {
  const copy = e.target.closest('.copy');
  if (copy) { window.card.send('copy', copy.nextElementSibling?.textContent ?? ''); flash(copy, tr('card.copied')); return; }
  const lnk = e.target.closest('.lnk');
  if (lnk && e.ctrlKey) { e.preventDefault(); window.card.send('link', lnk.dataset.href); return; }
  const ic = e.target.closest('.ic');
  if (ic && getSelection().isCollapsed) { window.card.send('copy', ic.textContent); flash(ic); }
});

snapPx();
window.card.on(update);
window.card.init().then(update);

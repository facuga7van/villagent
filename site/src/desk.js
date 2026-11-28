// The click-through demo: the island over a desktop. A click on one of the island's pixels is the island's (in the app
// it opens the panel); anywhere else it goes through to the editor behind, exactly how the overlay decides it (the
// alpha of what it draws at that point).
import { t } from './i18n.js';

const CODE = [
  ['c', '// session.js'],
  ['', '<k>export function</k> <f>expired</f>(session) {'],
  ['', '  <k>if</k> (!session) <k>return</k> <k>true</k>;'],
  ['', '  <k>return</k> Date.now() > session.expiresAt * 1000;'],
  ['', '}'],
  ['', ''],
  ['', '<k>export function</k> <f>refresh</f>(session, ttl = 900) {'],
  ['', '  <k>const</k> now = Math.floor(Date.now() / 1000);'],
  ['', '  <k>return</k> { ...session, expiresAt: now + ttl };'],
  ['', '}'],
  ['', ''],
  ['', '<k>export async function</k> <f>login</f>(user, password) {'],
  ['', '  <k>const</k> res = <k>await</k> fetch(<s>"/api/login"</s>, {'],
  ['', '    method: <s>"POST"</s>,'],
  ['', '    body: JSON.stringify({ user, password }),'],
  ['', '  });'],
  ['', '  <k>if</k> (!res.ok) <k>throw new</k> Error(<s>"login failed"</s>);'],
  ['', '  <k>return</k> <f>refresh</f>(<k>await</k> res.json());'],
  ['', '}'],
];

let alpha = null, passed = 0;

export function init() {
  const screen = document.getElementById('screen'), code = document.getElementById('code'), out = document.getElementById('desk-out'), img = document.getElementById('desk-island');
  code.innerHTML = CODE.map(([c, s]) => `<li${c ? ' class="c"' : ''}>${s.replace(/<(\/?)([ksfc])>/g, (_, end, k) => (end ? '</span>' : `<span class="${k}">`)) || ' '}</li>`).join('');
  // the island's own alpha, read once (the image is same-origin)
  const read = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); alpha = (u, v) => x.getImageData(u, v, 1, 1).data[3]; };
  if (img.complete && img.naturalWidth) read(); else img.addEventListener('load', read, { once: true });
  screen.addEventListener('pointerdown', (e) => {
    const r = img.getBoundingClientRect(), u = Math.floor(((e.clientX - r.left) / r.width) * img.naturalWidth), v = Math.floor(((e.clientY - r.top) / r.height) * img.naturalHeight);
    const onIsland = alpha && u >= 0 && v >= 0 && u < img.naturalWidth && v < img.naturalHeight && alpha(u, v) > 0;
    ring(screen, e, onIsland);
    if (onIsland) { out.textContent = t('desk.island'); out.classList.add('island'); return; }
    passed++;
    out.textContent = t('desk.passed', passed); out.classList.remove('island');
    const li = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.parentElement === code);
    for (const n of code.children) n.classList.toggle('hit', n === li);
  });
}
function ring(screen, e, island) {
  const s = screen.getBoundingClientRect(), d = document.createElement('i');
  d.className = `ring${island ? ' island' : ''}`;
  d.style.left = `${e.clientX - s.left}px`; d.style.top = `${e.clientY - s.top}px`;
  screen.append(d);
  d.addEventListener('animationend', () => d.remove());
  setTimeout(() => d.remove(), 800);
}
export function relabel() {
  const out = document.getElementById('desk-out');
  out.textContent = out.classList.contains('island') ? t('desk.island') : passed ? t('desk.passed', passed) : t('desk.start');
}

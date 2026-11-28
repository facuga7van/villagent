// Boot: the language first (before anything paints text twice), then the light parts; the live village (the app's scene
// and its art) loads after first paint.
import * as i18n from './i18n.js';
import * as sky from './sky.js';
import * as desk from './desk.js';
import * as feedback from './feedback.js';

let stage = null, term = null, town = null;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
// touch screens tap, mice click
const coarse = matchMedia('(pointer: coarse)').matches;
if (coarse) document.querySelector('#hint [data-i18n]').dataset.i18n = 'stage.tap';
// a phone can't run it: the installer buttons offer to send the page to a PC instead (the share sheet, else the clipboard)
if (coarse && !/Windows/.test(navigator.userAgent)) {
  for (const a of document.querySelectorAll('a[data-dl="setup"]')) {
    const label = a.querySelector('[data-i18n]');
    label.dataset.i18n = 'dl.send';
    a.classList.add('send');
    a.querySelector('.size')?.remove();
    a.addEventListener('click', async (e) => {
      e.preventDefault();
      const url = `${location.origin}/`;
      if (navigator.share) { try { await navigator.share({ title: document.title, url }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(url); label.textContent = i18n.t('dl.copied'); } catch {}
    });
  }
}
const lang = i18n.pick();
i18n.apply(lang);

// the download buttons go to the Worker's /download/setup and /download/portable (a 302 to the latest release's file);
// /download/info says which files those are and how big
fetch('/download/info').then((r) => (r.ok ? r.json() : null)).then((info) => {
  for (const [k, f] of Object.entries(info?.files ?? {})) {
    for (const el of document.querySelectorAll(`[data-size="${k}"]`)) el.textContent = ` (${Math.round(f.size / 2 ** 20)} MB)`;
    for (const el of document.querySelectorAll(`[data-name="${k}"]`)) el.textContent = f.name;
  }
}).catch(() => {});

// the reel of captures: arrows, and the vertical wheel moves it sideways while it can still move (at either end the
// page scrolls on); touch and trackpads swipe it natively
{
  const reel = document.getElementById('reel'), prev = document.getElementById('reel-prev'), next = document.getElementById('reel-next');
  const room = () => reel.scrollWidth - reel.clientWidth;
  const ends = () => { prev.disabled = reel.scrollLeft < 2; next.disabled = reel.scrollLeft > room() - 2; };
  const go = (dir) => {
    const x0 = reel.getBoundingClientRect().left + (parseFloat(getComputedStyle(reel).scrollPaddingLeft) || 0);
    const ds = [...reel.children].map((f) => f.getBoundingClientRect().left - x0);
    const d = dir > 0 ? ds.find((x) => x > 2) : ds.reverse().find((x) => x < -2);
    reel.scrollBy({ left: d ?? dir * reel.clientWidth, behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  reel.addEventListener('scroll', ends, { passive: true });
  addEventListener('resize', ends);
  ends();
  let still = 0;
  reel.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? reel.clientWidth : 1);
    if ((dy > 0 && reel.scrollLeft >= room() - 1) || (dy < 0 && reel.scrollLeft <= 0)) return;
    e.preventDefault();
    reel.classList.add('wheeling'); // no snapping while the wheel turns: it would pull each small step back
    reel.scrollLeft += dy;
    clearTimeout(still); still = setTimeout(() => reel.classList.remove('wheeling'), 200);
  }, { passive: false });
}

// first paint: a still of the hero town at dusk, the hero's light (the live one fades in over it when it is ready), sized the
// way the scene sizes it: the biggest whole number of device pixels per art pixel that fits the stage
const poster = document.getElementById('poster');
{
  const box = document.getElementById('town').getBoundingClientRect(), d = devicePixelRatio || 1;
  const S = Math.max(1, Math.min(Math.floor((box.width * d) / 336), Math.floor((box.height * d) / 272), Math.floor((80 * d) / 19)));
  poster.style.width = `${(336 * S) / d}px`;
  poster.style.left = `${box.left - poster.parentElement.getBoundingClientRect().left + Math.round((box.width - (336 * S) / d) / 2)}px`;
  poster.style.top = `${box.top - poster.parentElement.getBoundingClientRect().top + Math.round((box.height - (272 * S) / d) / 2)}px`;
  poster.hidden = false;
}
sky.init(document.getElementById('sky'));
sky.setVisible(true);
desk.init();
feedback.init();

document.getElementById('lang').addEventListener('click', () => {
  const l = i18n.current() === 'en' ? 'es' : 'en';
  i18n.apply(l); i18n.save(l);
  desk.relabel();
  town?.lang(l); stage?.renderStrip();
});

// reveal: sections lift in once, only what is still below the fold (never hides content that is already visible)
const rv = [...document.querySelectorAll('.desk .wrap, .monitor, .shots .wrap, .reel figure, .bento article, .dl-main, .ss, .fb-grid > *')];
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }, { rootMargin: '0px 0px -8% 0px' });
for (const el of rv) if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('rv'); io.observe(el); }
// the shortcut keys press themselves while they are on screen
new IntersectionObserver(([e]) => document.querySelector('.b-keys')?.classList.toggle('press', e.isIntersecting)).observe(document.querySelector('.b-keys'));

// the village: after first paint, when the browser is idle
const boot = async () => {
  [town, term, stage] = await Promise.all([import('./town.js'), import('./term.js'), import('./stage.js')]);
  term.init();
  window.villagent = { town, term, stage }; // for poking at it from the console (and the screenshot driver)
  await stage.init();
  stage.bindStrip();
  let queued = false;
  town.onChange(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; stage.renderStrip(); }); } });
};
if (document.readyState === 'complete') setTimeout(boot, 0); else addEventListener('load', () => setTimeout(boot, 0), { once: true });

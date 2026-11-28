// Boot: the language first (before anything paints text twice), then the light parts; the live village (the app's scene
// and its art) loads after first paint.
import * as i18n from './i18n.js';
import * as sky from './sky.js';
import * as desk from './desk.js';
import * as feedback from './feedback.js';

let stage = null, term = null, town = null;
const lang = i18n.pick();
i18n.apply(lang);

// first paint: a still of the hero town in the visitor's light (the live one fades in over it when it is ready), sized the
// way the scene sizes it: the biggest whole number of device pixels per art pixel that fits the stage
const poster = document.getElementById('poster');
{
  const h = new Date().getHours(), m = h >= 21 || h < 6 ? 'night' : h >= 18 ? 'dusk' : h >= 10 ? 'day' : 'morning';
  const box = document.getElementById('town').getBoundingClientRect(), d = devicePixelRatio || 1;
  const S = Math.max(1, Math.min(Math.floor((box.width * d) / 336), Math.floor((box.height * d) / 272), Math.floor((80 * d) / 19)));
  poster.src = `/shots/poster-${m}.webp`;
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

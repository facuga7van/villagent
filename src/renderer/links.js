// Ctrl+click links in a terminal: URLs (the web-links addon, and OSC 8 through xterm's linkHandler) open in the browser;
// file and folder paths (a link provider over the hovered line, wrapped rows joined) ask first in the panel (ask.js).
// A plain click does nothing (selecting keeps working); hover underlines and a plate says "Ctrl+clic para abrir".
// Detection is shared/links.js; main keeps only the paths that exist and re-checks everything before it opens one.
import { bare } from './crisp.js';
import { findPaths } from '../shared/links.js';
import { t as tr } from '../shared/i18n.js';
import { ask } from './ask.js';

let api, done = () => {}; // done(error?): app.js's message line, then the keyboard back
const tipEl = document.getElementById('link-tip');

let pointer = null; // the last pointer position (rehover)
export function init(o) {
  ({ api, done } = o);
  document.addEventListener('mousemove', (e) => { pointer = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
}

// the box covered the link: xterm dropped it and only asks again once the pointer reaches another cell. Two synthetic
// moves (a corner, then where the pointer is) make the link under a still pointer live again
function rehover(v) {
  const s = v.term.element?.querySelector('.xterm-screen');
  if (!s || !pointer) return;
  const r = s.getBoundingClientRect();
  for (const [x, y] of [[r.left + 1, r.top + 1], [pointer.x, pointer.y]]) s.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
}

// the plate beside the pointer, inside the window
function tip(e) {
  tipEl.replaceChildren(bare(tr('link.tip')));
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = `${Math.max(0, Math.min(e.clientX + 12, innerWidth - r.width))}px`;
  tipEl.style.top = `${e.clientY + 20 + r.height > innerHeight ? e.clientY - 8 - r.height : e.clientY + 20}px`;
}
const untip = () => { tipEl.hidden = true; };

async function openUrl(e, url) {
  untip();
  if (!e.ctrlKey) return;
  const r = await api.invoke('linkOpen', null, { url });
  done(r?.error);
}
// the web-links addon (plain-text http/https) and OSC 8 (xterm's own confirm() + window.open, which main denies, replaced)
export const webLinks = () => new WebLinksAddon.WebLinksAddon(openUrl, { hover: tip, leave: untip });
export const oscHandler = { activate: openUrl, hover: tip, leave: untip, allowNonHttpProtocols: false };

// buffer row `row` (0-based) with the rows it wraps into or from: its text and, per UTF-16 unit, its cell
function wrapped(term, row) {
  const b = term.buffer.active, cell = b.getNullCell();
  let top = row;
  while (top > 0 && row - top < 20 && b.getLine(top)?.isWrapped) top--;
  let text = '';
  const pos = []; // [x, y, width]
  for (let y = top; y < top + 40; y++) {
    const line = b.getLine(y);
    if (!line || (y > top && !line.isWrapped)) break;
    for (let x = 0; x < line.length; x++) {
      const c = line.getCell(x, cell), w = c.getWidth();
      if (!w) continue; // the second half of a wide character
      const ch = c.getChars() || ' ';
      for (let k = 0; k < ch.length; k++) pos.push([x, y, w]);
      text += ch;
    }
  }
  return { text, from: (i) => ({ x: pos[i][0] + 1, y: pos[i][1] + 1 }), to: (i) => ({ x: pos[i][0] + pos[i][2], y: pos[i][1] + 1 }) };
}

// the paths of a hovered line that exist: one linkCheck for all its candidates (xterm asks only for rows under the mouse)
export function pathProvider(v) {
  return {
    provideLinks(y, cb) {
      const ln = wrapped(v.term, y - 1), cands = findPaths(ln.text);
      if (!cands.length) return cb(undefined);
      const texts = [...new Set(cands.map((c) => c.path))];
      api.invoke('linkCheck', v.id, texts).then((infos) => {
        const info = new Map(texts.map((t, i) => [t, infos?.[i]]));
        const links = cands.filter((c) => info.get(c.path)).map((c) => ({
          text: ln.text.slice(c.start, c.end), range: { start: ln.from(c.start), end: ln.to(c.end - 1) },
          decorations: { pointerCursor: true, underline: true },
          activate: (e) => { untip(); if (e.ctrlKey) confirmPath(v, c.path, info.get(c.path)); },
          hover: tip, leave: untip,
        }));
        cb(links.length ? links : undefined);
      }, () => cb(undefined));
    },
  };
}

// every time (the owner's ask: never an accidental open): name, folder, what Abrir does. A program or a script only
// offers its folder. A network path is checked only now (hovering never reaches the network)
async function confirmPath(v, text, info) {
  if (info.unc) [info] = await api.invoke('linkCheck', v.id, [text], true);
  if (!info) return done(tr('link.missing', text));
  const lines = [{ text: info.name, cls: 'strong' }, { text: info.folder, cls: 'muted path' },
    info.exec ? { text: tr('link.exec'), cls: 'warn' } : { text: tr(info.dir ? 'link.howDir' : 'link.how') }];
  const buttons = [...(info.exec ? [] : [{ id: 'open', label: tr('link.open') }]), { id: 'reveal', label: tr('link.reveal') }, { id: 'cancel', label: tr('close.cancel') }];
  const r = await ask({ lines, buttons });
  rehover(v);
  if (r.id === 'cancel') return done();
  const res = await api.invoke('linkOpen', v.id, { text, how: r.id });
  done(res?.error);
}

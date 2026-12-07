// The island's window (spec 2026-12-07-terminal-window): this page is the terminal's window and owns the JS; the town lives
// in a transparent child window opened here, in the same renderer (main allows only this name, setWindowOpenHandler, and
// makes it the overlay). Imported first by app.js, so the town's nodes move before any module reads them: the island's
// modules use idoc / iwin, never the global document / window (those are the terminal's).
// No window (main refused it): a detached document, so the town's code runs on nothing and the terminal still works.
// ponytail: the no-town mode (spec phase 2) will skip the open and stop the scene instead of drawing into the void
export const NAME = 'villagent-island';
const TOWN = ['village', 'scene-tip', 'frame', 'frame-guide', 'frame-plate', 'plate', 'tip'];

const opened = window.open('about:blank', NAME);
export const iwin = opened ?? null;
export const idoc = opened?.document ?? document.implementation.createHTMLDocument('island');
// the window to read DPR, sizes, frames and listeners from: the island's own, or (no window) this one
export const isle = iwin ?? window;

// a standards-mode page (about:blank is quirks mode: no doctype; line boxes, heights and scrolling differ from this page's)
if (opened) { idoc.open(); idoc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'); idoc.close(); }
idoc.title = 'Villagent';
for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
  const c = idoc.createElement('link');
  c.rel = 'stylesheet'; c.href = l.href; // absolute: about:blank has no base of its own
  idoc.head.append(c);
}
// the crisp pixel text filter (theme.css: url(#crisp) resolves inside each document)
const crisp = document.getElementById('crisp-defs');
if (crisp) idoc.body.append(idoc.importNode(crisp, true));
for (const id of TOWN) { const el = document.getElementById(id); if (el) idoc.body.append(el); } // append adopts the node
idoc.body.classList.add('island');

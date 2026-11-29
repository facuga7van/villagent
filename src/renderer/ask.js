// The in-panel question (terminal links, a multi-line paste): a pixel box over the terminal, never a native dialog. It
// only ever opens on a press in the panel (which has the keyboard then): it never takes the focus from another app.
// Enter = the first button, Esc or a press beside the box (in the terminal) = cancel. The caller puts the keyboard back in xterm.
//   ask({ lines: [{ text, cls }], buttons: [{ id, label }], check: { label } }) -> Promise<{ id: button id | 'cancel', checked }>
import { bare } from './crisp.js';
import { svg } from './glyphs.js';
import * as motion from './motion.js';

const el = document.getElementById('ask');
const IN = [3, -1, 0]; // the plates' pop-in (tips.js)
let done = null; // the open question's resolve
const tally = { asked: 0, presses: 0 }; // the driver: questions shown, presses that cancelled one

// a press beside the box lands in the terminal (#ask lets the mouse through, so xterm keeps the pointer): that cancels
document.addEventListener('pointerdown', (e) => { if (done && e.target.closest?.('.term')) { tally.presses++; done({ id: 'cancel' }); } }, true);

const div = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; return d; };

export function ask({ lines, buttons, check }) {
  done?.({ id: 'cancel', checked: false }); // a new question replaces the open one
  tally.asked++;
  return new Promise((resolve) => {
    const box = div('ask-box', '');
    for (const l of lines) {
      const d = div(`ask-line ${l.cls ?? ''}`, '');
      const b = document.createElement('bdi'); // a path keeps its order inside the line's rtl ellipsis
      b.textContent = l.text;
      d.append(b);
      box.append(d);
    }
    let checked = false, tick = null;
    if (check) {
      tick = document.createElement('button');
      tick.className = 'ask-check';
      tick.setAttribute('role', 'checkbox');
      const draw = () => { tick.setAttribute('aria-checked', String(checked)); tick.replaceChildren(svg(checked ? 'boxOn' : 'boxOff'), div('ask-word', check.label)); };
      draw();
      tick.addEventListener('click', () => { checked = !checked; draw(); });
      box.append(tick);
    }
    const row = div('ask-btns', '');
    const btns = buttons.map((b) => {
      const n = document.createElement('button');
      n.className = 'ask-btn';
      n.dataset.id = b.id;
      n.append(bare(b.label));
      n.addEventListener('click', () => end(b.id));
      return n;
    });
    row.append(...btns);
    box.append(row);
    const end = (id) => {
      if (done !== finish) return;
      done = null;
      el.hidden = true;
      el.replaceChildren();
      resolve({ id, checked });
    };
    const finish = (r) => end(r.id);
    done = finish;
    const focusables = () => [...(tick ? [tick] : []), ...btns];
    // the keyboard's control wears .cur (the strong frame): :focus needs the window's focus, the frame must not
    const to = (n) => { for (const f of focusables()) f.classList.toggle('cur', f === n); n.focus(); };
    box.addEventListener('focusin', (e) => { if (focusables().includes(e.target)) for (const f of focusables()) f.classList.toggle('cur', f === e.target); });
    box.addEventListener('keydown', (e) => {
      e.stopPropagation(); // no Aldea key (Ctrl+Tab, Ctrl+Shift+W...) under an open question
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); end('cancel'); return; }
      if (e.key === 'Enter') { e.preventDefault(); end(e.target === tick || !btns.includes(e.target) ? buttons[0].id : e.target.dataset.id); return; }
      const f = focusables(), i = f.indexOf(document.activeElement);
      const d = e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowLeft' || e.key === 'Tab' ? -1 : 0;
      if (d) { e.preventDefault(); to(f[(i + d + f.length) % f.length]); }
    });
    el.replaceChildren(box);
    el.hidden = false;
    motion.pop('ask', box, IN);
    to(btns[0]);
  });
}

export const open = () => !!done;
export const cancel = () => done?.({ id: 'cancel' });
// the driver: what shows (lines, buttons, the check) and where the keyboard is
export function state() {
  if (!done) return { open: false, ...tally };
  const r = (n) => { const b = n.getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  return {
    open: true, ...tally, lines: [...el.querySelectorAll('.ask-line')].map((n) => n.textContent),
    buttons: [...el.querySelectorAll('.ask-btn')].map((n) => ({ id: n.dataset.id, label: n.textContent, at: r(n) })),
    check: el.querySelector('.ask-check')?.getAttribute('aria-checked') ?? null, focus: document.activeElement?.dataset?.id ?? null,
  };
}

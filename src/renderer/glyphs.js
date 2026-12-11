import { t as tr } from '../shared/i18n.js';
import { GLYPH } from '../shared/palette.js';
import { errorText } from '../shared/life.js';

// Pixel-art glyphs on ONE integer grid (1 sprite px = --px CSS px), plus the chrome's words. Pure except svg().
// '#' = a pixel in currentColor. Every glyph is 7x7 with 1 px strokes; attn is the only filled one (most urgent).
export const SPRITES = {
  attn: ['.#####.', '###.###', '###.###', '###.###', '#######', '###.###', '.#####.'],
  listo: ['.......', '......#', '.....#.', '#...#..', '.#.#...', '..#....', '.......'],
  working: ['.......', '..###..', '.#####.', '.#####.', '.#####.', '..###..', '.......'],
  idle: ['.......', '..###..', '.#...#.', '.#...#.', '.#...#.', '..###..', '.......'],
  dormido: ['.......', '.#####.', '....#..', '...#...', '..#....', '.#####.', '.......'],
  error: ['.......', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '.......'],
  // the title bar's buttons (Task 26b): the island menu and close the panel. The × spans the whole cell (the error x
  // doesn't), so the two never read as the same thing
  menu: ['.......', '#######', '.......', '#######', '.......', '#######', '.......'],
  close: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
  // the terminal window's own (spec 2026-12-07): minimize, maximize, and restore from maximized
  min: ['.......', '.......', '.......', '.......', '.......', '.......', '#######'],
  max: ['#######', '#######', '#.....#', '#.....#', '#.....#', '#.....#', '#######'],
  restore: ['..#####', '..#...#', '#####.#', '#...#.#', '#...###', '#...#..', '#####..'],
  // Opciones (Task 33a): a toggle's box, off and on (on = the box with a 3x3 core: never a checkmark font glyph)
  boxOff: ['#######', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '#######'],
  boxOn: ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'],
  // the font size's steps (Task 33b)
  minus: ['.......', '.......', '.......', '#######', '.......', '.......', '.......'],
  plus: ['...#...', '...#...', '...#...', '#######', '...#...', '...#...', '...#...'],
  // the isla mini's way back (audit first-run item 10): the island rises out of the strip
  up: ['.......', '.......', '...#...', '..###..', '.#####.', '#######', '.......'],
  // a group's "⋯" in the strip (opens its menu): three dots on the middle row
  dots: ['.....', '.....', '.....', '#.#.#', '.....', '.....', '.....'],
  // the strip's overflow cue (Facu's feedback item 9): more groups that way; 3x7, a 3x5 triangle on the caps' rows
  left: ['...', '..#', '.##', '###', '.##', '..#', '...'],
  right: ['...', '#..', '##.', '###', '##.', '#..', '...'],
  // speaker with an x, same grid: 9x7
  mute: ['...#.....', '..##.....', '####.#.#.', '####..#..', '####.#.#.', '..##.....', '...#.....'],
  // the reply card: pop out (a box open at its top right corner, an arrow leaving it), the pin (filled = on top) and the
  // reading size, an A with its minus or plus (9x7)
  popout: ['....###', '###..##', '#...#.#', '#..#...', '#.#..#.', '#....#.', '######.'],
  pinOn: ['.#####.', '..###..', '..###..', '.#####.', '...#...', '...#...', '...#...'],
  pinOff: ['.#####.', '..#.#..', '..#.#..', '.#####.', '...#...', '...#...', '...#...'],
  fontDown: ['.###.....', '#...#....', '#...#....', '#####.###', '#...#....', '#...#....', '#...#....'],
  fontUp: ['.###.....', '#...#....', '#...#..#.', '#####.###', '#...#..#.', '#...#....', '#...#....'],
};

// Task 50 (generator spec §8): the "!" inside the attn bubble, an own edit (the pack's is 4x9, smaller than the ✓): 6x14,
// 'o' the pack's ink, 'w' white. A bar narrowing down, a gap, a dot
export const BANG = ['.oooo.', 'owwwwo', 'owwwwo', 'owwwwo', '.owwo.', '.owwo.', '.owwo.', '.owwo.', '..oo..', '......', '..oo..', '.owwo.', '.owwo.', '..oo..'];
// its bubble: the pack's box at 16x20 in the attn orange, the tail under it, a 1 px white rim outside both
export const BANG_BUBBLE = { w: 18, h: 24, box: { x: 1, y: 1, w: 16, h: 20 }, tail: { x: 7, y: 20 }, glyph: { x: 6, y: 4 } };

export const stateOf = (s) => (s && Object.hasOwn(GLYPH, s.state) ? s.state : 'dormido'); // unknown yet = no PTY; words: the table's state.*
export const stateWord = (s) => tr(`state.${stateOf(s)}`) + (s?.state === 'working' && s.tool ? ` ${s.tool}` : '');
// tooltip: the error message only lives here and in the terminal area (spec §5 Errores)
// with what it says (the attention queue's say: what it asks, its reply's first line, the API's error)
export const markTitle = (group, label, s) => [group, label, stateWord(s) + (s?.say && ['attn', 'listo', 'error'].includes(s.state) ? `: ${s.say}` : s?.state === 'error' && s.error ? `: ${errorText(s.error)}` : '')].join(' · ');

// one path, a run of pixels per row: crisp under shape-rendering crispEdges
export function pathOf(rows) {
  let d = '';
  rows.forEach((r, y) => { for (const m of r.matchAll(/#+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; });
  return d;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(name) {
  const rows = SPRITES[name], w = rows[0].length, h = rows.length;
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute('shape-rendering', 'crispEdges');
  s.setAttribute('aria-hidden', 'true');
  s.classList.add('px', `g-${name}`);
  s.style.width = `calc(${w} * var(--ipx))`;
  s.style.height = `calc(${h} * var(--ipx))`;
  // a finer glyph (--ipx under --px) keeps the 7 art rows it stood on, centered in them on whole device px (layout.js
  // sets the two offsets as literals; every glyph is 7 rows)
  s.style.marginTop = 'var(--glyph-top)';
  s.style.marginBottom = 'var(--glyph-bottom)';
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', pathOf(rows));
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

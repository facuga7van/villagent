import { t as tr } from '../shared/i18n.js';
import { GLYPH } from '../shared/palette.js';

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
  // speaker with an x, same grid: 9x7
  mute: ['...#.....', '..##.....', '####.#.#.', '####..#..', '####.#.#.', '..##.....', '...#.....'],
};

export const stateOf = (s) => (s && Object.hasOwn(GLYPH, s.state) ? s.state : 'dormido'); // unknown yet = no PTY; words: the table's state.*
export const stateWord = (s) => tr(`state.${stateOf(s)}`) + (s?.state === 'working' && s.tool ? ` ${s.tool}` : '');
// tooltip: the error message only lives here and in the terminal area (spec §5 Errores)
export const markTitle = (group, label, s) => [group, label, stateWord(s) + (s?.state === 'error' && s.error ? `: ${tr(s.error)}` : '')].join(' · ');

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
  s.style.width = `calc(${w} * var(--px))`;
  s.style.height = `calc(${h} * var(--px))`;
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', pathOf(rows));
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

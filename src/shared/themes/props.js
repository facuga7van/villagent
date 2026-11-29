// Every world theme's own props (src/shared/themes/<theme>-props.js), each with its palette: what sprites.js draws and what
// the generator measures (sizes.js) by name. Names never clash across themes (tree.dead*, prop.df.*, *.wi.*, *.hw.*).
import * as DF from './dark-fantasy-props.js';
import * as WI from './winter-props.js';
import * as HW from './halloween-props.js';

const withPal = (T) => Object.fromEntries(Object.entries(T.PROPS).map(([k, p]) => [k, { ...p, pal: T.PAL }]));
export const PROPS = { ...withPal(DF), ...withPal(WI), ...withPal(HW) };

// a prop's size as the generator measures it (sizes.js sizer): the foot is its bottom row (the shadow's)
export const propSize = (name) => {
  const p = PROPS[name];
  if (!p) return undefined;
  const rows = p.rows ?? p.frames[0];
  return { w: rows[0].length, h: rows.length, foot: rows.length };
};

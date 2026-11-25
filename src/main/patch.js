// Validated shallow patch of aldea.json data (renderer input = trust boundary). Mutates data; invalid keys are dropped silently.
import { PALETTE } from '../shared/palette.js';

const bool = (v) => typeof v === 'boolean';
const num = (v) => Number.isFinite(v);
const order = (v) => Number.isInteger(v) && v >= 0;
const str = (v) => typeof v === 'string' && v.length <= 60;

// only keys with a validator are editable
const RULES = {
  layout: { village: (v) => v === 'top' || v === 'bottom', villageHeight: (v) => num(v) && v >= 0 && v <= 1, collapsed: bool },
  ui: { muted: bool, motion: bool, fontSize: (v) => Number.isInteger(v) && v >= 8 && v <= 32, active: (v, d) => v === null || d.terminals.some((t) => t.id === v) },
  groups: { name: (v) => str(v) && v.length > 0, color: (v) => PALETTE.includes(v), order },
  terminals: { label: (v) => v === null || str(v), group: (v, d) => d.groups.some((g) => g.id === v), order },
};

const ok = (rules, key, v, d) => Object.hasOwn(rules, key) && rules[key](v, d);

export function applyPatch(data, p) {
  if (!p || typeof p !== 'object') return;
  for (const k of ['layout', 'ui']) {
    if (!p[k] || typeof p[k] !== 'object') continue;
    for (const [key, v] of Object.entries(p[k])) if (ok(RULES[k], key, v, data)) data[k][key] = v;
  }
  for (const k of ['groups', 'terminals']) {
    for (const u of Array.isArray(p[k]) ? p[k] : []) {
      const target = data[k].find((x) => x.id === u?.id);
      if (!target) continue;
      // a move to a group that doesn't exist drops the whole entry: never an order without its group
      if (k === 'terminals' && Object.hasOwn(u, 'group') && !RULES.terminals.group(u.group, data)) continue;
      for (const [key, v] of Object.entries(u)) if (ok(RULES[k], key, v, data)) target[key] = v;
    }
  }
}

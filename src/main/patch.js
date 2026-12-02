// Validated shallow patch of aldea.json data (renderer input = trust boundary). Mutates data; invalid keys are dropped silently.
import { PALETTE } from '../shared/palette.js';
import { freePlot } from './store.js';
import { TIPS } from '../shared/tips.js';
import { isDraft } from '../shared/feedback.js';
import { AUTO_SLEEP } from '../shared/life.js';
import { FONTS, CURSORS, SCROLLBACK, parseClaudeArgs } from '../shared/term-opts.js';
import { SHELL_CHOICES } from '../shared/settings.js';
import { PLAZA } from '../shared/signals.js';
import { THEME_IDS } from '../shared/themes.js';

const bool = (v) => typeof v === 'boolean';
const order = (v) => Number.isInteger(v) && v >= 0;
const str = (v) => typeof v === 'string' && v.length <= 60;
const oneOf = (...vs) => (v) => vs.includes(v);
// ui.mutedGroups / ui.foldedGroups: group ids, PLAZA for the loose ones, no repeats
const groupKeys = (v, d) => Array.isArray(v) && v.length <= 20 && new Set(v).size === v.length && v.every((x) => x === PLAZA || d.groups.some((g) => g.id === x));

// only keys with a validator are editable
const RULES = {
  layout: { collapsed: bool }, // never display / places: only main's store.setPlace writes those; never autoCollapsed (main's, F5)
  // ui.hotkey has no rule: main writes it only once Windows gave it the combination (the 'hotkey' IPC, Task 33b)
  ui: {
    muted: bool, motion: bool, ambience: bool, aging: bool, hemisphere: oneOf('auto', 'south', 'north'), fontSize: (v) => Number.isInteger(v) && v >= 8 && v <= 32, active: (v, d) => v === null || d.terminals.some((t) => t.id === v),
    language: oneOf('auto', 'es', 'en'), volume: (v) => Number.isInteger(v) && v >= 0 && v <= 100, villagerSize: oneOf('chico', 'normal', 'grande'),
    autoSleep: oneOf(...AUTO_SLEEP), // stream l: minutes, 0 = nunca
    summonTo: oneOf('attn', 'last'), // r1: what the summon hotkey may prefer over the last active terminal
    theme: oneOf(...THEME_IDS), // stream x: the world theme
    hideFullscreen: bool, updates: bool, closeOnBlur: oneOf('auto', 'always', 'never'), notify: bool, muteFullscreen: bool, windowMode: bool, pasteWarn: bool,
    tipsSeen: (v) => Array.isArray(v) && v.every((x) => TIPS.includes(x)) && new Set(v).size === v.length,
    feedback: isDraft, // the feedback page's draft, as typed: kept until a send works
    // stream s: Opciones > Terminal (claudeArgs parsed again at every spawn), Sonar por, Silenciar el grupo
    termFont: oneOf(...FONTS), cursorStyle: oneOf(...CURSORS), cursorBlink: bool, scrollback: oneOf(...SCROLLBACK), copyOnSelect: bool,
    shell: oneOf(...SHELL_CHOICES), claudeArgs: (v) => typeof v === 'string' && !parseClaudeArgs(v).error, soundOn: oneOf('attn', 'both'),
    mutedGroups: groupKeys,
    foldedGroups: groupKeys,
  },
  groups: { name: (v) => str(v) && v.length > 0, color: (v) => PALETTE.includes(v), order },
  terminals: { label: (v) => v === null || str(v), group: (v, d) => v === null || d.groups.some((g) => g.id === v), order }, // null: "sin grupo"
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
      const from = target.group;
      for (const [key, v] of Object.entries(u)) if (ok(RULES[k], key, v, data)) target[key] = v;
      // site and plot have no rule (main gives them); a moved terminal takes the lowest free plot of its new group
      if (k === 'terminals' && target.group !== from) target.plot = freePlot(data.terminals.filter((t) => t !== target), target.group);
    }
  }
}

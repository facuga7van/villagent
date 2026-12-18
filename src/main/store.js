import fs from 'node:fs';
import { SIZES } from './placement.js';
import { emptyDraft } from '../shared/feedback.js';
import { keyOf } from '../shared/projects.js';
import { DEFAULT_HOTKEYS } from '../shared/shortcuts.js';
import { isWorktree } from './worktree.js';
import { clean as cleanRoutine, MAX as ROUTINES_MAX } from '../shared/routines.js';

const defaults = () => ({
  version: 2, // 2: the terminal has its own window (spec 2026-12-07-terminal-window): migrate() below
  // no group on a first run (groups design 1.B): the first terminals wait on the plaza, "sin grupo"; groups come later
  groups: [],
  terminals: [],
  routines: [], // shared/routines.js: saved claude launches, some on a schedule (spec 2026-12-10-routines)
  closed: [], // the last closed terminals, newest first (shared/life.js pushClosed): Ctrl+Shift+T reopens them
  // places: per display key (placement.js), only setPlace writes them
  layout: { display: null, places: {} },
  ui: {
    active: null, muted: false, motion: true, fontSize: 14, language: 'auto', volume: 100, hotkey: DEFAULT_HOTKEYS.hotkey,
    hotkeyNew: DEFAULT_HOTKEYS.hotkeyNew, // groups design 4.A: a new claude where the last active terminal is, from any app
    projects: {}, // the picker's own history (shared/projects.js record): { [keyOf(cwd)]: { cwd, at, n, group, hidden? } }
    hideFullscreen: true, villagerSize: 'normal', ambience: true, aging: true, hemisphere: 'auto', updates: true, closeOnBlur: 'never', notify: true, muteFullscreen: false, tipsSeen: [],
    summonTo: 'attn', // r1: the summon hotkey goes back to the last one; 'attn' = a terminal waiting with "!" wins over it, 'last' = never
    pasteWarn: true, // a multi-line paste into a shell asks first (its confirm's "No volver a preguntar" turns it off)
    windowMode: false, // Opciones > General: a normal opaque window at any size, for GPUs that paint transparency gray (Task 33a)
    town: true, // the island (spec 2026-12-07-terminal-window, phase 2): false = no town, the terminal's window alone
    islandZ: 'normal', // overlay.js islandTop: 'normal' a window among the others, 'top' over every window, 'bottom' a desktop widget
    lastVersion: null, // main writes it (Task 35)
    autoSleep: 0, // minutes without input or output before a terminal sleeps (shared/life.js AUTO_SLEEP); 0 = nunca
    // stream s: Opciones > Terminal (shared/term-opts.js), Sonido > Sonar por, the groups "Silenciar el grupo" muted
    termFont: 'Cascadia Mono', cursorStyle: 'block', cursorBlink: false, scrollback: 5000, copyOnSelect: false, shell: 'auto', claudeArgs: '',
    soundOn: 'attn', mutedGroups: [], foldedGroups: [], // F21: groups folded in the strip (same keys)
    theme: 'classic', // stream x: the world theme (shared/themes.js THEME_IDS)
    feedback: emptyDraft(), // the feedback page's draft (kind, message, email) until a send works
  },
});

// info.bad: set to the copy's path when the file couldn't be read (stream l: the app says so, never silently)
export function load(file, info = {}) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return defaults(); throw e; } // only ENOENT = first run
  try {
    const p = JSON.parse(raw), d = defaults();
    // v1 keys the overlay dropped; the isla mini's (collapsed, autoCollapsed) went with the terminal's own window
    const { village, villageHeight, window, places, display, collapsed, autoCollapsed, ...layout } = p.layout ?? {};
    const out = { ...d, ...p, version: d.version, layout: { ...d.layout, ...layout }, ui: migrate({ ...d.ui, ...p.ui }, p.version) };
    // places go through setPlace's validators: a hand-edited file never reaches setBounds as NaN
    if (places && typeof places === 'object' && !Array.isArray(places)) for (const [k, v] of Object.entries(places)) setPlace(out, k, v);
    if (!Array.isArray(out.closed)) out.closed = []; // a hand-edited file: the reopen list is checked again on use
    // the aging feature's saved compaction count: a positive integer or nothing
    for (const t of Array.isArray(out.terminals) ? out.terminals : []) if (t && typeof t === 'object' && 'compactions' in t && !(Number.isInteger(t.compactions) && t.compactions > 0)) delete t.compactions;
    // a terminal's own worktree (worktree.js): its four strings or nothing
    for (const t of Array.isArray(out.terminals) ? out.terminals : []) if (t && typeof t === 'object' && 'worktree' in t && !isWorktree(t.worktree)) delete t.worktree;
    // a routine run's terminal (shared/routines.js previous): its routine's id and whether a person typed in it
    for (const t of Array.isArray(out.terminals) ? out.terminals : []) if (t && typeof t === 'object' && 'routine' in t) { const r = t.routine; if (r && typeof r === 'object' && typeof r.id === 'string') t.routine = { id: r.id, ...(r.touched === true ? { touched: true } : {}) }; else delete t.routine; }
    out.routines = (Array.isArray(out.routines) ? out.routines : []).map(cleanRoutine).filter(Boolean).filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i).slice(0, ROUTINES_MAX);
    out.layout.display = typeof display === 'string' && Object.hasOwn(out.layout.places, display) ? display : null;
    return town(out);
  } catch {
    const bad = `${file}.bad-${Date.now()}`; // never lose user data silently
    try { fs.renameSync(file, bad); } catch { fs.copyFileSync(file, bad); } // copy if the rename is locked; throws if that fails too
    info.bad = bad;
    return defaults();
  }
}

export function save(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(file + '.tmp', file);
}

// the ui's old shapes: recentCwds (newest first, before the picker) becomes ui.projects, one use each, in the same order,
// no group remembered; closeOnBlur was a toggle until stream w: on = 'always', off was the default nobody chose. Before
// version 2 the panel lived in the island and 'auto' (hide on blur in landscape) was the default every file saved: with
// the terminal's own window it is 'never', a normal window's way (Facu, 2026-12-07: the option stays for who wants it)
function migrate(ui, version = 1) {
  const { recentCwds, islandOnTop, ...rest } = ui;
  if (islandOnTop === false && rest.islandZ === 'normal') rest.islandZ = 'bottom'; // the old switch off: the widget it was
  if (typeof rest.closeOnBlur === 'boolean') rest.closeOnBlur = rest.closeOnBlur ? 'always' : 'never';
  if (version < 2 && rest.closeOnBlur === 'auto') rest.closeOnBlur = 'never';
  if (!Array.isArray(recentCwds)) return rest;
  const projects = { ...rest.projects };
  recentCwds.filter((c) => typeof c === 'string' && c).forEach((cwd, i) => { projects[keyOf(cwd)] ??= { cwd, at: recentCwds.length - i, n: 1, group: null }; });
  return { ...rest, projects };
}

// The town's two stable numbers (organic town spec §2): a group's site (0-7) and a terminal's plot inside its group, each the
// lowest free one, given once and stored. Closing a terminal or deleting a group frees its number and moves nobody else.
export const SITES = 8;
const lowest = (used) => { let n = 0; while (used.has(n)) n++; return n; };
export function freeSite(groups) { const n = lowest(new Set(groups.map((g) => g.site))); return n < SITES ? n : null; }   // null: all 8 taken (no 9th color)
export const freePlot = (terminals, group) => lowest(new Set(terminals.filter((t) => t.group === group).map((t) => t.plot)));
// all 8 sites taken: no new group (groups design 3.E; main refuses it with err.townFull)
export const townFull = (groups) => freeSite(groups) === null;

// a file from before the town (or hand-edited): every missing, invalid or repeated number is given by order (groups, then
// each group's terminals, then the loose ones: a terminal whose group doesn't exist is "sin grupo"), the first valid one
// stays. Idempotent
function town(data) {
  const fix = (list, key, ok, cap = Infinity) => {
    const seen = new Set(), bad = [];
    for (const x of [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) if (ok(x[key]) && !seen.has(x[key])) seen.add(x[key]); else bad.push(x);
    for (const x of bad) { const n = lowest(seen); x[key] = n < cap ? n : null; seen.add(n); }
  };
  fix(data.groups, 'site', (v) => Number.isInteger(v) && v >= 0 && v < SITES, SITES);
  const ids = new Set(data.groups.map((g) => g.id));
  for (const t of data.terminals) if (!ids.has(t.group)) t.group = null;
  for (const g of [...data.groups.map((x) => x.id), null]) fix(data.terminals.filter((t) => t.group === g), 'plot', (v) => Number.isInteger(v) && v >= 0);
  return data;
}

// only [a-z0-9]: ids must match the hook server's [a-z0-9]+
export const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// One display's place (placement.js), from main: the renderer reaches it only through invoke('setPlace').
// Merges the valid fields into layout.places[key], makes that display current, returns the stored place.
const frac = (v) => Number.isFinite(v) && v > 0 && v <= 1;
const PLACE = {
  docked: (v) => typeof v === 'boolean',
  x: (v) => v === null || Number.isFinite(v), // null = the right corner (landscape) or centered (vertical)
  y: (v) => v === null || Number.isFinite(v),
  preset: (v) => v === null || SIZES.includes(v),
  w: frac, h: frac,
  bounds: (r) => !!r && typeof r === 'object' && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0,
};

export function setPlace(data, key, place) {
  const places = data.layout.places, had = typeof key === 'string' && Object.hasOwn(places, key);
  if (typeof key !== 'string' || !/^[a-z0-9-]+$/i.test(key) || !place || typeof place !== 'object') return had ? places[key] : null;
  const out = { ...(had ? places[key] : {}) };
  for (const [k, v] of Object.entries(place)) {
    if (Object.hasOwn(PLACE, k) && PLACE[k](v)) out[k] = k === 'bounds' ? { x: v.x, y: v.y, width: v.width, height: v.height } : v;
  }
  places[key] = out;
  data.layout.display = key;
  return out;
}

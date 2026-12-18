// Opciones (overlay spec §14.2; Tasks 33a/33b), pure: which rows each tab has, their values, and what a key does to
// them. renderer/settings.js draws these rows and sends the changes. A row:
//   { id, kind: 'toggle' | 'choice' | 'slider' | 'stepper' | 'hotkey' | 'button' | 'text' | 'textarea' | 'input', label: i18n key, labelArgs,
//     value, note: i18n key | null, noteArgs, ... }
//   ui: the ui key a change patches (invert: the toggle shows the opposite, "Reducir movimiento" = motion false)
//   op: main's settings op instead of a patch (login, preset, check, download, install, releases, data)
//   put: the patch a button sends (tips)
//   button: a button row's own word; text: a text row's raw text (release notes: data, never translated)
//   go: the page a button opens (Acerca de -> feedback); draft: the feedback draft's key a row edits; send: the send button
//   disabled: shown but greyed out; note says why
//   kind 'key' (the Atajos page): value = the keys as they read
import { KINDS, MAX, EMAIL_MAX, emptyDraft, isDraft } from './feedback.js';
import { AUTO_SLEEP } from './life.js';
import { accelLabel } from './accel.js';
import { shortcutRows } from './shortcuts.js';
import { FONTS, CURSORS, SCROLLBACK, ARGS_MAX } from './term-opts.js';
import { THEME_IDS } from './themes.js';
import { MODES as RT_MODES, NAME_MAX as RT_NAME_MAX, PROMPT_MAX as RT_PROMPT_MAX, MAX as RT_MAX, scheduleOf, dayKey, WEEK } from './routines.js';
import { t as tr } from './i18n.js';

// keys (b1): every shortcut, read-only, from the one table (shared/shortcuts.js)
export const TABS = ['general', 'island', 'terminal', 'routines', 'sound', 'keys', 'about'];
// Opciones > Terminal's shells (main detects which this PC has: info.shells)
export const SHELL_CHOICES = ['auto', 'powershell', 'pwsh', 'cmd', 'gitbash', 'wsl'];
// a page with no tab of its own: Acerca de's button and the tray open it, the bar keeps Acerca de marked
// the routine page (spec 2026-12-10-routines): Rutinas' Editar and Crear, the terminal menu's "Crear una rutina"
export const PAGES = [...TABS, 'feedback', 'routine'];

const opt = (value, label) => ({ value, label });
const toggle = (id, label, value, o = {}) => ({ id, kind: 'toggle', label, value: !!value, note: null, disabled: false, ui: id, ...o });

// the update row (Acerca de): what the updater is doing and the one thing to do next (Task 35's updates.state())
function updateRow(u = {}) {
  const r = (label, button, o = {}) => ({ id: 'update', kind: 'button', label, button, labelArgs: [], note: null, disabled: false, ...o });
  if (u.off === 'portable') return r('set.upd.portable', 'set.upd.releases', { op: 'releases' }); // it can't replace itself
  if (u.off === 'dev' || u.off === 'auto') return r('set.upd.dev', 'set.check', { disabled: true });
  if (u.off === 'opted-out') return r('set.upd.off', 'set.check', { disabled: true });
  const err = u.error ? { note: 'set.upd.error', noteArgs: [u.error], warn: true } : {};
  if (u.status === 'available') return r('set.upd.available', 'set.upd.get', { labelArgs: [u.version], op: 'download', ...err });
  if (u.status === 'downloading') return r('set.upd.downloading', 'set.upd.get', { labelArgs: [u.version, u.percent], disabled: true });
  if (u.status === 'downloaded') return r('set.upd.ready', 'set.upd.restart', { labelArgs: [u.version], op: 'install' });
  return r(u.checked ? 'set.upd.none' : 'set.upd.idle', 'set.check', { op: 'check' });
}

const text = (id, label, o = {}) => ({ id, kind: 'text', label, note: null, disabled: false, ...o });

// the hotkey row's note: listening (Task 33b), main's answer to the last try or the busy flag its registration left
// (Task 28a, both warnings); idle, the hint (from any app, a click changes it: what the first-terminal tip leaves out)
// which = 'hotkey' (summon) or 'hotkeyNew' (groups design 4.A: a new terminal where the last active one is, the same
// capture). info.recording: the row listening (true = the summon one); info.hotkeyNote.row: whose answer (none = summon's)
function hotkeyRow(ui, info, which = 'hotkey') {
  const mine = (v) => (which === 'hotkey' ? v === true || v === 'hotkey' : v === which), rec = mine(info.recording);
  const note = mine(info.hotkeyNote?.row ?? true) ? info.hotkeyNote : null;
  const warn = rec ? null : note?.key ?? (info[which]?.ok === false ? 'set.hotkey.busy' : null);
  return { id: which, kind: 'hotkey', label: which === 'hotkey' ? 'set.hotkey' : 'set.hotkeyNew', value: accelLabel(ui[which]), accel: ui[which], recording: rec, disabled: false, warn: !!warn,
    note: rec ? 'set.hotkey.recording' : warn ?? (which === 'hotkey' ? 'set.hotkey.hint' : 'set.hotkeyNew.hint'), noteArgs: note?.args };
}

// ui = the store's ui; info = main's settingsInfo() ({ login, hotkey: { accel, ok }, version, preset, fullscreen,
// updates }) plus the renderer's own: recording (the hotkey row is listening), hotkeyNote ({ key, args }: main's answer)
export function rows(tab, ui, info = {}) {
  if (tab === 'general') return [
    { id: 'language', kind: 'choice', label: 'set.language', value: ui.language, ui: 'language', note: null, disabled: false,
      options: [opt('auto', 'set.lang.auto'), opt('es', 'set.lang.es'), opt('en', 'set.lang.en')] },
    hotkeyRow(ui, info),
    hotkeyRow(ui, info, 'hotkeyNew'),
    toggle('login', 'set.login', info.login?.on, { ui: null, op: 'login', disabled: !info.login?.available, note: info.login?.available ? null : 'set.login.off' }),
    // stream w: auto closes on a landscape monitor only (shared/panel-rule.js closesOnBlur)
    { id: 'closeOnBlur', kind: 'choice', label: 'set.closeOnBlur', value: ['always', 'never'].includes(ui.closeOnBlur) ? ui.closeOnBlur : 'auto', ui: 'closeOnBlur', note: null, disabled: false,
      options: [opt('auto', 'set.cob.auto'), opt('always', 'set.cob.always'), opt('never', 'set.cob.never')] },
    toggle('notify', 'set.notify', ui.notify, { note: 'set.notify.note' }), // audit first item 13: says when it fires
    toggle('town', 'set.town', ui.town !== false, { note: 'set.town.help' }), // spec 2026-12-07 phase 2: the terminal's window alone
    // the island in the z-order (overlay.js islandTop): a window among the others, always on top, or a desktop widget
    { id: 'islandZ', kind: 'choice', label: 'set.islandZ', value: ['top', 'bottom'].includes(ui.islandZ) ? ui.islandZ : 'normal', ui: 'islandZ', note: 'set.islandZ.help', disabled: false,
      options: [opt('normal', 'set.z.normal'), opt('top', 'set.z.top'), opt('bottom', 'set.z.bottom')] },
    toggle('windowMode', 'set.windowMode', ui.windowMode, { note: 'set.windowMode.help' }),
    // stream l (e2): minutes without input or output before a terminal sleeps (main's 60 s sweep); default nunca
    { id: 'autoSleep', kind: 'choice', label: 'set.autoSleep', value: ui.autoSleep ?? 0, ui: 'autoSleep', note: 'set.autoSleep.help', disabled: false,
      options: AUTO_SLEEP.map((m) => opt(m, `set.sleep.${m}`)) },
    toggle('pasteWarn', 'set.pasteWarn', ui.pasteWarn !== false), // the paste confirm's "No volver a preguntar" undone here
    // r1: the summon hotkey goes back to the last terminal; may a waiting one (attn, never a listo) win over it
    { id: 'summonTo', kind: 'choice', label: 'set.summonTo', value: ui.summonTo === 'last' ? 'last' : 'attn', ui: 'summonTo', note: 'set.summonTo.help', disabled: false,
      options: [opt('attn', 'set.summon.attn'), opt('last', 'set.summon.last')] },
  ];
  if (tab === 'keys') return shortcutRows(ui, info);
  if (tab === 'island') return [
    // the island's size on its display (Task 27a's presets, applied by main and seen live); a custom size chooses none
    { id: 'islandSize', kind: 'choice', label: 'set.islandSize', value: info.preset ?? null, op: 'preset', note: null, disabled: false,
      options: ['chica', 'normal', 'grande', 'full'].map((p) => opt(p, `size.${p}`)) },
    { id: 'villagerSize', kind: 'choice', label: 'set.villagerSize', value: ui.villagerSize, ui: 'villagerSize', note: null, disabled: false,
      options: ['chico', 'normal', 'grande'].map((p) => opt(p, `set.vsize.${p}`)) },
    // Task 52 (stream G): the moment and season on the island; off = always day and summer. The hemisphere decides which
    // months are which season ('auto': the system's time zone), so it greys out with the ambience off
    toggle('ambience', 'set.ambience', ui.ambience !== false, { note: 'set.ambience.help' }),
    { id: 'hemisphere', kind: 'choice', label: 'set.hemisphere', value: ui.hemisphere ?? 'auto', ui: 'hemisphere', note: null, disabled: ui.ambience === false,
      options: [opt('auto', 'set.hemi.auto'), opt('south', 'set.hemi.south'), opt('north', 'set.hemi.north')] },
    // stream x: the world theme (shared/themes.js), only the implemented ones; the scene applies it live with a dissolve
    { id: 'theme', kind: 'choice', label: 'set.theme', value: THEME_IDS.includes(ui.theme) ? ui.theme : 'classic', ui: 'theme', note: null, disabled: false,
      options: THEME_IDS.map((t) => opt(t, `set.theme.${t}`)) },
    // the fullscreen watcher stopped (no koffi, a Win32 call failed): the row can't do anything (Task 29)
    toggle('hideFullscreen', 'set.hideFullscreen', ui.hideFullscreen, info.fullscreen === false ? { disabled: true, note: 'set.hideFullscreen.off' } : {}),
    toggle('motion', 'set.motion', ui.motion === false, { invert: true }),
    // the aging feature: villagers age with their session's context % (shared/aging.js)
    toggle('aging', 'set.aging', ui.aging !== false, { note: 'set.aging.help' }),
  ];
  // audit power item 18 (Windows Terminal's basics): the xterm rows apply live; the shell and claude's arguments are for the
  // terminals made from now on. info.fonts / info.shells: what main found on this PC. The arguments box carries no value
  // (the renderer keeps what's typed, as the feedback page does: a redraw would drop the caret); rawOptions: font names
  if (tab === 'terminal') {
    const shells = SHELL_CHOICES.filter((s) => s === 'auto' || (info.shells ?? []).includes(s));
    return [
      { id: 'termFont', kind: 'choice', label: 'set.termFont', value: FONTS.includes(ui.termFont) ? ui.termFont : FONTS[0], ui: 'termFont', note: null, disabled: false, rawOptions: true,
        options: (info.fonts?.length ? info.fonts : FONTS.slice(0, 1)).map((f) => opt(f, f)) },
      { id: 'fontSize', kind: 'stepper', label: 'set.fontSize', value: ui.fontSize, ui: 'fontSize', min: 8, max: 32, step: 1, note: null, disabled: false },
      { id: 'cursorStyle', kind: 'choice', label: 'set.cursorStyle', value: CURSORS.includes(ui.cursorStyle) ? ui.cursorStyle : 'block', ui: 'cursorStyle', note: null, disabled: false,
        options: CURSORS.map((c) => opt(c, `set.cursor.${c}`)) },
      toggle('cursorBlink', 'set.cursorBlink', ui.cursorBlink),
      { id: 'scrollback', kind: 'choice', label: 'set.scrollback', value: SCROLLBACK.includes(ui.scrollback) ? ui.scrollback : 5000, ui: 'scrollback', note: 'set.scrollback.note', disabled: false,
        options: SCROLLBACK.map((n) => opt(n, `set.scroll.${n}`)) },
      toggle('copyOnSelect', 'set.copyOnSelect', ui.copyOnSelect),
      { id: 'shell', kind: 'choice', label: 'set.shell', value: shells.includes(ui.shell) ? ui.shell : 'auto', ui: 'shell', note: 'set.shell.note', disabled: false,
        options: shells.map((s) => opt(s, `set.shell.${s}`)) },
      { id: 'claudeArgs', kind: 'input', label: 'set.claudeArgs', ui: 'claudeArgs', max: ARGS_MAX, note: 'set.claudeArgs.help', disabled: false },
    ];
  }
  if (tab === 'about') {
    const u = info.updates ?? {};
    return [
      text('version', 'set.version', { labelArgs: [info.version] }),
      updateRow(u),
      ...(u.status === 'available' && u.notes ? [text('notes', null, { text: u.notes })] : []),
      ...(u.off === 'portable' ? [] : [toggle('updates', 'set.updates', ui.updates, { disabled: u.off === 'dev' || u.off === 'auto' })]),
      { id: 'data', kind: 'button', label: 'set.data', button: 'set.open', op: 'data', note: null, disabled: false },
      { id: 'tips', kind: 'button', label: 'set.tips', button: 'set.tips.again', put: { tipsSeen: [] }, note: null, disabled: !ui.tipsSeen?.length },
      { id: 'feedback', kind: 'button', label: 'fb.about', button: 'fb.open', go: 'feedback', note: null, disabled: false },
      text('creditArt', 'set.credit.art'),
      text('creditFont', 'set.credit.font'),
      text('affiliation', 'set.affiliation', { muted: true }),
    ];
  }
  // the feedback page: the text boxes carry no value (the renderer keeps what's typed: a redraw while typing would drop the
  // caret); info.feedback = the last send: null | 'sending' | 'sent' | a failure reason (shared/feedback.js)
  if (tab === 'feedback') {
    const d = isDraft(ui.feedback) ? ui.feedback : emptyDraft(), s = info.feedback ?? null;
    return [
      text('fbTitle', 'fb.title'),
      { id: 'fbKind', kind: 'choice', label: 'fb.kind', value: d.kind, draft: 'kind', note: null, disabled: false, options: KINDS.map((k) => opt(k, `fb.kind.${k}`)) },
      { id: 'fbMessage', kind: 'textarea', label: 'fb.message', draft: 'message', max: MAX, note: null, disabled: false },
      { id: 'fbEmail', kind: 'input', label: 'fb.email', draft: 'email', max: EMAIL_MAX, note: null, disabled: false },
      { id: 'fbSend', kind: 'button', label: 'fb.privacy', button: 'fb.send', send: true, muted: true, disabled: false,
        note: s && `fb.${s}`, warn: !!s && s !== 'sending' && s !== 'sent', ok: s === 'sent' },
    ];
  }
  if (tab === 'routines') return routineList(info.routines ?? [], info.now ?? Date.now());
  if (tab === 'routine') return routinePage(info.routine ?? {}, info.groups ?? [], info.routineNote ?? null);
  if (tab === 'sound') return [
    toggle('muted', 'set.muted', ui.muted),
    { id: 'volume', kind: 'slider', label: 'set.volume', value: ui.volume, ui: 'volume', min: 0, max: 100, step: 5, note: null, disabled: false },
    toggle('muteFullscreen', 'set.muteFullscreen', ui.muteFullscreen),
    // audit power item 12: with 30 terminals a sound per finished one is noise; the default only sounds for a question
    { id: 'soundOn', kind: 'choice', label: 'set.soundOn', value: ui.soundOn === 'both' ? 'both' : 'attn', ui: 'soundOn', note: null, disabled: false,
      options: [opt('attn', 'set.soundOn.attn'), opt('both', 'set.soundOn.both')] },
  ];
  return [];
}

// a key on a value control -> its new value, or undefined (not this control's key: Up/Down walk the rows)
export function stepValue(row, key) {
  if (row.kind === 'choice') {
    const vs = row.options.map((o) => o.value), i = vs.indexOf(row.value);
    if (key === 'ArrowRight') return vs[(i + 1) % vs.length];
    if (key === 'ArrowLeft') return vs[(i - 1 + vs.length) % vs.length];
    if (key === 'Home') return vs[0];
    if (key === 'End') return vs.at(-1);
  }
  if (row.kind === 'slider' || row.kind === 'stepper') {
    const clamp = (v) => Math.max(row.min, Math.min(row.max, v));
    if (key === 'ArrowRight') return clamp(row.value + row.step);
    if (key === 'ArrowLeft') return clamp(row.value - row.step);
    if (key === 'Home') return row.min;
    if (key === 'End') return row.max;
  }
  return undefined;
}

// the row a key moves the focus to (rows don't wrap: the tab bar is above, nothing below), or null
export function nextStop(i, n, key) {
  if (key === 'ArrowDown') return Math.min(n - 1, i + 1);
  if (key === 'ArrowUp') return Math.max(0, i - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

// the volume slider: x on a track `width` wide -> 0..100 in steps of 5
export const volumeAt = (x, width) => Math.max(0, Math.min(100, Math.round((x / width) * 20) * 5));

// Opciones > Rutinas (spec 2026-12-10-routines): one row per routine (its name, when, how the last run went) and Crear.
// The words of a row's line are made here (the schedule's and the result's are i18n keys of their own)
export function lastOf(last, now) {
  if (!last) return tr('rt.never');
  const d = new Date(last.at), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = dayKey(d) === dayKey(new Date(now)) ? tr('rt.today', hm) : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}`;
  return last.line ? tr('rt.lastLine', day, tr(`rt.res.${last.result}`), last.line) : tr('rt.last', day, tr(`rt.res.${last.result}`));
}
function routineList(list, now) {
  return [
    text('rtIntro', 'rt.intro', { muted: true }),
    ...list.map((r) => ({ id: `rt-${r.id}`, kind: 'button', label: null, text: r.name, button: 'rt.edit', edit: r.id, disabled: false, muted: !r.on,
      note: r.on ? 'rt.row' : 'rt.rowOff', noteArgs: [scheduleOf(r, tr), lastOf(r.last, now)], warn: r.last?.result === 'error' })),
    { id: 'rtNew', kind: 'button', label: 'rt.new', button: 'rt.add', edit: 'new', disabled: list.length >= RT_MAX, note: list.length >= RT_MAX ? 'rt.err.full' : null, noteArgs: [RT_MAX] },
    text('rtOpen', 'rt.open', { muted: true }),
  ];
}
// the page edits a draft the renderer holds (d: { id?, name, cwd, group, prompt, when, days, time, mode, on }); the text
// boxes carry no value (a redraw while typing would drop the caret, as the feedback page's). note: { key, args, warn, ok }
// after a save, a run or a delete's first press
function routinePage(d, groups, note) {
  const sched = d.when !== 'manual', saved = !!d.id;
  const say = (k) => (note?.row === k ? { note: note.key, noteArgs: note.args ?? [], warn: !!note.warn, ok: !!note.ok } : {});
  return [
    text('rtTitle', saved ? 'rt.editTitle' : 'rt.newTitle'),
    { id: 'rtName', kind: 'input', label: 'rt.name', rdraft: 'name', max: RT_NAME_MAX, note: null, disabled: false },
    { id: 'rtCwd', kind: 'button', label: 'rt.cwd', text: d.cwd || null, button: 'rt.pick', pick: true, note: d.cwd ? null : 'rt.cwd.none', disabled: false },
    { id: 'rtGroup', kind: 'choice', label: 'rt.group', value: groups.some((g) => g.id === d.group) ? d.group : null, rdraft: 'group', note: null, disabled: false,
      options: [opt(null, 'rt.noGroup'), ...groups.map((g) => ({ value: g.id, label: g.name, raw: true }))] },
    { id: 'rtPrompt', kind: 'input', label: 'rt.prompt', rdraft: 'prompt', max: RT_PROMPT_MAX, note: 'rt.prompt.help', disabled: false },
    { id: 'rtWhen', kind: 'choice', label: 'rt.when', value: d.when, rdraft: 'when', note: null, disabled: false,
      options: ['manual', 'weekdays', 'daily', 'custom'].map((w) => opt(w, `rt.when.${w}`)) },
    // some days: the week's seven, each one on or off (kind 'days': several chosen at once)
    ...(d.when === 'custom' ? [{ id: 'rtDays', kind: 'days', label: 'rt.days', value: Array.isArray(d.days) ? d.days : [], rdraft: 'days', note: null, disabled: false,
      options: WEEK.map((n) => opt(n, `rt.day.${n}`)) }] : []),
    { id: 'rtTime', kind: 'input', label: 'rt.time', rdraft: 'time', max: 5, note: 'rt.time.help', disabled: !sched },
    { id: 'rtMode', kind: 'choice', label: 'rt.mode', value: RT_MODES.includes(d.mode) ? d.mode : 'claude', rdraft: 'mode', disabled: false,
      note: `rt.mode.${RT_MODES.includes(d.mode) ? d.mode : 'claude'}Note`, warn: d.mode === 'mine', options: RT_MODES.map((m) => opt(m, `rt.mode.${m}`)) },
    toggle('rtOn', 'rt.on', d.on !== false, { ui: null, rdraft: 'on', note: sched ? null : 'rt.on.manual' }),
    { id: 'rtSave', kind: 'button', label: null, button: 'rt.save', save: true, note: null, disabled: false, ...say('rtSave') },
    ...(saved ? [
      { id: 'rtRun', kind: 'button', label: null, button: 'rt.run', run: true, note: null, disabled: false, ...say('rtRun') },
      ...(sched ? [{ id: 'rtSkip', kind: 'button', label: 'rt.skip.help', button: 'rt.skip', skip: true, note: null, disabled: false, muted: true, ...say('rtSkip') }] : []),
      { id: 'rtDelete', kind: 'button', label: null, button: note?.row === 'rtDelete' ? 'rt.deleteSure' : 'rt.delete', del: true, note: null, disabled: false, ...say('rtDelete') },
    ] : []),
    { id: 'rtBack', kind: 'button', label: null, button: 'rt.back', go: 'routines', note: null, disabled: false },
  ];
}

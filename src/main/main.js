import { app, BrowserWindow, Menu, ipcMain, clipboard, dialog, nativeImage, screen, session, powerMonitor, globalShortcut, Notification, shell, systemPreferences } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, save, newId, setPlace, freeSite, freePlot, townFull } from './store.js';
import { record as recordProject, hide as hideProject } from '../shared/projects.js';
import { scan as scanProjects, dirsFor } from './projects.js';
import { writeHookSettings, startHookServer } from './hooks.js';
import { readContext, burst } from './context.js';
import { createCards, placeCard, fontOf, FONT, BG } from './card.js';
import * as wtree from './worktree.js';
import { autocompactOf } from '../shared/aging.js';
import { createPtyManager, detectClaude, freshPath, claudeVersion, isOld, MIN_CLAUDE, detectShells } from './pty.js';
import { parseClaudeArgs, fontsIn } from '../shared/term-opts.js';
import { applyPatch } from './patch.js';
import { resolveLink, isExec, isUnc } from './open.js';
import { islandOptions, adoptIsland, islandTop, zOf, meets, geometry, forRenderer, placeFor, dropPlace, shapeOf, setRect, clampInto, fakeDisplays, NEED0, nudgeFor, placeKey } from './overlay.js';
import { reconcile, defaultPlace, stepPreset, key as keyOf, SIZES } from './placement.js';
import * as win32 from './win32.js';
import { isFullscreen, watch as watchFullscreen } from './fullscreen.js';
import { createUpdates, updatedTo, freeInstallDir, RELEASES_URL } from './updates.js';
import { validAccel } from '../shared/accel.js';
import * as menus from './menus.js';
import { nextGroup, nextOrder, deleteGroupError, afterDelete } from '../shared/groups.js';
import { reduce, RESUME_FAILED } from '../shared/reducer.js';
import { toastText, sayOf } from '../shared/signals.js';
import { ordered, firstAttn, label, queue, blocking, needs } from '../shared/order.js';
import { createTray } from './tray.js';
import { summon as summonSteps, newSteps } from './summon.js';
import { runAuto, sceneSeed, growSeed, navSeed, cardSeed, GEO_DISPLAYS, PAN_DISPLAYS } from './auto.js';
import { setLang, resolveLang, t as tr } from '../shared/i18n.js';
import { send as sendFeedback, FEEDBACK_URL } from '../shared/feedback.js';
import { pushClosed, sleepDue, quitAsk, validCount } from '../shared/life.js';
import { check as checkRoutine, nextDue, dayKey, runArgs, previous as previousRun, passedKey, MAX as ROUTINES_MAX } from '../shared/routines.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const AUTO = process.env.ALDEA_AUTO === '1';
// ALDEA_LOG=1: the event log outside AUTO (the notebook gate). ALDEA_DEVTOOLS=1: detached DevTools (it takes focus).
const LOG_ON = process.env.ALDEA_LOG === '1';
const DEVTOOLS = process.env.ALDEA_DEVTOOLS === '1';
// AUTO phase 2 boots on the aldea.json phase 1 left in the log dir (restore across boots, auto.js)
const PHASE2 = AUTO && process.env.ALDEA_AUTO_PHASE === '2';
// AUTO scene phase (the visual review gate) and perf phase (its cost alone): boot on a fixed village of 4 groups and 9 shells
const SCENE = AUTO && ['scene', 'perf', 'life', 'motion', 'themes', 'aging'].includes(process.env.ALDEA_AUTO_PHASE);
// ALDEA_AUTO_REAL=1 (Task 30 Step 5): AUTO without its protections, a really topmost, transparent window over the desktop,
// to measure its cost. It takes focus and covers the screen: only on the machine ALDEA_REAL_HOST names (the notebook),
// refused when it's unset or names another host
const REAL = AUTO && process.env.ALDEA_AUTO_REAL === '1';
if (REAL && os.hostname().toUpperCase() !== (process.env.ALDEA_REAL_HOST || '').toUpperCase()) { console.error(`ALDEA_AUTO_REAL refused on ${os.hostname()}: ALDEA_REAL_HOST must name this machine`); process.exit(2); }
// AUTO English phase: boots on { ui: { language: 'en' } }, so the setting (not the pin) decides the language
const EN = AUTO && process.env.ALDEA_AUTO_PHASE === 'en';
// AUTO settings phase 2 (Task 33a): boots on the aldea.json the settings phase saved (seed-settings.json in the log dir)
const SETTINGS2 = AUTO && process.env.ALDEA_AUTO_PHASE === 'settings2';
// AUTO pins the language (the driver's text asserts are Spanish): ALDEA_LANG, else es; the English phase and the settings
// round trip never pin (their language is the saved setting)
const LANG_PIN = AUTO && !EN && !SETTINGS2 ? process.env.ALDEA_LANG || 'es' : null;
// AUTO geometry phase: fixed fake displays unless ALDEA_FAKE_DISPLAY says otherwise (auto.js)
const GEO = AUTO && process.env.ALDEA_AUTO_PHASE === 'geo';
// AUTO shots phase (Task 27a's visual gate) and gate phase (Task 69's): the scene phase's town (the author's 4 groups, 9 shells)
// on the geo phase's displays
const SHOTS = AUTO && ['shots', 'gate', 'pan'].includes(process.env.ALDEA_AUTO_PHASE);
// AUTO pan phase (stream v): the same town on its own displays (auto.js PAN_DISPLAYS)
const PANP = AUTO && process.env.ALDEA_AUTO_PHASE === 'pan';
// AUTO grow phase (Task 68): the author's 4 groups with no terminal, the driver opens them one by one
const GROW = AUTO && process.env.ALDEA_AUTO_PHASE === 'grow';
// AUTO first-run phase (Task 34): a fresh first run, the welcome card and the tips
const FIRST = AUTO && process.env.ALDEA_AUTO_PHASE === 'first';
// AUTO life2 phase (stream l, "no perder trabajo"): a fresh first run that boots on a corrupt aldea.json (its placa)
const LIFE2 = AUTO && process.env.ALDEA_AUTO_PHASE === 'life2';
// AUTO nav phase (stream n): 8 groups, 34 dormant shells and loose ones (auto.js navSeed): the switcher, Ctrl+Tab, the strip
const NAV = AUTO && process.env.ALDEA_AUTO_PHASE === 'nav';
// AUTO notify phase (stream s): a fresh first run on the geo displays: sound, toasts, Opciones > Terminal, the welcome card
const NOTIFY = AUTO && process.env.ALDEA_AUTO_PHASE === 'notify';
// the stage window (the smoothness spec §3.3, P2; its gate passed 2026-11-28): the window is the island monitor's work
// area and the clip is the content, so changes inside the monitor need no setBounds. ALDEA_STAGE=0: today's tight window
const STAGE = process.env.ALDEA_STAGE !== '0';
// Claude Code's official install guide (Task 34, checked 2026-11-27: docs.claude.com's old setup page 301s here). The only
// URL the welcome card opens: the renderer never passes one
const INSTALL_URL = 'https://code.claude.com/docs/en/setup';
// the README's hooks section (stream l: "Villagent no recibe los estados de Claude"), in the UI's language
const HOOKS_HELP = { es: 'https://github.com/facuga7van/villagent#c%C3%B3mo-sabe-qu%C3%A9-hace-claude-hooks', en: 'https://github.com/facuga7van/villagent#how-it-knows-what-claude-is-doing-hooks' };
// the villager's height in art px (overlay spec §5): the preset floor is computed with it
const FIGURE_H = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', 'manifest.json'), 'utf8')).human.figureH;

// ---- synchronous top-level setup (before any await) ----
// AUTO: temp userData so the real aldea.json is untouched. Before the lock: the lock is per userData.
if (AUTO) {
  // Chromium still holds files in userData when shutdown() deletes it: what stays behind goes on the next AUTO start.
  // ponytail: two AUTO runs at once would delete each other's unlocked files; never done
  for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('aldea-auto-')) try { fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true }); } catch {}
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-auto-')));
}
// before any window: Windows ties toasts and taskbar grouping to it (frozen: a published build's shortcut carries it)
app.setAppUserModelId('ar.facu.villagent');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
if (AUTO) {
  // ponytail: test-mode only, so an occluded window keeps painting for capturePage
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  // the review gate's 125% run (a display scale the test machine may not have)
  if (process.env.ALDEA_DSF) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ALDEA_DSF);
}

const USER = app.getPath('userData');
const FILE = path.join(USER, 'aldea.json');
const HOOKS_DIR = path.join(USER, 'hooks');
const LOGDIR = process.env.ALDEA_LOGDIR || USER;
fs.mkdirSync(LOGDIR, { recursive: true });
const LOG = path.join(LOGDIR, 'events.log');
// ponytail: the event log (keystrokes included) is written only in AUTO or with ALDEA_LOG; add rotation if it ever runs always
const log = AUTO || LOG_ON ? (s) => fs.appendFileSync(LOG, `${Date.now()} ${s}\n`) : () => {};
const logErr = (s) => { log(s); console.error(s); };

// AUTO never touches the author's clipboard (the spike overwrote it 3 times)
let fakeClip = '';
const clip = AUTO
  ? { readText: async () => fakeClip, writeText: async (s) => { fakeClip = s; }, has: async () => false, read: async () => [] }
  : clipboard;

let data;              // aldea.json contents
const live = new Map(); // id -> reducer record, one per terminal (dormido until woken)
const spawned = new Map(); // id -> { nonce, resumed, started }: the live spawn of each PTY
// win = the terminal's own window (spec 2026-12-07-terminal-window): it loads the page, owns the JS and is the app's;
// isle = the island's window, the page's window.open child (overlay.js adoptIsland); ov = the island's setters' door
let win = null, isle = null, hook = null, pending = 0, saveTimer = null, closing = false, lang = 'es';
// no island window (not yet opened, or gone with a crash): the door does nothing and says the island is plain overlay
const NO_ISLAND = { hit() {}, rearm() {}, takeFocus() {}, move() {}, shape() {}, veil() {}, fadeOut: (_ms, done) => done(), releaseFocus() {}, setMode() {},
  mode: () => 'overlay', ignoring: () => true, remember() {}, releasedAgo: () => Infinity, hideOverlay() {}, showOverlay() {}, isHidden: () => false,
  hiddenFor: () => false, withFocus: (fn) => fn(), onTop() {}, raise() {} };
let ov = NO_ISLAND;
const ISLAND = 'villagent-island'; // the page's window.open name (renderer/island.js)
const islandOk = () => !!isle && !isle.isDestroyed();
// the overlay's geometry (Task 23a): the renderer's need (its layout's minWidth/minHeight, logical px; a constant until
// the first report), the fake displays (AUTO only), the last geometry sent
let need = { ...NEED0 }, fake = null, geo = null, lastG = null, screenTimer = null;
// Task 68: where the box sits off its place's spot after it grew toward the side the town grows (overlay.nudgeFor)
let nudge = null;
// the renderer's panel (the terminal's window: open = shown by the page), cached: main can't ask it. Task 28a reads it
let panelState = { open: false, active: null, focused: false, closing: false };
// another app fullscreen on the island's monitor (Task 29). AUTO never probes the real screen (a real fullscreen app on
// the test monitor broke the reference game's self-test): the value is ALDEA_FS at boot, then the driver's __t.fs()
let fsWatch = null, fsInjected = process.env.ALDEA_FS === '1';
let framing = false; // the island's size frame is on screen (Task 27b): the window spans the work area
const menuQueue = []; // AUTO only: the driver's canned menu choices (a native menu can't be clicked by sendInputEvent)
const pickQueue = []; // AUTO only: the driver's canned folder for Opciones > Rutinas' Elegir carpeta
const confirmQueue = []; // AUTO only: the driver's canned confirm answers (empty = yes: AUTO never asks)
// the global hotkeys and whether Windows gave them to us (the settings rows read them): summon (Task 28a) and a new
// terminal where the last active one is (groups design 4.A)
const keys = { hotkey: { accel: '', ok: true }, hotkeyNew: { accel: '', ok: true } };
// the toasts (Task 28b; stream s): one per kind ('attn', 'update'), kept alive until clicked or closed (a collected one loses
// its click handler) and replaced by the next of its kind; how many attn ones fired (the driver's count: AUTO shows none);
// the balloon's click; the last toast's click (AUTO: the driver's stand-in for a person clicking it)
const toasts = new Map();
let notified = 0, balloonClick = null, lastToastClick = null;
// when a person last asked for the island from outside it (hotkey, tray, a toast): within 500 ms the panel's focus may be
// forced past Windows' foreground lock (overlay.takeFocus); a delayed or programmatic open never is
let userAt = 0;
const userNow = () => { userAt = Date.now(); };
const fresh = () => Date.now() - userAt < 500;
// stream l: the corrupt aldea.json's copy (load's info.bad, the placa at boot); "no hooks" said once this run
const loadInfo = {};
let hooksWarned = false;

const send = (ch, p) => win && !win.isDestroyed() && win.webContents.send(ch, p);
const term = (id) => data.terminals.find((t) => t.id === id);
// compactions: the aging feature's count, kept on the terminal record (it survives a restart; a new session id resets it)
// sid: the conversation the count belongs to (the reducer resets it when a /resume brings another one)
const record = (t) => ({ id: t.id, kind: t.kind, state: 'dormido', tool: null, error: null, since: Date.now(), ...(t.compactions ? { compactions: t.compactions } : {}), ...(t.sessionId ? { sid: t.sessionId } : {}) });
const withAlive = (s) => ({ ...s, alive: ptys.has(s.id) });

function saveNow(retry = true) {
  clearTimeout(saveTimer); saveTimer = null;
  // a Windows EPERM/EBUSY on the rename leaves the old file intact: retry once, then the next change retries
  try { save(FILE, data); } catch (e) {
    logErr(`save-error ${e.code || e.message}`);
    if (retry && !closing) saveTimer = setTimeout(() => saveNow(false), 1000);
  }
}
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }

// the tray's number and the taskbar's flash: what blocks (a "!", an error); the ✓ ones only in the tray's tooltip
let pendingDone = 0;
function updatePending(force = false) {
  const all = [...live.values()], n = blocking(all), done = all.filter((s) => needs(s) === 2).length;
  if (n === pending && done === pendingDone && !force) return;
  const grew = n > pending;
  pending = n; pendingDone = done;
  refreshTray(); // its tooltip carries the count
  // the taskbar button: the terminal window's own while it shows, the anchor's while it is hidden (none in AUTO)
  const b = button();
  if (AUTO || !b) return;
  b.setTitle(n ? `Villagent (${n})` : 'Villagent');
  if (grew && !win.isFocused()) b.flashFrame(true);
}
const button = () => { const b = win && !win.isDestroyed() && win.isVisible() ? win : anchor; return b && !b.isDestroyed() ? b : null; };

// ---- geometry (overlay spec §2, §4) ----
const displays = () => (fake ? { list: fake, primary: fake[0].id } : { list: screen.getAllDisplays(), primary: screen.getPrimaryDisplay().id });
const computeGeometry = (n = nudge, stage = STAGE, layout = data.layout) => { const { list, primary } = displays(); return geometry(layout, list, primary, need, { figureH: FIGURE_H, size: data.ui.villagerSize, font: data.ui.fontSize }, framing, n, !!data.ui.windowMode, stage); };
const fmt = (r) => `${r.x},${r.y},${r.width}x${r.height}`;
// fake displays: the log keeps the fake rect, the real window stays on the real screen: the primary when it fits whole,
// else the first real display it fits (a vertical fake on a real vertical monitor: its shots aren't cut), else the primary
function target(g) {
  if (!fake) return g.want;
  const primary = screen.getPrimaryDisplay();
  const fits = [primary, ...screen.getAllDisplays()].find((d) => d.workArea.width >= g.want.width && d.workArea.height >= g.want.height);
  return clampInto(g.want, (fits ?? primary).workArea);
}

// the window around the island and the biggest panel, verified, logged and sent. Never saves (screen events call it).
// Not during an island drag (it would put the window back where the drag started): the drop applies it
// The stage (spec §3.3): a change inside the monitor needs no setBounds; the renderer animates it, and the clip is the
// union of before and after until the longest transition lands (DUR.long, plus the margin of a slowed frame), then the
// final one. The rare re-rect (another monitor, out of window mode) hides behind an opacity veil until the renderer
// laid the new geometry out (its 'staged', or 500 ms): never a frame of the old layout in the new rect (spec §3.2(b))
let union = null, unionTimer = 0;
function applyGeometry() {
  if (drag) return null;
  const g = computeGeometry(), prev = lastG;
  const want = target(g), moves = g.stage && islandOk() && !sameRect(isle.getBounds(), want);
  if (moves) veil(true);
  const got = islandOk() ? setRect(isle, want) : null;
  const was = ov?.mode();
  // spec §2, §6: a full-screen island is not on top (apps cover it); so is any size with ui.windowMode, the transparency
  // fallback (Task 33a: ~5% of GPUs paint a transparent window gray or black, electron#40515): opaque, no click-through.
  // A full island without it is transparent around the island and passes clicks through there (stream u)
  ov.setMode(g.window ? 'window' : 'overlay', { through: !g.opaque });
  if (was !== ov.mode()) sendReasons(); // window mode drops the fullscreen reason (overlay.setMode)
  log(`geometry want=${fmt(g.want)} got=${got ? fmt(got) : 'none'}`);
  lastG = g;
  const clip = clipOf(g);
  if (g.stage && prev?.stage && !moves && !reducedMotion() && JSON.stringify(clipOf(prev)) !== JSON.stringify(clip)) {
    union = [...(union ?? clipOf(prev)), ...clip];
    ov?.shape(union, g.scaleFactor);
    clearTimeout(unionTimer);
    unionTimer = setTimeout(() => { union = null; reshape(); }, 420);
  } else { union = null; clearTimeout(unionTimer); ov?.shape(clip, g.scaleFactor); } // after the bounds: the clip is relative to the window
  geo = forRenderer(g);
  send('geometry', geo);
  restack();
  if (moves) { veilFor = geo; veilTimer = setTimeout(() => veil(false), 500); }
  return g;
}
const sameRect = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 1);
let veilFor = null, veilTimer = 0;
function veil(on) {
  clearTimeout(veilTimer);
  if (!on && veilFor) log(`staged${veilFor === true ? ' timeout' : ''}`);
  veilFor = on ? true : null;
  ov?.veil(on, { fade: !on && veilFade });
  if (!on) veilFade = false;
}
// display-added / -removed / -metrics-changed come in bursts (a dock, a scale change)
function onScreen() { clearTimeout(screenTimer); screenTimer = setTimeout(() => { if (win && !win.isDestroyed()) { applyGeometry(); refitTerm(); } refitCards(); ov?.onTop(); }, 200); }
// F24: Windows drops the island's mouse hook (setIgnoreMouseEvents forward) without a word when main's thread stalls
// (a blocking spawn, the disk at login): the island stays click-through, nothing hovers or drags. A late tick = a stall
let lagAt = Date.now();
// never mid-drag (it needs the mouse) nor in AUTO (a loaded test machine stalls: its hover checks would flake)
if (!AUTO) setInterval(() => { const now = Date.now(); if (now - lagAt > 600 && !drag) ov.rearm('stall'); lagAt = now; }, 200);

// the renderer's only way to change a place (presets, custom size, panel size): the whole place goes to r.key
function placeIpc(partial) {
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) return { error: tr('err.badPlace') };
  const { r } = computeGeometry();
  setPlace(data, r.key, placeFor(r, partial));
  saveNow();
  applyGeometry();
  return geo;
}

// ---- the island drag (overlay spec §4, Task 25; paced by the renderer: the smoothness spec §5.1) ----
// The renderer says when it starts (4 px past a press on island ground or the title bar; offset = that press, relative
// to the window), then sends one `dragTick` per frame the pointer moved in (rAF: vsync-paced, never a 16 ms timer
// beating against 144 Hz), and when it ends. Each tick moves the window to the cursor with setPosition only (plan review
// 20: a setBounds per tick fights Windows' DPI resize across monitors). The drop stores the place on the display under
// the island, exactly where it was dropped (no magnet, feedback F2), then the full applyGeometry (size and scale for that
// display, verified). AUTO: the driver's cursor (drag.to), and move() only logs
let drag = null, autoCursor = null;
const cursor = () => (AUTO && !REAL ? autoCursor : screen.getCursorScreenPoint()); // REAL: the real one (the motion phase's probe)
// main's own ramps follow the system's "Animation effects" and ui.motion (spec §3.5)
const reducedMotion = () => data?.ui.motion === false || !!systemPreferences.getAnimationSettings?.().prefersReducedMotion;
function dragStart(offset) {
  const ok = (v) => Number.isFinite(v) && Math.abs(v) <= 100000;
  // a full island has nowhere to go; a window-mode one at another size moves like the overlay (frameless: no title to drag)
  if (drag || !islandOk() || lastG?.full || !ok(offset?.x) || !ok(offset?.y)) return;
  const g = computeGeometry();
  // the stage (spec §5.1 P2): inside the monitor the window never moves, the page follows the pointer (the renderer);
  // box = the stage's rect: a cursor out of it carries the window across (carry())
  drag = { offset: { x: offset.x, y: offset.y }, island: g.island, at: null, timer: 0, stage: !!g.stage, box: g.want };
  // the clip is in the old display's physical px (Chromium scales it once, when set): crossing to another DPI would cut
  // the island, so no clip at all until the drop
  ov.shape([], g.scaleFactor);
  log(`drag start ${offset.x},${offset.y}`);
  // the failsafe for a release the renderer never sent (pointer lost; blur never fires for a non-focusable window): it
  // only checks the button, it never moves the window
  if (!AUTO || REAL) drag.timer = setInterval(() => { if (!win32.leftButtonDown()) dragEnd(); }, 100);
}
// the island's rect if the window's top-left were at `at`, and where a drop there would put it
const dropAt = (d) => {
  const { list, primary } = displays(), i = d.island;
  return dropPlace(data.layout, list, primary, { x: d.at.x + i.x, y: d.at.y + i.y, width: i.width, height: i.height });
};
function dragTo(pt) {
  if (!drag) return;
  if (!islandOk()) return dragEnd();
  if (!Number.isFinite(pt?.x) || !Number.isFinite(pt?.y)) return;
  const x = Math.round(pt.x - drag.offset.x), y = Math.round(pt.y - drag.offset.y);
  if (drag.at?.x === x && drag.at?.y === y) return;
  drag.at = { x, y };
  if (!drag.stage) ov.move(x, y);
  else if (!inside(pt, drag.box)) carry();
}
const inside = (p, r) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
// the cursor left the stage's monitor mid-drag: the window becomes the tight island + panel rect again, where the island
// shows now, behind the veil (the renderer lays it out first: spec §3.2(b)), and is carried as before; the drop re-stages
function carry() {
  const d = drag, gt = computeGeometry(nudge, false), dx = d.at.x - d.box.x, dy = d.at.y - d.box.y;
  d.offset = { x: d.offset.x - (gt.want.x - d.box.x), y: d.offset.y - (gt.want.y - d.box.y) };
  d.island = gt.island; d.stage = false;
  log('drag carry');
  veil(true);
  setRect(isle, target({ want: { ...gt.want, x: gt.want.x + dx, y: gt.want.y + dy } }));
  send('geometry', forRenderer(gt));
  veilFor = true; veilTimer = setTimeout(() => veil(false), 500);
  d.at = { x: gt.want.x + dx, y: gt.want.y + dy };
}
function dragEnd() {
  if (!drag) return;
  const d = drag;
  clearInterval(d.timer);
  drag = null;
  if (!islandOk()) return; // closing: nothing to place or tell
  // click-through again until the renderer re-decides at the pointer: a renderer that hung mid-drag leaves no dead zone
  // once the button is up (main's failsafe ends the drag)
  ov.rearm('drag end');
  const p = d.at && dropAt(d); // never moved: nothing to store
  if (p) { setPlace(data, p.key, p.place); saveNow(); }
  log(`drag end ${p ? `${p.key} ${p.place.docked ? `docked ${p.edge}` : `${p.place.x},${p.place.y}`}` : 'still'}`);
  applyGeometry(); // the clip comes back too
  // an in-stage drop: the renderer lands the island from where it shows (a drop past the work area: back inside):
  // the whole stage stays in the clip while it does
  if (d.stage && lastG?.stage) {
    union = [{ x: 0, y: 0, width: lastG.want.width, height: lastG.want.height }];
    ov.shape(union, lastG.scaleFactor);
    clearTimeout(unionTimer); unionTimer = setTimeout(() => { union = null; reshape(); }, 420);
  }
  send('magnet', { edge: null, drop: true }); // the renderer's first-drag tip (app.js); no edge: no magnet (F2)
}

// "Mover a" and "Volver al lugar por defecto" (island menu): that display's own place (or the default), then the full
// geometry. Saved: a user action
function placeOn(id, reset) {
  const { list, primary } = displays(), d = list.find((x) => x.id === id);
  if (!d) return;
  const r = reconcile({ ...data.layout, display: keyOf(d) }, list, primary);
  setPlace(data, r.key, placeFor(r, reset ? defaultPlace() : {}));
  saveNow();
  // a person's move (spec §5.10): out in 80 ms, the re-stage behind the veil, in again in 140 ms once the renderer drew it
  // (a move inside the monitor: in again at once, the stage animates it). Reduced motion: the veil alone
  if (reducedMotion() || !islandOk()) { applyGeometry(); return; }
  ov.fadeOut(80, () => { veilFade = true; applyGeometry(); if (!veilFor) { veilFade = false; ov.veil(true); ov.veil(false, { fade: true }); } });
}
let veilFade = false;

function apply(id, ev) {
  if (!live.has(id)) return;
  const prev = live.get(id);
  const next = reduce(prev, ev, { now: Date.now(), isActive: data.ui.active === id, windowFocused: !!win?.isFocused() });
  if (next !== prev) commit(id, next);
}
// a terminal's new record: stored, logged, sent, counted (the AUTO driver's fake states come through here too)
function commit(id, next) {
  const prev = live.get(id);
  live.set(id, next);
  // the aging feature: the compaction count goes to the terminal record (saved): resumed sessions keep it
  const tr0 = term(id);
  if (tr0 && (next.compactions ?? 0) !== (tr0.compactions ?? 0)) { if (next.compactions) tr0.compactions = next.compactions; else delete tr0.compactions; scheduleSave(); }
  if (!next.compacting && spawned.get(id)?.compactTimer) { clearTimeout(spawned.get(id).compactTimer); spawned.get(id).compactTimer = null; }   // ended: its 10 min guard too
  if (next.state !== prev?.state && spawned.get(id)?.routineEnd) spawned.get(id).routineEnd = false; // a run's end toasts once
  if (spawned.get(id)?.routine && next.state !== prev?.state) routineState(id, spawned.get(id), next);
  if (needs(next) != null && (needs(prev) == null || next.state !== prev.state)) notify(id);
  log(`state ${id} ${next.state}`);
  send('state', withAlive(next));
  if (next.state !== prev?.state || next.tool !== prev?.tool || next.say !== prev?.say) cards.send(id, { state: cardState(next) });
  updatePending();
}

function onEvent(id, name, p, nonce) {
  const s = spawned.get(id);
  if (!s || s.nonce !== nonce) { log(`hook-stale ${id} ${name}`); return; } // a killed process (restart) or a dead one
  const extra = name === 'UserPromptSubmit' ? ` ${JSON.stringify(p.prompt)}` : name === 'SessionStart' ? ` ${p.source} ${p.session_id}` : '';
  log(`hook ${id} ${name} ${p.tool_name ?? p.notification_type ?? ''}${extra}`);
  const t = term(id);
  // session_id changes with /clear and /compact: the last one is what --resume uses
  if (name === 'SessionStart') s.started = true;
  s.hooked = true; // stream l: hooks reach us (the "no hooks" notice's timer stands down)
  if (name === 'SessionStart' && t && typeof p.session_id === 'string' && p.session_id !== t.sessionId) { t.sessionId = p.session_id; scheduleSave(); }
  if (name === 'SessionStart' && typeof p.model === 'string') s.model = p.model; // "[1m]" in it sizes the window (aging.js)
  apply(id, { type: 'hook', name, payload: p });
  if (p.agent_id) return;
  // the aging feature: a compaction that never says it ended (a crash, a missed hook) stops counting after 10 min
  if (name === 'PreCompact') { clearTimeout(s.compactTimer); s.compactTimer = setTimeout(() => apply(id, { type: 'compactEnd' }), 10 * 60e3); }
  // the reply card: also the text Claude wrote before a tool call, while its card is open (a long tool would hide it)
  if ((CTX_EVENTS.has(name) || (name === 'PreToolUse' && cards.has(id))) && typeof p.transcript_path === 'string') contextSoon(id, s, p.transcript_path);
}

// the aging feature: the context % from the transcript's tail (main/context.js), at most once per 1.5 s per terminal, after
// the burst (the transcript is written asynchronously: it lags the hook a little). An event while one is pending (or being
// read) reads once more after it: the last reply of a burst, a PostCompact right after SessionStart compact. A file that
// hasn't grown is never read again. Not SubagentStop: a subagent's end never changes the main conversation's context
const CTX_EVENTS = new Set(['Stop', 'PostToolUse', 'PostToolUseFailure', 'PostCompact', 'SessionStart']);
function contextSoon(id, s, file) {
  s.transcript = file;
  s.ctxKick ??= burst(async () => {
    // the 100 %: the env var, else --autocompact in the claude arguments, else the settings (read only, asynchronously,
    // only when those two don't decide; the user's in the Claude config folder claude itself gets: CLAUDE_CONFIG_DIR
    // passes through to it, pty.js). ALDEA_CLAUDE_SETTINGS_DIR: AUTO's own folder, never the developer's real settings
    const f = s.transcript, flag = autocompactOf(parseClaudeArgs(data.ui.claudeArgs ?? '').args ?? []);
    const dir = process.env.ALDEA_CLAUDE_SETTINGS_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    // the reply card (card.js): with a card open, its reply too; a file that hasn't grown is read again only when the
    // reply main holds isn't from it (the card just opened)
    const reply = cards.has(id), fresh = s.ctxFile === f && (!reply || (s.reply?.file === f && s.reply.size === s.ctxSize));
    const r = await readContext(f, process.env, { hint: s.model, model: s.ctxModel, compactAt: flag ?? undefined, settings: { cwd: term(id)?.cwd, dir }, size: fresh ? s.ctxSize : undefined, reply, replyFrom: s.reply?.file === f ? s.reply.start ?? undefined : undefined });
    if (!r || spawned.get(id) !== s) return;
    s.ctxFile = f; s.ctxSize = r.size;
    if (r.same) return;
    if ('reply' in r) {
      // start: where its turn begins in the file (the next read starts there). Another file (/clear, a new session): the
      // card is told even when there's nothing to say yet (its old reply goes). A turn past 4 MB (incomplete) shows its
      // oldest line in reach, which moves as it grows: it is still the turn main held, so it keeps that key
      const was = s.reply, other = was?.file !== f, v = r.reply && { text: r.reply.text, key: r.reply.key };
      if (v && !r.reply.complete && !other && was?.value) v.key = was.value.key;
      s.reply = { value: v, file: f, size: r.size, start: r.reply?.start ?? null };
      if (other || v?.key !== was?.value?.key || v?.text !== was?.value?.text) { log(`card-reply ${id} ${v?.key ?? '-'} ${v?.text.length ?? 0}`); cards.send(id, { reply: v }); }
    }
    if (r.model) s.ctxModel = r.model;
    log(`context ${id} ${r.pct ?? '-'} ${r.tokens ?? '-'}/${r.window ?? '-'}`);
    apply(id, { type: 'context', pct: r.pct });
  }, 1500);
  s.ctxKick();
}

// stream l (d5): a claude that got an Enter and no hook at all within 15 s: Villagent can't see its states (an old Claude,
// disableAllHooks, a policy, a broken curl). Said once per run, on the island, with the README's hooks section
const HOOKS_MS = 15000;
function watchHooks(id, d) {
  const s = spawned.get(id);
  if (hooksWarned || !s || s.hooked || s.hookTimer || !d.includes('\r') || term(id)?.kind !== 'claude') return;
  s.hookTimer = setTimeout(() => {
    if (hooksWarned || spawned.get(id) !== s || s.hooked) return;
    hooksWarned = true;
    log(`hooks-missing ${id}`);
    send('notice', 'hooks');
  }, HOOKS_MS);
}

function onInput(id, d) {
  watchHooks(id, d);
  // a person typed in a routine run's terminal (an answer, a follow-up): it's theirs now, the next run never closes it
  const t = term(id);
  if (t?.routine && !t.routine.touched) { t.routine.touched = true; scheduleSave(); log(`routine touched ${id}`); }
  apply(id, { type: 'input' });
  // Ctrl+C with a selection is consumed by the renderer, so \x03 here is always an interrupt
  if (d === '\x1b' || d === '\x03') apply(id, { type: 'interrupt' });
}

function onExit(id, code) {
  const s = spawned.get(id);
  spawned.delete(id);
  clearTimeout(s?.compactTimer);
  // spec §5 flow 2: a --resume that dies before any SessionStart means the session is gone
  if (s?.resumed && !s.started && code !== 0) apply(id, { type: 'spawnError', message: RESUME_FAILED });
  else apply(id, { type: 'exit', code });
  send('exit', { id });
}

const ptys = createPtyManager({ send, onExit, onInput, log });
// a shell's real folder now (its prompt's OSC 9;9, pty.js), if it still exists; null = never said or gone
function liveCwd(id) {
  const c = ptys.info(id)?.cwd;
  try { return c && fs.statSync(c).isDirectory() ? c : null; } catch { return null; }
}

// argv: a routine run's own claude arguments (shared/routines.js runArgs), in place of the user's
function spawnTerm(t, cols, rows, resumeId, plain = false, argv = null) {
  let r;
  const nonce = newId('');
  try {
    // rewritten on EVERY spawn: the hook port is ephemeral and changes every launch
    const settingsPath = t.kind === 'claude' ? writeHookSettings(HOOKS_DIR, t.id, hook.port, nonce) : undefined;
    // stream s: the user's claude arguments, parsed again here (never trusted as stored), and the shell Opciones chose
    // (plain: the welcome card's install shell is always PowerShell, the command it types is PowerShell's)
    r = ptys.spawn(t.id, { kind: t.kind, cwd: t.cwd, cols, rows, settingsPath, resumeId, extra: argv ?? parseClaudeArgs(data.ui.claudeArgs ?? '').args ?? [], shell: plain ? 'auto' : data.ui.shell });
  } catch (e) { r = { error: e.message }; }
  if (r.ok) { spawned.set(t.id, { nonce, resumed: !!resumeId, started: false }); apply(t.id, { type: 'despertar' }); }
  else apply(t.id, { type: 'spawnError', message: r.error });
  return r;
}

// ---- the reply card (card.js; a user's need: read Claude's last reply while working in a browser) ----
// one window per terminal; its spot per terminal (else the last one), the reading size and the pin shared, all in ui
const cardTitle = (id) => { const t = term(id); return t ? label(t, ordered(data.groups, data.terminals)) : ''; };
const cardState = (r) => r && { state: r.state, tool: r.tool ?? null, say: r.state === 'attn' ? r.say ?? null : null };
const cards = createCards({
  BrowserWindow, preload: path.join(here, '..', 'card-preload.cjs'), page: path.join(here, '..', 'renderer', 'card.html'), auto: AUTO, log, w32: win32,
  fullscreen: (w) => { if (AUTO || !win32.available) return false; try { const p = win32.probe(win32.handle(w)); return isFullscreen(p, p.ours); } catch { return false; } },
  on: {
    bounds: (id, r) => {
      if (!term(id)) return;
      data.ui.cardBounds = { ...data.ui.cardBounds, [id]: r }; data.ui.cardLast = r;
      log(`card-bounds ${id} ${fmt(r)}`);
      scheduleSave();
    },
    closed: (id) => log(`card-closed ${id}`),
  },
});
// explicit = a person asked (menu, button, shortcut): an open card is shown and focused, a new one opens focused. Its
// reply: the one main holds right away, else a read now (the card shows the empty line meanwhile)
function openCard(id) {
  if (!term(id)) return { error: tr('err.noTerm', id) };
  const again = cards.has(id);
  const rect = again ? null : placeCard({ saved: data.ui.cardBounds?.[id], last: data.ui.cardLast, displays: screen.getAllDisplays(), primary: screen.getPrimaryDisplay().id, taken: cards.rects() });
  log(`card-open ${id}${again ? ' again' : ` ${fmt(rect)}`}`);
  try { cards.open(id, rect, { pinned: data.ui.cardPin !== false, title: cardTitle(id) }); } catch (e) { logErr(`card-error ${e.message}`); return { error: e.message }; }
  const s = spawned.get(id); // the read asks for the reply now that the terminal has a card
  if (s?.transcript && !(s.reply?.file === s.ctxFile && s.reply.size === s.ctxSize)) s.ctxKick(true);
  return { ok: true };
}
// a pinned card over a fullscreen app: every 300 ms, for each card, the island's own predicate (fullscreen.js) on THAT card's
// monitor (cards.cover drops and restores its topmost, never shows it). AUTO never probes the screen: the driver's __t.fs()
setInterval(() => {
  for (const id of cards.ids()) {
    let on = AUTO ? fsInjected : false;
    if (!AUTO && win32.available) try { const p = win32.probe(win32.handle(cards.win(id))); on = isFullscreen(p, p.ours); } catch {}
    cards.cover(id, on);
  }
}, 300).unref();
// the displays changed: each card back inside a work area (a monitor gone: the primary), as it is
const refitCards = () => { const all = screen.getAllDisplays(), primary = screen.getPrimaryDisplay().id; cards.refit((b) => placeCard({ saved: b, displays: all, primary })); };
const cardOf = (e) => { const id = cards.idOf(e.sender); return id && term(id) ? id : null; };
ipcMain.handle('card:init', (e) => {
  const id = cardOf(e);
  if (!id) return null;
  const s = spawned.get(id);
  return { lang, limits: FONT, font: fontOf(data.ui.cardFont), pinned: data.ui.cardPin !== false, title: cardTitle(id), state: cardState(live.get(id)),
    ...(s?.reply && s.reply.file === s.ctxFile ? { reply: s.reply.value } : !s?.transcript ? { reply: null } : {}) };
});
ipcMain.on('card:close', (e) => { const id = cardOf(e); if (id) cards.close(id); });
ipcMain.on('card:font', (e, n) => {
  const id = cardOf(e);
  if (!id || !Number.isFinite(n)) return;
  data.ui.cardFont = fontOf(n); scheduleSave();
  log(`card-font ${data.ui.cardFont}`);
  for (const x of cards.ids()) if (x !== id) cards.send(x, { font: data.ui.cardFont });
});
ipcMain.on('card:pin', (e, on) => {
  if (!cardOf(e)) return;
  data.ui.cardPin = !!on; scheduleSave();
  log(`card-pin ${on ? 1 : 0}`);
  cards.setTop(!!on); cards.broadcast({ pinned: !!on });
});
// open in the panel: the island back if it was hidden, its terminal active, the panel open with the keyboard
ipcMain.on('card:panel', (e) => {
  const id = cardOf(e);
  if (!id) return;
  userNow();
  log(`card-panel ${id}`);
  if (ov?.hiddenFor('tray')) setHidden('tray', false);
  send('summon', [`open:${id}`]);
});
ipcMain.on('card:copy', (e, text) => { if (cardOf(e) && typeof text === 'string' && text.length <= 1e6) { clip.writeText(text); log(`card-copy ${text.length}`); } });
// a link's Ctrl+click: http(s) only, asked first (its own window's async box; AUTO answers from the confirm queue), then
// the terminal links' own way out (AUTO logs it and never opens a browser)
ipcMain.on('card:link', async (e, url) => {
  const id = cardOf(e), w = id && cards.win(id);
  let u = null;
  try { u = new URL(String(url)); } catch {}
  if (!w || !u || !['http:', 'https:'].includes(u.protocol)) return;
  // the host on its own line (what decides where it goes), the rest cut; Cancel is the default (Enter never opens it)
  const rest = u.href.slice(u.origin.length), detail = `${u.host}\n${rest.length > 120 ? `${rest.slice(0, 120)}…` : rest}`;
  const yes = AUTO ? confirmQueue.shift() ?? true : (await dialog.showMessageBox(w, {
    type: 'question', buttons: [tr('card.linkOk'), tr('close.cancel')], defaultId: 1, cancelId: 1, message: tr('card.linkAsk'), detail,
  })).response === 0;
  log(`card-link-ask ${id} ${u.host}`);
  log(`card-link ${id} ${yes}`);
  if (yes) await linkOpen(id, { url: u.href });
});

// ---- IPC ----
const snapshot = () => ({
  groups: data.groups, terminals: data.terminals, layout: data.layout, ui: data.ui, routines: data.routines,
  states: [...live.values()].map(withAlive),
  build: Number(os.release().split('.')[2]) || 0, // the sandboxed preload can't require('os')
  auto: AUTO, // the renderer never plays a sound in AUTO
  lang, // resolved at boot: ui.language over the system locale
  art: process.env.ALDEA_ART || null, // 'missing': the scene draws its procedural stand-ins, as without the pack (Task 49)
  villageDebug: process.env.ALDEA_VILLAGE_DEBUG === '1', // Task 53: the village debug overlay (never DevTools)
  clock: process.env.ALDEA_NOW || null, // Task 52: the scene's clock fixed (ALDEA_NOW=2026-07-01T22:00), for the driver
  geometry: geo, // the island, the panel and the rest, relative to the window (Task 23a)
  hotkey: keys.hotkey, // { accel, ok }: a hotkey another program holds is said once on the island (Task 28a)
  hotkeyNew: keys.hotkeyNew,
  update: updateFace, // Task 35: an update found, downloading or ready: the tray shows its update face
  updatedTo: updated, // Task 35: the version this launch was updated to, announced once
  badConfig: loadInfo.bad ?? null, // stream l: aldea.json couldn't be read, this is the copy (a placa at boot)
  // the terminal's window shows already (a reload: the town switched on or off, a crash): the page opens its panel on it
  termShown: !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized(),
});

function wake(id, cols, rows) {
  const t = term(id);
  if (!t) return { error: tr('err.noTerm', id) };
  if (ptys.has(id)) return { ok: true };
  const r = spawnTerm(t, cols, rows, t.kind === 'claude' ? t.sessionId : null);
  // stream l (d5): a claude woken without a sessionId (its SessionStart never came) starts a new conversation: say so
  return r.ok && t.kind === 'claude' && !t.sessionId ? { ...r, noSession: true } : r;
}

function restart(id, cols, rows) {
  const t = term(id);
  if (!t) return { error: tr('err.noTerm', id) };
  ptys.kill(id); spawned.delete(id);
  t.sessionId = null; scheduleSave();
  return spawnTerm(t, cols, rows, null);
}

// Claude Code as spawn will find it (the welcome card's check, ALDEA_FAKE_CLAUDE included)
const claudeNow = () => (fakeClaude === 'missing' ? { status: 'missing', path: null }
  : fakeClaude === 'cmd' ? { status: 'cmd', path: 'C:\\fake\\npm\\claude.cmd' } : detectClaude(freshPath()));
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// group null: "sin grupo" (groups design 1.A), the plaza. Every open is remembered for the picker (ui.projects: the
// folder's count, date and group, groups design 2.B/2.E). from (stream l, a reopen): the closed terminal's label and
// sessionId; it starts through wake (its --resume)
// run (stream s, the welcome card): 'install' | 'update' types `claude install` / `claude update` into a new PowerShell
// git sees the PATH the user has now (installing git never needs a restart of Villagent)
const gitEnv = () => ({ ...process.env, PATH: freshPath() });
// worktree: true = in a new git worktree of the repo `cwd` is in (spec 2026-12-07-worktree-split): its folder is the
// terminal's cwd, the worktree is kept on the record (main's alone: patch.js has no rule for it)
// own (main's alone, never the renderer's: the IPC handler drops it): a routine run (spec 2026-12-10-routines), its label,
// its mark on the record and its claude arguments
async function create({ group = null, cwd, kind, run = null, worktree = false } = {}, cols, rows, from = null, own = null) {
  if (run !== null && (kind !== 'shell' || !Object.hasOwn(RUN, run))) return { error: tr('err.badKind', kind) };
  if (group !== null && !data.groups.some((g) => g.id === group)) return { error: tr('err.noGroup', group) };
  if (kind !== 'claude' && kind !== 'shell') return { error: tr('err.badKind', kind) };
  if (typeof cwd !== 'string' || !cwd) return { error: tr('err.noCwd') };
  // stream l (d4): what can't start never becomes a villager (a broken one, saved, per try)
  if (!isDir(cwd)) return { error: tr('err.noFolder', cwd) };
  if (kind === 'claude') { const c = claudeNow(); if (c.status !== 'ok') return { error: tr(c.status === 'cmd' ? 'err.claudeCmd' : 'err.noClaude') }; }
  let wt = from?.worktree && wtree.isWorktree(from.worktree) ? from.worktree : null;
  if (worktree === true && !wt) {
    wt = await wtree.create({ cwd, home: os.homedir(), env: gitEnv() });
    log(`worktree ${wt.error ? `error ${wt.error}` : `add ${wt.branch}`}`);
    if (wt.error) return { error: wt.error === 'not-repo' ? tr('err.notRepo', cwd) : tr('err.worktree', (wt.detail || '').split('\n')[0].slice(0, 160)) };
    if (wt.included) {
      log(`worktree include copied=${wt.included.copied} skipped=${wt.included.skipped}`);
      if (wt.included.error) toast('worktree', tr('wt.includeFailTitle'), tr('wt.includeFail', wt.included.error.split('\n')[0].slice(0, 160)), () => shell.showItemInFolder(wt.path));
    }
    wt = { repo: wt.repo, path: wt.path, branch: wt.branch, base: wt.base }; // the record keeps the four strings only
    cwd = wt.path;
  }
  const t = { id: newId('t'), group, order: nextOrder(data.terminals, group), plot: freePlot(data.terminals, group), kind, cwd, label: own?.label ?? from?.label ?? null, sessionId: from?.sessionId ?? null, ...(from?.compactions ? { compactions: from.compactions } : {}), ...(wt ? { worktree: wt } : {}), ...(own?.routine ? { routine: { id: own.routine } } : {}) };
  data.ui.projects = recordProject(data.ui.projects, cwd, group, Date.now());
  data.terminals.push(t);
  live.set(t.id, record(t));
  saveNow();
  const r = from ? wake(t.id, cols, rows) : spawnTerm(t, cols, rows, null, !!run, own?.argv ?? null);
  if (run && r.ok) typeWhenReady(t.id, RUN[run]);
  // the state comes back here too: the renderer must not depend on 'state' events for an id it doesn't know yet
  return { terminal: t, state: withAlive(live.get(t.id)), projects: data.ui.projects, ...(r.noSession && { noSession: true }) };
}

// the welcome card's button (audit first item 14): the command once the shell drew its first prompt (its OSC 9;9 mark), or
// after 5 s. AUTO types it as a PowerShell comment: the driver sees it typed, and nothing runs
const RUN = { install: 'claude install', update: 'claude update' };
function typeWhenReady(id, cmd, t0 = Date.now()) {
  if (!ptys.has(id)) return;
  if (!ptys.info(id)?.cwd && Date.now() - t0 < 5000) { setTimeout(() => typeWhenReady(id, cmd, t0), 150); return; }
  ptys.write(id, `${AUTO ? '# ' : ''}${cmd}\r`);
}

// stream l (d1): Ctrl+Shift+T / "Reabrir la última cerrada": the newest closed one again, in its group ("sin grupo" if that
// group is gone, groups design 1.A: there may be no group at all), with its label, resumed with --resume <sessionId>.
// One whose folder is gone is dropped
const SESSION = /^[\w-]{1,100}$/;
async function reopen(cols, rows) {
  const list = Array.isArray(data.closed) ? data.closed : [], c = list[0];
  if (!c || typeof c !== 'object') { data.closed = []; return { error: tr('err.noClosed') }; }
  const group = data.groups.some((g) => g.id === c.group) ? c.group : null;
  const from = { label: typeof c.label === 'string' && c.label.length <= 60 ? c.label : null, sessionId: c.kind === 'claude' && SESSION.test(c.sessionId ?? '') ? c.sessionId : null };
  if (from.sessionId && validCount(c.compactions)) from.compactions = c.compactions;   // the aging feature: its feathers, with its conversation
  if (wtree.isWorktree(c.worktree)) from.worktree = c.worktree; // a kept worktree comes back with its terminal
  const r = await create({ group, cwd: c.cwd, kind: c.kind }, cols, rows, from);
  if (!r.error || !isDir(c.cwd)) { data.closed = list.slice(1); saveNow(); }
  log(`reopen ${r.terminal?.id ?? r.error}${from.sessionId ? ' resume' : ''}`);
  return r;
}

// stream l (e1): Dormir (a terminal, a group) and the auto-sleep: the PTY goes, the record and its sessionId stay, dormido.
// A click or Ctrl+n wakes it with --resume (wake)
function sleepTerms(ids) {
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    if (!live.has(id) || !ptys.has(id)) continue;
    ptys.kill(id); spawned.delete(id);
    log(`sleep ${id}`);
    // always sent, changed or not: the renderer must hear that the process is gone
    commit(id, reduce(live.get(id), { type: 'sleep' }, { now: Date.now() }));
  }
  return { ok: true };
}
// once a minute: every live terminal idle past ui.autoSleep (sleepDue: never working, attn, the active one, nor a claude
// without its sessionId or any shell: a wake can't give those back)
setInterval(() => {
  for (const [id, r] of live) if (r.held) apply(id, { type: 'tick' }); // F18: a held one whose subagents' end never came
  const minutes = data?.ui.autoSleep;
  if (!minutes || closing) return;
  for (const id of ptys.ids()) {
    const t = term(id), r = live.get(id), i = ptys.info(id);
    if (t && r && i && sleepDue(withAlive(r), { active: data.ui.active, idleMs: i.idleMs, minutes, resumable: t.kind === 'claude' && !!t.sessionId })) { log(`autosleep ${id}`); sleepTerms([id]); }
  }
}, 60e3).unref();

async function close(id) {
  if (!term(id)) return { error: tr('err.noTerm', id) };
  const wt = wtree.isWorktree(term(id).worktree) ? term(id).worktree : null;
  data.closed = pushClosed(data.closed, term(id)); // stream l: Ctrl+Shift+T brings it back, conversation included
  ptys.kill(id); spawned.delete(id);
  data.terminals = data.terminals.filter((t) => t.id !== id);
  live.delete(id);
  if (data.ui.active === id) data.ui.active = null;
  cards.close(id); // the reply card goes with its terminal, its spot too (a reopen is a new terminal: the last spot)
  if (data.ui.cardBounds) delete data.ui.cardBounds[id];
  saveNow();
  send('removed', { id });
  updatePending();
  try { fs.rmSync(path.join(HOOKS_DIR, `${id}.json`), { force: true }); } catch {} // best effort: a stale file is harmless
  if (wt) await closeWorktree(wt);
  return { ok: true };
}

// a closed terminal's worktree (spec 2026-12-07-worktree-split, Facu: ask): clean (no change, no commit past its start)
// -> delete the worktree and its branch is the default; anything in it -> keep it is the default, "delete anyway" the other
// button. Never while another terminal still works in it. AUTO answers from the confirm queue (empty: keep)
async function closeWorktree(wt) {
  if (data.terminals.some((x) => x.worktree?.path === wt.path)) return;
  const st = await wtree.status(wt, gitEnv());
  if (st.missing) return;
  const clean = st.dirty === 0 && st.ahead === 0, name = path.basename(wt.path);
  const detail = clean ? tr('wt.clean', wt.branch) : tr('wt.dirty', Math.max(0, st.dirty), Math.max(0, st.ahead), wt.branch);
  const buttons = clean ? [tr('wt.delete'), tr('wt.keep')] : [tr('wt.keep'), tr('wt.deleteAnyway')];
  const yes = AUTO ? confirmQueue.shift() ?? false : (await withHost((w) => dialog.showMessageBox(w, { type: 'question', buttons, defaultId: 0, cancelId: clean ? 1 : 0, noLink: true, message: tr('wt.ask', name), detail }))).response === (clean ? 0 : 1);
  log(`worktree ${yes ? 'delete' : 'keep'} ${name} dirty=${st.dirty} ahead=${st.ahead}`);
  if (!yes) return;
  await new Promise((r) => setTimeout(r, 400)); // the PTY's process lets go of its files
  const r = await wtree.remove(wt, { home: os.homedir(), env: gitEnv() });
  log(`worktree removed ${name} ${r.ok ? 'ok' : r.error}`);
  if (!r.ok) toast('worktree', tr('wt.failTitle'), tr('wt.fail', wt.path), () => shell.showItemInFolder(wt.path));
}

// ---- routines (spec 2026-12-10-routines; the pure part is shared/routines.js) ----
// A run: a new claude in the routine's folder and group, named after it, its prompt as the first message, never taking the
// focus (the renderer adopts it quietly). The villager says the rest, as any other: working, "!", ✓. Its end is one toast
let termSize = { cols: 0, rows: 0 }; // the renderer's shared size (its last resizeAll): a run starts at it, not at 80x24
const routineOf = (id) => (data.routines ?? []).find((r) => r.id === id);
// a tick every 30 s; after the boot and every resume, 60 s first (the network, the login, a dark wake): what was due meanwhile
// runs then, once (due: the same day only)
const ROUTINE_TICK = AUTO ? 1000 : 30e3, ROUTINE_SETTLE = AUTO ? 1500 : 60e3;
let settleUntil = Date.now() + ROUTINE_SETTLE;
const sendRoutines = () => send('routines', data.routines);
function routineLast(r, result) { r.last = { at: Date.now(), result }; scheduleSave(); sendRoutines(); log(`routine ${r.id} ${result}`); }
// a run that couldn't start (no folder, no claude, the spawn failed): no terminal says so, so this toast does (detail: why).
// Everything else a run says goes through the attention queue as any terminal's: its "!", its error, its ✓ (notify)
function routineToast(r, termId, detail = '') {
  if (!data.ui.notify) return;
  toast(`routine-${r.id}`, tr('rt.toast.fail', r.name), detail, () => {
    if (ov?.hiddenFor('tray')) setHidden('tray', false);
    if (termId && term(termId)) send('summon', [`open:${termId}`]);
  });
}
// why: 'scheduled' | 'manual' (Correr ahora). -> { ok, id } | { skipped } | { jumped } | { error }
const inFlight = new Set(); // a routine's run between its start and its terminal: a second press waits for nothing, it's ignored
async function runRoutine(id, why) {
  const r = routineOf(id);
  if (!r) return { error: tr('rt.err.gone') };
  if (inFlight.has(id)) return { busy: true };
  // first: never twice the same day, a crash included. A run by hand on one of its days counts as that day's (its result
  // stays: the scheduled one never closes it an hour later)
  const now = new Date();
  if (why !== 'manual' || r.days.includes(now.getDay())) { r.lastKey = dayKey(now); saveNow(); }
  // what can't start never closes the last run's terminal (a deleted folder would cost one every day)
  const c = kindOk();
  if (!isDir(r.cwd) || c) { const e = c ?? tr('err.noFolder', r.cwd); routineLast(r, 'error'); routineToast(r, null, e); return { error: e }; }
  inFlight.add(id);
  try { return await runNow(r, id, why); } finally { inFlight.delete(id); }
}
// claude's there (the welcome card's check): null, else why not
const kindOk = () => { const c = claudeNow(); return c.status === 'ok' ? null : tr(c.status === 'cmd' ? 'err.claudeCmd' : 'err.noClaude'); };
async function runNow(r, id, why) {
  // the last run's terminal (shared/routines.js previous): a person's stays, a busy one skips this run (or Correr ahora
  // jumps to it), the rest closes (Ctrl+Shift+T brings it back with its conversation)
  for (const t of data.terminals.filter((x) => x.routine?.id === id)) {
    const st = live.get(t.id)?.state, what = previousRun(t, st, why === 'manual', data.ui.active === t.id);
    log(`routine ${id} previous ${t.id} ${st} ${what}`);
    if (what === 'skip') { routineLast(r, 'skipped'); return { skipped: true }; }
    if (what === 'jump') { send('summon', [`open:${t.id}`]); return { jumped: t.id }; }
    if (what === 'keep') { delete t.routine; scheduleSave(); } else await close(t.id);
  }
  const group = data.groups.some((g) => g.id === r.group) ? r.group : null;
  const argv = runArgs(r, parseClaudeArgs(data.ui.claudeArgs ?? '').args ?? []);
  const res = await create({ group, cwd: r.cwd, kind: 'claude' }, termSize.cols, termSize.rows, null, { label: r.name, routine: id, argv });
  if (res.error) { routineLast(r, 'error'); routineToast(r, null, res.error); return res; }
  log(`routine ${id} run ${why} ${res.terminal.id} argv ${JSON.stringify(argv)}`);
  send('adopt', res); // the renderer adds it without showing it
  const s = spawned.get(res.terminal.id);
  if (!s) { routineLast(r, 'error'); routineToast(r, res.terminal.id, live.get(res.terminal.id)?.error ?? ''); return { ok: true, id: res.terminal.id, adopt: res }; }
  // a saved launch (no prompt) has nothing to wait for: open is done. Else this spawn's run (a later wake is the person's)
  if (!r.prompt) { routineLast(r, 'done'); return { ok: true, id: res.terminal.id, adopt: res }; }
  s.routine = { id, ran: false };
  routineLast(r, 'running');
  return { ok: true, id: res.terminal.id, adopt: res }; // adopt: the terminal, for a caller that goes there before 'adopt' lands
}
// a run's state changes (commit): the first ✓ after it worked is its end (its toast: notify, routineEnd); a "!" or an error
// is the queue's like any terminal's, the row keeps it
function routineState(id, s, next) {
  const r = routineOf(s.routine.id);
  if (!r) { s.routine = null; return; }
  if (next.state === 'working') { s.routine.ran = true; return; }
  if (next.state === 'attn') { s.routine.ran = true; routineLast(r, 'attn'); return; }
  if ((next.state === 'listo' || next.state === 'idle') && s.routine.ran) { s.routine = null; s.routineEnd = next.state === 'listo'; routineDone(r, next); return; }
  if (next.state === 'dormido' && !s.routine.ran) { s.routine = null; return; } // put to sleep before it began: no failure
  if (next.state === 'error' || next.state === 'dormido') { s.routine = null; s.routineEnd = next.state === 'error'; routineLast(r, 'error'); }
}
let lastTick = Date.now();
// the end of a run: its reply's first line (the say Stop's last_assistant_message gave the record) on the row
function routineDone(r, rec) {
  const line = rec.say ?? '';
  r.last = { at: Date.now(), result: 'done', ...(line && { line }) };
  scheduleSave(); sendRoutines(); log(`routine ${r.id} done ${JSON.stringify(line)}`);
}
setInterval(() => {
  const gap = Date.now() - lastTick;
  lastTick = Date.now();
  // a tick far late = the PC slept, and its 'resume' may come after this tick: settle first
  if (gap > 2 * ROUTINE_TICK) { settleUntil = Math.max(settleUntil, Date.now() + ROUTINE_SETTLE); log(`routine tick-gap ${gap}`); }
  if (!data || closing || Date.now() < settleUntil) return;
  const r = nextDue(data.routines ?? [], new Date());
  if (r) runRoutine(r.id, 'scheduled').catch((e) => logErr(`routine-error ${e.stack}`));
}, ROUTINE_TICK).unref();
// Opciones > Rutinas (settingsOp): each answers with the info, plus what happened
// a save whose time already passed today never fires right away: today's slot counts as gone (Correr ahora is for that)
function saveRoutine(d) {
  const c = checkRoutine(d, data.groups);
  if (c.error) return settingsInfo({ routineError: c.error });
  if (!isDir(c.routine.cwd)) return settingsInfo({ routineError: 'rt.err.cwd' });
  let r = typeof d.id === 'string' ? routineOf(d.id) : null;
  if (!r) {
    if (data.routines.length >= ROUTINES_MAX) return settingsInfo({ routineError: 'rt.err.full' });
    r = { id: newId('r'), lastKey: null, last: null };
    data.routines.push(r);
  }
  Object.assign(r, c.routine);
  r.lastKey = passedKey(r, new Date());
  saveNow();
  refreshTray();
  sendRoutines(); // the switcher's list
  log(`routine save ${r.id} ${r.days.join('')} ${r.time} ${r.mode}`);
  return settingsInfo({ routineSaved: r.id });
}
function deleteRoutine(id) {
  data.routines = data.routines.filter((r) => r.id !== id);
  for (const t of data.terminals) if (t.routine?.id === id) delete t.routine; // its last run's terminal stays, a normal one
  saveNow();
  refreshTray();
  sendRoutines();
  log(`routine delete ${id}`);
  return settingsInfo({ routineDeleted: id });
}

function patch(p) {
  const size = data.ui.villagerSize, wm = data.ui.windowMode, language = data.ui.language, upd = data.ui.updates, town = data.ui.town, z0 = zOf(data.ui);
  applyPatch(data, p);
  scheduleSave();
  // a language chosen in Opciones applies now, the AUTO pin included (the pin is the boot's): main's own words and the tray
  if (data.ui.language !== language) { lang = resolveLang(data.ui.language, app.getLocale()); setLang(lang); log(`lang ${lang} setting=${data.ui.language}`); }
  for (const id of cards.ids()) cards.send(id, { title: cardTitle(id), lang }); // a rename, a move, the language
  refreshTray(); // Silenciar / Activar sonido, the window mode check, the language
  // the preset floor scale follows the villager size; window mode (Task 33a)
  if (data.ui.villagerSize !== size || data.ui.windowMode !== wm) applyGeometry();
  if (data.ui.town !== town) setTown();
  if (zOf(data.ui) !== z0) restack();
  // the opt-out (Acerca de, Task 33b): off stops the 4 h checks now; on starts them (packaged, not portable)
  // ponytail: the updater can't be made twice (electron-updater is one object: its listeners would double), so an opt-in
  // after an opt-out in the same session checks once and the 4 h poll comes back on the next launch
  if (data.ui.updates !== upd) {
    if (!data.ui.updates) { updates?.stop(); onUpdate({ status: 'idle' }); log('updates off opted-out'); }
    else if (updates) updates.check();
    else startUpdates();
  }
  return { ok: true, lang }; // lang: what 'auto' resolved to, for the renderer's setLang
}

// ---- the tray, hiding and the attn notification (overlay spec §9, §11; Task 28b) ----
// hidden from the tray (or a fullscreen app, Task 29): the renderer hears the reasons (a sound over a fullscreen app may be
// muted, ui.muteFullscreen) and the tray's Mostrar/Ocultar follows
const REASONS = ['tray', 'fullscreen'];
function setHidden(reason, on) {
  if (on) ov.hideOverlay(reason); else ov.showOverlay(reason);
  sendReasons();
  refreshTray();
}
const sendReasons = () => send('reasons', REASONS.filter((r) => ov.hiddenFor(r)));
const refreshTray = () => tray.update({ hidden: !!ov?.hiddenFor('tray'), muted: !!data?.ui.muted, windowMode: !!data?.ui.windowMode, town: data?.ui.town !== false, n: pending, done: pendingDone, update: data?.ui.updates === false ? null : updates?.state() ?? null, routines: (data?.routines ?? []).map((r) => ({ id: r.id, name: r.name })) });
function trayChoose(action) {
  if (typeof action === 'string' && action.startsWith('routine:')) runRoutine(action.slice(8), 'manual').catch((e) => logErr(`routine-error ${e.stack}`));
  else if (action === 'toggle') setHidden('tray', !ov.hiddenFor('tray'));
  else if (action === 'data') shell.openPath(USER);
  else if (action === 'quit') quit();
  else if (action === 'download') updates?.download(); // Task 35: the tray's update item
  else if (action === 'install') updates?.install();
  // the feedback form needs the island on screen: a tray-hidden one comes back first
  else if (action === 'feedback') { if (ov.hiddenFor('tray')) setHidden('tray', false); send('menu', { action }); }
  // the transparency fallback from the tray: applied here, the renderer hears the new value (an open Opciones follows)
  else if (action === 'windowMode') { patch({ ui: { windowMode: !data.ui.windowMode } }); send('ui', { windowMode: data.ui.windowMode }); }
  else if (action === 'town') patch({ ui: { town: data.ui.town === false } }); // the page reloads on it (setTown)
  else send('menu', { action }); // mute, settings: the renderer's, as from the island menu
}
// a Windows toast of one kind: it replaces the last one of that kind (or the tray's balloon where toasts can't show: run
// from the code, or the portable build, have no Start-menu shortcut). AUTO logs it and never shows one
function toast(kind, title, body, onClick) {
  log(`toast ${kind} ${title} | ${body}`);
  lastToastClick = onClick;
  if (AUTO) return;
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_DIR || !Notification.isSupported()) {
    if (tray.balloon(title, body)) balloonClick = onClick;
    return;
  }
  toasts.get(kind)?.close();
  const n = new Notification({ title, body });
  toasts.set(kind, n);
  const done = () => { if (toasts.get(kind) === n) toasts.delete(kind); };
  n.on('click', () => { userNow(); done(); onClick(); });
  n.on('close', done);
  n.on('failed', done);
  n.show();
}
// a terminal entered the attention queue (spec 2026-12-11-attention): ONE toast (a burst waits 800 ms) for everyone in it
// worth one, in the queue's order, each with what it says ("api: Bash: npm test · web: ¿Qué base uso?"), replacing the
// last. A "!" or an error: while the island isn't on screen (hidden from the tray, or a fullscreen app without
// ui.muteFullscreen) and the terminal's window isn't in front (audit first item 13). A routine run's end, its ✓ or its error
// (nobody asked for it: always, routineEnd). Anyone else's ✓ with "también cuando termina" (ui.soundOn 'both') like a "!". Never the one you're looking at.
// Its click goes to the queue's head at that moment
let attnTimer = 0;
const toastOk = () => (!islandOk() || ov.isHidden()) && !win?.isFocused() && data.ui.notify && (!islandOk() || ov.hiddenFor('tray') || !data.ui.muteFullscreen);
const looking = (id) => !!win?.isFocused() && panelState.open && panelState.active === id;
const worth = (id, s) => (spawned.get(id)?.routineEnd ? !!data.ui.notify : s.state !== 'listo' ? toastOk() : data.ui.soundOn === 'both' && toastOk());
function notify(id) {
  if (attnTimer || looking(id) || !worth(id, live.get(id))) return;
  attnTimer = setTimeout(() => {
    attnTimer = 0;
    const list = ordered(data.groups, data.terminals);
    const items = queue(list, Object.fromEntries(live)).filter((t) => !looking(t.id) && worth(t.id, live.get(t.id)));
    if (!items.length) return;
    notified++;
    log(`notify ${items.map((t) => t.id).join(',')}`);
    const { title, body } = toastText(items.map((t) => ({ label: label(t, list), say: sayOf(live.get(t.id)) })));
    toast('attn', title, body, () => {
      const id = queue(ordered(data.groups, data.terminals), Object.fromEntries(live))[0]?.id ?? items[0].id;
      setHidden('tray', false);
      if (term(id)) send('summon', [`open:${id}`]);
    });
  }, 800);
}
const tray = createTray({
  auto: AUTO, log, onClick: () => summon('tray'), onChoose: trayChoose,
  onBalloon: () => { userNow(); balloonClick?.(); },
});

// ---- "traer Villagent" (overlay spec §8, Task 28a): the hotkey, a second launch, a tray click ----
// main decides from its cached panelState and its own states (summon.js); the renderer runs the steps it can ('open',
// 'focus', 'close'); 'show' is main's
function summon(why) {
  if (!win || win.isDestroyed() || !data) return;
  if (why === 'hotkey' || why === 'tray' || why === 'taskbar') userNow(); // never 'second-instance': another process, not this person's press here
  // F1: a person's summon over a fullscreen app (a game) shows the island anyway; the watcher (fullscreen.js) hides it
  // again once that app is in front again
  if (why !== 'second-instance' && ov.hiddenFor('fullscreen')) setHidden('fullscreen', false);
  const list = ordered(data.groups, data.terminals), states = Object.fromEntries(live);
  const last = list.some((t) => t.id === data.ui.active) ? data.ui.active : list[0]?.id ?? null;
  // r1: an attn may win over the last one, never the one the open panel shows (a listo never wins)
  const attn = firstAttn(list, states, panelState.open ? panelState.active : null);
  // the taskbar anchor never closes the panel: it only shows while the terminal's window is hidden. A minimized window is
  // not focused: the summon brings it back (the page's termShow restores it)
  const steps = summonSteps({ hidden: ov.hiddenFor('tray'), panelOpen: panelState.open, focused: panelState.focused && why !== 'taskbar' && !win.isMinimized(), attn, last, prefer: data.ui.summonTo });
  log(`summon ${why} ${steps.join(' ')}`);
  if (steps[0] === 'show') setHidden('tray', false);
  send('summon', steps);
}

// the global shortcuts (spec §8; groups design 4.A). Never in AUTO (the driver calls summon / newKey). A combination
// another program holds fails: the island says so once (a plate, at the renderer's boot) and the settings row reads the flag
// which: 'hotkey' (summon) | 'hotkeyNew'; accel: a new one to try (Opciones' capture, Task 33b); taken -> false and the
// key untouched (the caller puts the old one back). AUTO registers nothing: the driver's hotkeyTaken set stands in for
// another program. The two never share a combination
const hotkeyTaken = new Set();
const ACTION = { hotkey: () => summon('hotkey'), hotkeyNew: () => newKey('hotkey') };
const other = (which) => (which === 'hotkey' ? 'hotkeyNew' : 'hotkey');
function registerKey(which, accel = data.ui[which]) {
  const was = keys[which].accel;
  if (!AUTO && was && keys[which].ok) try { globalShortcut.unregister(was); } catch {}
  let ok = true;
  if (accel && accel === keys[other(which)].accel) ok = false;
  else if (AUTO) ok = !hotkeyTaken.has(accel);
  else if (accel) try { ok = globalShortcut.register(accel, ACTION[which]); } catch { ok = false; }
  log(`${which === 'hotkey' ? 'hotkey' : 'hotkeynew'} ${accel} ${ok ? 'ok' : 'busy'}`);
  if (!ok && accel !== data.ui[which]) return false;
  keys[which] = { accel, ok };
  return ok;
}
function registerHotkeys() {
  globalShortcut.unregisterAll();
  keys.hotkey = { accel: '', ok: true }; keys.hotkeyNew = { accel: '', ok: true };
  registerKey('hotkey'); registerKey('hotkeyNew');
}

// the new-terminal hotkey (groups design 4.1): a claude in the last active terminal's folder and group, shown and focused;
// the picker without one, the welcome card without any terminal. Never toggles; a held key (or a bounce) within 600 ms of
// the last press does nothing
let lastNew = -Infinity;
function newKey(why) {
  if (!win || win.isDestroyed() || !data) return;
  const list = ordered(data.groups, data.terminals), now = Date.now();
  const steps = newSteps({ hidden: ov.hiddenFor('tray'), active: list.some((t) => t.id === data.ui.active) ? data.ui.active : null, count: list.length, now, last: lastNew });
  lastNew = now;
  log(`newkey ${why} ${steps.join(' ') || 'guard'}`);
  if (!steps.length) return;
  if (steps[0] === 'show') setHidden('tray', false);
  send('summon', steps.filter((x) => x !== 'show'));
}

// the user's choice from the native menu; AUTO answers from the driver's queue and never pops a real one (it takes focus)
// where: the window the point is in ('term' = the terminal's, 'island'): the menu pops over that one. The island can't
// be focused by itself, so its menus go through withFocus (a click outside closes them)
// split: the terminals the split shows now (the renderer's: main never knows it otherwise)
async function menu({ target, id, x, y, where, split } = {}) {
  if (!data) return null;
  const { list, primary } = displays(), { r } = computeGeometry();
  const items = menus.build(target, id, data, os.homedir(), { list, primary, current: r.key, preset: r.place.preset }, { alive: (x) => ptys.has(x), cwd: liveCwd, split: Array.isArray(split) ? split.filter((s) => typeof s === 'string').slice(0, 2) : [] });
  if (!items) return null;
  const c = AUTO ? menus.pick(items, menuQueue.shift()) : where === 'island' && islandOk() ? await ov.withFocus(() => menus.popup(isle, items, x, y)) : await menus.popup(win, items, x, y);
  log(`menu ${target} ${id} ${c?.action ?? 'null'}`);
  // the place actions are main's (it holds the displays); the renderer has nothing to do for them
  if (c?.action === 'moveTo') placeOn(c.value, false);
  if (c?.action === 'resetPlace') placeOn(primary, true);
  if (c?.action === 'size') placeIpc({ preset: c.value }); // full = not on top (applyGeometry's setMode)
  if (c?.action === 'card') openCard(id);
  if (c?.action === 'runRoutine') runRoutine(c.value, 'manual').catch((e) => logErr(`routine-error ${e.stack}`));
  // 'hide' is the renderer's (Task 34: the first time, its tip plate shows before the island goes): it sends 'hideIsland'
  if (c?.action === 'quit') quit();
  return c && { ...c, id };
}

// a dialog's window: the terminal's while it shows; else the island's, which must take the focus first (withFocus)
const withHost = (fn) => (win.isVisible() || !islandOk() ? fn(win) : ov.withFocus(() => fn(isle)));
// every yes/no question (spec §2: never a sync dialog, it stalls the mouse hook): the key's question, its own yes button
const CONFIRM = { 'confirm.close': 'close.ok', 'confirm.restart': 'confirm.restartOk', 'close.busy': 'close.ok', 'close.busyAttn': 'close.ok',
  'confirm.closeAttn': 'close.ok', 'confirm.closeShell': 'close.ok', 'confirm.sleep': 'confirm.sleepOk', 'confirm.sleepGroup': 'confirm.sleepOk' };
async function confirm(key) {
  if (!Object.hasOwn(CONFIRM, key)) return false;
  const yes = AUTO ? confirmQueue.shift() ?? true : (await withHost((w) => dialog.showMessageBox(w, {
    type: 'question', buttons: [tr(CONFIRM[key]), tr('close.cancel')], defaultId: 1, cancelId: 1, message: tr(key),
  }))).response === 0;
  log(`confirm ${key} ${yes}`);
  return !!yes;
}

// the only way out (tray and island menu, Tasks 28a/b; Alt+F4): one async confirm if something works, then everything goes
let quitting = false;
async function quit() {
  if (quitting || closing) return;
  quitting = true;
  try {
    const ask = quitAsk(live.values()); // working, or waiting on you (attn)
    if (ask && !(await confirm(ask))) return;
    closing = true;
    await ptys.killAll();
    saveNow();
    // a downloaded update installs on quit (autoInstallOnAppQuit): nothing left running from the install folder first
    if (!AUTO && updates?.state().status === 'downloaded') await freeInstallDir({ dir: path.dirname(process.execPath), ours: app.getAppMetrics().map((m) => m.pid), log });
    app.quit();
  } finally { quitting = false; }
}

// name: the one the person gave (a folder's name, "Grupo N" if none, groups design 3.A). No site left = no group: the
// 9th never exists (groups design 3.E: main enforces the cap, the menus only say it)
function createGroup(name) {
  if (townFull(data.groups)) return { error: tr('err.townFull') };
  const auto = nextGroup(data.groups), ok = typeof name === 'string' && name.trim() && name.length <= 60;
  const g = { id: newId('g'), ...auto, ...(ok && { name: name.trim() }), site: freeSite(data.groups) };
  data.groups.push(g);
  saveNow();
  return { group: g };
}

// groups design 3.C: any group can go. mode 'loose' (the default): its terminals stay open, "sin grupo", on the plaza;
// 'close' is the renderer's (it closes them through the normal path first, a working one asks): what is left here goes loose
function deleteGroup(id) {
  const error = deleteGroupError(data, id);
  if (error) return { error };
  const { moves } = afterDelete(data.terminals, id, 'loose');
  for (const m of moves) {
    const t = term(m.id);
    Object.assign(t, { group: null, order: m.order, plot: freePlot(data.terminals.filter((x) => x !== t), null) });
  }
  data.groups = data.groups.filter((g) => g.id !== id);
  saveNow();
  return { ok: true, terminals: moves.map((m) => ({ id: m.id, group: null, order: term(m.id).order, plot: term(m.id).plot })) };
}

// the question before deleting a group with terminals (groups design 3.C, Facu's two choices): -> 'loose' (the default
// button), 'close', or null (cancel). AUTO answers from the driver's queue ('loose' | 'close' | false; empty = 'loose')
async function askDelete(id) {
  const g = data.groups.find((x) => x.id === id), n = data.terminals.filter((t) => t.group === id).length;
  if (!g) return null;
  if (!n) return 'loose';
  const choices = ['loose', 'close', null];
  const r = AUTO ? confirmQueue.shift() ?? 'loose' : choices[(await withHost((w) => dialog.showMessageBox(w, {
    type: 'question', buttons: [tr('del.loose', n), tr('del.close', n), tr('close.cancel')], defaultId: 0, cancelId: 2, noLink: true,
    message: tr('del.ask', n, g.name), detail: tr('del.note'),
  }))).response];
  log(`askdelete ${id} ${r || 'cancel'}`);
  return r || null;
}

// ---- the picker's projects (groups design 2.B): Claude Code's, scanned async and cached (stale-while-revalidate: the
// cache answers at once, a fresh scan goes on behind and the renderer hears 'projects' when it lands) ----
let claudeProjects = [], scanning = null, scannedAt = 0;
function rescan() {
  if (scanning || Date.now() - scannedAt < 5000) return scanning;
  const t0 = Date.now();
  scanning = dirsFor(process.env, os.homedir()).then(scanProjects).then((list) => {
    claudeProjects = list; scannedAt = Date.now();
    log(`projects ${list.length} ${Date.now() - t0}ms`);
    send('projects', { claude: list });
  }).catch((e) => logErr(`projects ${e.message}`)).finally(() => { scanning = null; });
  return scanning;
}
const projects = () => { rescan(); return { claude: claudeProjects, own: data.ui.projects }; };
// Supr on a row: out of the list until it is opened again
function hideProjectIpc(cwd) {
  if (typeof cwd !== 'string' || !cwd || cwd.length > 1000) return data.ui.projects;
  data.ui.projects = hideProject(data.ui.projects, cwd);
  scheduleSave();
  return data.ui.projects;
}

// ---- the welcome card (Task 34, overlay spec §14.1) ----
// Claude Code, read fresh on every call (the registry's PATH: installing it never needs a restart of Villagent).
// ALDEA_FAKE_CLAUDE=missing|cmd (AUTO only) stands in for a PC without it; the driver flips it (fakeClaude) to see
// "Reintentar" read again. Only this check is faked: spawn still looks for itself
let fakeClaude = AUTO ? process.env.ALDEA_FAKE_CLAUDE || null : null;
async function claudeInfo() {
  const c = claudeNow();
  const version = c.status === 'ok' ? await claudeVersion(c.path) : null; // claude.cmd can't be run without a shell: no version
  const r = { ...c, version, old: isOld(version), min: MIN_CLAUDE, home: os.homedir() }; // home: where "Abrir una shell" opens
  log(`claude ${r.status} ${version ?? '-'}${r.old ? ' old' : ''}`);
  return r;
}
// the mini map (2+ displays): each one's DIP bounds, physical size, the primary, and the island's own
function displaysInfo() {
  const { list, primary } = displays(), cur = computeGeometry().r.display.id;
  return list.map((d, i) => ({ id: d.id, n: i + 1, bounds: d.bounds, size: `${Math.round(d.bounds.width * d.scaleFactor)}x${Math.round(d.bounds.height * d.scaleFactor)}`,
    primary: d.id === primary, current: d.id === cur }));
}

// ---- Opciones (Task 33a/b): what the renderer can't know by itself, and the few things only main may do ----
// "Iniciar con Windows" is never stored: Windows' own setting is read each time (overlay spec §14.2). Only the installed
// build has it: run from the code it would register electron.exe, and the portable's exe moves with its folder
// AUTO never touches the registry: the driver's fakeLogin (null = unavailable, as before; a boolean = installed, on or off)
let fakeLogin = null;
const loginAvailable = () => (AUTO ? fakeLogin !== null : app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR);
const loginOn = () => (AUTO ? !!fakeLogin : app.getLoginItemSettings().openAtLogin);
let checked = false; // Acerca de's "Buscar ahora" ran this session: idle then reads "no hay versiones nuevas"
// Opciones > Terminal (stream s): the monospace fonts and the shells this PC has, read at most every 30 s (Acerca de reads
// the info once a second; freshPath runs reg.exe)
let found = null;
function machine() {
  if (found && Date.now() - found.at < 30000) return found;
  const dirs = [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'), path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')];
  const files = dirs.flatMap((d) => { try { return fs.readdirSync(d); } catch { return []; } });
  found = { at: Date.now(), fonts: fontsIn(files), shells: Object.keys(detectShells(freshPath())) };
  return found;
}
function settingsInfo(result) {
  const available = loginAvailable(), m = machine();
  return {
    login: { available, on: available && loginOn() }, hotkey: keys.hotkey, hotkeyNew: keys.hotkeyNew, fonts: m.fonts, shells: m.shells,
    version: app.getVersion(), preset: computeGeometry().r.place.preset ?? null, fullscreen: !!fsWatch?.available(),
    updates: { off: updatesOff(), ...(updates?.state() ?? { status: 'idle', version: null, percent: 0, error: null, notes: null }), checked },
    routines: data.routines, // Opciones > Rutinas
    ...(result && { result }),
  };
}
// every op answers with the info, plus `result` for the hotkey ('ok' | 'taken' | 'invalid')
const SETTINGS_OPS = {
  info: () => settingsInfo(),
  login: (on) => {
    if (loginAvailable() && typeof on === 'boolean') { if (AUTO) fakeLogin = on; else app.setLoginItemSettings({ openAtLogin: on }); log(`login ${on ? 1 : 0}`); }
    return settingsInfo();
  },
  // the hotkey capture (Task 33b): nothing registered while a row listens; then the new one, or the old one back. new*:
  // the new-terminal row (groups design 4.A), the same flow
  hotkeyPause: () => { globalShortcut.unregisterAll(); log('hotkey pause'); return settingsInfo(); },
  hotkeyCancel: () => { registerHotkeys(); return settingsInfo(); },
  hotkeySet: (accel) => setKey('hotkey', accel),
  newSet: (accel) => setKey('hotkeyNew', accel),
  preset: (p) => { if (SIZES.includes(p)) placeIpc({ preset: p }); return settingsInfo(); }, // seen live on the island (Task 27a)
  check: async () => { if (updates) { await updates.check(); checked = true; } return settingsInfo(); },
  download: () => { updates?.download(); return settingsInfo(); }, // its progress: Acerca de reads the info every second
  install: () => { updates?.install(); return settingsInfo(); },
  // AUTO never opens a browser or an Explorer window (they take the focus)
  releases: () => { log(`open releases${AUTO ? ' auto-skip' : ''}`); if (!AUTO) shell.openExternal(RELEASES_URL); return settingsInfo(); },
  data: () => { log(`open data${AUTO ? ' auto-skip' : ''}`); if (!AUTO) shell.openPath(USER); return settingsInfo(); },
  // Opciones > Rutinas (spec 2026-12-10-routines): the draft is checked again here (shared/routines.js check)
  routineSave: (d) => saveRoutine(d && typeof d === 'object' ? d : {}),
  routineDelete: (id) => deleteRoutine(id),
  routineOn: (o) => { const r = routineOf(o?.id); if (r && typeof o.on === 'boolean') { if (o.on && !r.on) r.lastKey = passedKey(r, new Date()); r.on = o.on; saveNow(); log(`routine on ${r.id} ${o.on ? 1 : 0}`); } return settingsInfo(); },
  routineRun: async (id) => { userNow(); return settingsInfo({ routineRan: await runRoutine(id, 'manual') }); },
  routineSkip: (id) => { const r = routineOf(id); if (r) { r.lastKey = dayKey(new Date()); saveNow(); log(`routine skip ${id}`); } return settingsInfo(); },
  // the folder: the system's dialog (AUTO: the driver's answer, never a real one: it takes the focus)
  routinePick: async () => {
    const picked = AUTO ? (pickQueue.shift() ?? null) : await withHost((w) => dialog.showOpenDialog(w, { properties: ['openDirectory'] })).then((r) => (r.canceled ? null : r.filePaths[0]));
    return settingsInfo({ picked });
  },
};
function setKey(which, accel) {
  if (!validAccel(accel)) { registerHotkeys(); return settingsInfo('invalid'); } // the renderer's accelOf never sends one
  registerHotkeys();
  if (!registerKey(which, accel)) { registerHotkeys(); return settingsInfo('taken'); }
  data.ui[which] = accel;
  saveNow();
  send('ui', { [which]: accel }); // the renderer's model (the row, the first-terminal tip) follows
  return settingsInfo('ok');
}
const settingsOp = (op, arg) => (Object.hasOwn(SETTINGS_OPS, op) ? SETTINGS_OPS[op](arg) : { error: `op: ${op}` });

// ---- terminal links (Ctrl+click): the renderer offers the path-like words of a hovered line, main says which exist.
// Everything is resolved and checked again here (open.js): the renderer's text is never trusted. A stat is cached 3 s
// (moving along a line asks again). A UNC path is only stat'ed on a Ctrl+click (probe): hovering never reaches the network
const statMem = new Map(); // abs -> { at, st }
async function statOf(abs, fresh = false) {
  const m = statMem.get(abs);
  if (!fresh && m && Date.now() - m.at < 3000) return m.st;
  const st = await fs.promises.stat(abs).catch(() => null);
  if (statMem.size > 500) statMem.clear(); // ponytail: a crude cap, an LRU if hovering ever churns through more
  statMem.set(abs, { at: Date.now(), st });
  return st;
}
// a relative path resolves against a shell's REAL folder now (its prompt's OSC 9;9, liveCwd), else where it started
const linkCtx = (id) => { const t = term(id); return t && { cwd: liveCwd(id) ?? t.cwd, home: os.homedir() }; };
async function linkInfo(ctx, text, probe = false) {
  const abs = resolveLink(text, ctx);
  if (!abs) return null;
  const base = { abs, name: path.win32.basename(abs) || abs, folder: path.win32.dirname(abs) };
  if (isUnc(abs) && !probe) return { ...base, unc: true, dir: false, exec: isExec(abs) };
  const st = await statOf(abs, probe);
  return st && { ...base, dir: st.isDirectory(), exec: !st.isDirectory() && isExec(abs) };
}
// texts: one line's candidates (at most 50) -> one answer each, null = not a path that exists
async function linkCheck(id, texts, probe = false) {
  const ctx = linkCtx(id);
  if (!ctx || !Array.isArray(texts)) return [];
  return Promise.all(texts.slice(0, 50).map((s) => (typeof s === 'string' ? linkInfo(ctx, s, !!probe) : null)));
}
// { url } (http/https only) or { text, how: 'open' | 'reveal' }. AUTO logs the call and never makes it (a browser or an
// Explorer window would take the focus): the driver reads the log
async function linkOpen(id, req) {
  try { return await openLink(id, req); } catch (e) { logErr(`open failed ${e?.message ?? e}`); return { error: tr('link.failed', String(e?.message ?? e)) }; }
}
async function openLink(id, req) {
  const run = (what, fn) => { log(`open ${what}${AUTO ? ' auto-skip' : ''}`); return AUTO ? '' : fn(); };
  if (typeof req?.url === 'string') {
    let u = null;
    try { u = new URL(req.url); } catch {}
    if (!u || !['http:', 'https:'].includes(u.protocol)) return { error: tr('link.failed', String(req.url).slice(0, 80)) };
    await run(`url ${u.href}`, () => shell.openExternal(u.href));
    return { ok: true };
  }
  const ctx = linkCtx(id), how = req?.how;
  if (!ctx || typeof req?.text !== 'string' || !['open', 'reveal'].includes(how)) return { error: tr('link.failed', '') };
  const info = await linkInfo(ctx, req.text, true);
  if (!info) return { error: tr('link.missing', String(req.text).slice(0, 80)) };
  if (how === 'reveal') { run(`reveal ${info.abs}`, () => shell.showItemInFolder(info.abs)); return { ok: true }; }
  if (info.exec) return { error: tr('link.exec') };
  const err = await run(`${info.dir ? 'folder' : 'path'} ${info.abs}`, () => shell.openPath(info.abs)); // a folder: Explorer
  return err ? { error: tr('link.failed', err) } : { ok: true };
}

const handlers = {
  snapshot,
  wake, restart, close, patch,
  create: (o, cols, rows) => create(o, cols, rows), // never `from` nor `own`: those are main's (a reopen, a routine run)
  reopen, sleep: sleepTerms, // stream l
  cwdOf: (id) => liveCwd(id) ?? term(id)?.cwd ?? null, // Ctrl+Shift+N: a shell's real folder, else where it started
  shellBusy: (id) => !!ptys.info(id)?.busy, // the close confirm: a command still running in a shell
  help: () => { log(`open help${AUTO ? ' auto-skip' : ''}`); if (!AUTO) shell.openExternal(HOOKS_HELP[lang] ?? HOOKS_HELP.en); return true; },
  clipRead: () => clip.readText(),
  // Electron 45's clipboard is the async W3C one (has/read/readText): readImage and readBuffer are gone, and calling
  // them threw, so Ctrl+V never reached the image. F8: an image on the clipboard (a Win+Shift+S bitmap reads as image/png)
  clipHasImage: () => clip.has('image/png'),
  // a file copied in Explorer: CF_HDROP reads as text/uri-list (file:/// lines). The first file only
  clipFile: async () => {
    const it = (await clip.read()).find((i) => i.types.includes('text/uri-list'));
    const u = it && (await (await it.getType('text/uri-list')).text()).split(/\r?\n/).find((l) => l.startsWith('file:'));
    return u ? fileURLToPath(u) : null;
  },
  pickFolder: async () => {
    const r = await withHost((w) => dialog.showOpenDialog(w, { properties: ['openDirectory'] }));
    return r.canceled ? null : r.filePaths[0];
  },
  menu, createGroup, deleteGroup, askDelete, confirm,
  linkCheck, linkOpen,
  card: (id) => { if (term(id)?.kind !== 'claude') return { error: tr('card.onlyClaude') }; userNow(); return openCard(id); }, // the title bar's pop-out and Ctrl+Shift+R: a person's press
  projects, hideProject: hideProjectIpc,
  // the picker's typed path (groups design 2.2): an existing folder gets its "Abrir <ruta>" row (~ is the home)
  isDir: (p) => typeof p === 'string' && !!p && p.length <= 1000 && isDir(p.replace(/^~(?=[\\/])/, os.homedir())),
  setPlace: placeIpc,
  settings: settingsOp,
  claude: claudeInfo,
  displays: displaysInfo,
  moveTo: (id) => { placeOn(id, false); return displaysInfo(); }, // the mini map's click = "Mover a" (Task 25)
  // AUTO never opens a browser (it takes the focus)
  guide: () => { log(`open guide${AUTO ? ' auto-skip' : ''}`); if (!AUTO) shell.openExternal(INSTALL_URL); return true; },
};
for (const [ch, fn] of Object.entries(handlers)) ipcMain.handle(ch, (_e, ...a) => fn(...a));
// the feedback page's send (shared/feedback.js validates again: the renderer is never trusted). Main adds the UI language,
// the version and Windows' own; nothing else leaves. VILLAGENT_FEEDBACK_URL overrides the endpoint (tests); AUTO without
// it posts to a closed local port, never the real one. The log says how it went, never what was written
ipcMain.handle('feedback:send', async (_e, draft) => {
  const url = process.env.VILLAGENT_FEEDBACK_URL || (AUTO ? 'http://127.0.0.1:9/' : FEEDBACK_URL);
  const r = await sendFeedback(draft, { lang, appVersion: app.getVersion(), os: `Windows ${os.release()}` }, { url });
  log(`feedback ${r.ok ? 'sent' : r.reason}`);
  return r;
});

ipcMain.on('write', (_e, id, d) => ptys.write(id, d));
ipcMain.on('resizeAll', (_e, cols, rows) => { ptys.resizeAll(cols, rows); if (Number.isInteger(cols) && Number.isInteger(rows)) termSize = { cols, rows }; });
ipcMain.on('resize', (_e, id, cols, rows) => { if (typeof id === 'string') ptys.resize(id, cols, rows); }); // a pane of the split
ipcMain.on('ack', (_e, id, n) => ptys.ack(id, n));
// the renderer just made a fresh view for a live PTY (after a crash): repaint it (Task 23b)
ipcMain.on('nudge', (_e, id) => ptys.nudge(id));
ipcMain.on('clipWrite', (_e, s) => { if (typeof s === 'string') clip.writeText(s); });
// click-through: the renderer says when the pointer is over something of ours (overlay spec §3)
ipcMain.on('hit', (_e, on) => ov?.hit(!!on));
ipcMain.on('raise', () => ov?.raise()); // a press on the island (ui.islandZ normal: to the front)
ipcMain.on('hideIsland', () => setHidden('tray', true)); // the island menu's Ocultar: back with the hotkey, the tray or a second launch
ipcMain.on('dragStart', (_e, offset) => dragStart(offset));
// one per renderer frame the pointer moved in (its rAF time, for the pacing check): the window follows the cursor
ipcMain.on('dragTick', (_e, t) => { if (!drag) return; log(`dragtick ${Number.isFinite(t) ? t.toFixed(1) : '-'}`); dragTo(cursor()); });
ipcMain.on('dragEnd', () => dragEnd());
// the renderer laid out the geometry a re-rect veiled (two frames after it): the window shows again
ipcMain.on('staged', () => { if (veilFor) veil(false); });
// Ctrl+wheel over the island (the renderer sends one step per 200 ms): the next or previous preset (spec §5)
ipcMain.on('sizeStep', (_e, dir) => {
  if ((dir !== 1 && dir !== -1) || drag) return;
  const { r } = computeGeometry(), preset = stepPreset(r.display, r.place, dir);
  if (preset !== r.place.preset) placeIpc({ preset });
});
// the layout's minimum (logical px) whenever groups or counts change: adding a group can grow the window
// (Task 68) lean = the side the town grows ({ x, y }: -1, 0, 1): the box grows toward it when its dock and the screen
// let it, keeping its far edge where it was
ipcMain.on('need', (_e, n) => {
  const ok = (v) => Number.isFinite(v) && v >= 0 && v <= 10000;
  if (!n || !ok(n.minW) || !ok(n.minH)) return;
  // fullW/H (stream w): the uncut island, for the box the town draws whole in (placement's townBox); both or neither
  const full = ok(n.fullW) && ok(n.fullH) ? { fullW: n.fullW, fullH: n.fullH } : {};
  if (n.minW === need.minW && n.minH === need.minH && full.fullW === need.fullW && full.fullH === need.fullH) return;
  const was = lastG && { x: lastG.island.x + lastG.want.x, y: lastG.island.y + lastG.want.y, width: lastG.island.width, height: lastG.island.height };
  need = { minW: n.minW, minH: n.minH, ...full };
  const l = n.lean, side = (v) => (v === 1 || v === -1 ? v : 0);
  if (was && l && (side(l.x) || side(l.y)) && !drag) {
    const g0 = computeGeometry(null), def = { x: g0.island.x + g0.want.x, y: g0.island.y + g0.want.y, width: g0.island.width, height: g0.island.height };
    const key = placeKey(g0.r);
    nudge = { place: key, ...nudgeFor(was, def, { x: side(l.x), y: side(l.y) }, nudge?.place === key ? nudge : undefined) };
    log(`nudge ${nudge.x},${nudge.y} lean ${side(l.x)},${side(l.y)}`);
  }
  if (need.fullW) log(`needfull ${need.fullW}x${need.fullH}`); // before the need line: AUTO reads both (auto.js needOf)
  log(`need ${need.minW}x${need.minH}`);
  applyGeometry();
});
// the size frame's menu mode takes the island's keyboard (Enter, Esc); false hands it back to the app that had it
// on: false | 'press' (a person's menu pick: their input right now)
ipcMain.on('islandFocus', (_e, on) => { log(`islandFocus ${on ? 1 : 0}`); if (on) ov.takeFocus({ force: true }); else ov.releaseFocus({ restore: true }); });
// a press on the island: a person's input right now (the terminal it opens may force its foreground: showTerm)
ipcMain.on('press', () => userNow());
// the page opens / hides its own window (the panel: app.js openPanel / closePanel); focus false = shown, the keyboard
// left where it is (the first run's welcome at boot)
ipcMain.on('termShow', (_e, o) => showTerm(o?.focus !== false));
ipcMain.on('termHide', () => hideTerm());
// the title bar's _ and □ (the window is frameless: its buttons are the page's)
ipcMain.on('termWin', (_e, what) => {
  if (!win || win.isDestroyed()) return;
  if (what === 'min') win.minimize();
  else if (what === 'max') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
});
// the panel's state on every change (open/close, switch, window focus/blur)
ipcMain.on('panelState', (_e, s) => {
  if (!s || typeof s !== 'object') return;
  panelState = { open: !!s.open, active: typeof s.active === 'string' ? s.active : null, focused: !!s.focused, closing: false };
  log(`panel ${panelState.open ? 'open' : 'closed'} ${panelState.active ?? '-'} ${panelState.focused ? 'focused' : 'unfocused'}`);
});
// the clip: the island (overlay.shapeOf), plus the plates up (stream w: a first-time tip past the town's box, tips.report;
// window-relative like the rest). A whole-window clip needs nothing more
let plates = [];
const clipOf = (g) => { const c = shapeOf(g); return g.full || g.window || g.framing ? c : [...c, ...plates]; };
ipcMain.on('plates', (_e, rs) => {
  const ok = (r) => r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]) && Math.abs(r[k]) <= 100000) && r.width > 0 && r.height > 0;
  if (!Array.isArray(rs) || rs.length > 2 || !rs.every(ok)) return;
  plates = rs.map(({ x, y, width, height }) => ({ x, y, width, height }));
  reshape();
});
// the clip again from the last geometry (not during an island drag: there is no clip until its drop)
function reshape() { if (lastG && !drag && !union) ov?.shape(clipOf(lastG), lastG.scaleFactor); }
// the island's size frame shows / goes (Task 27b): the window spans the work area while it shows, so its guide can go
// anywhere there (a corner box's window is barely bigger than the island)
ipcMain.on('frame', (_e, on) => {
  if (!!on === framing || (on && drag)) return;
  framing = !!on;
  log(`frame ${framing ? 1 : 0}`);
  applyGeometry();
});
ipcMain.on('focus', (_e, id) => {
  if (!live.has(id)) return;
  if (data.ui.active !== id) { data.ui.active = id; scheduleSave(); }
  if (win?.isFocused()) apply(id, { type: 'focus' }); // spec §5 flow 3: active WITH the window focused
});
// the badge at 1x (16x16) and 2x (32x32), plus the tray's face (Task 28b: { face, images: 16|20|24|32 px }). The tray
// always takes its face (the count is main's own); the overlay icon goes on the taskbar button (the island's in window
// mode, the anchor's in overlay mode). SetOverlayIcon takes ONE bitmap (addRepresentation is ignored): the one for the window's display, never a
// blurry upscale at 200%.
// ponytail: picked when the count changes; dragging the window to another monitor keeps the old one until then
const isImg = (u) => typeof u === 'string' && u.startsWith('data:image/');
const FACES = ['normal', 'count', 'muted', 'update'], TRAY_PX = ['16', '20', '24', '32'];
ipcMain.on('badge', (_e, dataUrl, dataUrl2x, face) => {
  if (face && FACES.includes(face.face) && face.images && TRAY_PX.every((k) => isImg(face.images[k]))) {
    tray.update({ face: face.face, n: pending, images: Object.fromEntries(TRAY_PX.map((k) => [k, face.images[k]])) });
  }
  badgeUrls = [dataUrl, dataUrl2x];
  paintBadge();
});
// the last badge, on the taskbar button there is now (overlay mode: the anchor's)
let badgeUrls = [null, null];
function paintBadge() {
  const b = button(), [dataUrl, dataUrl2x] = badgeUrls;
  if (!b || !win || win.isDestroyed()) return;
  if (!isImg(dataUrl)) { b.setOverlayIcon(null, ''); return; }
  const hi = isImg(dataUrl2x) && screen.getDisplayMatching(b.getBounds()).scaleFactor >= 2;
  b.setOverlayIcon(nativeImage.createFromDataURL(hi ? dataUrl2x : dataUrl), tr('pending.count', pending));
}

// ---- the windows (spec 2026-12-07-terminal-window) ----
// The terminal's own window loads the page and owns the JS: a normal frameless window with the system's resize borders
// (thickFrame: Windows moves, snaps, maximizes and crosses monitors natively; the title bar is the page's, app.css
// -webkit-app-region), in the taskbar, never on top. Born hidden: the page shows it (termShow). The page opens the island
// (renderer/island.js) with window.open: main allows that one name only and adopts it (overlay.adoptIsland)
const TERM_MIN = { width: 480, height: 320 };
// where it opens: its saved rect on the display it overlaps most (a monitor that's gone: the island's), inside that work
// area (card.js placeCard); none saved: 60 % x 70 % of the island's work area, centered. Fake displays (AUTO): the primary
function termRect() {
  const home = fake ? screen.getPrimaryDisplay() : computeGeometry().r.display, a = home.workArea;
  const width = Math.min(1000, Math.max(TERM_MIN.width, Math.round(a.width * 0.6))), height = Math.min(680, Math.max(TERM_MIN.height, Math.round(a.height * 0.7)));
  const def = { x: a.x + Math.round((a.width - width) / 2), y: a.y + Math.round((a.height - height) / 2), width, height };
  return placeCard({ saved: data.ui.termWindow, last: def, displays: screen.getAllDisplays(), primary: home.id });
}
// the displays changed: back inside a work area, as it is (a maximized one: Windows keeps it on its monitor)
function refitTerm() {
  if (!win || win.isDestroyed() || win.isMaximized()) return;
  const b = win.getBounds(), r = placeCard({ saved: b, displays: screen.getAllDisplays(), primary: screen.getPrimaryDisplay().id });
  if (!sameRect(b, r)) win.setBounds(r);
}
// its rect (the restored one when maximized) and whether it is maximized, saved after a move or a resize settles
let termSaveTimer = 0;
function saveTerm() {
  clearTimeout(termSaveTimer);
  termSaveTimer = setTimeout(() => {
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    const r = win.getNormalBounds();
    data.ui.termWindow = { x: r.x, y: r.y, width: r.width, height: r.height, max: win.isMaximized() };
    log(`term-bounds ${fmt(r)}${data.ui.termWindow.max ? ' max' : ''}`);
    scheduleSave();
  }, 400);
}
// shown and, with focus, the keyboard: a person's press (fresh) may force the foreground past Windows' lock (the
// island's old takeFocus rule). AUTO never takes the author's focus: shown inactive, logged
function showTerm(focus = true) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  const was = win.isVisible();
  if (!focus || (AUTO && !REAL)) { if (!was) win.showInactive(); if (focus) log('focus auto-skip'); }
  else {
    win.show(); win.focus();
    if (fresh() && win32.forceForeground && win32.foreground()?.pid !== process.pid) {
      const r = win32.forceForeground(win32.handle(win));
      if (r !== null) log(`focus forced ${r ? 'ok' : 'refused'}`);
    }
  }
  if (!was) { log('term show'); followAnchor(); updatePending(true); paintBadge(); }
}
// hidden, the terminals go on (the X, Alt+F4, close-on-blur): Windows hands the foreground to the window before it
function hideTerm() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  win.hide();
  log('term hide');
  followAnchor(); updatePending(true); paintBadge();
}

async function createWindow() {
  const ico = path.join(here, '..', '..', 'build', 'icon.ico'); // dev only: packaged, a window takes the exe's own icon
  win = new BrowserWindow({
    ...termRect(), title: 'Villagent', show: false, frame: false, thickFrame: true, resizable: true, minimizable: true, maximizable: true,
    fullscreenable: false, minWidth: TERM_MIN.width, minHeight: TERM_MIN.height, backgroundColor: BG, icon: fs.existsSync(ico) ? ico : undefined,
    // AUTO: never focusable (it would take the author's focus); the driver's input is sendInputEvent
    focusable: !AUTO || REAL,
    // backgroundThrottling off is mandatory: hidden xterms must keep parsing and acking, or flow control stalls claude
    webPreferences: { preload: path.join(here, '..', 'preload.cjs'), sandbox: true, backgroundThrottling: false },
  });
  if (data.ui.termWindow?.max) win.maximize(); // hidden still: shown maximized by the page's first open
  // move / resize: every change, by hand, Aero Snap or code (moved / resized only end a drag by hand); saveTerm settles them
  for (const e of ['move', 'resize', 'maximize', 'unmaximize']) win.on(e, saveTerm);
  for (const e of ['maximize', 'unmaximize', 'restore']) win.on(e, () => send('termWin', { maximized: win.isMaximized() }));
  // the island goes under it while it has the keyboard over it, back on top when it lets go (restack)
  for (const e of ['focus', 'blur', 'move', 'resize', 'show', 'hide', 'minimize', 'restore', 'maximize', 'unmaximize']) win.on(e, () => restack());
  // the island: only the page's window.open by its name, made the overlay (bounds: main's geometry); every other open
  // (a link's window.open, xterm's OSC 8) is denied: links go out through linkOpen
  win.webContents.setWindowOpenHandler((d) => (d.frameName === ISLAND && d.url === 'about:blank' && !islandOk() && data.ui.town !== false
    ? { action: 'allow', overrideBrowserWindowOptions: islandOptions(target(computeGeometry()), AUTO && !REAL) } : { action: 'deny' }));
  win.webContents.on('did-create-window', (w) => {
    if (islandOk()) return; // the handler lets one island through at a time
    isle = w;
    ov = adoptIsland(w, { auto: AUTO && !REAL, log, ramp: () => !reducedMotion(), send });
    stacked = ''; // a new island window: its z-order made again
    // a hung renderer can't say "pass through": back to ignoring. Nothing closes it but a quit or a crash (main's)
    w.on('unresponsive', () => ov.rearm('unresponsive'));
    w.on('close', (e) => { if (!closing && !islandGoing) e.preventDefault(); });
    w.on('closed', () => { isle = null; ov = NO_ISLAND; dragEnd(); fsWatch?.stop(); fsWatch = null; });
    log('island open');
    applyGeometry(); // read back: a window born on a monitor with another DPI may not get the rect it asked for
    watchFs();
  });
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, onScreen);
  win.on('page-title-updated', (e) => e.preventDefault()); // the title carries the pending count
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('console-message', (e) => { if (e.level === 'error') logErr(`renderer: ${e.message}`); });
  win.webContents.on('did-start-loading', () => ov.rearm('did-start-loading'));
  // a crashed renderer: its unacked data is gone (flow control starts over), the island it drew goes with it (its DOM was
  // the page's), then a reload, at most 3 a minute (a renderer that dies on boot must not loop). The page opens a new island
  // and the fresh views ask for a repaint ('nudge') as they are shown
  const crashes = [];
  win.on('unresponsive', () => { dragEnd(); ov.rearm('unresponsive'); });
  win.on('closed', () => { dragEnd(); });
  win.webContents.on('render-process-gone', (_e, d) => {
    dragEnd();
    logErr(`renderer-gone ${d?.reason}`);
    ptys.resetFlow();
    closeIsland();
    const now = Date.now();
    while (crashes.length && now - crashes[0] > 60000) crashes.shift();
    if (AUTO || closing || crashes.length >= 3) return;
    crashes.push(now);
    win.webContents.reload();
  });
  // Windows logging off or shutting down: no confirm, everything saved and killed now
  win.on('session-end', () => { dragEnd(); closing = true; ptys.killAll(); saveNow(); });
  win.on('focus', () => {
    win.flashFrame(false);
    if (anchor && !anchor.isDestroyed()) anchor.flashFrame(false);
    if (data.ui.active) apply(data.ui.active, { type: 'focus' });
  });
  // the X (the page's), Alt+F4 or the taskbar's "Cerrar ventana": hidden, the terminals go on (Facu, 2026-12-07); the page
  // hears it as a close so its panel state follows. Quitting is the tray's or the island menu's
  win.on('close', (e) => { if (closing) return; e.preventDefault(); send('summon', ['close']); });
  if (!AUTO) createAnchor();
  if (DEVTOOLS) win.webContents.openDevTools({ mode: 'detach' });
  // the driver's hands on main: the summon handler (AUTO registers no hotkey) and a fake reducer record through commit()
  // extra: the record's other fields (since, seen, say); a fake state never keeps the last one's seen or say
  const fakeState = (id, state, extra = {}) => { const r = live.get(id); if (!r) return; const { seen, say, ...r0 } = r; commit(id, { ...r0, state, tool: null, error: null, since: Date.now(), ...extra }); };
  if (AUTO) runAuto(win, { log, logDir: LOGDIR, shutdown, menuQueue, confirmQueue, ov: new Proxy({}, { get: (_t, k) => ov[k] }), island: () => (islandOk() ? isle : null), drag: { to: (pt) => { autoCursor = pt; }, active: () => !!drag, at: () => drag?.at ?? null, real: (want) => target({ want }) }, panel: () => ({ ...panelState }), summon: () => summon('hotkey'), fakeState,
    // the reply card phase: the cards' windows, and a terminal's hook address (the driver posts real hooks to it)
    cards, openCard, onResume, onScreen, hookOf: (id) => (spawned.get(id) ? { port: hook.port, nonce: spawned.get(id).nonce } : null),
    tray: tray.last, notified: () => notified, setHidden, trayChoose, hotkeyTaken, fakeClaude: (v) => { fakeClaude = v; }, newKey: () => newKey('hotkey'), keys: () => ({ ...keys }),
    // stream s: the welcome card's login row without the registry, a person's click on the last toast, a fake updater
    fakeLogin: (v) => { fakeLogin = v; }, toastClick: () => lastToastClick?.(), fakeUpdater,
    // routines: the driver's folder answers, a run by name, the settle window ended now, a resume
    pickQueue, routines: { run: (id, why) => runRoutine(id, why), settle: () => { settleUntil = 0; }, list: () => data.routines },
    setFakeDisplays: (spec) => { fake = spec ? fakeDisplays(spec) : null; log(`fake-displays ${JSON.stringify(fake)}`); applyGeometry(); } });
  win.loadFile(path.join(here, '..', 'renderer', 'index.html'));
}
// the town on or off (ui.town, spec 2026-12-07 phase 2): the page loads again, as after a crash (its unacked data starts
// over; claude repaints, a shell's screen goes), and opens the island only with the town on (setWindowOpenHandler). The
// terminals and their PTYs go on; the terminal's window keeps its place (snapshot.termShown)
function setTown() {
  log(`town ${data.ui.town !== false ? 1 : 0}`);
  if (!win || win.isDestroyed()) return;
  dragEnd();
  ptys.resetFlow();
  closeIsland();
  saveNow();
  win.webContents.reload();
}
// the island's place in the z-order (overlay.islandTop) from the terminal's window now: its focus, whether it meets the
// island (the island's own rect, not the stage's), the setting. Made only when it changes (a bottom is a SetWindowPos)
let stacked = '';
function restack() {
  if (!islandOk() || !lastG || !data) return;
  const t = win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() ? win.getBounds() : null;
  const i = lastG.island, w = lastG.want, abs = { x: w.x + i.x, y: w.y + i.y, width: i.width, height: i.height };
  const r = islandTop({ z: zOf(data.ui), termFocused: !!t && win.isFocused(), overlap: !!t && meets(t, abs) });
  const k = `${r.top}|${r.bottom}|${r.under}`;
  if (k === stacked) return;
  stacked = k;
  log(`island ${r.top ? 'top' : r.bottom ? 'bottom' : r.under ? 'under-terminal' : 'normal'}`);
  ov.setTop(r.top, { bottom: r.bottom });
  // leaving topmost (HWND_NOTOPMOST) lands the island above every other window, the focused terminal included: the
  // terminal goes back over it (no activation; it has the keyboard already). Never in AUTO (the author's screen)
  if (!r.top && !r.bottom && t && win.isFocused()) { if (AUTO) log('term moveTop auto-skip'); else win.moveTop(); }
}
// the island's window closed by main itself (a crash: the page that drew it is gone)
let islandGoing = false;
function closeIsland() { if (!islandOk()) return; islandGoing = true; try { isle.destroy(); } finally { islandGoing = false; } }

// F1, the taskbar anchor: while the terminal's window is hidden there is no taskbar button (the island never has one), so
// a second window carries one: 1x1, off every monitor, no content, the app's icon. Its button or Alt+Tab focuses it, and
// that is a summon ('taskbar': the terminal's window shows with the keyboard). Hidden while the terminal's window shows
// (its own button). Never in AUTO. ponytail: a whole BrowserWindow for a button
let anchor = null;
function createAnchor() {
  const ico = path.join(here, '..', '..', 'build', 'icon.ico'); // dev only: packaged, a window takes the exe's own icon
  anchor = new BrowserWindow({
    x: -32000, y: -32000, width: 1, height: 1, title: 'Villagent', show: false, frame: false, skipTaskbar: false,
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false, icon: fs.existsSync(ico) ? ico : undefined,
    webPreferences: { sandbox: true },
  });
  // another of our windows (the terminal's hiding, a reply card, the island) closing, or losing the foreground to one of
  // ours: Windows may have activated the next in z-order, the anchor. A blur to another process doesn't count: a click on
  // the taskbar button first hands the foreground to the taskbar (explorer), then focuses the anchor
  let handed = 0;
  app.on('browser-window-blur', (_e, w) => {
    const f = win32.foreground();
    if (w !== anchor && f && (!f.hwnd || f.pid === process.pid)) handed = Date.now();
  });
  app.on('browser-window-created', (_e, w) => w.on('closed', () => { handed = Date.now(); }));
  anchor.on('show', () => { handed = Date.now(); }); // it shows as the terminal hides: never a summon by itself
  anchor.on('focus', () => {
    // the island just let the foreground go (a menu closing) and Windows activated the next window, the anchor: no summon
    if (ov.releasedAgo() < 500) return log('anchor focus after release');
    if (Date.now() - handed < 500) return log('anchor focus after own window');
    summon('taskbar');
  });
  anchor.on('close', (e) => { if (!closing) { e.preventDefault(); quit(); } }); // the button's "Cerrar ventana": quit() asks
  win.once('closed', () => { if (!anchor.isDestroyed()) anchor.destroy(); });
  followAnchor();
}
function followAnchor() {
  if (!anchor || anchor.isDestroyed()) return;
  if (!win?.isVisible()) { if (!anchor.isVisible()) anchor.showInactive(); } else if (anchor.isVisible()) anchor.hide();
}

// overlay mode only (a window-mode island is not on top: the game covers it) and only with ui.hideFullscreen. Hiding
// drops the focus only back to us (overlay.hideOverlay). The island's own window: its monitor is the one probed
function watchFs() {
  fsWatch?.stop();
  const h = win32.handle(isle);
  const read = AUTO ? () => fsInjected : () => { const p = win32.probe(h); return isFullscreen(p, p.ours); };
  fsWatch = watchFullscreen({
    read, enabled: () => ov.mode() === 'overlay' && data.ui.hideFullscreen !== false,
    onChange: (on) => { log(`fullscreen ${on ? 1 : 0}`); setHidden('fullscreen', on); }, // the renderer hears it (ui.muteFullscreen)
    onError: (e) => logErr(`fullscreen off ${e.message}`),
  });
}

// AUTO only: __t.fs(v), the driver's stand-in for another app going fullscreen
ipcMain.on('fs', (_e, v) => { if (AUTO) fsInjected = !!v; });

// ---- updates (Task 35, updates.js has the network rule): packaged, opted in, not portable, never AUTO. The tray and
// Acerca de (Tasks 28b/33b) read updates.state(). ALDEA_UPDATE_FEED pins a generic feed; ALDEA_UPDATE_AUTO=1 downloads and
// installs without asking (the local feed test only)
let updates = null, updated = null, updateFace = false;
// the tray follows every change (its update item and tooltip); the renderer only hears when the update face turns on or
// off (the strip's dot). Audit public item 3: a toast once per version when one is found ("Villagent X está lista": its
// click downloads it) and once it's downloaded (its click restarts through updates.install, beforeUpdate's busy check
// included); "más tarde" = the tray, Acerca de, or the install on quit (autoInstallOnAppQuit). Whatever the pending count
const toasted = { available: null, downloaded: null };
function onUpdate(s) {
  refreshTray();
  const on = s.status !== 'idle' && data.ui.updates !== false;
  if (on !== updateFace) { updateFace = on; send('update', on); }
  // an update the launch found downloads by itself: no "click to download" toast for it (the downloaded one still comes)
  if (on && Object.hasOwn(toasted, s.status) && s.version && toasted[s.status] !== s.version && !(s.auto && s.status === 'available')) {
    toasted[s.status] = s.version;
    toast('update', tr(`notify.upd.${s.status}.title`, s.version), tr(`notify.upd.${s.status}`), () => (s.status === 'available' ? updates?.download() : updates?.install()));
  }
}
// why there is no updater (Acerca de says it), or null
const updatesOff = () => (AUTO ? 'auto' : !app.isPackaged ? 'dev' : process.env.PORTABLE_EXECUTABLE_DIR ? 'portable' : data.ui.updates === false ? 'opted-out' : null);
async function startUpdates() {
  const off = updatesOff();
  if (off || updates) return log(`updates off ${off ?? 'running'}`);
  const { autoUpdater } = (await import('electron-updater')).default;
  const say = (m) => log(`updater ${m}`);
  autoUpdater.logger = { info: say, warn: say, error: say, debug: () => {} };
  updates = createUpdates({
    autoUpdater, current: app.getVersion(), log, feed: process.env.ALDEA_UPDATE_FEED || null,
    unattended: process.env.ALDEA_UPDATE_AUTO === '1', beforeInstall: beforeUpdate, onChange: onUpdate,
    // Facu, 2026-12-07: what the launch finds downloads by itself and installs at once while no terminal works
    bootAuto: true, idle: () => ![...live.values()].some((r) => r.state === 'working'),
  });
  updates.start();
}
// AUTO only (stream s): an updater that finds `version` at once, downloads in 300 ms and logs the install it would do
// (behind the same busy check as the real one, never quitting): the update notices without the network
function fakeUpdater(version) {
  const s = { status: 'idle', version: null, notes: null, percent: 0, error: null }, set = (p) => { Object.assign(s, p); onUpdate({ ...s }); };
  updates = { state: () => ({ ...s }), check: async () => {}, stop: () => {},
    download: () => { if (s.status !== 'available') return; set({ status: 'downloading', percent: 0 }); setTimeout(() => set({ status: 'downloaded', percent: 100 }), 300); },
    install: async () => { if (s.status !== 'downloaded') return; const ask = [...live.values()].some((r) => r.state === 'working') && !(await confirm('close.busy')); log(`updates install ${s.version}${ask ? ' cancelled' : ' auto-skip'}`); } };
  set({ status: 'available', version });
}
// a working terminal asks first; then every PTY gone, saved, and nothing left running from the install folder
async function beforeUpdate() {
  if ([...live.values()].some((s) => s.state === 'working') && !(await confirm('close.busy'))) return false;
  closing = true;
  await ptys.killAll();
  saveNow();
  await freeInstallDir({ dir: path.dirname(process.execPath), ours: app.getAppMetrics().map((m) => m.pid), log });
}

// the AUTO driver's way out: every PTY gone, the store written, then the exit code it decided
async function shutdown(code) {
  closing = true;
  const t0 = Date.now();
  await ptys.killAll();
  log(`shutdown ptys-gone ${Date.now() - t0}ms exit=${code}`);
  saveNow();
  // best effort: the next AUTO start sweeps the rest. Kept when the logs live in it (no ALDEA_LOGDIR)
  if (AUTO && LOGDIR !== USER) try { fs.rmSync(USER, { recursive: true, force: true }); } catch {}
  app.exit(code);
}

// a second launch is "traer Villagent" too
app.on('second-instance', () => summon('second-instance'));
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {}); // the window only goes through quit(): never quit by default
// back from sleep: Windows may have dropped the topmost bit and the mouse hook
const onResume = () => { ov?.onTop(); ov?.rearm('resume'); cards.reassert(); settleUntil = Date.now() + ROUTINE_SETTLE; log('resume'); };
powerMonitor.on('resume', onResume);
app.on('before-quit', () => { ptys.killAll(); if (data) saveNow(); });
// ponytail: MVP logs and keeps running (one bad hook or PTY callback must not kill every terminal); a crash reporter if it hides real bugs
process.on('uncaughtException', (e) => logErr(`uncaught ${e.stack}`));

app.whenReady().then(async () => {
  if (!gotLock) return;
  Menu.setApplicationMenu(null); // otherwise Ctrl+R reloads and Ctrl+W closes (spec 4.2)
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false)); // no camera, mic, notifications...
  if (PHASE2) fs.copyFileSync(path.join(LOGDIR, 'seed-phase2.json'), FILE); // missing = phase 1 didn't run with this ALDEA_LOGDIR
  // stream Q: a dev run draws the apprentice's strips from tools/mini-goblin.json when missing or stale (a build gets
  // them from tools/stage-pack.js); without them the scene shows a plain block
  const pack = fileURLToPath(new URL('../../assets/sunnyside', import.meta.url));
  if (!app.isPackaged && fs.existsSync(pack)) await import('../../tools/mini-goblin.mjs').then((m) => m.refresh(pack)).catch((e) => logErr(`mini-goblin ${e.message}`));
  if (SCENE || SHOTS) save(FILE, sceneSeed());
  if (GROW) save(FILE, growSeed());
  if (NAV) save(FILE, navSeed());
  if (AUTO && process.env.ALDEA_AUTO_PHASE === 'card') save(FILE, cardSeed()); // the reply card phase
  if (EN) save(FILE, { ui: { language: 'en' } });
  if (SETTINGS2) fs.copyFileSync(path.join(LOGDIR, 'seed-settings.json'), FILE); // missing = the settings phase didn't run with this ALDEA_LOGDIR
  if (AUTO) fake = fakeDisplays(process.env.ALDEA_FAKE_DISPLAY || (PANP ? PAN_DISPLAYS : GEO || SHOTS || FIRST || NOTIFY ? GEO_DISPLAYS : ''));
  if (fake) log(`fake-displays ${JSON.stringify(fake)}`);
  // the first run's group is named in the system language ('auto' = the default); then the saved setting wins
  // an invalid pin falls back like 'auto'
  const pickLang = (setting) => { lang = resolveLang(LANG_PIN || setting, app.getLocale()); setLang(lang); };
  pickLang('auto');
  if (LIFE2) fs.writeFileSync(FILE, '{ "groups": [ not json'); // its placa: "No se pudo leer la configuración"
  data = load(FILE, loadInfo);
  if (loadInfo.bad) logErr(`config-bad ${loadInfo.bad}`);
  pickLang(data.ui.language);
  log(`lang ${lang} locale=${app.getLocale()} setting=${data.ui.language}`);
  // Task 35: announced once after an update. ui.lastVersion is main's alone (patch.js has no rule for it)
  updated = updatedTo(data.ui.lastVersion, app.getVersion());
  if (!AUTO && data.ui.lastVersion !== app.getVersion()) { data.ui.lastVersion = app.getVersion(); saveNow(); }
  for (const t of data.terminals) live.set(t.id, record(t));
  registerHotkeys();
  hook = await startHookServer(onEvent);
  log(`boot pid=${process.pid} hookport=${hook.port} userData=${USER}`);
  log(`win32 ${(await win32.load()) ? 'ok' : `unavailable ${win32.loadError}`}`);
  await createWindow();
  startUpdates();
  setTimeout(rescan, AUTO ? 0 : 3000); // the picker's list, warm before the first open (never in the way of the boot)
}).catch((e) => {
  // a failed boot must not leave an invisible process holding the single-instance lock
  logErr(`boot-error ${e.stack}`);
  if (!AUTO) dialog.showErrorBox(tr('boot.failed'), String(e.message));
  app.exit(1);
});

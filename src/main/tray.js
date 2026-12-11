// The tray icon (overlay spec §9, §11; Task 28b): the pending count, a way back when the island is hidden, and the
// island menu's essentials when the tray is all that shows. trayMenu() and tooltip() are pure; createTray() owns the one
// Tray. No GUID is ever passed (an unsigned build ties it to the exe path: the portable would break). In AUTO no Tray is
// made: `last` keeps what it would show, for the driver.
import { t as tr } from '../shared/i18n.js';

const sep = { type: 'separator' };
const item = (key, action, args) => ({ key, label: tr(key, ...(args ?? [])), action, ...(args && { args }) });

// an update from updates.js (Task 35), first: download it while available, its progress, then restart to install
function updateItems(u) {
  if (u?.status === 'available') return [item('tray.update', 'download', [u.version]), sep];
  if (u?.status === 'downloading') return [{ ...item('tray.updating', undefined, [u.version, u.percent]), enabled: false }, sep];
  if (u?.status === 'downloaded') return [item('tray.restart', 'install', [u.version]), sep];
  return [];
}

// town = ui.town: without it there is no island to show or hide, and its check brings it back
// routines (spec 2026-12-10-routines): [{ id, name }], each one's Correr ahora in one gesture
export const trayMenu = ({ hidden, muted, update, windowMode, town = true, routines = [] }) => [
  ...updateItems(update),
  ...(town ? [item(hidden ? 'tray.show' : 'tray.hide', 'toggle')] : []),
  ...(routines.length ? [{ ...item('menu.runRoutine'), submenu: routines.map((r) => ({ label: r.name.replaceAll('&', '&&'), action: `routine:${r.id}` })) }] : []),
  { ...item('set.town', 'town'), type: 'checkbox', checked: !!town },
  item(muted ? 'menu.unmute' : 'menu.mute', 'mute'),
  item('menu.settings', 'settings'),
  item('tray.feedback', 'feedback'), // the feedback page in Opciones (shared/feedback.js)
  // the transparency fallback (Task 33a): where the island paints gray or black, the tray is the one thing that still reads
  { ...item('set.windowMode', 'windowMode'), type: 'checkbox', checked: !!windowMode },
  item('tray.data', 'data'),
  sep,
  item('menu.quit', 'quit'),
];

// the count and, whatever it is, the update (audit public item 3: the update face hides behind the count; the tooltip never)
const UPD = { available: 'tray.tipUpd.available', downloading: 'tray.tipUpd.downloading', downloaded: 'tray.tipUpd.downloaded' };
// n: the ones that block (a "!", an error: the face's number); done: the ✓ ones, said only here
export function tooltip(n, update = null, done = 0) {
  const what = [n && tr('tray.wait', n), done && tr('tray.done', done)].filter(Boolean);
  const base = ['Villagent', ...what].join(' · '), k = UPD[update?.status];
  return k && update.version ? `${base} · ${tr(k, update.version)}` : base;
}

// onClick: a left click (= the hotkey); onChoose(action): a menu choice; onBalloon: a click on the balloon
export function createTray({ auto, log, onClick = () => {}, onChoose = () => {}, onBalloon = () => {} }) {
  let tray = null;
  const now = { face: null, n: 0, done: 0, hidden: false, muted: false, update: null, windowMode: false, town: true }; // what the tray shows, merged from every update
  const last = { face: null, tooltip: tooltip(0), menu: trayMenu(now) };

  // partial: { face, n, images: { 16|20|24|32: PNG data URL } } from the renderer's drawing, { hidden, muted, update, windowMode } from main
  async function update({ images, ...partial }) {
    Object.assign(now, partial);
    Object.assign(last, { face: now.face, tooltip: tooltip(now.n, now.update, now.done), menu: trayMenu(now) });
    if (auto) return;
    const { Tray, Menu, nativeImage } = await import('electron'); // lazy: the pure part stays importable from node:test
    if (images && Object.keys(images).length) {
      // one image, a representation per size: Windows picks the one for the tray's DPI (16 at 100 %, 20, 24, 32 at 200 %)
      const img = nativeImage.createEmpty();
      for (const [px, dataURL] of Object.entries(images)) img.addRepresentation({ scaleFactor: px / 16, dataURL });
      if (tray) tray.setImage(img);
      else {
        tray = new Tray(img);
        tray.on('click', () => onClick());
        // built at each right click: the labels follow the state and the language without bookkeeping
        const toMenu = (list) => list.map(({ key, action, args, submenu, ...it }) => ({ ...it, ...(submenu && { submenu: toMenu(submenu) }), ...(action && { click: () => onChoose(action) }) }));
        tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(toMenu(trayMenu(now)))));
        tray.on('balloon-click', () => onBalloon());
        log('tray created');
      }
    }
    tray?.setToolTip(last.tooltip);
  }

  // the fallback when Windows can't show a toast (no Start-menu shortcut: the portable build, or run from the code)
  function balloon(title, content) {
    if (!tray) return false;
    tray.displayBalloon({ title, content, iconType: 'info' });
    return true;
  }

  return { update, balloon, last };
}

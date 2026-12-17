// Hide the overlay while another app is fullscreen ON THE ISLAND'S MONITOR (overlay spec §10, Task 29). A line-by-line
// port of IsFullscreen() in the reference game's native/the reference helper.cs, split in two: the pure predicate here, the reads in
// win32.probe(). Nothing native is imported: node --test runs without koffi.

// the desktop, the taskbars and the shell's own views: in front, they never mean fullscreen
export const SHELL = new Set([
  'Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'XamlExplorerHostIslandWindow', 'MultitaskingViewFrame',
  'ForegroundStaging', 'Windows.UI.Core.CoreWindow', 'TopLevelWindowForOverflowXamlIsland', 'NotifyIconOverflowWindow',
]);

// p = { quns, fg: { pid, cls, visible, iconic, cloaked, zoomed, caption, rect, monitor: { id, rect } } | null },
// ours = { pid, monitor }. quns = SHQueryUserNotificationState (0 when it failed): 4 presentation mode counts anywhere.
// Otherwise the foreground covers our whole monitor and isn't a normal maximized window (with an auto-hide taskbar those
// cover the monitor too). 2 BUSY and 3 D3D are system-wide: a game fullscreen on the other monitor and a browser in front
// on ours said fullscreen and hid the island (F24), so they no longer count by themselves
export function isFullscreen(p, ours) {
  if (p.quns === 4) return true;
  const f = p.fg;
  if (!f || f.pid === ours.pid || SHELL.has(f.cls) || f.cloaked || !f.visible || f.iconic) return false;
  if (f.monitor.id !== ours.monitor) return false;
  const r = f.rect, m = f.monitor.rect;
  const covers = r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom;
  return covers && !(f.zoomed && f.caption);
}

// every 300 ms (0.13 ms a probe, spec §12): read() while enabled(), onChange only on a change. No hysteresis (spec §10).
// Disabled reads as "not fullscreen", so turning it off (or window mode) shows the island back. A read that throws
// (no koffi, a Win32 call failed) stops the watcher for good: available() goes false and the app runs without it
export function watch({ read, enabled, onChange, onError = () => {}, every = 300, timers = globalThis }) {
  let last = false, ok = true;
  const id = timers.setInterval(() => tick(), every);
  const stop = () => timers.clearInterval(id);
  function tick() {
    let v = false;
    if (ok && enabled()) {
      try { v = !!read(); } catch (e) { ok = false; stop(); onError(e); }
    }
    if (v !== last) { last = v; onChange(v); }
  }
  return { tick, stop, available: () => ok };
}

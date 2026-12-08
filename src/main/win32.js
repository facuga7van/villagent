// The few Win32 calls Electron doesn't give us (overlay spec §2 and §8, plan review 17/18), through koffi.
// koffi loads lazily inside load(), so node --test never touches it; any failure (no prebuild, not Windows) leaves
// `available` false and every call a harmless no-op. A HWND is a Number (handles fit in 32 bits).
const GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000;
const SWP = 0x0020 | 0x0002 | 0x0001 | 0x0004 | 0x0010; // FRAMECHANGED | NOMOVE | NOSIZE | NOZORDER | NOACTIVATE
const VK_LBUTTON = 0x01, VK_RBUTTON = 0x02, SM_SWAPBUTTON = 23;

let u = null;
export let available = false;
export let loadError = null;

export async function load() {
  if (u) return available;
  try {
    const koffi = (await import('koffi')).default;
    const lib = koffi.load('user32.dll');
    u = {
      GetForegroundWindow: lib.func('intptr __stdcall GetForegroundWindow()'),
      GetWindowThreadProcessId: lib.func('uint32 __stdcall GetWindowThreadProcessId(intptr hwnd, _Out_ uint32 *pid)'),
      SetForegroundWindow: lib.func('int __stdcall SetForegroundWindow(intptr hwnd)'),
      GetWindowLongPtrW: lib.func('intptr __stdcall GetWindowLongPtrW(intptr hwnd, int index)'),
      SetWindowLongPtrW: lib.func('intptr __stdcall SetWindowLongPtrW(intptr hwnd, int index, intptr value)'),
      SetWindowPos: lib.func('int __stdcall SetWindowPos(intptr hwnd, intptr after, int x, int y, int cx, int cy, uint32 flags)'),
      GetAsyncKeyState: lib.func('int16 __stdcall GetAsyncKeyState(int key)'),
      GetSystemMetrics: lib.func('int __stdcall GetSystemMetrics(int index)'),
      AttachThreadInput: lib.func('int __stdcall AttachThreadInput(uint32 from, uint32 to, int attach)'),
      IsHungAppWindow: lib.func('int __stdcall IsHungAppWindow(intptr hwnd)'),
      GetCurrentThreadId: koffi.load('kernel32.dll').func('uint32 __stdcall GetCurrentThreadId()'),
    };
    available = true;
    // the fullscreen probe's reads (Task 29): their own try, a failure here must not cost the focus calls above
    try {
      const RECT = koffi.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
      const MONITORINFO = koffi.struct('MONITORINFO', { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' });
      Object.assign(u, {
        GetClassNameW: lib.func('int __stdcall GetClassNameW(intptr hwnd, _Out_ uint16_t *buf, int max)'),
        GetWindowTextW: lib.func('int __stdcall GetWindowTextW(intptr hwnd, _Out_ uint16_t *buf, int max)'),
        IsWindowVisible: lib.func('int __stdcall IsWindowVisible(intptr hwnd)'),
        IsIconic: lib.func('int __stdcall IsIconic(intptr hwnd)'),
        IsZoomed: lib.func('int __stdcall IsZoomed(intptr hwnd)'),
        GetWindowRect: lib.func('int __stdcall GetWindowRect(intptr hwnd, _Out_ RECT *r)'),
        MonitorFromWindow: lib.func('intptr __stdcall MonitorFromWindow(intptr hwnd, uint32 flags)'),
        GetMonitorInfoW: lib.func('int __stdcall GetMonitorInfoW(intptr mon, _Inout_ MONITORINFO *mi)'),
        DwmGetWindowAttribute: koffi.load('dwmapi.dll').func('int32 __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ int32 *v, uint32 size)'),
        DwmSetWindowAttribute: koffi.load('dwmapi.dll').func('int32 __stdcall DwmSetWindowAttribute(intptr hwnd, uint32 attr, int32 *v, uint32 size)'),
        SHQueryUserNotificationState: koffi.load('shell32.dll').func('int32 __stdcall SHQueryUserNotificationState(_Out_ int32 *state)'),
      });
      probeOk = true;
    } catch (e) { probeError = e.message; }
  } catch (e) { u = {}; loadError = e.message; }
  return available;
}

let probeOk = false, probeError = null;
// a window's class and title (the driver's never-foreground evidence); '' without the probe's reads
const text = (fn, hwnd) => { if (!probeOk || !hwnd) return ''; const b = new Uint16Array(128); return String.fromCharCode(...b.subarray(0, fn(hwnd, b, 128))); };
export const className = (hwnd) => text(u?.GetClassNameW, hwnd);
export const title = (hwnd) => text(u?.GetWindowTextW, hwnd);
const GWL_STYLE = -16, WS_CAPTION = 0x00c00000, MONITOR_NEAREST = 2, DWMWA_CLOAKED = 14, DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_DONOTROUND = 1;
// the reply card (card.js): Windows 11 rounds a window with a resize frame; the pixel chrome stays square. Windows 10 has no
// such attribute (an error code, nothing happens)
export const squareCorners = (hwnd) => probeOk && !!hwnd && u.DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, [DWMWCP_DONOTROUND], 4) === 0;

// what fullscreen.isFullscreen(p, p.ours) needs (the reference game's IsFullscreen reads, in its order). Throws when the reads
// aren't there: the watcher stops for good on a throw
export function probe(ourHwnd) {
  if (!probeOk) throw new Error(`fullscreen probe unavailable: ${available ? probeError : loadError}`);
  const q = [0];
  const quns = u.SHQueryUserNotificationState(q) === 0 ? q[0] : 0;
  const me = { pid: process.pid, monitor: Number(u.MonitorFromWindow(ourHwnd, MONITOR_NEAREST)) };
  const hwnd = u.GetForegroundWindow();
  if (!hwnd || quns === 4) return { quns, fg: null, ours: me };
  const pid = [0], cloak = [0], r = {}, mi = { cbSize: 40 };
  u.GetWindowThreadProcessId(hwnd, pid);
  const mon = u.MonitorFromWindow(hwnd, MONITOR_NEAREST);
  if (!u.GetWindowRect(hwnd, r) || !u.GetMonitorInfoW(mon, mi)) return { quns, fg: null, ours: me };
  return {
    quns, ours: me,
    fg: {
      hwnd, pid: pid[0], cls: className(hwnd),
      visible: !!u.IsWindowVisible(hwnd), iconic: !!u.IsIconic(hwnd), zoomed: !!u.IsZoomed(hwnd),
      cloaked: u.DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, cloak, 4) === 0 && cloak[0] !== 0,
      caption: (Number(u.GetWindowLongPtrW(hwnd, GWL_STYLE)) & WS_CAPTION) === WS_CAPTION,
      rect: r, monitor: { id: Number(mon), rect: mi.rcMonitor },
    },
  };
}

// a BrowserWindow's HWND (getNativeWindowHandle is a Buffer holding the pointer)
export const handle = (win) => { const b = win.getNativeWindowHandle(); return b.length >= 8 ? Number(b.readBigInt64LE(0)) : b.readInt32LE(0); };

// { hwnd, pid } of the window in the foreground, or null
export function foreground() {
  if (!available) return null;
  const hwnd = u.GetForegroundWindow(), pid = [0];
  if (hwnd) u.GetWindowThreadProcessId(hwnd, pid);
  return { hwnd, pid: pid[0] };
}

// the island drag's failsafe (Task 25): is the primary button still held, wherever the pointer is? GetAsyncKeyState reads
// the PHYSICAL buttons, so with swapped buttons (left-handed) the primary is the right one. Without koffi: true (a no-op,
// the renderer's pointerup still ends the drag)
export const leftButtonDown = () => !available || (u.GetAsyncKeyState(u.GetSystemMetrics(SM_SWAPBUTTON) ? VK_RBUTTON : VK_LBUTTON) & 0x8000) !== 0;

export const setForeground = (hwnd) => available && !!hwnd && !!u.SetForegroundWindow(hwnd);
// under every other window, never activated ("La aldea siempre arriba" off: a desktop widget). HWND_BOTTOM = 1;
// SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE = 0x13
export const toBottom = (hwnd) => available && !!hwnd && !!u.SetWindowPos(hwnd, 1, 0, 0, 0, 0, 0x13);
// Windows' foreground lock refused SetForegroundWindow (a click on a window that wasn't focusable yet never activates it):
// for the one call, this thread joins the foreground window's input queue, which lets it through. Only right after a
// person's own input (overlay.takeFocus decides). Never joins a hung window's queue: that would freeze our main thread
// with it (then only the plain call, which the lock may refuse). null = no koffi: nothing was tried
export function forceForeground(hwnd) {
  if (!available) return null;
  if (!hwnd) return false;
  const fg = u.GetForegroundWindow();
  if (Number(fg) === hwnd) return true;
  const me = u.GetCurrentThreadId(), them = fg && !u.IsHungAppWindow(fg) ? u.GetWindowThreadProcessId(fg, [0]) : 0;
  const joined = !!them && them !== me && !!u.AttachThreadInput(me, them, 1);
  try { return !!u.SetForegroundWindow(hwnd); } finally { if (joined) u.AttachThreadInput(me, them, 0); }
}
export const exStyle = (hwnd) => (available ? u.GetWindowLongPtrW(hwnd, GWL_EXSTYLE) : null);

// TOOLWINDOW keeps a window out of Alt+Tab; APPWINDOW would force it back in (the reference game's EnforceStyle)
export const toolStyle = (ex, on) => (on ? (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW : (ex & ~WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW);

export function setToolWindow(hwnd, on) {
  const ex = exStyle(hwnd);
  if (ex === null) return false;
  const want = toolStyle(ex, on);
  if (want !== ex) { u.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, want); u.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP); } // the style applies on a frame change
  return true;
}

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
    };
    available = true;
  } catch (e) { u = {}; loadError = e.message; }
  return available;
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
export const exStyle = (hwnd) => (available ? u.GetWindowLongPtrW(hwnd, GWL_EXSTYLE) : null);

// TOOLWINDOW keeps a window out of Alt+Tab; APPWINDOW would force it back in (Forgeline's EnforceStyle)
export const toolStyle = (ex, on) => (on ? (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW : (ex & ~WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW);

export function setToolWindow(hwnd, on) {
  const ex = exStyle(hwnd);
  if (ex === null) return false;
  const want = toolStyle(ex, on);
  if (want !== ex) { u.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, want); u.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP); } // the style applies on a frame change
  return true;
}

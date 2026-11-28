// A real mouse drag for the motion phase's REAL drag measurement (ALDEA_AUTO_REAL=1 only, the owner's PC with nobody at
// it): press at (x0, y0), move the real cursor in a straight line to (x1, y1) over `ms` in ~1 ms steps (a busy loop: a
// mouse at 1000 Hz), rest `rest` ms, release. Physical px (per-monitor DPI aware). Run with ELECTRON_RUN_AS_NODE=1.
// usage: drag-probe.mjs x0 y0 x1 y1 ms [rest]
import koffi from 'koffi';

const u = koffi.load('user32.dll');
const SetCursorPos = u.func('bool __stdcall SetCursorPos(int x, int y)');
const mouseEvent = u.func('void __stdcall mouse_event(uint32 flags, uint32 dx, uint32 dy, uint32 data, uintptr extra)');
const SetDpiCtx = u.func('bool __stdcall SetProcessDpiAwarenessContext(intptr v)');
SetDpiCtx(-4); // PER_MONITOR_AWARE_V2: SetCursorPos takes physical px

const [x0, y0, x1, y1, ms, rest = 120] = process.argv.slice(2).map(Number);
const spin = (d) => { const end = performance.now() + d; while (performance.now() < end); };
SetCursorPos(x0, y0); spin(400); // the hover first: the overlay decides it's ours and stops passing clicks through
mouseEvent(0x0002, 0, 0, 0, 0); spin(60); // left down
const t0 = performance.now();
for (let t = 0; t < ms; t = performance.now() - t0) {
  const k = t / ms;
  SetCursorPos(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k));
  spin(1);
}
SetCursorPos(x1, y1); spin(rest);
mouseEvent(0x0004, 0, 0, 0, 0); // left up
console.log(JSON.stringify({ t0: performance.timeOrigin + t0, ms }));

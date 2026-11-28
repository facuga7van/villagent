// A real mouse drag for the motion phase's REAL drag measurement (ALDEA_AUTO_REAL=1 only, the owner's PC with nobody at
// it): hover (x0, y0), press, move in a straight line to (x1, y1) over `ms` in ~1 ms steps (a mouse at 1000 Hz), rest,
// release. Injected input (mouse_event, absolute on the virtual desktop): SetCursorPos alone is no input, so the
// overlay's mouse hook never sees the hover and the window stays click-through. Never presses unless the window under
// the cursor is `pid`'s (the click would land on another app). Physical px. Run with ELECTRON_RUN_AS_NODE=1.
// usage: drag-probe.mjs pid x0 y0 x1 y1 ms [rest]
import koffi from 'koffi';

const u = koffi.load('user32.dll');
const mouseEvent = u.func('void __stdcall mouse_event(uint32 flags, int32 dx, int32 dy, uint32 data, uintptr extra)');
const metric = u.func('int __stdcall GetSystemMetrics(int i)');
const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
const WindowFromPoint = u.func('uintptr __stdcall WindowFromPoint(POINT p)');
const GetAncestor = u.func('uintptr __stdcall GetAncestor(uintptr h, uint32 flags)');
const GetPid = u.func('uint32 __stdcall GetWindowThreadProcessId(uintptr h, _Out_ uint32 *pid)');
u.func('bool __stdcall SetProcessDpiAwarenessContext(intptr v)')(-4); // PER_MONITOR_AWARE_V2: physical px

const [pid, x0, y0, x1, y1, ms, rest = 120] = process.argv.slice(2).map(Number);
const vx = metric(76), vy = metric(77), vw = metric(78), vh = metric(79);
const to = (x, y) => mouseEvent(0x8001 | 0x4000, Math.round(((x - vx) * 65535) / (vw - 1)), Math.round(((y - vy) * 65535) / (vh - 1)), 0, 0);
const spin = (d) => { const end = performance.now() + d; while (performance.now() < end); };
const ours = () => { const o = [0]; GetPid(GetAncestor(WindowFromPoint({ x: x0, y: y0 }), 2), o); return o[0] === pid; };

to(x0 - 3, y0); spin(150); to(x0, y0); spin(400); // the hover: the overlay decides it's ours and stops passing clicks
if (!ours()) { console.log(JSON.stringify({ refused: 'not our window under the cursor' })); process.exit(0); }
mouseEvent(0x0002, 0, 0, 0, 0); spin(60); // left down
const t0 = performance.now();
for (let t = 0; t < ms; t = performance.now() - t0) { const k = t / ms; to(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k); spin(1); }
to(x1, y1); spin(rest);
mouseEvent(0x0004, 0, 0, 0, 0); // left up
console.log(JSON.stringify({ t0: performance.timeOrigin + t0, ms }));

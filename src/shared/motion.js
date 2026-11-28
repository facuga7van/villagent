// Motion tokens and math (the owner, 2026-11-28: "todo suave"; spec D:/tmp/aldea-smooth-spec.md §4.1). Pure: main and
// the renderer import it. Easing is allowed, the grid still rules: every value a caller draws is quantized to a whole
// unit (a device px for a rigid move, an art px inside the town, a --px for the HUD's chrome).

export const DUR = { tap: 90, short: 140, base: 180, long: 260, xlong: 360 }; // ms
export const EASE = {
  out: [0.22, 1, 0.36, 1], //   enter, open, follow, settle: starts fast, lands soft
  inOut: [0.65, 0, 0.35, 1], // between two rest states (resize, re-anchor, collapse)
};
export const ART_FPS = 8; // pixel-art frame animations (sprites, markers, growth): 125 ms a frame
// critically damped springs (no overshoot past a dock edge), by their angular frequency w (1/s)
export const SPRING = {
  camera: { w: 26 }, // pan follow, wheel target: ~250 ms for 50 art px, ~330 ms for 200
  snap: { w: 30 }, //   dock snap: ~200 ms for 24 DIP
  edge: { w: 34 }, //   the panel's edge onto a snap point (the grip's auto-height magnet), a cancel
};
// a flick's glide: velocity decays by exp(-dt / tau); starts above minStart, stops below stop, capped (art px/s)
export const INERTIA = { tau: 0.22, minStart: 40, stop: 8, cap: 1500 };

// cubic-bezier(x1, y1, x2, y2) as a function of t in [0, 1]: x solved by Newton, bisection when the slope is flat
export function bezier([x1, y1, x2, y2]) {
  const at = (a, b, s) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  const slope = (a, b, s) => 3 * (1 - s) * (1 - s) * a + 6 * (1 - s) * s * (b - a) + 3 * s * s * (1 - b);
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      const n = s - (at(x1, x2, s) - t) / d;
      if (n < 0 || n > 1) break;
      s = n;
    }
    if (Math.abs(at(x1, x2, s) - t) > 1e-6) { // Newton wandered: bisect
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) { s = (lo + hi) / 2; if (at(x1, x2, s) < t) lo = s; else hi = s; }
    }
    return at(y1, y2, s);
  };
}

// one step of a critically damped spring toward `target`, closed form (exact for any dt: a long frame never explodes).
// s = { x, v } -> { x, v, done }; done once within half a unit (the rounded value already is the target): x = target
export function spring(s, target, dt, { w }) {
  const x0 = s.x - target, v0 = s.v, e = Math.exp(-w * dt), c = v0 + w * x0;
  const x = (x0 + c * dt) * e, v = (v0 - w * c * dt) * e;
  if (Math.abs(x) < 0.5 && Math.abs(v) < w) return { x: target, v: 0, done: true };
  return { x: target + x, v, done: false };
}

// one step of a glide: s = { x, v } -> { x, v, done }; the distance is the exact integral of the decaying velocity
export function inertia(s, dt, { tau, stop }) {
  const e = Math.exp(-dt / tau), v = s.v * e, x = s.x + s.v * tau * (1 - e);
  return Math.abs(v) < stop ? { x, v: 0, done: true } : { x, v, done: false };
}

export const quantize = (v, unit) => Math.round(v / unit) * unit;

// WAAPI keyframes that ease on the compositor yet land on the grid: the curve sampled every 1000/240 ms (any refresh up
// to 240 Hz), each value quantized to `unit` on the absolute grid (base = where 0 sits on it), only the samples where the
// value changes kept, each held with steps(1, end). from/to: a number, or [x, y] (each axis quantized). fmt(value) ->
// the CSS value, or an object of several properties ({ left, width }) merged into the keyframe. First = from, last = to
export function gridKeyframes(prop, from, to, { dur, ease, unit, base = 0, fmt }) {
  const two = Array.isArray(from), f = two ? from : [from], t = two ? to : [to], b = two ? base : [base];
  const clean = (v) => Math.round(v * 1e6) / 1e6; // no 73.60000000000001 in a CSS value
  const out = (v, offset) => { const c = fmt(two ? v.map(clean) : clean(v[0])); return { offset, ...(typeof c === 'object' ? c : { [prop]: c }), easing: 'steps(1, end)' }; };
  if (!(dur > 0) || f.every((v, i) => v === t[i])) return [out(t, 1)];
  const curve = bezier(ease), n = Math.ceil(dur / (1000 / 240)), keys = [out(f, 0)];
  let last = f.map((v, i) => quantize(b[i] + v, unit) - b[i]);
  for (let k = 1; k < n; k++) {
    const e = curve(k / n), q = f.map((v, i) => quantize(b[i] + v + (t[i] - v) * e, unit) - b[i]);
    if (q.some((v, i) => Math.abs(v - last[i]) > 1e-9) && q.some((v, i) => Math.abs(v - t[i]) > 1e-9)) { keys.push(out(q, k / n)); last = q; }
    else if (q.every((v, i) => Math.abs(v - t[i]) <= 1e-9)) { keys.push(out(t, k / n)); break; } // landed early: held to the end
  }
  if (keys.at(-1).offset !== 1) keys.push(out(t, 1));
  return keys;
}

// the 4x4 ordered (Bayer) dither split in `n` levels (n divides 16): level k = the cells [x, y] whose threshold falls in
// its slice. Pairwise disjoint, together the whole tile; level 0 is a regular grid (never a clump)
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
export function bayer(n) {
  const per = 16 / n, out = Array.from({ length: n }, () => []);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) out[Math.floor(BAYER[y][x] / per)].push([x, y]);
  return out;
}

// a marker ("!", ✓, ✗) going away: frame k at ART_FPS -> its lift in art px (up = negative), null = gone
export const markerExit = (k) => (k === 0 ? -1 : null);

// Synthesized signals (spec §4.3), no audio files. Quiet on purpose: a cozy-game chime, not a system beep.
// VOICES take any BaseAudioContext, so the driver can render them into an OfflineAudioContext without a sound.

// one sine: 5 ms attack, exponential decay to silence, into `out` (the volume, or the context's speakers)
function tone(ctx, t, freq, peak, decay, out = ctx.destination) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + decay + 0.02);
}

export const VOICES = {
  // attn: a fifth (880 + 1320 Hz); the upper partial fades first, like a small bell
  bell: (ctx, t, out) => { tone(ctx, t, 880, 0.16, 0.6, out); tone(ctx, t, 1320, 0.07, 0.4, out); },
  // listo, sin ver: one short soft blip
  soft: (ctx, t, out) => tone(ctx, t, 660, 0.1, 0.18, out),
};

let ctx = null;
// lazy: no AudioContext until the first sound. Electron's default autoplayPolicy needs no gesture.
// A closed context (device gone) is replaced; suspended/interrupted resumes, and the voice plays once it does
export function audio() {
  if (!ctx || ctx.state === 'closed') ctx = new AudioContext();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// volume: ui.volume, 0-100 (Task 28b), through one gain per sound
export function play(name, volume = 100) {
  const c = audio(), g = c.createGain();
  g.gain.value = Math.max(0, Math.min(100, Number(volume) || 0)) / 100;
  g.connect(c.destination);
  VOICES[name]?.(c, c.currentTime + 0.01, g);
}

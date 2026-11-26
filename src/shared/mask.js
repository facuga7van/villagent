// The island's silhouette for click-through (overlay spec §3): 1 bit a pixel, built once when the ground is baked
// (alpha > 0 = island), read on every mouse move. Pure, no DOM: `alpha` is one alpha value a pixel, or RGBA data
// (an ImageData's .data, 4 values a pixel).
export function build(alpha, w, h) {
  const n = w * h, k = n ? alpha.length / n : 1, bits = new Uint8Array(Math.ceil(n / 8));
  for (let i = 0; i < n; i++) if (alpha[i * k + k - 1] > 0) bits[i >> 3] |= 1 << (i & 7);
  return { w, h, bits };
}

// is (x, y) on the island? Logical px, floored; outside the mask = no
export function solid(m, x, y) {
  if (!m) return false;
  x = Math.floor(x); y = Math.floor(y);
  if (!(x >= 0 && y >= 0 && x < m.w && y < m.h)) return false;
  const i = y * m.w + x;
  return (m.bits[i >> 3] & (1 << (i & 7))) !== 0;
}

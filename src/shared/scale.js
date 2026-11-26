// The integer pixel-art scale S (overlay spec §5): S physical px per art px, picked so villagers read, not to fill.
// Pure: the renderer picks it, main uses the smallest candidate to keep a preset from shrinking below the village.
const RANGE = { chico: [24, 40], normal: [32, 56], grande: [48, 80] }; // villager height on screen, logical (DIP) px

// the S whose villager (figureH art px) is figureH·S/scaleFactor DIP tall, inside the range for `size`
export function candidates(scaleFactor, figureH, size) {
  const [lo, hi] = RANGE[size] ?? RANGE.normal, out = [];
  for (let S = Math.ceil(lo * scaleFactor / figureH); figureH * S / scaleFactor <= hi; S++) out.push(S);
  return out;
}

// box in DIP -> { S, w, h } with w x h the logical (art px) area the generator fills; S 0 = nothing fits (strip only)
export function pickScale({ boxW, boxH, scaleFactor, figureH, size, need }) {
  const pw = Math.round(boxW * scaleFactor), ph = Math.round(boxH * scaleFactor); // physical px are whole
  const fit = (S) => Math.floor(pw / S) >= need.minW && Math.floor(ph / S) >= need.minH;
  const c = candidates(scaleFactor, figureH, size);
  let S = [...c].reverse().find(fit);
  for (let s = (c[0] ?? 1) - 1; !S && s >= 1; s--) if (fit(s)) S = s; // too small for the range: go below it
  return S ? { S, w: Math.floor(pw / S), h: Math.floor(ph / S) } : { S: 0, w: 0, h: 0 };
}

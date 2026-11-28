// The integer pixel-art scale S (overlay spec §5): S physical px per art px, picked so villagers read, not to fill.
// Pure: the renderer picks it, main uses the smallest candidate to keep a preset from shrinking below the village.
const RANGE = { chico: [24, 40], normal: [32, 56], grande: [48, 80] }; // villager height on screen, logical (DIP) px
const FLOOR_DIP = 24; // the smallest villager a preset may be sized for (overlay spec §5)

// the S whose villager (figureH art px) is figureH·S/scaleFactor DIP tall, inside the range for `size`
export function candidates(scaleFactor, figureH, size) {
  const [lo, hi] = RANGE[size] ?? RANGE.normal, out = [];
  for (let S = Math.ceil(lo * scaleFactor / figureH); figureH * S / scaleFactor <= hi; S++) out.push(S);
  return out;
}

// the scale a preset's minimum size is computed at: the smallest S whose villager is still >= FLOOR_DIP tall, below the
// range if need be (so landscape Normal stays a third of the screen at 125-150 %), never above the smallest candidate
export function floorScale(scaleFactor, figureH, size) {
  const S = Math.max(1, Math.ceil(FLOOR_DIP * scaleFactor / figureH - 1e-9));
  return Math.min(S, candidates(scaleFactor, figureH, size)[0] ?? S);
}

// box in DIP -> { S, w, h } with w x h the logical (art px) area the generator fills; S 0 = nothing fits (strip only)
export function pickScale({ boxW, boxH, scaleFactor, figureH, size, need }) {
  const pw = Math.round(boxW * scaleFactor), ph = Math.round(boxH * scaleFactor); // physical px are whole
  const fit = (S) => Math.floor(pw / S) >= need.minW && Math.floor(ph / S) >= need.minH;
  const c = candidates(scaleFactor, figureH, size);
  let S = [...c].reverse().find(fit);
  for (let s = (c[0] ?? 2) - 1; !S && s >= 1; s--) if (fit(s)) S = s; // too small for the range: go below it
  return S ? { S, w: Math.floor(pw / S), h: Math.floor(ph / S) } : { S: 0, w: 0, h: 0 };
}

// the fit ladder (village.js ladder, organic town spec §7) over the two needs alone: need = the whole island, cut() = the
// island cut to what is built (a function: the renderer computes it only when asked). Main runs it too (placement's
// townBox: the box the town draws whole in). -> { S, w, h, crop, pan, need }
export function ladderFit(box, need, cut) {
  const at = (n) => pickScale({ ...box, need: { minW: n.w, minH: n.h } }), floor = floorScale(box.scaleFactor, box.figureH, box.size);
  const a = at(need);
  if (a.S >= floor) return { ...a, crop: false, pan: false, need };
  const c = cut(), b = at(c);
  if (b.S >= floor) return { ...b, crop: true, pan: false, need: c };
  const w = Math.floor(Math.round(box.boxW * box.scaleFactor) / floor), h = Math.floor(Math.round(box.boxH * box.scaleFactor) / floor);
  return w >= 64 && h >= 64 ? { S: floor, w, h, crop: true, pan: true, need: c } : { S: 0, w: 0, h: 0, crop: true, pan: true, need: c };
}

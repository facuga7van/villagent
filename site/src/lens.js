// A live close-up for the active chapter: the scene's own canvas, copied around one villager at a whole-number zoom into
// a small canvas under the chapter text (nearest neighbour, the source snapped to the art grid: still crisp pixels).
// Only the active chapter's lens draws, and only while the story is on screen.
import * as town from './town.js';

let lens = null, pickTarget = null, caption = null, raf = 0, on = false, last = null, frame = 0;

// el: the chapter's .lens figure; target(): { id, text } or null
export function show(el, target) {
  lens = el; pickTarget = target; caption = el?.querySelector('figcaption'); last = null;
  run();
}
export function setVisible(v) { on = v; run(); }

function run() {
  cancelAnimationFrame(raf); raf = 0;
  if (lens && on) raf = requestAnimationFrame(draw);
}

function draw() {
  raf = requestAnimationFrame(draw);
  if (frame++ % 2) return; // ~30 fps is plenty: the scene animates at 8
  const src = document.querySelector('#scene canvas'), cv = lens.querySelector('canvas'), info = town.sceneInfo();
  if (!src || !info?.S || !src.width) return;
  const d = devicePixelRatio || 1, box = cv.getBoundingClientRect();
  const w = Math.round(box.width * d), h = Math.round(box.height * d);
  if (!w || !h) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const t = pickTarget?.(), p = t && town.pointOf(t.id), r = src.getBoundingClientRect();
  if (p) last = { x: (p.x - r.left) * (src.width / r.width), y: (p.y - r.top) * (src.height / r.height) };
  if (caption && t && caption.textContent !== t.text) caption.textContent = t.text;
  if (!last) return;
  const S = info.S, k = Math.max(2, Math.round((6 * d) / S)); // about 6 CSS px per art pixel
  const sw = Math.ceil(w / k), sh = Math.ceil(h / k);
  // centred a little above the feet (the head, the bubble), snapped to whole art pixels, kept inside the scene
  let sx = Math.round((last.x - sw / 2) / S) * S, sy = Math.round((last.y - sh * 0.62) / S) * S;
  sx = Math.max(0, Math.min(src.width - sw, sx)); sy = Math.max(0, Math.min(src.height - sh, sy));
  const x = cv.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.clearRect(0, 0, w, h);
  x.drawImage(src, sx, sy, sw, sh, 0, 0, sw * k, sh * k);
}

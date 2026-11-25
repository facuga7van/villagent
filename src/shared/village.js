// Where things go in the village: THE layout interface (a procedural lot generator replaces this implementation).
//   layout(groups, counts, w, h, seed, measure) -> { width, ground, objects, walkAreas, lots, labels }
//   groups     sorted by order; counts { [groupId]: terminals }; w, h in logical px; seed for any randomness
//   measure    { size(name) -> { w, h, foot }, text(s) -> px }: sizes come from the art (sprites.js), never from here
//   width      the scroll width (>= w)
//   ground     [{ name, x, y }]: flat tiles, top-left, baked once under everything (the street is just tiles)
//   objects    [{ name, x, y, flip, color? }]: things that stand, by their FOOT point (x centered); the scene sorts
//              them once and merges them into its per-frame y-sort, so a villager can walk behind a house or a tree.
//              name 'house' carries its group's color (the roof follows it)
//   walkAreas  { [groupId]: rect | [rect] }: where a villager's feet may go (rect = { x, y, w, h }; with several, each
//              villager keeps to one, picked by its id)
//   lots       [{ group, x, w, house: { x, y, w, h }, door: { x, y }, sleep: [{ x, y, facing }] }]: one per group;
//              house = its clickable rect, door = where /exit walks to, sleep = spots for its dormidos, in order
//   labels     [{ group, x, y, w, h, name, foot }]: the group's name sign (the scene never covers it); foot = the y it
//              sorts at (with its house)
// Pure: no DOM, no art. This first version: one house per zone (layout-scene.js), a road under the doors, the name
// on the house front, a pine between houses, tufts along the bottom edge.
import { zones } from './layout-scene.js';
import { mulberry32 } from './wander.js';

const HOUSE_Y = 3, ROAD_H = 16, PAD = 16; // PAD: the sign's ends, the color chip and the gaps around the name
const HEADROOM = 6; // a walker's head stays under the sleepers' number plates on the road
const MIN_WALK = 28, BOTTOM = 6; // the smallest walk area worth having; BOTTOM: a number plate under the feet never gets cut

// the height this composition is drawn for: whole houses, the road, a real walk area (the scene picks its scale with it)
export const minHeight = (measure) => HOUSE_Y + measure.size('house').h + ROAD_H + HEADROOM + MIN_WALK + BOTTOM;

export function layout(groups, counts, w, h, seed, measure) {
  const hs = measure.size('house');
  // shorter than minHeight: the band moves up and the roofs run off the top edge; the walk area keeps its size
  const roadY = Math.min(HOUSE_Y + hs.h, h - BOTTOM - MIN_WALK - HEADROOM - ROAD_H), houseY = roadY - hs.h;
  const band = Math.max(0, roadY + ROAD_H + HEADROOM);
  const r = zones(groups, counts, w, h - BOTTOM, { building: { w: hs.w, h: Math.max(0, roadY) }, street: band - Math.max(0, roadY) });
  const Z = r.zones, width = r.scrollWidth;
  const rng = mulberry32(seed);

  // labels centered on their house: a name that fits in half the way to each neighbor keeps it; a longer one may use
  // what its neighbors leave free, and only then gets cut
  const centers = Z.map((z) => z.building.x + (hs.w >> 1));
  const halfway = Z.map((_, i) => Math.min(i ? (centers[i] - centers[i - 1]) / 2 : centers[i], i < Z.length - 1 ? (centers[i + 1] - centers[i]) / 2 : width - centers[i]) - 1);
  const firstPass = groups.map((g, i) => Math.min(measure.text(g.name) + PAD, Math.floor(halfway[i] * 2)));
  const labels = [], lots = [], objects = [];
  Z.forEach((z, i) => {
    const c = centers[i];
    const leftFree = i ? c - (centers[i - 1] + firstPass[i - 1] / 2) - 2 : c;
    const rightFree = i < Z.length - 1 ? centers[i + 1] - firstPass[i + 1] / 2 - c - 2 : width - c;
    const room = Math.floor(2 * Math.min(leftFree, rightFree));
    let name = groups[i].name;
    while (name.length > 1 && measure.text(name) + PAD > room) name = `${name.slice(0, -2)}…`;
    const pw = measure.text(name) + PAD;
    const label = { group: z.id, x: c - (pw >> 1), y: roadY - 14, w: pw, h: 13, name, foot: roadY + 0.5 };
    const house = { x: z.building.x, y: houseY, w: hs.w, h: hs.h };
    // the dormidos stand beside the house, outside its sign, facing it: 2 a side, 15 apart (two number plates never
    // touch: "4" "2" must not read "42")
    const left = Math.min(house.x, label.x) - 8, right = Math.max(house.x + house.w, label.x + label.w) + 7, sleep = [];
    for (let k = 0; k < 2; k++) {
      if (left - k * 15 >= z.x + 6) sleep.push({ x: left - k * 15, y: Math.max(0, roadY - 2), facing: 'right' });
      if (right + k * 15 <= z.x + z.w - 6) sleep.push({ x: right + k * 15, y: Math.max(0, roadY - 2), facing: 'left' });
    }
    labels.push(label);
    lots.push({ group: z.id, x: z.x, w: z.w, house, door: { x: c, y: roadY + 2 }, sleep });
    objects.push({ name: 'house', x: c, y: roadY, flip: false, color: groups[i].color, group: z.id });
  });

  // the street: dirt tiles with the pack's grass lips on both edges
  const ground = [];
  if (roadY >= 0) for (let x = 0; x < width; x += 16) {
    ground.push({ name: ['ground.dirt', 'ground.dirt2', 'ground.dirt3', 'ground.dirt4'][Math.floor(rng() * 4)], x, y: roadY });
    ground.push({ name: 'ground.edgeTop', x, y: roadY }, { name: 'ground.edgeBottom', x, y: roadY });
  }

  // decoration only at the edges, never in the middle of a walk area (visual-direction §4.4)
  for (let i = 1; i < lots.length; i++) {
    const a = lots[i - 1].house, b = lots[i].house;
    if (b.x - (a.x + a.w) >= 40) objects.push({ name: 'deco.pine', x: Math.round((a.x + a.w + b.x) / 2), y: roadY - 3, flip: false });
  }
  if (lots[0]?.house.x >= 40) objects.push({ name: 'deco.bush', x: 10, y: roadY - 2, flip: false });
  const lastH = lots.at(-1)?.house;
  if (lastH && width - (lastH.x + lastH.w) >= 40) objects.push({ name: 'deco.bush', x: width - 10, y: roadY - 2, flip: false });
  if (h - band > 50) for (const z of Z) {
    const n = z.w > 120 ? 3 : 2;
    for (let k = 0; k < n; k++) objects.push({ name: rng() < 0.5 ? 'deco.tuft' : 'deco.tuft2', x: Math.round(z.x + 8 + ((k + rng()) * (z.w - 16)) / n), y: h - 1 - Math.floor(rng() * 16), flip: rng() < 0.5 });
  }

  const walkAreas = Object.fromEntries(Z.map((z) => [z.id, z.walk]));
  return { width, ground, objects, walkAreas, lots, labels };
}

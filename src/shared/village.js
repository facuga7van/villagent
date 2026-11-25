// Where things go in the village: THE layout interface (a procedural lot generator can replace this implementation).
//   layout(groups, counts, w, h, seed, measure) -> { width, street, lots, walkAreas, decor }
//   groups     sorted by order; counts { [groupId]: terminals }; w, h in logical px; seed for any randomness
//   measure    { house: { w, h }, text: (s) => px }: sizes come from the art, never hardcoded here
//   width      the scroll width (>= w)
//   street     { y, h }: a dirt road across the whole width, or null
//   lots       [{ group, x, w, house: { x, y, w, h }, door: { x, y }, plate: { x, y, w, h, name }, sleep: [{ x, y, facing }] }]
//              plate = the group's name sign (never covered by anything); sleep = spots for its dormidos, in order
//   walkAreas  { [groupId]: { x, y, w, h } }: where a villager's feet may go
//   decor      [{ name, x, y, flip }]: manifest names with their foot point, drawn under the villagers
// Pure: no DOM, no art. This first version: one house per zone (layout-scene.js), a road under the doors, the name on
// the house front, a pine between houses, tufts along the bottom edge.
import { zones } from './layout-scene.js';
import { mulberry32 } from './wander.js';

const HOUSE_Y = 3, ROAD_H = 16, PAD = 16; // PAD: the plate's ends, the color chip and the gaps around the name
// a walker's head (about 20 px over its feet) stays under the sleepers' number plates on the road
const HEADROOM = 6;

export function layout(groups, counts, w, h, seed, measure) {
  const hs = measure.house, roadY = HOUSE_Y + hs.h;
  const band = roadY + ROAD_H + HEADROOM;
  const r = zones(groups, counts, w, h - 6, { building: { w: hs.w, h: roadY }, street: band - roadY }); // -6: a number plate under the feet never gets cut
  const Z = r.zones, width = r.scrollWidth;
  // plates centered on their house: a name that fits in half the way to each neighbor keeps it; a longer one may use
  // what its neighbors leave free, and only then gets cut
  const centers = Z.map((z) => z.building.x + (hs.w >> 1));
  const halfway = Z.map((_, i) => Math.min(i ? (centers[i] - centers[i - 1]) / 2 : centers[i], i < Z.length - 1 ? (centers[i + 1] - centers[i]) / 2 : width - centers[i]) - 1);
  const firstPass = groups.map((g, i) => Math.min(measure.text(g.name) + PAD, Math.floor(halfway[i] * 2)));
  const lots = Z.map((z, i) => {
    const c = centers[i];
    const leftFree = i ? c - (centers[i - 1] + firstPass[i - 1] / 2) - 2 : c;
    const rightFree = i < Z.length - 1 ? centers[i + 1] - firstPass[i + 1] / 2 - c - 2 : width - c;
    const room = Math.floor(2 * Math.min(leftFree, rightFree));
    let name = groups[i].name;
    while (name.length > 1 && measure.text(name) + PAD > room) name = `${name.slice(0, -2)}…`;
    const pw = measure.text(name) + PAD;
    const plate = { x: c - (pw >> 1), y: HOUSE_Y + hs.h - 14, w: pw, h: 13, name };
    const house = { x: z.building.x, y: HOUSE_Y, w: hs.w, h: hs.h };
    // the dormidos stand beside the house, outside the plate, facing it: 2 a side, 15 apart (two number plates never
    // touch: "4" "2" must not read "42")
    const left = Math.min(house.x, plate.x) - 8, right = Math.max(house.x + house.w, plate.x + plate.w) + 7, sleep = [];
    for (let k = 0; k < 2; k++) {
      if (left - k * 15 >= z.x + 6) sleep.push({ x: left - k * 15, y: roadY - 2, facing: 'right' });
      if (right + k * 15 <= z.x + z.w - 6) sleep.push({ x: right + k * 15, y: roadY - 2, facing: 'left' });
    }
    return { group: z.id, x: z.x, w: z.w, house, door: { x: c, y: roadY + 2 }, plate, sleep };
  });
  const walkAreas = Object.fromEntries(Z.map((z) => [z.id, z.walk]));
  // decoration only at the edges, never in the middle of a walk area (visual-direction §4.4)
  const rng = mulberry32(seed), decor = [];
  for (let i = 1; i < lots.length; i++) {
    const a = lots[i - 1].house, b = lots[i].house;
    if (b.x - (a.x + a.w) >= 40) decor.push({ name: 'deco.pine', x: Math.round((a.x + a.w + b.x) / 2), y: roadY - 3, flip: false });
  }
  if (lots[0]?.house.x >= 40) decor.push({ name: 'deco.bush', x: 10, y: roadY - 2, flip: false });
  const lastH = lots.at(-1)?.house;
  if (lastH && width - (lastH.x + lastH.w) >= 40) decor.push({ name: 'deco.bush', x: width - 10, y: roadY - 2, flip: false });
  if (h - band > 50) for (const z of Z) {
    const n = z.w > 120 ? 3 : 2;
    for (let k = 0; k < n; k++) decor.push({ name: rng() < 0.5 ? 'deco.tuft' : 'deco.tuft2', x: Math.round(z.x + 8 + ((k + rng()) * (z.w - 16)) / n), y: h - 1 - Math.floor(rng() * 16), flip: rng() < 0.5 });
  }
  return { width, street: { y: roadY, h: ROAD_H }, lots, walkAreas, decor };
}

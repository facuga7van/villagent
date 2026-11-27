// The scene's town (Task 67): the layout of the model's groups and terminals, generated again only when those change,
// fitted to the scene's box by the ladder (village.js). Pure, no DOM: scene.js holds one; the tests drive a fresh one,
// with no scene state around it.
//   town(model)                    -> the prepared town, or null with no groups
//   fit(model, box)                -> the ladder's { S, w, h, crop, pan, need } (null: no town)
//   layout(model, fit, w, h, full) -> { L (place()'s layout), colorOf: Map group -> color } (null: no town)
import { prepare, ladder, place } from '../../shared/village.js';

export function townView(measure, seed = 7) {
  let sig = null, T = null;
  const town = (model) => {
    const gs = [...model.groups].sort((a, b) => a.order - b.order);
    const s = JSON.stringify([gs.map((g) => [g.id, g.name, g.color, g.building, g.site]), model.list.map((x) => [x.id, x.group, x.plot])]);
    if (s !== sig) { sig = s; T = gs.length ? prepare(gs, model.list, seed, measure) : null; }
    return T;
  };
  return {
    town,
    fit: (model, box) => { const t = town(model); return t && ladder(box, t); },
    layout: (model, f, w, h, full) => {
      const t = town(model);
      if (!t) return null;
      // pan: the active terminal's neighborhood in the middle (Task 68 follows it)
      const focus = model.terminals?.find((x) => x.id === model.active)?.group;
      return { L: place(t, { ...f, w, h }, { focus, full, measure }), colorOf: new Map(model.groups.map((g) => [g.id, g.color])) };
    },
  };
}

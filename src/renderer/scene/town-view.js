// The scene's town (Task 67): the layout of the model's groups and terminals, generated again only when those change,
// fitted to the scene's box by the ladder (village.js). Pure, no DOM: scene.js holds one; the tests drive a fresh one,
// with no scene state around it.
//   town(model)                    -> the prepared town, or null with no groups
//   fit(model, box)                -> the ladder's { S, w, h, crop, pan, need } (null: no town)
//   layout(model, fit, w, h, full, offset, T) -> { L (place()'s layout), colorOf: Map group -> color } (null: no town).
//              offset: held (Task 68: a town that grew stays where it was); T: another prepared town (the one on screen). pan: the whole cut island, the scene scrolls
//              over it to the active terminal's neighborhood (Task 68 follows it); full, at least the view (the town centered in it)
import { prepare, ladder, place } from '../../shared/village.js';

// setSeason(name, spec): the season its fill grows (Task 52, manifest ambience.seasons; null: stage 5 crops)
export function townView(measure, seed = 7) {
  let sig = null, T = null, season = null, align = 0;
  const town = (model) => {
    const gs = [...model.groups].sort((a, b) => a.order - b.order);
    const s = JSON.stringify([gs.map((g) => [g.id, g.name, g.color, g.building, g.site]), model.list.map((x) => [x.id, x.group, x.plot]), season?.name]);
    if (s !== sig) { sig = s; T = gs.length ? prepare(gs, model.list, seed, measure, { season: season?.spec }) : null; }
    return T;
  };
  return {
    town,
    setSeason: (name, spec) => { if (season?.name === name) return false; season = name ? { name, spec } : null; return true; },
    // stream w: where a whole town rests across its box (village.place's alignX: 1 right, -1 left, 0 centered)
    setAlign: (a) => { align = a; },
    fit: (model, box) => { const t = town(model); return t && ladder(box, t); },
    layout: (model, f, w, h, full, offset, T0) => {
      const t = T0 ?? town(model);
      if (!t) return null;
      // full: never narrower or shorter than the view, the town centered across an axis it fits (nothing drawn around it)
      const box = !f.pan ? { w, h } : full ? { w: Math.max(w, f.need.w), h: Math.max(h, f.need.h) } : { w: f.need.w, h: f.need.h };
      return { L: place(t, { ...f, ...box }, { measure, offset, alignX: align }), colorOf: new Map(model.groups.map((g) => [g.id, g.color])) };
    },
  };
}

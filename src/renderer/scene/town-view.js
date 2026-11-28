// The scene's town (Task 67): the layout of the model's groups and terminals, generated again only when those change,
// fitted to the scene's box by the ladder (village.js). Pure, no DOM: scene.js holds one; the tests drive a fresh one,
// with no scene state around it.
//   town(model)                    -> the prepared town: always at least the plaza and its well (the "+" that opens the
//                                     first terminal, groups design 2.F); a loose terminal stands on the plaza (1.A)
//   fit(model, box)                -> the ladder's { S, w, h, crop, pan, need } (null: no town)
//   layout(model, fit, w, h, full, offset, T) -> { L (place()'s layout), colorOf: Map group -> color } (null: no town).
//              offset: held (Task 68: a town that grew stays where it was); T: another prepared town (the one on screen). pan: the whole cut island, the scene scrolls
//              over it to the active terminal's neighborhood (Task 68 follows it); full, at least the view (the town centered in it)
import { prepare, ladder, place } from '../../shared/village.js';
import { PLAZA_LOT } from '../../shared/village/generate.js';

// setSeason(name, spec): the season its fill grows (Task 52, manifest ambience.seasons; null: stage 5 crops)
// setTheme(id): the world theme that decorates it (stream x, village/decor.js: houses and spots never move)
export function townView(measure, seed = 7) {
  let sig = null, T = null, season = null, theme = 'classic', align = 0;
  const town = (model) => {
    const gs = [...model.groups].sort((a, b) => a.order - b.order);
    const s = JSON.stringify([gs.map((g) => [g.id, g.name, g.color, g.building, g.site]), model.list.map((x) => [x.id, x.group, x.plot]), season?.name, theme]);
    if (s !== sig) { sig = s; T = prepare(gs, model.list, seed, measure, { season: season?.spec, theme }); }
    return T;
  };
  return {
    town,
    setSeason: (name, spec) => { if (season?.name === name) return false; season = name ? { name, spec } : null; return true; },
    setTheme: (id) => { if (theme === id) return false; theme = id; return true; },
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

// the scene's view of the model's terminals: a loose one (no group, or a group that no longer exists) belongs to the
// plaza's lot (generate.js PLAZA_LOT), so its villager walks, works and sleeps there like a group's on its own lot
export function villagerList(model) {
  const ids = new Set(model.groups.map((g) => g.id));
  return model.list.some((t) => !ids.has(t.group)) ? model.list.map((t) => (ids.has(t.group) ? t : { ...t, group: PLAZA_LOT })) : model.list;
}

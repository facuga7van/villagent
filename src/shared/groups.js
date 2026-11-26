// Groups and moves (spec §4.4). Pure: main validates with these, the renderer computes the same patch.
import { PALETTE, BUILDINGS } from './palette.js';
import { t as tr } from './i18n.js';

const firstFree = (all, used, i) => all.find((x) => !used.has(x)) ?? all[i % all.length]; // all taken: cycle

// the next order inside a group (max+1, so a sparse legacy order never collides)
export const nextOrder = (terminals, group) => Math.max(-1, ...terminals.filter((t) => t.group === group).map((t) => t.order ?? 0)) + 1;

// "Grupo N" (N = count+1, skipping taken names), the next unused color and building, last in order
export function nextGroup(groups) {
  const names = new Set(groups.map((g) => g.name));
  let n = groups.length + 1;
  while (names.has(tr('group.n', n))) n++;
  return {
    name: tr('group.n', n), // created in the current language, then it's data
    color: firstFree(PALETTE, new Set(groups.map((g) => g.color)), groups.length),
    building: firstFree(BUILDINGS, new Set(groups.map((g) => g.building)), groups.length),
    order: Math.max(-1, ...groups.map((g) => g.order ?? 0)) + 1,
  };
}

// why a group can't go, or null. Only an empty group, never the last one
export function deleteGroupError(data, id) {
  if (!data.groups.some((g) => g.id === id)) return tr('err.noGroup', id);
  if (data.groups.length < 2) return tr('err.lastGroup');
  if (data.terminals.some((t) => t.group === id)) return tr('err.groupNotEmpty');
  return null;
}

// "Mover a": the changes as patch entries. The moved one goes last in the target; the source closes the gap (dense 0..n-1)
export function moveTo(terminals, id, group) {
  const t = terminals.find((x) => x.id === id);
  if (!t || t.group === group) return [];
  const rest = terminals.filter((x) => x.group === t.group && x.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return [{ id, group, order: nextOrder(terminals, group) }, ...rest.flatMap((x, i) => (x.order === i ? [] : [{ id: x.id, order: i }]))];
}

// The quick switcher's rows (a1: audit power item 1, Ctrl+Shift+P), pure. items in Aldea order, each { id, label, cwd,
// group (its name, null = sin grupo), word (the state word), state }. The label (and its folder) scores like the picker's
// projects (shared/projects.js score); a group or state word that contains the query counts under any label match.
// Ties: the waiting ones first (attn, then listo), the active one last (Enter with nothing typed goes elsewhere), then
// Aldea order. -> the matching items, each with `hits` (the label's matched indices)
import { score } from './projects.js';

const SIDE = 0.75; // a group or state word: under a label substring (2) and subsequence (1), over a folder (0.5)
const wait = (s) => (s === 'attn' ? 0 : s === 'listo' ? 1 : 2);

export function switchRows(items, query, activeId) {
  const q = (query ?? '').trim().toLowerCase();
  return items.map((it, i) => {
    let [s, hits] = q ? score({ name: it.label, cwd: it.cwd ?? '' }, q) : [1, []];
    if (q && s < SIDE && [it.group, it.word].some((x) => x?.toLowerCase().includes(q))) [s, hits] = [SIDE, []];
    return { it, s, hits, i };
  }).filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || (a.it.id === activeId) - (b.it.id === activeId) || wait(a.it.state) - wait(b.it.state) || a.i - b.i)
    .map((r) => ({ ...r.it, hits: r.hits }));
}

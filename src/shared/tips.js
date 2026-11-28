// The first-time tips (overlay spec §14.1, Task 34), pure: which plate shows now. Once in a lifetime each (`seen` is
// ui.tipsSeen, the caller's model: "Volver a mostrarlos" empties it), one plate at a time, the rest wait their turn.
// want()/done()/flush() -> { show: id | null, seen: the new ui.tipsSeen } when something changed, else null (want only).
// b3 (audit first-run item 4): a tip counts as seen only once someone saw it: done(seen, true) adds the one that went
export const TIPS = ['first-terminal', 'first-attn', 'first-hide', 'first-drag'];

export function createTips() {
  let current = null;
  const queue = [];
  const next = (seen) => {
    while (queue.length) {
      const id = queue.shift();
      if (!seen.includes(id)) { current = id; return { show: id, seen }; }
    }
    return { show: null, seen };
  };
  return {
    current: () => current,
    // canShow false (the island is hidden): it waits for flush()
    want(id, seen, canShow = true) {
      if (!TIPS.includes(id) || seen.includes(id) || current === id || queue.includes(id)) return null;
      queue.push(id);
      return current || !canShow ? null : next(seen);
    },
    // the plate went away: viewed = someone saw it (a click, the mouse over it, or it stayed until the next interaction),
    // then the next one, if any
    done(seen, viewed) {
      const was = current;
      current = null;
      return next(viewed && was && !seen.includes(was) ? [...seen, was] : seen);
    },
    // the island shows again: a waiting one, unless one is already up
    flush(seen) { return current ? { show: null, seen } : next(seen); },
  };
}

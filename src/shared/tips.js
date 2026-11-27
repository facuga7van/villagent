// The first-time tips (overlay spec §14.1, Task 34), pure: which plate shows now. Once in a lifetime each (`seen` is
// ui.tipsSeen, the caller's model: "Volver a mostrarlos" empties it), one plate at a time, the rest wait their turn.
// want()/done()/flush() -> { show: id | null, seen: the new ui.tipsSeen } when something changed, else null (want only)
export const TIPS = ['first-terminal', 'first-attn', 'first-hide', 'first-drag'];

export function createTips() {
  let current = null;
  const queue = [];
  const next = (seen) => {
    while (queue.length) {
      const id = queue.shift();
      if (!seen.includes(id)) { current = id; return { show: id, seen: [...seen, id] }; }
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
    // the plate went away (6 s or a click): the next one, if any
    done(seen) { current = null; return next(seen); },
    // the island shows again: a waiting one, unless one is already up
    flush(seen) { return current ? { show: null, seen } : next(seen); },
  };
}

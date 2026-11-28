// "Traer Villagent" (overlay spec §8): what the global hotkey, a second launch and a tray click do, pure. Main runs it on
// its cached panelState (the renderer pushes it) and its own states; the steps go to the renderer in one 'summon'.
//   hidden    hidden from the tray (or a fullscreen app): 'show' first, then the rest as if it were visible
//   pending   the next terminal that needs you (attn, then listo; oldest first), or null
//   last      the last active terminal, or null (no terminals: the panel opens on the first-run card)
// -> steps: 'show' | 'open:<id>' (switch to it and open the panel, focused) | 'open' | 'focus' | 'close'
export function summon({ hidden, panelOpen, focused, pending, last }) {
  const steps = hidden ? ['show'] : [];
  const to = pending ?? last;
  if (!panelOpen) steps.push(to ? `open:${to}` : 'open');
  else if (!focused) steps.push(pending ? `open:${pending}` : 'focus');
  else steps.push('close');
  return steps;
}

// The new-terminal hotkey (groups design 4.1), pure: "otra igual a donde estaba". Never toggles, never closes anything.
//   hidden    'show' first
//   active    the last active terminal (ui.active, the same one summon goes back to) if it still exists, else null
//   count     how many terminals there are
//   now, last this press and the last one that acted (ms): a held key (auto-repeat) or a bounce within 600 ms does nothing
// -> steps: 'show' | 'new:<id>' (a claude in that terminal's folder and group, the panel open and focused) | 'pick' (the
//    picker: it never guesses) | 'welcome' (no terminal at all: the first-run card and its picker); [] = ignored
export const NEW_GUARD = 600;
export function newSteps({ hidden, active, count, now, last = -Infinity }) {
  if (now - last < NEW_GUARD) return [];
  return [...(hidden ? ['show'] : []), active ? `new:${active}` : count ? 'pick' : 'welcome'];
}

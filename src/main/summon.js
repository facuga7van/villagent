// "Traer Villagent" (overlay spec §8): what the global hotkey, a second launch and a tray click do, pure. Main runs it on
// its cached panelState (the renderer pushes it) and its own states; the steps go to the renderer in one 'summon'.
// r1 (decided, audit power item 3): it goes back where you were, as Windows Terminal's quake mode
//   hidden    hidden from the tray (or a fullscreen app): 'show' first, then the rest as if it were visible
//   last      the last active terminal, or null (no terminals: the panel opens on the first-run card)
//   attn      the oldest terminal in attn other than the panel's active one, or null (a listo never wins)
//   prefer    ui.summonTo: 'attn' (the default: an attn wins over last) | 'last' (never)
// -> steps: 'show' | 'open:<id>' (switch to it and open the panel, focused) | 'open' | 'focus' | 'close'
export function summon({ hidden, panelOpen, focused, attn, last, prefer = 'attn' }) {
  const steps = hidden ? ['show'] : [], wait = prefer === 'last' ? null : attn;
  if (!panelOpen) steps.push(wait || last ? `open:${wait ?? last}` : 'open');
  else if (wait) steps.push(`open:${wait}`); // focused too: "atajo, contesto, atajo, la próxima"
  else steps.push(focused ? 'close' : 'focus');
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

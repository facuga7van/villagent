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

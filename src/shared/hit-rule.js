// Click-through's decision (overlay spec §3), pure: is the pointer over something of ours? The rules in order:
// 1. a drag of ours in progress (the island, a grip, a resize) -> always ours;
// 2. the open panel, the strip, the resize frame, a rename box or a tip plate -> ours;
// 3. the canvas -> ours only where the scene draws something (sceneHit: villager, building, sign or island ground);
// 4. anything else -> passes through.
// zone = what the wiring (renderer/hit.js) found under the pointer: 'panel' | 'strip' | 'rename' | 'frame' | 'tip' | 'canvas' | 'none'
// ('tip' = a first-time tip's plate, Task 34: a click dismisses it)
const OURS = new Set(['panel', 'strip', 'rename', 'frame', 'tip']);

export const decide = ({ dragging, zone, sceneHit }) => !!dragging || OURS.has(zone) || (zone === 'canvas' && !!sceneHit);

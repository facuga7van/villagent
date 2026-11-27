// Every art file the manifest can load (plan Task 18, review 27): the ONE list that sprites.js load() reads and that
// tools/stage-pack.js copies into a build, so the two can't drift. Paths are relative to assets/ (M.root + file).

const LAYERS = (M) => ['base', 'tools', ...M.human.hairs]; // {layer} of a figure strip: every layer load() can ask for

// the named sheets, then each figure strip with {layer} expanded, then the goblin's; no duplicates, in load order
export function sheetsOf(M) {
  const files = [...Object.values(M.sheets)];
  for (const a of Object.values(M.human.anims)) for (const l of LAYERS(M)) files.push(a.path.replace('{layer}', l));
  for (const a of Object.values(M.goblin.anims)) files.push(a.path);
  return [...new Set(files.map((p) => M.root + p))];
}

// an assets/-relative pack file as a path inside the pack folder (assets/sunnyside, or ALDEA_PACK_DIR when staging)
export function packPath(p) {
  if (!p.startsWith('sunnyside/')) throw new Error(`not a pack file: ${p}`);
  return p.slice('sunnyside/'.length);
}

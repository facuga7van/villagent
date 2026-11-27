// Every art file the manifest can load (plan Task 18, review 27): the ONE list that sprites.js load() reads and that
// tools/stage-pack.js copies into a build, so the two can't drift. Files are relative to assets/.

const LAYERS = (M) => ['base', 'tools', ...M.human.hairs]; // {layer} of a figure strip: every layer load() can ask for

// [{ key, file }] in load order, no duplicate files: key = the path as the manifest writes it (what sprites.js looks up),
// file = its root + that path. The named sheets live under M.root; a figure entry (human, goblin) with its own `root`
// loads from there (stream D: the mini goblin derived from the pack, assets/sunnyside/derived/mini-goblin/)
export function filesOf(M) {
  const out = [], seen = new Set();
  const add = (root, key) => { const file = root + key; if (!seen.has(file)) { seen.add(file); out.push({ key, file }); } };
  for (const p of Object.values(M.sheets)) add(M.root, p);
  for (const a of Object.values(M.human.anims)) for (const l of LAYERS(M)) add(M.human.root ?? M.root, a.path.replace('{layer}', l));
  for (const a of Object.values(M.goblin.anims)) add(M.goblin.root ?? M.root, a.path);
  return out;
}

// the files alone (staging)
export const sheetsOf = (M) => filesOf(M).map((f) => f.file);

// an assets/-relative pack file as a path inside the pack folder (assets/sunnyside, or ALDEA_PACK_DIR when staging)
export function packPath(p) {
  if (!p.startsWith('sunnyside/')) throw new Error(`not a pack file: ${p}`);
  return p.slice('sunnyside/'.length);
}

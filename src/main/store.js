import fs from 'node:fs';
import { PALETTE } from '../shared/palette.js';
import { t as tr } from '../shared/i18n.js';

const defaults = () => ({
  version: 1,
  // the first group's name is created in the current language, then it's data
  groups: [{ id: 'g1', name: tr('group.first'), color: PALETTE[0], building: 'granja', order: 0 }],
  terminals: [],
  layout: { village: 'bottom', villageHeight: 0.3, collapsed: false, window: null },
  ui: { active: null, muted: false, motion: true, fontSize: 14, recentCwds: [], language: 'auto' },
});

export function load(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return defaults(); throw e; } // only ENOENT = first run
  try {
    const p = JSON.parse(raw), d = defaults();
    return { ...d, ...p, layout: { ...d.layout, ...p.layout }, ui: { ...d.ui, ...p.ui } };
  } catch {
    const bad = `${file}.bad-${Date.now()}`; // never lose user data silently
    try { fs.renameSync(file, bad); } catch { fs.copyFileSync(file, bad); } // copy if the rename is locked; throws if that fails too
    return defaults();
  }
}

export function save(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(file + '.tmp', file);
}

export function pushRecent(data, cwd) {
  const rest = data.ui.recentCwds.filter((c) => c.toLowerCase() !== cwd.toLowerCase());
  return { ...data, ui: { ...data.ui, recentCwds: [cwd, ...rest].slice(0, 8) } };
}

// only [a-z0-9]: ids must match the hook server's [a-z0-9]+
export const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

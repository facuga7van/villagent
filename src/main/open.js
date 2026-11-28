// Ctrl+click on a path (terminal links): where it points and whether it may be opened. Pure (path.win32 only): main's
// linkCheck / linkOpen call these on every request, the renderer's text is never trusted.
import path from 'node:path';

// never opened directly, whatever Windows would do with them: [Mostrar en la carpeta] only. PATHEXT adds the rest
const EXEC = new Set(['.exe', '.bat', '.cmd', '.com', '.ps1', '.psm1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.msi', '.msc', '.scr',
  '.lnk', '.reg', '.hta', '.cpl', '.jar', '.pif',
  // what also runs on a double click: shortcuts, installers, app manifests, help with script
  '.url', '.appref-ms', '.application', '.msp', '.mst', '.chm', '.sct', '.shb', '.shs', '.vb', '.ws', '.gadget', '.appx', '.appxbundle',
  '.msix', '.msixbundle', '.appinstaller', '.diagcab', '.settingcontent-ms', '.library-ms', '.searchconnector-ms', '.scf', '.xbap', '.inf', '.ins', '.isp']);
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

export const isUnc = (abs) => typeof abs === 'string' && abs.startsWith('\\\\');

export function isExec(file, pathext = process.env.PATHEXT) {
  const e = path.win32.extname(String(file)).toLowerCase();
  return !!e && (EXEC.has(e) || String(pathext || '').toLowerCase().split(';').includes(e));
}

// the text a link showed (its :line:col already gone) -> an absolute Windows path, or null. ctx = { cwd: the terminal's
// folder, home }. Refuses what Windows would read as another file: a trailing dot or space (evil.exe. runs evil.exe), an
// alternate stream (a.txt:x.exe), device names, \\?\ and \\.\ paths
export function resolveLink(p, { cwd, home } = {}) {
  if (typeof p !== 'string' || !p || p.length > 1024 || p.includes('\0')) return null;
  if (/^\\\\[?.]\\/.test(p)) return null;
  let abs;
  if (/^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\')) abs = path.win32.normalize(p);
  else if (/^~[\\/]/.test(p)) abs = home ? path.win32.join(home, p.slice(2)) : null;
  else if (/^\/[A-Za-z]\//.test(p)) abs = path.win32.normalize(`${p[1].toUpperCase()}:\\${p.slice(3)}`); // Git Bash's /d/x
  else abs = cwd ? path.win32.resolve(cwd, p) : null;
  if (!abs || !path.win32.isAbsolute(abs)) return null;
  if (abs.indexOf(':', isUnc(abs) ? 0 : 2) !== -1) return null;
  const base = path.win32.basename(abs);
  if (/[. ]$/.test(base) || DEVICE.test(base)) return null;
  return abs;
}

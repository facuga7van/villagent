import { app, BrowserWindow, Menu } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const AUTO = process.env.ALDEA_AUTO === '1';

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // otherwise Ctrl+R reloads and Ctrl+W closes (spec 4.2)
  const win = new BrowserWindow({ width: 900, height: 1200, show: false });
  win.once('ready-to-show', () => (AUTO ? win.showInactive() : win.show()));
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('renderer:', e.message); });
  win.loadFile(path.join(here, '..', 'renderer', 'index.html'));
  if (AUTO) win.webContents.once('did-finish-load', () => setTimeout(() => app.exit(0), 1500));
});

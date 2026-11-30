// The reply card's preload (main/card.js): it shows text from a transcript (untrusted), so it gets its own few channels and
// none of the panel's (no PTY write, no menus). Main knows which card asks by its sender: the page never names a terminal.
const { contextBridge, ipcRenderer } = require('electron');

const SEND = new Set(['font', 'pin', 'close', 'panel', 'copy', 'link']);
contextBridge.exposeInMainWorld('card', {
  init: () => ipcRenderer.invoke('card:init'),
  send: (ch, v) => { if (SEND.has(ch)) ipcRenderer.send(`card:${ch}`, v); },
  on: (cb) => { ipcRenderer.on('card:update', (_e, p) => cb(p)); },
});

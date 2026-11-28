const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  create: (id, cols, rows) => ipcRenderer.invoke('create', { id, cols, rows }),
  write: (id, data) => ipcRenderer.send('write', { id, data }),
  resize: (id, cols, rows) => ipcRenderer.send('resize', { id, cols, rows }),
  ack: (id, n) => ipcRenderer.send('ack', { id, n }),
  info: () => ipcRenderer.sendSync('info'),
  clipRead: () => ipcRenderer.invoke('clip-read'),
  clipWrite: (s) => ipcRenderer.send('clip-write', s),
  mark: (s) => ipcRenderer.send('mark', s),
  on: (ch, cb) => ipcRenderer.on(ch, (_e, p) => cb(p)),
});

// CommonJS on purpose: a sandboxed preload can't be an ES module. The renderer only gets these channels.
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set(['snapshot', 'wake', 'restart', 'create', 'close', 'patch', 'clipRead', 'pickFolder', 'menu', 'createGroup', 'deleteGroup', 'askDelete', 'projects', 'hideProject', 'isDir', 'setPlace', 'confirm', 'settings', 'claude', 'displays', 'moveTo', 'guide']);
const SEND = new Set(['hideIsland', 'write', 'resizeAll', 'ack', 'focus', 'clipWrite', 'badge', 'hit', 'panelFocus', 'panelState', 'gripDrag', 'need', 'nudge', 'dragStart', 'dragTick', 'dragEnd', 'staged', 'fs', 'sizeStep', 'frame']);
const ON = new Set(['data', 'state', 'exit', 'removed', 'menu', 'hidden', 'shown', 'rearm', 'geometry', 'magnet', 'summon', 'reasons', 'update', 'ui', 'projects']);

contextBridge.exposeInMainWorld('api', {
  invoke: (ch, ...a) => (INVOKE.has(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error(`canal no permitido: ${ch}`))),
  send: (ch, ...a) => { if (SEND.has(ch)) ipcRenderer.send(ch, ...a); },
  on: (ch, cb) => {
    if (!ON.has(ch)) return () => {};
    const f = (_e, ...a) => cb(...a);
    ipcRenderer.on(ch, f);
    return () => ipcRenderer.removeListener(ch, f);
  },
  // the feedback page's one way out (main validates and posts it): { kind, message, email } -> { ok } | { ok: false, reason }
  sendFeedback: (draft) => ipcRenderer.invoke('feedback:send', draft),
});

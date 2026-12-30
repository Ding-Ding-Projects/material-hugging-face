const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('handoff', {
  ask: () => ipcRenderer.invoke('handoff:ask'),
  start: () => ipcRenderer.invoke('handoff:start'),
  do: (what) => ipcRenderer.invoke('handoff:do', String(what)),
  onDownload: (fn) => { ipcRenderer.on('handoff:download', (_e, d) => fn(d)); },
});

// The right-click menu of a text field, drawn by the window itself.
contextBridge.exposeInMainWorld('smallMenu', { on: (fn) => { ipcRenderer.on('menu:open', (_e, p) => fn(p)); }, do: (what, word) => ipcRenderer.invoke('menu:do', what, word) });

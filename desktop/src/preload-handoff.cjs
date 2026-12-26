const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('handoff', {
  ask: () => ipcRenderer.invoke('handoff:ask'),
  start: () => ipcRenderer.invoke('handoff:start'),
  do: (what) => ipcRenderer.invoke('handoff:do', String(what)),
  onDownload: (fn) => { ipcRenderer.on('handoff:download', (_e, d) => fn(d)); },
});

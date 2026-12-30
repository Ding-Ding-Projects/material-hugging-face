const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tokenPrompt', {
  config: () => ipcRenderer.invoke('prompt:config'),
  submit: (values) => ipcRenderer.invoke('prompt:submit', values),
  cancel: () => ipcRenderer.send('prompt:cancel'),
  page: () => ipcRenderer.send('prompt:page'),
});

// The right-click menu of a text field, drawn by the window itself.
contextBridge.exposeInMainWorld('smallMenu', { on: (fn) => { ipcRenderer.on('menu:open', (_e, p) => fn(p)); }, do: (what, word) => ipcRenderer.invoke('menu:do', what, word) });

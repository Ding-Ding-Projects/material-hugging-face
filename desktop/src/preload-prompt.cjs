const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tokenPrompt', {
  config: () => ipcRenderer.invoke('prompt:config'),
  submit: (values) => ipcRenderer.invoke('prompt:submit', values),
  cancel: () => ipcRenderer.send('prompt:cancel'),
  page: () => ipcRenderer.send('prompt:page'),
});

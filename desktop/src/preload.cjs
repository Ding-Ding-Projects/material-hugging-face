const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const group = (prefix, names) => Object.fromEntries(Object.entries(names).map(([name, channel]) => [name, invoke(`${prefix}:${channel}`)]));
const EVENTS = ['go', 'downloads', 'downloaded', 'stream', 'account', 'upload', 'program', 'helper', 'backup', 'coding'];

contextBridge.exposeInMainWorld('materialHuggingFace', {
  window: {
    minimize: () => ipcRenderer.send('window', 'minimize'),
    maximize: () => ipcRenderer.send('window', 'maximize'),
    close: () => ipcRenderer.send('window', 'close'),
  },
  // Right-click menus of text fields, of pages within the page, and of the title bar.
  menus: { on: (fn) => { ipcRenderer.on('menu:open', (_event, what) => fn(what)); }, do: (what, word) => ipcRenderer.invoke('menu:do', what, word) },
  // Hugging Face. Tokens stay in the main process; no call here can read one.
  hub: {
    ...group('hub', {
      call: 'call', page: 'page', curl: 'curl', file: 'file', live: 'live', liveCall: 'live-call',
      accounts: 'accounts', addAccount: 'account-add', useAccount: 'account-use', removeAccount: 'account-remove',
      config: 'config', setConfig: 'config-set', resetConfig: 'config-reset', configLines: 'config-lines',
      planDownload: 'download-plan', download: 'download-add', downloads: 'downloads', pauseDownload: 'download-pause', resumeDownload: 'download-resume', removeDownload: 'download-remove', openDownload: 'download-open',
      cache: 'cache', removeFromCache: 'cache-remove', removePartial: 'cache-partial', verifyCache: 'cache-verify', openCache: 'cache-open',
      pick: 'pick', commit: 'commit', copyRepo: 'copy', refreshAccount: 'account-refresh', stopCommit: 'commit-stop',
      chat: 'chat', follow: 'follow', stopStream: 'stream-stop', servers: 'servers', serverModels: 'server-models',
      inferTasks: 'infer-tasks', infer: 'infer', stopInfer: 'infer-stop', save: 'save', programs: 'program-status', tracker: 'tracker', limits: 'limits', computer: 'computer', first: 'first', runProgram: 'program-run', stopProgram: 'program-stop', tellProgram: 'program-say',
      mcpList: 'mcp-list', mcpSave: 'mcp-save', mcpRemove: 'mcp-remove', mcpTools: 'mcp-tools', mcpCall: 'mcp-call', mcpStop: 'mcp-stop',
    }),
    dropped: (files, into) => ipcRenderer.invoke('hub:dropped', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean), into),
    on: (name, fn) => {
      if (!EVENTS.includes(name)) throw new Error('Unknown event.');
      const listener = (_event, value) => fn(value);
      ipcRenderer.on(`hub:${name}`, listener);
      return () => ipcRenderer.removeListener(`hub:${name}`, listener);
    },
  },
  // Backups at Docker Hub. No password and no token passes through the page.
  backup: group('backup', { now: 'now', models: 'models', signIn: 'sign-in', signOut: 'sign-out', begin: 'begin', resume: 'resume', pause: 'pause', remove: 'remove', forget: 'forget', find: 'find', unlock: 'unlock', restore: 'restore', open: 'open' }),
  bridge: { run: invoke('bridge:run') },
  // The page this computer hosts or belongs to. A username and a password go in, and none comes out.
  remote: { run: invoke('remote:run'), on: (fn) => { const hear = (_event, value) => fn(value); ipcRenderer.on('remote:say', hear); return () => ipcRenderer.removeListener('remote:say', hear); } },
  // Machine tools: virtual disks and virtual machines on this computer.
  machines: { run: invoke('machines:run') },
  notice: { show: invoke('notice:show') },
  updates: group('updates', { status: 'status', download: 'download', cancel: 'cancel', restart: 'restart' }),
  records: { history: invoke('records:history') },
  // The GitHub sign-in is held by the GitHub CLI; no token passes through the page.
  problems: group('problems', { status: 'status', signIn: 'sign-in', cancelSignIn: 'cancel-sign-in', setRepo: 'set-repo', setEnabled: 'set-enabled', add: 'add', send: 'send', clear: 'clear' }),
  data: group('data', { get: 'get', choose: 'choose', apply: 'apply', restart: 'restart' }),
  editor: group('editor', { list: 'list', choose: 'choose', add: 'add', open: 'open', openExport: 'export', get: 'get' }),
  paths: { of: (file) => webUtils.getPathForFile(file), info: invoke('paths:info'), browse: invoke('paths:browse') },
  // Lock and one-time code secrets, encrypted by the operating system.
  vault: group('vault', { available: 'available', put: 'put', get: 'get', remove: 'remove' }),
  dataFolder: { path: invoke('data:folder'), open: invoke('data:open') },
  schedule: { fetch: invoke('schedule:fetch') },
  accessibility: { screenReader: invoke('accessibility:screen-reader') },
});

// The window where a token is pasted. It holds nothing else, and what is typed goes straight to
// the main process: the app's own page never sees a token.
import { BrowserWindow, ipcMain, shell } from 'electron';

let open = null; // its message channels can serve only one window

export function askToken({ parent, preload, config, submit, tokensPage }) {
  if (open) { open.focus(); return Promise.resolve({ ok: false, error: 'The window for a token is already open.' }); }
  return new Promise((done) => {
    const win = (open = new BrowserWindow({
      parent, modal: true, width: 520, height: 560, minWidth: 380, minHeight: 460, show: false, title: 'Add a Hugging Face account', autoHideMenuBar: true, minimizable: false, maximizable: false,
      webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false },
    }));
    const contents = win.webContents;
    const own = (e) => e.sender === contents;
    let outcome = { ok: false, cancelled: true };
    let working = false;
    const onConfig = (e) => (own(e) ? config : null);
    const onSubmit = async (e, values) => {
      if (!own(e) || working) return { ok: false, error: 'Please wait.' };
      working = true;
      const r = await submit(values ?? {}).catch((error) => ({ ok: false, error: error.message }));
      working = false;
      if (r.ok) { outcome = r; setImmediate(() => win.close()); }
      return r;
    };
    const onCancel = (e) => { if (own(e)) win.close(); };
    const onPage = (e) => { if (own(e)) void shell.openExternal(tokensPage); };
    ipcMain.handle('prompt:config', onConfig);
    ipcMain.handle('prompt:submit', onSubmit);
    ipcMain.on('prompt:cancel', onCancel);
    ipcMain.on('prompt:page', onPage);
    contents.on('will-navigate', (e) => e.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.once('ready-to-show', () => win.show());
    win.once('closed', () => {
      open = null;
      ipcMain.removeHandler('prompt:config');
      ipcMain.removeHandler('prompt:submit');
      ipcMain.removeListener('prompt:cancel', onCancel);
      ipcMain.removeListener('prompt:page', onPage);
      done(outcome);
    });
    void win.loadURL('app://prompt/index.html');
  });
}

// The window where a token or a password is typed. It holds nothing else, and what is typed goes
// straight to the main process: the app's own page never sees it.
import { BrowserWindow, ipcMain, shell } from 'electron';
import { giveMenus } from './menus.mjs';

let open = null; // its message channels can serve only one window

export const askToken = (o) => askSecret({ page: 'index.html', title: 'Add a Hugging Face account', ...o });

export function askSecret({ parent, preload, config, submit, tokensPage, page, title, height = 560 }) {
  if (open) { open.focus(); return Promise.resolve({ ok: false, error: 'The window for a token is already open.' }); }
  return new Promise((done) => {
    const win = (open = new BrowserWindow({
      parent, modal: true, width: 520, height, minWidth: 380, minHeight: 460, show: false, title, autoHideMenuBar: true, minimizable: false, maximizable: false,
      webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false },
    }));
    giveMenus(win);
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
    const onPage = (e) => { if (own(e) && tokensPage) void shell.openExternal(tokensPage); };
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
    void win.loadURL(`app://prompt/${page}`);
  });
}

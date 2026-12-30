// Downloads handed over by the browser extension. A link opens a small window that stays on top:
// first the question, then the real download with its controls, then what came of it.
import { join } from 'node:path';
import { giveMenus } from './menus.mjs';

export const SCHEME = 'material-hugging-face';
const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,95})?$/;
const plain = (s, most) => typeof s === 'string' && s.length > 0 && s.length <= most && !/[\0-\x1f\x7f\\]/.test(s);

/** What a link asks for, or null. A link can only name a repository and one file in it: never a folder, an address or an action. */
export function parseLink(link) {
  let u;
  try { u = new URL(String(link)); } catch { return null; }
  if (u.protocol !== `${SCHEME}:` || u.hostname !== 'download' || String(link).length > 2000) return null;
  const type = u.searchParams.get('type') ?? 'model', repo = u.searchParams.get('repo') ?? '', revision = u.searchParams.get('revision') ?? 'main', path = u.searchParams.get('path') ?? '';
  if (!['model', 'dataset', 'space'].includes(type) || !REPO.test(repo) || repo.includes('..') || !plain(revision, 200) || revision.split('/').some((p) => p === '..' || !p)) return null;
  if (path && (!plain(path, 1000) || path.split('/').some((p) => p === '..' || p === '.' || !p))) return null;
  return { type, repo, revision, ...(path ? { path } : {}) };
}
export const linkIn = (argv) => argv.find((a) => a.startsWith(`${SCHEME}://`));

export function createHandoff({ BrowserWindow, ipcMain, hub, reveal, here, words }) {
  const windows = new Map(); // the page's id -> { win, ask, plan, id }
  const own = (e) => windows.get(e.sender.id);
  const tell = (w, d) => { if (!w.win.isDestroyed()) w.win.webContents.send('handoff:download', d); };

  ipcMain.handle('handoff:ask', async (e) => {
    const w = own(e);
    if (!w) return null;
    const p = await hub.downloads.plan({ type: w.ask.type, repo: w.ask.repo, revision: w.ask.revision, ...(w.ask.path ? { files: [w.ask.path] } : {}) });
    const known = p.ok && p.files.length > 0;
    w.ready = known;
    return { ...w.ask, words: await words(), host: new URL(hub.webBase()).host, folder: hub.config.cache(), free: await hub.downloads.free(), ...(known ? { files: p.files.length, total: p.total } : { error: p.ok ? 'That file is not in the repository.' : p.error }) };
  });
  ipcMain.handle('handoff:start', async (e) => {
    const w = own(e);
    if (!w?.ready || w.id) return { ok: false, error: 'It cannot start.' };
    const r = await hub.downloads.add({ type: w.ask.type, repo: w.ask.repo, revision: w.ask.revision, ...(w.ask.path ? { files: [w.ask.path] } : {}) });
    if (r.ok) { w.id = r.id; tell(w, (await hub.downloads.list()).find((d) => d.id === r.id)); }
    return r;
  });
  ipcMain.handle('handoff:do', async (e, what) => {
    const w = own(e);
    if (!w) return;
    if (what === 'close') { w.win.close(); return; }
    if (!w.id) return;
    if (what === 'pause' || what === 'resume') await hub.downloads[what](w.id);
    if (what === 'cancel') { await hub.downloads.remove(w.id); w.win.close(); }
    if (what === 'open') { const d = (await hub.downloads.list()).find((x) => x.id === w.id); if (d) await reveal(d.path); }
  });

  return {
    /** Every change of a download goes to its own window as well. */
    changed(list) { for (const w of windows.values()) { const d = w.id && (Array.isArray(list) ? list : [list]).find((x) => x?.id === w.id); if (d) tell(w, d); } },
    open(link) {
      const ask = parseLink(link);
      if (!ask) return false;
      const same = [...windows.values()].find((w) => JSON.stringify(w.ask) === JSON.stringify(ask));
      if (same) { same.win.focus(); return true; }
      if (windows.size >= 8) return false; // a page cannot cover the screen with them
      const win = new BrowserWindow({
        width: 480, height: 400, minWidth: 380, minHeight: 340, show: false, alwaysOnTop: true, maximizable: false, fullscreenable: false, autoHideMenuBar: true, title: 'Start download',
        webPreferences: { preload: join(here, 'preload-handoff.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
      });
      const key = win.webContents.id;
      windows.set(key, { win, ask });
      giveMenus(win);
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.once('ready-to-show', () => win.show());
      // Closing it leaves a running download running. It is on the Local page as any other.
      win.once('closed', () => windows.delete(key));
      void win.loadURL('app://handoff/index.html');
      return true;
    },
  };
}

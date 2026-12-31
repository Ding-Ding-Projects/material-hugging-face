// The requests the page may make of the main process. Every one checks that it comes from the
// app's own page.
import { cpus, freemem, totalmem } from 'node:os';
import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { registerVault } from './vault.mjs';
import { scheduleFetch } from './schedule-fetch.mjs';
import { askSecret, askToken } from './token-window.mjs';
import { folderName } from './hf/cache.mjs';

export function registerHandlers({ hub, backups, first, workspace, localRun, editors, pathInfo, vault, machines, promptPreload, need, remote }) {
  // Without any editor here, a free one is brought along.
  const editor = async () => { if (!editors.list().editors.length && need) await need('codium').catch(() => {}); };
  const shown = new Set(); // kept here, or a message could be cleared away before it is pressed
  const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => {
    if (!event.senderFrame?.url.startsWith('app://ui/')) throw new Error('Refused.');
    return fn(event, ...args);
  });
  const windowOf = (event) => BrowserWindow.fromWebContents(event.sender);
  const reveal = async (path) => { if (!existsSync(path)) return { ok: false, error: 'It is no longer there.' }; const e = await shell.openPath(path); return { ok: !e, error: e || undefined }; };

  // Hugging Face
  // A message of this computer. A press on it brings the app to the front at the page it is about.
  handle('notice:show', (event, n) => {
    if (!Notification.isSupported()) return { ok: false };
    const href = String(n?.href ?? ''), win = BrowserWindow.fromWebContents(event.sender), note = new Notification({ title: String(n?.title ?? '').slice(0, 120), body: String(n?.body ?? '').slice(0, 300) });
    shown.add(note); const gone = () => shown.delete(note);
    note.on('close', gone); note.on('failed', gone);
    note.on('click', () => { gone(); if (win?.isDestroyed() !== false) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); if (href.startsWith('#/')) win.webContents.send('hub:go', href); });
    note.show();
    return { ok: true };
  });
  handle('hub:call', (_e, op, values) => hub.call(String(op), values));
  handle('hub:page', (_e, url, as) => hub.page(String(url), as));
  handle('hub:curl', (_e, op, values) => hub.curl(String(op), values));
  handle('hub:file', (_e, request) => hub.file(request ?? {}));
  handle('hub:live', (_e, again) => hub.live.list(again === true));
  handle('hub:live-call', (_e, id, values) => hub.live.call(String(id), values));
  handle('hub:accounts', () => hub.accounts.list());
  handle('hub:account-add', async (event) => {
    const found = await hub.accounts.found();
    return askToken({ parent: windowOf(event), preload: promptPreload, tokensPage: `${hub.webBase()}/settings/tokens`, config: { host: new URL(hub.webBase()).host, canSave: hub.accounts.canSave(), found: found?.from ?? null }, submit: (v) => hub.add(v) });
  });
  handle('hub:account-use', (_e, id) => hub.accounts.use(id ?? null));
  handle('hub:account-remove', (_e, id) => hub.accounts.remove(String(id)));
  handle('hub:config', () => hub.config.get());
  handle('hub:config-set', (_e, name, value) => hub.config.set(String(name), value));
  handle('hub:config-reset', () => hub.config.reset());
  handle('hub:config-lines', (_e, kind) => hub.config.lines(String(kind)));
  handle('hub:download-plan', (_e, request) => hub.downloads.plan(request ?? {}));
  handle('hub:download-add', async (event, request) => {
    const r = { ...(request ?? {}) };
    if (r.dir === 'choose') {
      const p = await dialog.showOpenDialog(windowOf(event), { title: 'Where should the files go?', properties: ['openDirectory', 'createDirectory'] });
      if (p.canceled) return { ok: false, cancelled: true };
      r.dir = join(p.filePaths[0], String(r.repo).split('/').pop());
    } else delete r.dir;
    return hub.downloads.add(r);
  });
  handle('hub:downloads', async () => ({ list: await hub.downloads.list(), free: await hub.downloads.free(), memory: totalmem() }));
  for (const what of ['pause', 'resume', 'remove']) handle(`hub:download-${what}`, (_e, id) => hub.downloads[what](String(id)));
  handle('hub:download-open', async (_e, id) => { const d = (await hub.downloads.list()).find((x) => x.id === id); return d ? reveal(d.path) : { ok: false, error: 'It is no longer in the list.' }; });
  handle('hub:cache', () => hub.cache.scan());
  handle('hub:cache-remove', (_e, folder, commits) => hub.cache.remove(String(folder), Array.isArray(commits) ? commits.map(String) : []));
  handle('hub:cache-partial', () => hub.cache.partial());
  handle('hub:cache-verify', (_e, folder, commit) => hub.cache.verify(String(folder), String(commit)));
  handle('hub:cache-open', (_e, type, repo) => { const root = hub.config.cache(); return reveal(repo ? join(root, folderName(String(type), String(repo)).replace(/[\\/]|\.\./g, '')) : root); });
  handle('hub:pick', async (event, kind, into) => {
    const r = await dialog.showOpenDialog(windowOf(event), { properties: kind === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return { ok: false, cancelled: true };
    hub.allow(r.filePaths);
    return hub.expand(r.filePaths, String(into ?? ''));
  });
  // A dropped file has already been chosen by the person; its path comes from the drop itself.
  handle('hub:dropped', (_e, paths, into) => { const list = (Array.isArray(paths) ? paths : []).map(String).filter((p) => pathInfo(p).exists); hub.allow(list); return hub.expand(list, String(into ?? '')); });
  handle('hub:commit', (_e, request) => hub.commit(request ?? {}));
  handle('hub:copy', (_e, request) => hub.copyRepo(request ?? {}));
  handle('hub:account-refresh', (_e, id) => hub.refreshAccount(String(id)));
  handle('hub:commit-stop', (_e, key) => hub.stopCommit(key));
  handle('hub:chat', (_e, request) => hub.streams.chat(request ?? {}));
  handle('hub:follow', (_e, request) => hub.streams.follow(request ?? {}));
  handle('hub:stream-stop', (_e, id) => hub.streams.stop(Number(id)));
  handle('hub:servers', () => hub.servers());
  handle('hub:server-models', (_e, url) => hub.serverModels(String(url)));
  handle('hub:infer-tasks', () => hub.infer.tasks);
  handle('hub:infer', (_e, request) => hub.infer.run(request ?? {}));
  handle('hub:infer-stop', (_e, key) => hub.infer.stop(String(key)));
  for (const what of ['list', 'save', 'remove', 'tools', 'call', 'stop']) handle(`hub:mcp-${what}`, (_e, ...a) => hub.mcp[what](...a));
  // A command that changes something is shown in a dialog of the main process first, so no page can start one by itself.
  handle('hub:program-status', () => hub.programs.status());
  handle('hub:program-run', (event, request) => hub.programs.run(request ?? {}, async ({ line, folder, fetches }) => {
    const r = await dialog.showMessageBox(windowOf(event), { type: 'question', title: 'Run this on your computer?', message: 'Run this on your computer?', detail: `${line.length > 1500 ? `${line.slice(0, 1500)}…` : line}\n\nIn: ${folder}${fetches ? '\n\nuv is needed for this. It is fetched first and kept in the app\'s own folder.' : ''}`, buttons: ['Run it', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true });
    return r.response === 0;
  }));
  let given = first ?? {};
  handle('hub:first', () => { const v = given; given = {}; return v; });
  handle('hub:computer', () => { const t = cpus().map((c) => c.times); const all = t.reduce((n, x) => n + x.user + x.nice + x.sys + x.idle + x.irq, 0); return { all, busy: all - t.reduce((n, x) => n + x.idle, 0), memory: totalmem(), free: freemem() }; });
  handle('hub:limits', () => hub.limits());
  handle('hub:tracker', (_e, request) => hub.tracker(request ?? {}));
  handle('hub:program-say', (_e, r) => hub.programs.say(r ?? {}));
  handle('hub:program-stop', (_e, key) => hub.programs.stop(key));
  handle('hub:save', async (event, name, data) => {
    const r = await dialog.showSaveDialog(windowOf(event), { defaultPath: join(app.getPath('downloads'), String(name).replace(/[\\/:*?"<>|]/g, '_')) });
    return r.canceled || !r.filePath ? { ok: false, cancelled: true } : hub.writeText(r.filePath, typeof data === 'string' ? data : Buffer.from(data));
  });

  // Backups at Docker Hub. The sign-in and the password are typed in a window of their own, never in the page.
  const secret = (event, mode, o, submit) => askSecret({ parent: windowOf(event), preload: promptPreload, page: 'backup.html', title: mode === 'signin' ? 'Docker Hub' : 'Backup', height: mode === 'new' ? 740 : mode === 'signin' ? 680 : 520, tokensPage: 'https://app.docker.com/settings/personal-access-tokens', submit, config: { mode, canSave: backups.canSave(), yue: o?.yue === true, words: Object.fromEntries(Object.entries(o?.words ?? {}).slice(0, 40).map(([k, v]) => [k, String(v)])), name: String(o?.name ?? '').slice(0, 200), user: '' } });
  handle('backup:now', () => backups.now());
  handle('backup:models', () => backups.models());
  handle('backup:sign-in', (event, o) => secret(event, 'signin', o, (v) => backups.signIn(v)));
  handle('backup:sign-out', () => backups.signOut());
  handle('backup:begin', (event, request, o) => secret(event, 'new', o, (v) => backups.begin({ id: String(request?.id), repo: String(request?.repo) }, String(v.password ?? ''))));
  handle('backup:resume', async (event, id, o) => { const r = await backups.resume(String(id)); return r.needs === 'password' ? secret(event, 'open', o, (v) => backups.resume(String(id), String(v.password ?? ''))) : r; });
  for (const what of ['pause', 'remove']) handle(`backup:${what}`, (_e, id) => backups[what](String(id)));
  handle('backup:forget', (_e, repo, tag) => backups.forget(String(repo), String(tag)));
  handle('backup:find', (_e, repo) => backups.find(String(repo)));
  handle('backup:unlock', (event, tags, o) => secret(event, 'open', o, (v) => backups.unlock(Array.isArray(tags) ? tags.map(String) : [], String(v.password ?? ''))));
  handle('backup:restore', async (event, request) => {
    let folder;
    if (request?.into === 'folder') { const p = await dialog.showOpenDialog(windowOf(event), { title: 'Where should the files go?', properties: ['openDirectory', 'createDirectory'] }); if (p.canceled) return { ok: false, cancelled: true }; folder = p.filePaths[0]; }
    return backups.restore({ repo: String(request?.repo), tag: String(request?.tag), into: folder ? 'folder' : 'same', folder });
  });
  handle('backup:open', async (_e, id) => { await backups.now(); return reveal(backups.path(String(id)) ?? ''); });

  // The app's own tools and this computer
  handle('bridge:run', (_e, op) => localRun(op));
  handle('remote:run', (_e, op) => remote?.run(op) ?? { ok: false, error: 'Web control could not be started.' });
  handle('machines:run', (_e, request) => machines(request));
  registerVault(handle, vault);
  handle('accessibility:screen-reader', () => app.accessibilitySupportEnabled);
  handle('schedule:fetch', (_e, request) => scheduleFetch(request ?? {}));
  handle('editor:list', () => editors.list());
  handle('editor:choose', (_e, id) => editors.choose(id));
  handle('editor:add', async (event, args) => {
    // The program is picked in a dialog the main process opens, so the page cannot name one.
    const r = await dialog.showOpenDialog(windowOf(event), { title: 'Choose your editor program', properties: ['openFile'] });
    return r.canceled ? { ok: false, message: '' } : editors.add(r.filePaths[0], args || undefined);
  });
  handle('editor:get', async () => { try { await need('codium'); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } });
  handle('editor:open', async (_e, target) => { mkdirSync(workspace, { recursive: true }); await editor(); return editors.open(target ?? {}); });
  handle('editor:export', async (_e, file) => { await editor(); return editors.openExport(file ?? {}); });
  handle('paths:info', (_e, path) => pathInfo(path));
  handle('paths:browse', async (event, kind) => {
    const r = await dialog.showOpenDialog(windowOf(event), { properties: [kind === 'folder' ? 'openDirectory' : 'openFile'] });
    return r.canceled ? { exists: false } : pathInfo(r.filePaths[0]);
  });
}

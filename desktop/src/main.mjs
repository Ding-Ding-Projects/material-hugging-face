// Material Hugging Face desktop: a frameless Material 3 window. Everything that needs the network
// with an account, the disk or another program happens here; the page only asks for it.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, Notification, protocol, safeStorage, session, shell, Tray } from 'electron';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { POLICIES, resolveInside } from './app-protocol.mjs';
import { runSetupStep, setupStep } from './squirrel.mjs';
import { retryCommand } from './on-path.mjs';
import { registerHandlers } from './ipc.mjs';
import { askSecret } from './token-window.mjs';
import { createEditors } from './editors.mjs';
import { pathInfo } from './paths.mjs';
import { createBackups } from './backup/backups.mjs';
import { createVault } from './vault.mjs';
import { createMachines } from './machines/index.mjs';
import { createRunnerPack } from './machines/runner-pack.mjs';
import { run } from './records/run.mjs';
import { setUpDataFolders, registerRecords } from './records/register.mjs';
import { createHub } from './hf/hub.mjs';
import { takeFirstValues } from './first-values.mjs';
import { createHandoff, linkIn, SCHEME } from './handoff.mjs';
import { answerMenus, giveMenus } from './menus.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const roots = { ui: join(here, '..', 'app-ui'), editor: join(here, '..', 'app-editor'), prompt: join(here, 'prompt'), handoff: join(here, 'handoff') };
const step = setupStep(process.argv);
if (process.env.MHF_PROFILE) app.setPath('userData', resolve(process.env.MHF_PROFILE)); // the app's own tests use a throwaway profile
// Before the app is ready, so the chosen profile folder is the one that is opened.
const folders = step ? null : setUpDataFolders();

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const isInside = (root, path, same = false) => { const r = resolve(root), p = resolve(path); return p === r ? same : p.startsWith(r + sep); };

/** Where an address sends a request on to. Electron's own fetch would take the sign-in along to the next address. */
const locate = (url, headers, signal) => new Promise((ok, no) => {
  const r = net.request({ url, redirect: 'manual' }), stop = () => { r.abort(); no(new Error('stopped')); };
  for (const [k, v] of Object.entries(headers)) r.setHeader(k, v);
  signal?.addEventListener('abort', stop, { once: true });
  r.on('redirect', (_status, _method, to) => { ok(to); r.abort(); }); r.on('response', () => { ok(null); r.abort(); }); r.on('error', no); r.end();
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 420, minHeight: 560, frame: false, titleBarStyle: 'hidden', backgroundColor: '#eef0fc', show: false, title: 'Material Hugging Face',
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.once('ready-to-show', () => win.show());
  // A page that may reach this computer needs this window, so closing it only hides it then. Quitting still quits.
  win.on('close', (event) => {
    if (quitting || !remote?.keeps() || !waitInTray(true)) return;
    event.preventDefault(); win.hide(); win.webContents.setBackgroundThrottling(false);
    if (!toldTray && Notification.isSupported()) { toldTray = true; new Notification({ title: 'Material Hugging Face still runs', body: 'It stays beside the clock, so that your page can reach this computer. Quit it there.' }).show(); }
  });
  win.on('show', () => win.webContents.setBackgroundThrottling(true));
  giveMenus(win, { bar: true });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  // The window keeps the preload bridge, so it never leaves the app's own pages.
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('app://ui/')) event.preventDefault(); });
  void win.loadURL('app://ui/index.html');
  return win;
}

const main = () => BrowserWindow.getAllWindows().find((w) => !w.getParentWindow() && w.webContents.getURL().startsWith('app://ui/'));
let handoff; // downloads handed over by the browser extension
let tray, serving = () => false; // whether another app asks this one for its models
let remote, quitting = false, toldTray = false; // web control, which keeps the window alive behind the scenes
/** Closing the window would cut those apps off, so the app then waits beside the clock. */
function waitInTray(web = false) {
  const icon = join(here, 'tray.png');
  const back = () => { tray?.destroy(); tray = undefined; const w = main(); if (w) { w.show(); w.focus(); } else if (!BrowserWindow.getAllWindows().length) createWindow(); };
  try { tray ??= new Tray(icon); } catch { return false; } // a desktop without such a place
  tray.setToolTip(web ? 'Material Hugging Face: your page reaches this computer' : 'Material Hugging Face: your models stay connected'); tray.on('click', back);
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Material Hugging Face', click: back }, ...(web ? [{ label: 'Stop web control and quit', click: () => void remote?.run({ op: 'level', level: 'off' }).then(() => app.quit()) }] : []), { label: web ? 'Quit' : 'Quit and disconnect the models', click: () => app.quit() }]));
  return true;
}
let early = linkIn(process.argv); // a link that started the app waits until it can be answered
const openLink = (link) => { if (handoff) handoff.open(link); else early = link; };

async function start() {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    const root = roots[u.hostname];
    if (!root) return new Response('Not found', { status: 404 });
    // The small windows share one menu.
    const both = ['prompt', 'handoff'].includes(u.hostname) && /^\/menu\.(js|css)$/.test(u.pathname);
    let file = resolveInside(both ? join(here, 'shared') : root, u.pathname);
    if (!file || !existsSync(file)) file = join(root, 'index.html'); // the page routes by itself
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    headers.set('content-security-policy', POLICIES[u.hostname]);
    headers.set('x-content-type-options', 'nosniff');
    return new Response(res.body, { status: res.status, headers });
  });
  // The microphone is for speech models, and only for the app's own page.
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow, details) => allow(permission === 'clipboard-sanitized-write' || (permission === 'media' && contents.getURL().startsWith('app://ui/') && !(details.mediaTypes ?? []).includes('video'))));

  void retryCommand(process.execPath);
  const profile = app.getPath('userData');
  process.env.MHF_DATA = profile;
  const local = await import('./local/actions.mjs'); // after MHF_DATA is known
  local.startGameSchedules();
  const need = local.startBringing((list) => { const w = main(); if (w && !w.isDestroyed()) w.webContents.send('hub:helper', list); });
  const hub = await createHub({
    need, own: local.ownServers, plan: local.aiPlan(), dir: profile, home: homedir(), safeStorage, version: app.getVersion(), fetch: (url, o) => net.fetch(String(url), o),
    emit: (channel, value) => { if (channel === 'downloads') handoff?.changed(value.list); const w = main(); if (w && !w.isDestroyed()) w.webContents.send(`hub:${channel}`, value); },
  });
  const backups = createBackups({
    dir: profile, vault: createVault({ file: join(profile, 'backup-keys.json'), safeStorage }), version: app.getVersion(), fetch: (url, o) => net.fetch(String(url), o), locate,
    cache: () => hub.config.cache(), links: () => hub.config.symlinks(), downloads: () => hub.downloads.list(), emit: (value) => { const w = main(); if (w && !w.isDestroyed()) w.webContents.send('hub:backup', value); },
  });
  void backups.ready();
  const first = await takeFirstValues(join(process.env.MHF_PROFILE ? profile : join(app.getPath('appData'), 'Material Hugging Face'), 'first-values.json'), hub.config);
  const coding = local.startCoding({ dir: join(profile, 'coding'), version: app.getVersion(), browse: (url) => void shell.openExternal(url), askKey: async ({ name, once, yue, submit }) => { const r = await askSecret({ parent: main(), preload: join(here, 'preload-prompt.cjs'), page: 'backup.html', title: name, height: 480, submit: async (v) => { await submit(String(v.key ?? '').trim()); return { ok: true }; }, config: { mode: once ? 'code' : 'key', name, yue: yue === true } }); if (!r.ok) throw new Error(r.error ?? 'Nothing was typed.'); } });
  coding.on((e) => main()?.webContents.send('hub:coding', e));
  app.on('will-quit', () => remote?.close());
  let stopped = false;
  app.on('before-quit', (event) => {
    quitting = true;
    if (stopped) return;
    hub.close(); void local.aiPlan().stop(); backups.stopAll(); local.ownServers.stopAll(); void local.stopLinks();
    if (!local.gameServersRunning() && !coding.live()) return;
    event.preventDefault();
    Promise.allSettled([local.stopGameServers(), coding.close()]).finally(() => { stopped = true; app.quit(); });
  });

  local.setHub(hub);
  local.setToken(() => hub.accounts.token());
  local.startLinks(() => ({ base: hub.config.hosts().router, token: hub.accounts.token(), headers: hub.config.billTo() ? { 'x-hf-bill-to': hub.config.billTo() } : {} }));
  // A session that works goes on when the window is closed, like a connected app.
  serving = () => local.linksConnected() || coding.busy();
  const workspace = join(app.getPath('documents'), 'Hugging Face');
  // The seed of the passwords of runner jobs has a file of its own, which the page has no way to ask for.
  const seeds = createVault({ file: join(profile, 'runner-pack.json'), safeStorage });
  const runnerPack = createRunnerPack({ need: () => need('gh'), dir: join(profile, 'runner-pack'), gh: (args, input, ms) => run('gh', args, input, ms), spawnGh: (args) => spawn('gh', args, { windowsHide: true, env: { ...process.env, NO_COLOR: '1' } }), secret: { get: () => seeds.get('seed'), put: (v) => seeds.put('seed', v) } });
  // A fault in here must never keep the app from opening.
  try {
    const { createRemote } = await import('./remote/index.mjs'), { cards } = await import('./local/graphics.mjs'), packed = join(here, '..', 'app-remote'), own = existsSync(join(packed, 'Dockerfile'));
    remote = createRemote({ dir: profile, vault: createVault({ file: join(profile, 'web-control.json'), safeStorage }), coding: () => local.coding()?.outside, cards, need, version: app.getVersion(), files: own ? { server: packed, dist: join(packed, 'web'), ui: roots.ui } : { server: join(here, '..', '..', 'remote'), dist: join(here, '..', '..', 'remote', 'dist'), ui: roots.ui }, emit: (e) => { const w = main(); if (w && !w.isDestroyed()) w.webContents.send('remote:say', e); } });
    await remote.start();
  } catch (e) { console.error('Web control could not be started.', e); remote = undefined; }
  registerHandlers({
    remote,
    hub, backups, workspace, first, need,
    machines: createMachines({ runnerPack, appData: app.getPath('appData'), documents: app.getPath('documents'), tools: join(profile, 'installer-tools') }),
    editors: createEditors({ file: join(profile, 'editors.json'), exportDir: join(profile, 'exports'), workspace, isInside }),
    pathInfo: (path) => pathInfo(path, { workspace, isInside }),
    localRun: local.runAction,
    vault: { vault: createVault({ file: join(profile, 'vault.json'), safeStorage }), dataDir: profile, shell },
    promptPreload: join(here, 'preload-prompt.cjs'),
  });
  registerRecords(folders, () => need('gh'));
  answerMenus(ipcMain);
  ipcMain.on('window', (e, what) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w) return;
    if (what === 'minimize') w.minimize();
    if (what === 'maximize') (w.isMaximized() ? w.unmaximize() : w.maximize());
    if (what === 'close') w.close();
  });
  createWindow();
  handoff = createHandoff({ BrowserWindow, ipcMain, hub, here, reveal: (path) => shell.openPath(path), words: () => main()?.webContents.executeJavaScript('document.documentElement.lang').then((l) => (/^(zh|yue)/.test(l) ? 'yue' : 'en'), () => 'en') ?? 'en' });
  // Only a real installation answers links: a portable copy has no lasting place, and a trial profile is not the person's own.
  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE && !process.env.MHF_PROFILE) app.setAsDefaultProtocolClient(SCHEME);
  if (early) handoff.open(early);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}

if (step) runSetupStep(step, { app, shell });
else if (!process.env.MHF_PROFILE && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('open-url', (e, link) => { e.preventDefault(); openLink(link); });
  app.on('second-instance', (_e, argv) => { const link = linkIn(argv); if (link) { openLink(link); return; } const w = main(); if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } else if (tray) tray.emit('click'); });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('Material Hugging Face could not start', String(e?.stack ?? e)); app.exit(1); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !(serving() && waitInTray())) app.quit(); });
}

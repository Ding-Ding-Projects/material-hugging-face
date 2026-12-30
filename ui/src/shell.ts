// The app frame: title bar, navigation rail or bottom bar, tabs, content and keyboard shortcuts.
import { extensionsView } from './views/extensions';
import { toolsView } from './views/tools';
import { TOOLS } from './views/tools/registry';
import { openInEditor } from './editor';
import { render, nothing, TemplateResult } from 'lit';
import { settings, SHIPPED_NAME } from './settings';
import { t, tf, tp, tParts } from './i18n';
import { parse, Location } from './router';
import { icon, plain } from './c';
import { setRerender } from './load';
import { jobs } from './jobs';
import { contextMenu, copy, toast, sound, formatTime, MenuItem } from './ui';
import { PAGES, BOTTOM_BAR, RAIL, RAIL_FOOT, railFor, Page } from './pages';
import { tabKey, tabTitle, ensureTab, closeTab, reopenTab, openEveryTab } from './tabs';
import { drawView } from './views/draw';
import { syncDock, dockMenu, openLayouts, openTabSearch, resetLayout, scrollTop } from './dock';
import { openCatalog } from './catalog';
import { openPalette } from './palette';
import { installEditMenu } from './edit-menu';
import { drafts } from './drafts';
import { notifications, feedFromJobs } from './notifications';
import { settingsView } from './views/settings';
import { accessButton, openAccess } from './a11y';
import { confusionView } from './views/confusion';
import { updatesView, updateBanner } from './views/updates';
import { resetsView } from './resets/view';
import { questionsView } from './views/questions';
import { problemsView } from './views/problems';
import { dataFolderView } from './views/data-folder';
import { changelogView } from './views/changelog';
import { activityView } from './views/activity';
import { historyView } from './views/history';
import { helpView } from './views/help';
import { pressed, shortcut } from './records/shortcuts';
import { trackSettings } from './records/track';
import { startTidy } from './records/tidy';
import { startUpdates } from './records/update-state';
import { startProblemLog } from './records/problem-state';
import { history } from './history';
import { ITEMS } from './views/settings-items';
import { notificationsView } from './views/notifications';
import { hubPage } from './hub/pages';
import { accountBanner } from './hub/banner';
import { html } from './words';
import { statusLine, workBar } from './workbar';
import { onWork } from './work-news';
import { glideMarks, moving } from './motion/list';
import { changeScreen, scrollFor, watchPresses } from './motion/screens';
import { useAppMotion } from './motion/setup';
import { appearanceView, locksView } from './personal/pages';
import { ticketsView } from './personal/tickets';
import { authenticatorView, stopCamera, onScreen as authenticatorOnScreen } from './personal/authenticator';
import { installPersonal, elementMenu } from './personal/install';
import { aidStrip } from './personal/aids';
import { logoSrc } from './personal/logo';

export { PAGES, type Page } from './pages';
export { initTabs, closeTab, openEveryTab } from './tabs';

const desktop = (globalThis as any).materialHuggingFace?.window as undefined | { minimize(): void; maximize(): void; close(): void };
let root: HTMLElement;
let current: Location = parse();
const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 700px)') : undefined;

export function viewFor(l: Location): TemplateResult {
  switch (l.name) {
    case 'notifications': return notificationsView(draw);
    case 'tools': return toolsView(l.params);
    case 'draw': return drawView(draw);
    case 'extensions': return extensionsView(draw);
    case 'appearance': return appearanceView(draw);
    case 'locks': return locksView(draw);
    case 'tickets': return ticketsView(l.params, draw);
    case 'authenticator': return authenticatorView(draw);
    case 'confusion': return confusionView();
    case 'updates': return updatesView();
    case 'resets': return resetsView();
    case 'questions': return questionsView(current.params, draw);
    case 'problems': return problemsView();
    case 'data': return dataFolderView();
    case 'activity': return activityView();
    case 'history': return historyView(draw);
    case 'changelog': return changelogView(draw);
    case 'help': return helpView(current.params, draw);
    case 'settings': return settingsView(l.params, draw);
    default: return hubPage(l.name, l.params) ?? html`<div class="empty lost">${plain() ? nothing : icon('explore_off')}<p>${t('shell.notFound')}</p><a class="h-pill" href="#/home">${plain() ? nothing : icon('home')}${t('shell.goHome')}</a></div>`;
  }
}

const isActive = (p: Page) => current.name === p.id || (p.id === 'hub' && ['repo', 'paper', 'collection', 'user', 'org'].includes(current.name));

function navLabel(p: Page) {
  if (p.emojiOnly) return html`<span class="nav-label" aria-label=${t(p.key)}>${p.emojiOnly}</span>`;
  const parts = tParts(p.key);
  return html`<span class="nav-label">${parts.primary}${parts.secondary ? html`<small>${parts.secondary}</small>` : nothing}</span>`;
}

function navLink(p: Page) {
  const unread = p.id === 'notifications' ? notifications.unread() : 0;
  return html`<a href="#/${p.id}" class=${isActive(p) ? 'active' : ''} aria-current=${isActive(p) ? 'page' : nothing}>${p.emojiOnly ? nothing : icon(p.icon)}${navLabel(p)}${unread ? html` <span class="nav-count" data-n="unread" aria-label=${tf('notices.unreadCount', { count: unread })}>${unread > 99 ? '99+' : unread}</span>` : nothing}</a>`;
}

const byId = (id: string) => PAGES.find((p) => p.id === id)!;
/** More is marked when the page on screen has no place of its own in the bar. */
const moreButton = (shown: string[]) => html`<button class="more-btn ${shown.some((id) => isActive(byId(id))) ? '' : 'active'}" aria-haspopup="dialog" @click=${openCatalog}>${icon('more_horiz')}<span class="nav-label">${t('shell.more')}</span></button>`;

function rail(): TemplateResult {
  // The plain list scrolls, so it holds every everyday page at any height.
  const top = plain() ? RAIL : railFor(innerHeight), shown = [...top, ...RAIL_FOOT];
  return html`<nav class="rail" aria-label=${t('shell.nav')}>${plain() ? nothing : newButton()}${top.map((id) => navLink(byId(id)))}${moreButton(shown)}<span class="rail-gap"></span>${RAIL_FOOT.map((id) => navLink(byId(id)))}</nav>`;
}

function bottomBar(): TemplateResult {
  return html`<nav class="rail bottom-bar" aria-label=${t('shell.nav')}>${BOTTOM_BAR.map((id) => navLink(byId(id)))}${moreButton(BOTTOM_BAR)}</nav>`;
}

const busyText = () => (jobs.running().length ? html`${icon('sync')} <span>${tf('shell.working', { count: jobs.running().length })}</span>` : nothing);

function titleBar(): TemplateResult {
  const s = settings.effective();
  const unread = notifications.unread();
  return html`<header class="title-bar" style="-webkit-app-region: drag">
    <span class="brand">${plain() ? nothing : html`<img src=${logoSrc()} alt="" width="24" height="24">`}<strong>${plain() ? `${tabTitle(tabKey(current))} - ` : nothing}${s.displayName || SHIPPED_NAME}</strong></span>
    ${s.adhd.timeAwareness ? html`<span class="clock">${formatTime(Date.now(), { date: false })}</span>` : nothing}
    <button class="palette-btn" style="-webkit-app-region: no-drag" @click=${openPalette} title="${t('palette.placeholder')} (Ctrl+Shift+F)" aria-label=${t('palette.placeholder')}>${icon('search')}<span>${t('palette.placeholder')}</span><kbd>Ctrl+Shift+F</kbd></button>
    <span class="busy" aria-live="polite"></span>
    ${accessButton()}
    <a class="bell" style="-webkit-app-region: no-drag" href="#/notifications" aria-label="${t('nav.notifications')}, ${tf('notices.unreadCount', { count: unread })}" title=${t('nav.notifications')}>${plain() ? html`${t('nav.notifications')} (${unread})` : html`${icon('notifications')}${unread ? html`<span class="nav-count" aria-hidden="true">${unread > 99 ? '99+' : unread}</span>` : nothing}`}</a>
    ${desktop ? html`<span class="window-controls" style="-webkit-app-region: no-drag">
      <button aria-label=${t('window.minimise')} @click=${() => desktop.minimize()}>${icon('remove')}</button>
      <button aria-label=${t('window.maximise')} @click=${() => desktop.maximize()}>${icon('crop_square')}</button>
      <button aria-label=${t('action.close')} class="close" @click=${() => desktop.close()}>${icon('close')}</button></span>` : nothing}
  </header>`;
}

/** The menus of the plain look, as every classic desktop program has them. */
function menuBar(): TemplateResult {
  const to = (id: string, hash = id) => ({ label: t(byId(id).key), run: () => { location.hash = `#/${hash}`; } }), key = () => tabKey(current);
  const menus: [string, MenuItem[]][] = [
    [tp('File', '檔案'), [{ label: tp('New chat', '新對話'), run: () => { location.hash = '#/chat/new'; } }, to('publish'), { label: t('tabs.new'), run: openCatalog }, { label: t('tabs.close'), shortcut: shortcut('closeTab'), run: () => closeTab(key()) }, { label: tp('Open the closed tab again', '開返啱啱閂咗嗰個分頁'), shortcut: shortcut('reopenTab'), run: reopenTab }, ...(desktop ? [{ label: tp('Exit', '離開'), run: () => desktop!.close() }] : [])]],
    [tp('Edit', '編輯'), [{ label: tp('Find anything', '搵嘢'), shortcut: shortcut('palette'), run: openPalette }, { label: t('dock.find'), run: openTabSearch }, to('history'), to('settings')]],
    [tp('View', '檢視'), [{ label: t('command.reload'), shortcut: 'F5', run: () => location.reload() }, { label: t('dock.layouts'), run: openLayouts }, { label: t('dock.reset'), run: resetLayout }, { label: t('a11y.button'), run: openAccess }, { label: tp('Light', '光'), run: () => settings.set({ theme: 'light' }) }, { label: tp('Dark', '暗'), run: () => settings.set({ theme: 'dark' }) }, { label: tp('Go back to the modern look', '用返現代外觀'), run: () => settings.set({ look: 'modern' }) }]],
    [tp('Go', '去'), PAGES.map((p) => to(p.id))],
    [tp('Tools', '工具'), [to('tools'), ...TOOLS.map((x) => ({ label: t(x.titleKey), run: () => { location.hash = `#/tools/${x.id}`; } })), to('draw'), to('authenticator')]],
    [tp('Help', '幫手'), [to('help'), to('questions'), to('confusion'), to('problems'), to('changelog'), to('updates')]],
  ];
  return html`<nav class="menu-bar" aria-label=${tp('Menus', '選單')}>${menus.map(([name, items]) => html`<button aria-haspopup="menu" @click=${(e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.left, r.bottom, items); }}>${name}</button>`)}</nav>`;
}

/** The workspace actions, at the end of the tab row. A narrow window keeps two and folds the rest. */
function dockTools(): TemplateResult {
  const narrow = !!narrowQuery?.matches;
  const extra = () => [{ label: t('dock.find'), run: openTabSearch }, { label: t('dock.layouts'), run: openLayouts }, { label: t('dock.reset'), run: resetLayout }];
  const menu = (e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.left, r.bottom, [...(narrow ? extra() : []), ...dockMenu(tabKey(current))]); };
  const tool = (label: string, name: string, run: (e: Event) => void, popup: 'dialog' | 'menu' | 'false' = 'dialog') => html`<button class="tab-new" title=${label} aria-label=${label} aria-haspopup=${popup} @click=${run}>${plain() ? label : icon(name)}</button>`;
  return html`<div class="dock-bar">${narrow ? nothing : html`${tool(t('dock.find'), 'manage_search', openTabSearch)}${tool(t('dock.layouts'), 'dashboard', openLayouts)}${tool(t('dock.reset'), 'restart_alt', resetLayout, 'false')}`}${tool(t('tabs.actions'), 'more_vert', menu, 'menu')}${tool(t('tabs.new'), 'add', openCatalog)}</div>`;
}

/** Each page has its own arrangement of the lights behind the glass, always the same one. */
const placeOf = (name: string) => [...name].reduce((n, c) => (n * 7 + c.charCodeAt(0)) % 101, 3) % 4;

/** The one button for anything new: it opens where the finger already is. */
function newButton(): TemplateResult {
  const go = (hash: string) => () => { location.hash = hash; };
  const items = (): MenuItem[] => [
    { label: tp('New chat', '新對話'), icon: 'forum', run: go('#/chat/new') }, { label: tp('Download a model', '下載模型'), icon: 'download', run: go('#/local/downloads') }, { label: tp('Make a picture', '整張相'), icon: 'image', run: go('#/inference/text-to-image') },
    { label: tp('Make a repository', '整個倉庫'), icon: 'upload', run: go('#/publish') }, { label: tp('Fine-tune a model', '微調模型'), icon: 'model_training', run: go('#/train') }, { label: tp('Run something on rented hardware', '租機行嘢'), icon: 'memory', run: go('#/compute') }, { label: tp('Open a tool', '開個工具'), icon: 'handyman', run: go('#/tools') },
  ];
  const label = tp('Start something new', '開始新嘢');
  return html`<button class="fab" aria-label=${label} title=${label} aria-haspopup="menu" @click=${(e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.right + 8, r.top, items()); document.querySelector('.context-menu')?.classList.add('starts'); }}>${icon('add')}</button>`;
}

let drawnAt = '';

export function draw(): void {
  // Rows glide only while the same address is redrawn; a new screen has its own movement.
  if (drawnAt === location.hash) moving(root, drawNow);
  else { drawnAt = location.hash; drawNow(); glideMarks(root); }
}

function drawNow(): void {
  const s = settings.effective();
  const narrow = !!narrowQuery?.matches;
  document.documentElement.dataset.page = current.name;
  document.documentElement.lang = s.language === 'yue' && !s.schoolMode ? 'zh-HK' : 'en';
  render(html`<div class="app ${s.adhd.focus ? 'focus-mode' : ''}">
    ${plain() ? nothing : html`<div class="sky at-${placeOf(current.name)}" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`}
    <a class="skip-link" href="#content" @click=${(e: Event) => { e.preventDefault(); document.getElementById('content')?.focus(); }}>${t('shell.skip')}</a>
    ${titleBar()}${plain() ? menuBar() : nothing}
    <div class="body">
      ${narrow ? nothing : rail()}
      <div class="main">
        ${updateBanner()}
        ${accountBanner(draw)}
        ${aidStrip(draw)}
        <main id="content" class="dock-main" tabindex="-1"><div class="dock-host"></div></main>
      </div>
      ${narrow ? html`<div class="foot"><div class="work-host"></div>${bottomBar()}</div>` : nothing}
    </div>
    ${narrow ? nothing : html`<div class="work-host"></div>`}
  </div>`, root);
  drawBusyOnly();
  drawWork();
  syncDock(root.querySelector('.dock-host') as HTMLElement, viewFor, narrow, dockTools);
  queueMicrotask(() => drafts.sync(root));
}

/** Draws the bar of running work alone; the shell template leaves its place empty. */
function drawWork(): void {
  const el = root.querySelector<HTMLElement>('.work-host'), narrow = !!narrowQuery?.matches;
  if (el) render(html`${workBar(narrow)}${narrow ? nothing : statusLine()}`, el);
}

function arrive(): void {
  current = parse();
  ensureTab(tabKey(current));
}

export function startShell(el: HTMLElement): void {
  root = el;
  useAppMotion();
  setRerender(draw);
  addEventListener('records-redraw', draw);
  trackSettings();
  onWork(drawWork);
  startTidy();
  startUpdates();
  startProblemLog();
  drafts.start(root);
  feedFromJobs();
  notifications.subscribe(draw);
  jobs.subscribe(() => { if (current.name === 'confusion' || current.name === 'home') draw(); else drawBusyOnly(); });
  history.subscribe(() => { if (current.name === 'history') draw(); });
  settings.subscribe(() => draw());
  narrowQuery?.addEventListener('change', draw);
  let was = railFor(innerHeight).length;
  addEventListener('resize', () => { const n = railFor(innerHeight).length; if (n !== was) { was = n; draw(); } });
  watchPresses();
  addEventListener('hashchange', () => {
    const left = current.raw;
    const from = drawnAt || `#/${left}`;
    changeScreen(from, location.hash || '#/home', {
      page: frontPage,
      tabs: { from: tabKey(current), to: tabKey(parse()), order: settings.get().openTabs },
      render: (way) => {
        arrive();
        draw();
        if (!authenticatorOnScreen()) stopCamera();
        settle(left, way, from);
      },
    });
  });
  function settle(left: string, way: 'back' | 'other', from: string): void {
    // Nothing to say while the page with the unsent text is still on screen in another panel.
    const onScreen = [...root.querySelectorAll<HTMLElement>('.dock-page')].some((p) => p.dataset.route === left);
    if (left !== current.raw && !onScreen && drafts.has(`${left}::`)) toast(t('draft.kept'));
    // Going back puts the page where it was left, with the keyboard on the row that was opened.
    const opened = way === 'back' ? [...(frontPage()?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].find((a) => a.getAttribute('href') === from) : undefined;
    (opened ?? document.getElementById('content'))?.focus({ preventScroll: true });
    if (way === 'back') frontPage()?.scrollTo?.(0, scrollFor(location.hash));
    else scrollTop();
  }
  addEventListener('vocabulary-changed', () => draw());
  addEventListener('keydown', (e) => {
    const run = { palette: openPalette, access: openAccess, closeTab: () => closeTab(tabKey(current)), reopenTab }[pressed(e) ?? ''];
    if (run) { e.preventDefault(); run(); }
    // Not with Alt: AltGr arrives as Ctrl+Alt and types characters on many keyboards.
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') { e.preventDefault(); void openInEditor(''); }
  });
  const everywhere = (): MenuItem[] => [
    { label: t('palette.placeholder'), shortcut: shortcut('palette'), run: openPalette },
    { label: t('tabs.new'), run: openCatalog },
    { label: t('tabs.close'), shortcut: shortcut('closeTab'), run: () => closeTab(tabKey(current)) },
    { label: t('action.openEveryTab'), run: openEveryTab },
    { label: t('command.reload'), shortcut: 'F5', run: () => location.reload() },
    { label: t('nav.settings'), run: () => (location.hash = '#/settings') },
  ];
  addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement;
    // A text field gets its menu from the desktop side, which knows what can be pasted and how a word is spelled.
    // The search field of an open dropdown stands behind a shadow root, so the innermost element is asked.
    const inner = e.composedPath()[0] as HTMLElement | undefined;
    if (target.closest('input, textarea, md-outlined-text-field') || target.isContentEditable || inner?.matches?.('input, textarea')) return;
    e.preventDefault();
    const tab = target.closest<HTMLElement>('.dv-tab')?.querySelector<HTMLElement>('.mr-tab[data-key]') ?? target.closest<HTMLElement>('.mr-tab[data-key]');
    const box = target.getBoundingClientRect();
    // The keyboard menu key reports no pointer position, so open beside the focused element.
    const [x, y] = e.clientX || e.clientY ? [e.clientX, e.clientY] : [box.left, box.bottom];
    if (tab) { contextMenu(x, y, dockMenu(tab.dataset.key!)); return; }
    const link = target.closest('a') as HTMLAnchorElement | null;
    const sel = getSelection()?.toString();
    const picture = target.closest('img');
    const setting = target.closest<HTMLElement>('.setting-item')?.id.replace('setting-', '');
    contextMenu(x, y, [
      ...(setting ? [{ label: t('menu.settingLink'), run: () => copy(`${location.href.split('#')[0]}#/settings/${ITEMS.find((i) => i.id === setting)?.section}/${setting}`, 'Link') }] : []),
      ...(sel ? [{ label: t('menu.copySelection'), shortcut: 'Ctrl+C', run: () => copy(sel, 'Selection') }] : []),
      ...(link ? [{ label: t('action.open'), run: () => link.click() }, { label: t('menu.copyLink'), run: () => copy(link.href, 'Link') }] : []),
      ...(picture?.naturalWidth ? [{ label: t('draw.onThis'), run: () => void import('./views/draw').then((m) => m.drawOn(picture)) }] : []),
      ...elementMenu(target),
      ...everywhere(),
    ]);
  });
  installEditMenu(everywhere);
  arrive();
  installPersonal(draw);
  draw();
}

/** The docked panel showing the address in the bar. */
function frontPage(hash = location.hash): HTMLElement | undefined {
  const at = hash.replace(/^#\/?/, '') || 'home';
  return [...root.querySelectorAll<HTMLElement>('.dock-page')].find((p) => p.dataset.route === at);
}

/** The only place that draws into .busy; the shell template leaves it empty so two renders never share it. */
function drawBusyOnly(): void {
  const el = root.querySelector('.busy');
  if (el) render(busyText(), el as HTMLElement);
}

export { sound, toast };

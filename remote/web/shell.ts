// The frame: the computer on screen, the rail or the bottom bar, the page, menus and keys.
import { html, nothing, render, TemplateResult } from 'lit';
import { settings } from '@app/settings';
import { t, tp } from '@app/i18n';
import { parse, Location } from '@app/router';
import { btn, icon, iconBtn, plain } from '@app/c';
import { setRerender } from '@app/load';
import { contextMenu, copy, type MenuItem } from '@app/ui';
import { openPalette } from '@app/palette';
import { openAccess } from '@app/a11y';
import { notifications } from '@app/notifications';
import { notificationsView } from '@app/views/notifications';
import { confusionView } from './confusion';
import { homeHelp } from './home-screen';
import { historyView } from '@app/views/history';
import { appearanceView, locksView } from '@app/personal/pages';
import { installPersonal, elementMenu } from '@app/personal/install';
import { aidStrip } from '@app/personal/aids';
import { trackSettings } from '@app/records/track';
import { pressed, shortcut } from '@app/records/shortcuts';
import { history } from '@app/history';
import { changeScreen, scrollFor, watchPresses } from '@app/motion/screens';
import { useAppMotion } from '@app/motion/setup';
import { moving } from '@app/motion/list';
import { PAGES, RAIL } from './pages';
import { hubPage, TOPICS } from './views';
import { enterView } from './enter';
import { joinHelp } from './computers';
import { badge, level, mark } from './parts';
import { giveKey, phone } from './phone';
import { choose, hear, here, S, signOut, watch } from './net';

let root: HTMLElement, current: Location = parse();
const narrow = matchMedia('(max-width: 800px)');
const place = () => (current.name === 'home' && !location.hash ? 'home' : current.name);
function view(l: Location): TemplateResult {
  switch (l.name) {
    case 'notifications': return notificationsView(draw);
    case 'appearance': return appearanceView(draw);
    case 'locks': return locksView(draw);
    case 'history': return historyView(draw);
    case 'confusion': return confusionView();
    default: return hubPage(l.name, l.params) ?? html`<div class="w-empty">${badge('explore_off', 's')}<p>${t('shell.notFound')}</p>${btn(tp('Your computers', '你嘅電腦'), () => { location.hash = '#/home'; }, { kind: 'tonal' })}</div>`;
  }
}
/** The computers in a menu with its search bar, so the one on screen changes from anywhere. */
const pick = (e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.left, r.bottom + 4, [...S.computers.map((c): MenuItem => ({ label: `${c.name}, ${level(c)}`, icon: c.id === S.at ? 'check' : 'computer', run: () => { choose(c.id); if (['home', 'chat', 'agents'].includes(current.name)) location.hash = current.name === 'home' ? '#/now' : `#/${current.name}`; } })), { label: tp('All computers', '所有電腦'), icon: 'devices', run: () => { location.hash = '#/home'; } }, { label: tp('Join a computer', '加入一部電腦'), icon: 'add', run: joinHelp }]); };
const busy = (): string => { const c = here(); if (!c) return ''; const n = c.brief?.running ?? 0, a = c.brief?.asking.length ?? 0; return !c.online ? tp('Away', '唔喺度') : a ? tp(`${a} waiting for your yes`, `${a} 樣等你批准`) : n ? tp(`Online, ${n} running`, `喺線，${n} 樣行緊`) : tp('Online', '喺線'); };
const picker = (): TemplateResult | typeof nothing => { const c = here(); return c ? html`<button class="w-picker" id="w-picker" aria-haspopup="menu" @click=${pick}>${badge('computer', c.online ? 'P' : 'n')}<span class="f1"><b class="el" data-user-text>${c.name}</b><small class="el">${busy()}</small></span>${plain() ? nothing : icon('expand_more')}</button>` : nothing; };
const account = (e: Event) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); contextMenu(r.right - 240, r.bottom + 4, [{ label: tp('Devices and password', '裝置同密碼'), icon: 'devices', run: () => { location.hash = '#/settings'; } }, { label: t('a11y.button'), icon: 'accessibility_new', run: openAccess }, { label: t('nav.notifications'), icon: 'notifications', run: () => { location.hash = '#/notifications'; } }, { label: '🐤', run: () => { location.hash = '#/confusion'; } }, { label: plain() ? tp('Modern look', '現代外觀') : tp('Plain look', '簡單外觀'), icon: 'contrast', run: () => settings.set({ look: plain() ? 'modern' : 'plain' }) }, phone() ? { label: tp('This phone', '呢部電話'), icon: 'smartphone', run: () => phone()!.open('menu') } : { label: tp('Put it on the Home Screen', '擺上主畫面'), icon: 'add_to_home_screen', run: homeHelp }, { label: tp('Sign out', '登出'), icon: 'logout', run: () => void signOut() }]); };
const link = (id: string): TemplateResult => { const p = PAGES.find((x) => x.id === id)!, on = place() === id, asks = id === 'agents' ? here()?.brief?.asking.length ?? 0 : 0; return html`<a href="#/${id}" class=${on ? 'active' : ''} aria-current=${on ? 'page' : nothing}>${icon(p.icon)}<span class="nav-label">${t(p.key)}</span>${asks ? html`<span class="w-dotn" aria-label=${tp(`${asks} waiting`, `${asks} 樣等緊`)}>${asks}</span>` : nothing}</a>`; };
function top(): TemplateResult {
  const n = notifications.unread();
  return html`<header class="w-top">${narrow.matches ? nothing : html`<a class="w-mark" href="#/home">${plain() ? nothing : mark()}<strong>${settings.effective().displayName || 'Material Hugging Face'}</strong></a>`}${picker()}
    <span class="w-tools">${iconBtn('search', `${t('palette.placeholder')} (${shortcut('palette')})`, openPalette)}${narrow.matches ? nothing : html`<a class="w-bird" href="#/confusion" aria-label=${t('confusion.title')}>🐤</a><a class="w-bell" href="#/notifications" aria-label=${t('nav.notifications')} title=${t('nav.notifications')}>${plain() ? t('nav.notifications') : icon('notifications')}${n ? html`<span class="w-dotn">${n}</span>` : nothing}</a>`}<button class="w-me" id="w-me" aria-haspopup="menu" aria-label=${tp(`Your account, ${S.me.name}`, `你嘅戶口，${S.me.name}`)} @click=${account}>${plain() ? S.me.name : [...S.me.name][0]?.toUpperCase()}</button></span></header>`;
}
let at = '';
export function draw(): void { if (at === location.hash) moving(root, now); else { at = location.hash; now(); } }
function now(): void {
  const s = settings.effective(); document.documentElement.dataset.page = current.name; document.documentElement.lang = s.language === 'yue' && !s.schoolMode ? 'zh-HK' : 'en';
  const c = here(), asks = c?.brief?.asking.length ?? 0; document.title = `${asks ? `(${asks}) ` : ''}${c && S.phase === 'in' ? c.name : 'Material Hugging Face'}`;
  if (S.phase === 'in') void giveKey();
  if (S.phase === 'in') watch(TOPICS[current.name] ?? []);
  const nav = html`<nav class="rail ${narrow.matches ? 'bottom-bar' : ''}" aria-label=${t('shell.nav')}>${RAIL.map(link)}</nav>`;
  render(S.phase === 'loading' ? html`<div class="w-empty full" aria-busy="true">${mark()}</div>` : S.phase !== 'in' ? enterView() : html`<div class="w-app">
    <a class="skip-link" href="#content" @click=${(e: Event) => { e.preventDefault(); document.getElementById('content')?.focus(); }}>${t('shell.skip')}</a>
    ${top()}<div class="w-mid">${narrow.matches ? nothing : nav}<main id="content" tabindex="-1">${aidStrip(draw)}<div class="w-page" data-page=${current.name}>${view(current)}</div></main></div>${narrow.matches ? nav : nothing}</div>`, root);
}
/** Tells about a question also while another page or another tab is on screen. */
let known = new Set<string>();
hear((topic) => {
  if (topic !== 'computers' && topic !== 'again') return;
  const next = new Set<string>();
  for (const c of S.computers) for (const a of c.brief?.asking ?? []) { const k = `${c.id}/${a.id}/${a.text}`; next.add(k); if (!known.has(k) && !(current.name === 'agents' && current.params[0] === a.id && !document.hidden)) notifications.add({ source: 'action', tone: 'info', title: tp(`${a.tool} waits for your yes`, `${a.tool} 等你批准`), detail: `${c.name}: ${a.text}`.slice(0, 200), href: c.id === S.at ? `#/agents/${encodeURIComponent(a.id)}` : '#/home' }); }
  known = next;
});
export function startShell(el: HTMLElement): void {
  root = el; useAppMotion(); setRerender(draw); addEventListener('records-redraw', draw); trackSettings(); notifications.subscribe(draw); history.subscribe(() => { if (current.name === 'history') draw(); }); settings.subscribe(() => draw()); narrow.addEventListener('change', draw); watchPresses();
  const page = () => root.querySelector<HTMLElement>('#content') ?? undefined;
  addEventListener('hashchange', () => { const from = at || '#/home'; changeScreen(from, location.hash || '#/home', { page, tabs: { from: current.name, to: parse().name, order: RAIL }, render: (way) => { current = parse(); draw(); document.getElementById('content')?.focus({ preventScroll: true }); page()?.scrollTo(0, way === 'back' ? scrollFor(location.hash) : 0); } }); });
  addEventListener('vocabulary-changed', () => draw());
  addEventListener('keydown', (e) => { const run = { palette: openPalette, access: openAccess }[pressed(e) ?? '']; if (run && S.phase === 'in') { e.preventDefault(); run(); } });
  addEventListener('contextmenu', (e) => {
    const x = e.target as HTMLElement; if (x.closest('input, textarea, md-outlined-text-field') || S.phase !== 'in') return; e.preventDefault();
    const a = x.closest('a') as HTMLAnchorElement | null, sel = getSelection()?.toString(), box = x.getBoundingClientRect(), go = (h: string) => () => { location.hash = h; };
    contextMenu(e.clientX || box.left, e.clientY || box.bottom, [...(sel ? [{ label: t('menu.copySelection'), icon: 'content_copy', run: () => void copy(sel, 'Selection') }] : []), ...(a ? [{ label: t('action.open'), icon: 'open_in_new', run: () => a.click() }, { label: t('menu.copyLink'), icon: 'link', run: () => void copy(a.href, 'Link') }] : []), ...elementMenu(x), { label: t('palette.placeholder'), icon: 'search', shortcut: shortcut('palette'), run: openPalette }, ...PAGES.map((p): MenuItem => ({ label: p.emojiOnly ?? t(p.key), icon: p.emojiOnly ? undefined : p.icon, run: go(`#/${p.id}`) })), { label: t('command.reload'), icon: 'refresh', shortcut: 'F5', run: () => location.reload() }]);
  });
  installPersonal(draw); draw();
}

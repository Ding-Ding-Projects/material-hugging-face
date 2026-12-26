// The first page: what is going on, where you were, and what is popular today.
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, when } from '../views/parts';
import { get, hub, WHY_NO_HUB } from './api';
import { at, bytes, fromWeb } from './format';
import { me, running, state } from './state';
import { recent } from './recent';
import { repoCard } from './browse';
import { downloadRow } from './local';
import { chats } from './chat/store';
import { liveCount } from './chat/engine';
import { shapeAvatar } from './shape';
import { buildLine } from '../build';

let jump = '';
export function homeView(): TemplateResult {
  const a = me();
  const last = recent.list().slice(0, 8);
  const now = running();
  const hour = new Date().getHours();
  const hello = hour < 5 ? say('Good night') : hour < 12 ? say('Good morning') : hour < 18 ? say('Good afternoon') : say('Good evening');
  const go = (e: Event) => { e.preventDefault(); const s = jump.trim(); if (!s) return; const web = /^https?:/.test(s) ? fromWeb(s) : /^[\w.-]+\/[\w.-]+$/.test(s) ? at('repo', 'model', s) : null; if (web) location.hash = web; else { import('./browse').then((b) => b.openWith('models', { search: s })); } jump = ''; };
  if (!chats.ready) void chats.load().then(redraw);
  const talks = chats.all().filter((c) => !c.archived).slice(0, 4);
  return html`<section class="h-hero"><div class="f1"><h1>${hello}${a ? html`, ${a.fullname.split(' ')[0]}` : nothing}</h1><p>${say('Find a model, talk to it, or bring it onto this computer.')}</p>
      <form class="h-search big" @submit=${go}>${icon('search')}<input id="home-search" aria-label=${say('Name, owner/name or an address')} placeholder=${say('Name, owner/name or an address')} .value=${jump} @input=${(e: Event) => { jump = (e.target as HTMLInputElement).value; }}><button class="h-round tone" aria-label=${say('Go')}>${icon('arrow_forward')}</button></form>
      <div class="row wrap">${btn(say('Start a chat'), () => { location.hash = '#/chat/new'; }, { icon: 'forum', important: true })}${btn(say('Make a picture'), () => { location.hash = at('inference', 'text-to-image'); }, { icon: 'image', kind: 'tonal' })}${btn(say('Publish'), () => { location.hash = '#/publish'; }, { icon: 'upload', kind: 'tonal' })}</div>${buildLine()}</div>
      ${a ? html`<a class="h-me" href="#/account">${avatar(a.name, a.avatar, 72)}<strong>${a.name}</strong></a>` : hub() ? html`<div class="card h-warm">${icon('account_circle')}<p>${say('Add your account to chat, upload and see private repositories.')}</p>${btn(say('Add your account'), () => void addAccount(), { kind: 'tonal' })}</div>` : nothing}</section>
    ${now.length ? html`<h2>${say('Downloading')}</h2><ul class="h-stack">${now.slice(0, 3).map(downloadRow)}</ul>` : nothing}
    <div class="h-grid wide">
      ${card(html`<div class="row sb"><h2>${say('Where you were')}</h2>${last.length ? iconBtn('delete_sweep', say('Clear this list'), () => { recent.clear(); redraw(); }) : nothing}</div>${last.length ? html`<ul class="h-rows small">${last.map((r) => html`<li data-key=${r.href}>${icon(r.icon)}<a class="f1" href=${r.href}>${r.label}</a><small class="muted">${when(r.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('What you open is listed here.')}</p>`}`)}
      ${card(html`<div class="row sb"><h2>${say('Chats')}</h2>${liveCount() ? html`<span class="badge state-running">${say`${liveCount()} writing`}</span>` : nothing}</div>${talks.length ? html`<ul class="h-rows small">${talks.map((c) => html`<li>${shapeAvatar(c.model, 32)}<a class="f1" href=${at('chat', c.id)}>${c.title || say('New chat')}</a><small class="muted">${when(c.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('No chats yet.')}</p>`}`)}
      ${card(html`<h2>${say('On this computer')}</h2>${hub() ? load('cache', () => hub()!.cache(), (c) => html`<p class="h-big" data-n="cache">${bytes(c.size)}</p><p class="muted">${say`${c.repos.length} repositories downloaded`}${state.free !== undefined ? html`, ${say`${bytes(state.free)} free`}` : nothing}</p><p><a href=${at('local', 'cache')}>${say('Look inside')}</a></p>`) : html`<p class="muted">${WHY_NO_HUB}</p>`}`)}
    </div>
    ${hub() ? html`<div class="row sb"><h2>${say('Popular today')}</h2>${iconBtn('refresh', say('Look again'), () => refresh('home:', true))}</div>
      ${load('home:models', () => get<any[]>('models.list', { sort: 'trendingScore', limit: 6, full: true }), (l) => html`<ul class="h-grid">${l.map((x) => repoCard('model', x))}</ul>`)}
      ${load('home:spaces', () => get<any[]>('spaces.list', { sort: 'trendingScore', limit: 6, full: true }), (l) => html`<ul class="h-grid">${l.map((x) => repoCard('space', x))}</ul>`)}
      ${load('home:papers', () => get<any[]>('papers.daily', { limit: 5 }), (l) => card(html`<div class="row sb"><h2>${say('Papers of the day')}</h2><a href=${at('hub', 'papers')}>${say('All papers')}</a></div><ul class="h-rows small">${l.map((p) => html`<li>${icon('article')}<a class="f1" href=${at('paper', p.paper?.id)}>${p.title ?? p.paper?.title}</a><small>${p.paper?.upvotes}</small></li>`)}</ul>`))}` : empty(WHY_NO_HUB, 'desktop_windows')}`;
}

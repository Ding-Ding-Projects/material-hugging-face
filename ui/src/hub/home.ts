// The first page: what is going on, where you were, and what is popular today.
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, when } from '../views/parts';
import { get, hub, RepoType, WHY_NO_HUB } from './api';
import { at, bytes, fromWeb } from './format';
import { me, state } from './state';
import { allWork } from '../workbar';
import { tp } from '../i18n';
import { recent } from './recent';
import { repoRow } from './browse';
import { ring } from './ring';
import { chats } from './chat/store';
import { liveCount } from './chat/engine';
import { shapeAvatar } from './shape';
import { buildLine } from '../build';

let jump = '', tab = 'models';
const TRENDING: Record<string, [string, Record<string, unknown>, RepoType?]> = {
  models: ['models.list', { sort: 'trendingScore', limit: 8, full: true }, 'model'], datasets: ['datasets.list', { sort: 'trendingScore', limit: 8, full: true }, 'dataset'],
  spaces: ['spaces.list', { sort: 'trendingScore', limit: 8, full: true }, 'space'], papers: ['papers.daily', { limit: 10 }],
};
const TAB_NAMES: Record<string, () => string> = { models: () => say('Models'), datasets: () => say('Datasets'), spaces: () => 'Spaces', papers: () => tp('Papers', '論文') };

export function homeView(): TemplateResult {
  const a = me();
  const last = recent.list().slice(0, 8);
  const now = allWork().filter((w) => !w.waiting);
  const hour = new Date().getHours();
  const hello = hour < 5 ? say('Good night') : hour < 12 ? say('Good morning') : hour < 18 ? say('Good afternoon') : say('Good evening');
  const go = (e: Event) => { e.preventDefault(); const s = jump.trim(); if (!s) return; const web = /^https?:/.test(s) ? fromWeb(s) : /^[\w.-]+\/[\w.-]+$/.test(s) ? at('repo', 'model', s) : null; if (web) location.hash = web; else { import('./browse').then((b) => b.openWith('models', { search: s })); } jump = ''; };
  if (!chats.ready) void chats.load().then(redraw);
  const talks = chats.all().filter((c) => !c.archived).slice(0, 4);
  const about = (id: string, h: string, words: string, i: string) => html`<a class="h-pill" href=${h} data-key=${id}>${icon(i)}<span>${words}</span></a>`;
  const [op, v, type] = TRENDING[tab] ?? TRENDING.models;
  return html`<section class="h-hero"><div class="f1"><h1>${hello}${a ? html`, ${a.fullname.split(' ')[0]}` : nothing}</h1><p>${say('Find a model, talk to it, or bring it onto this computer.')}</p>
      <form class="h-search big" @submit=${go}>${icon('search')}<input id="home-search" aria-label=${say('Name, owner/name or an address')} placeholder=${say('Name, owner/name or an address')} .value=${jump} @input=${(e: Event) => { jump = (e.target as HTMLInputElement).value; }}><button class="h-round tone" aria-label=${say('Go')}>${icon('arrow_forward')}</button></form>
      <nav class="row wrap h-quick" aria-label=${tp('Start with', '由呢度開始')}>${about('model', at('hub', 'models'), tp('Find a model', '搵模型'), 'search')}${about('chat', '#/chat/new', say('Start a chat'), 'forum')}${about('picture', at('inference', 'text-to-image'), say('Make a picture'), 'image')}${about('data', at('publish', 'dataset'), tp('Make a dataset', '整數據集'), 'database')}${about('train', '#/train', tp('Fine-tune', '微調'), 'model_training')}${about('space', at('hub', 'spaces'), tp('Try a Space', '試 Space'), 'widgets')}${about('publish', '#/publish', say('Publish'), 'upload')}</nav></div>
      ${a ? html`<a class="h-me" href="#/account">${avatar(a.name, a.avatar, 72)}<strong>${a.name}</strong></a>` : hub() ? html`<div class="card h-warm">${icon('account_circle')}<p>${say('Add your account to chat, upload and see private repositories.')}</p>${btn(say('Add your account'), () => void addAccount(), { kind: 'tonal' })}</div>` : nothing}</section>
    <div class="h-home">
      ${hub() ? card(html`<div class="row sb wrap"><h2>${icon('bolt')}${say('Popular today')}</h2><span class="row"><a href=${at('hub', tab)}>${tp('See all', '睇晒')}</a>${iconBtn('refresh', say('Look again'), () => refresh('home:', true))}</span></div>
        <div class="h-tabs small" role="tablist" aria-label=${say('Popular today')}>${Object.keys(TRENDING).map((k) => html`<button role="tab" class=${k === tab ? 'on' : ''} aria-selected=${String(k === tab)} @click=${() => { tab = k; redraw(); }}>${TAB_NAMES[k]()}</button>`)}</div>
        ${type ? load(`home:${tab}`, () => get<any[]>(op, v), (l) => html`<ul class="h-repos">${l.map((x) => repoRow(type, x))}</ul>`)
          : load('home:papers', () => get<any[]>(op, v), (l) => html`<ul class="h-rows">${l.map((p) => html`<li>${icon('article')}<a class="f1" href=${at('paper', p.paper?.id)}>${p.title ?? p.paper?.title}</a><small>${p.paper?.upvotes}</small></li>`)}</ul>`)}`) : empty(WHY_NO_HUB, 'desktop_windows')}
      <div class="h-stack">
        ${now.length ? card(html`<h2>${icon('downloading')}${tp('Running now', '而家做緊')}</h2><ul class="h-rows">${now.slice(0, 4).map((w) => html`<li data-key=${w.id}>${ring(w.share)}<span class="f1">${w.href ? html`<a href=${w.href}><strong>${w.title}</strong></a>` : html`<strong>${w.title}</strong>`}<small>${w.detail ?? tp('Working', '做緊')}</small></span>${w.pause ? iconBtn('pause', `${say('Pause')}: ${w.title}`, w.pause) : w.stop ? iconBtn('stop', `${say('Stop')}: ${w.title}`, w.stop) : nothing}</li>`)}</ul>`, 'h-warm') : nothing}
        ${card(html`<div class="row sb"><h2>${icon('forum')}${say('Chats')}</h2>${liveCount() ? html`<span class="badge state-running">${say`${liveCount()} writing`}</span>` : nothing}</div>${talks.length ? html`<ul class="h-rows small">${talks.map((c) => html`<li>${shapeAvatar(c.model, 32)}<a class="f1" href=${at('chat', c.id)}>${c.title || say('New chat')}</a><small class="muted">${when(c.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('No chats yet.')}</p>`}`)}
        ${card(html`<div class="row sb"><h2>${icon('history')}${say('Where you were')}</h2>${last.length ? iconBtn('delete_sweep', say('Clear this list'), () => { recent.clear(); redraw(); }) : nothing}</div>${last.length ? html`<ul class="h-rows small">${last.map((r) => html`<li data-key=${r.href}>${icon(r.icon)}<a class="f1" href=${r.href}>${r.label}</a><small class="muted">${when(r.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('What you open is listed here.')}</p>`}`)}
        <div class="h-pair">${card(html`<h2>${icon('computer')}${say('On this computer')}</h2>${hub() ? load('cache', () => hub()!.cache(), (c) => html`<p class="h-big" data-n="cache">${bytes(c.size)}</p><p class="muted">${say`${c.repos.length} repositories downloaded`}${state.free !== undefined ? html`, ${say`${bytes(state.free)} free`}` : nothing}</p><p><a href=${at('local', 'cache')}>${say('Look inside')}</a></p>`) : html`<p class="muted">${WHY_NO_HUB}</p>`}`)}
        ${a ? card(html`<h2>${icon('payments')}${say('Credits')}</h2>${load('credits', () => get('billing.credits'), (c: any) => (c?.balanceUsd !== undefined ? html`<p class="h-big">$${Number(c.balanceUsd).toFixed(2)}</p><p><a href="#/account">${tp('How they are used', '用咗喺邊')}</a></p>` : html`<p class="muted">${tp('The balance is not told to this token.', '呢個 token 睇唔到結餘。')}</p>`))}`) : nothing}</div>
      </div></div>${buildLine()}`;
}

// The first page: what is going on, where you were, and what is popular today.
import { quickButtons } from './download-sheet';
import { FIELDS } from './find';
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, plain } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, when } from '../views/parts';
import { get, hub, RepoType, WHY_NO_HUB } from './api';
import { at, bytes, count, fromWeb, isWeb, repoHref, stat } from './format';
import { me, state } from './state';
import { allWork } from '../workbar';
import { tp } from '../i18n';
import { recent } from './recent';
import { fitOf, repoRow } from './browse';
import { ring } from './ring';
import { chats } from './chat/store';
import { liveCount } from './chat/engine';
import { shapeAvatar } from './shape';
import { buildLine } from '../build';
import { resetsSmall } from '../resets/view';

type Start = 'find' | 'ask' | 'make';
let jump = '', tab = 'models', start: Start = 'find';
const TRENDING: Record<string, [string, Record<string, unknown>, RepoType?]> = {
  models: ['models.list', { sort: 'trendingScore', limit: 8, expand: FIELDS }, 'model'], datasets: ['datasets.list', { sort: 'trendingScore', limit: 8, full: true }, 'dataset'],
  spaces: ['spaces.list', { sort: 'trendingScore', limit: 8, full: true }, 'space'], papers: ['papers.daily', { limit: 10 }],
};
const TAB_NAMES: Record<string, () => string> = { models: () => say('Models'), datasets: () => say('Datasets'), spaces: () => 'Spaces', papers: () => tp('Papers', '論文') };

const LOOKS: [string, string, string][] = [['pc', 'onpc', 'flower'], ['x', 'onx', 'gem'], ['tc', 'ontc', 'sunny'], ['sc', 'onsc', 'clover'], ['pc', 'onpc', 'puffy']];
/** One of the five most looked at: the first is wide, and whichever is pointed at takes its room. */
function bigCard(type: RepoType | 'paper', r: any, n = 0): TemplateResult {
  const [owner, name] = type !== 'paper' && String(r.id).includes('/') ? r.id.split('/') : ['', r.id];
  const fit = type === 'model' ? fitOf(r) : undefined, d = r.cardData ?? {}, size = count(r.safetensors?.total ?? r.gguf?.total);
  const about = r.about ?? String(d.short_description ?? r.ai_short_description ?? r.description ?? '').trim().slice(0, 140);
  return html`<li class="h-big-card" data-key=${`${type}/${r.id}`} style=${`--k1:var(--${LOOKS[n % 5][0]});--k2:var(--${LOOKS[n % 5][1]});--form:var(--shape-${LOOKS[n % 5][2]})`}>
    <a href=${type === 'paper' ? at('paper', r.at) : repoHref(type, r.id)}><small>${owner || (type === 'paper' ? tp('Paper', '論文') : nothing)}</small><strong>${type === 'space' && d.emoji ? `${d.emoji} ` : ''}${d.title && type === 'space' ? d.title : name}</strong>
      <span>${[r.pipeline_tag ?? (type === 'space' ? r.sdk : ''), size ? say`${size} parameters` : ''].filter(Boolean).join(', ')}</span>${about ? html`<span class="h-more">${about}</span>` : nothing}
      <span class="row wrap">${fit ? html`<span class="label-chip" title=${fit.why}>${fit.text}</span>` : nothing}${r.gated ? html`<span class="label-chip">${icon('key')}${tp('Asks first', '要先問')}</span>` : nothing}</span></a>
    <div class="row">${type === 'model' || type === 'dataset' ? quickButtons(type, r.id) : nothing}${type === 'model' && /^(text-generation|image-text-to-text|conversational)$/.test(r.pipeline_tag ?? '') ? iconBtn('forum', `${say('Chat with it')}: ${r.id}`, () => { location.hash = at('chat', 'new', r.id); }) : nothing}<span class="f1"></span>${stat('favorite', count(r.likes), say('Likes'))}</div></li>`;
}

/** Goes to what an address means. One name alone is a person, or one of the oldest models, which have no owner in their address. */
export async function openWeb(web: string): Promise<void> {
  const lone = /^#\/user\/([^/]+)$/.exec(web)?.[1];
  const model = lone ? await get<any>('repo.info', { repo_type: 'model', repo_id: decodeURIComponent(lone) }).then((m) => m?.id as string | undefined, () => undefined) : undefined;
  location.hash = model ? repoHref('model', model) : web;
}
export function homeView(): TemplateResult {
  const a = me();
  const last = recent.list().slice(0, 8);
  const now = allWork().filter((w) => !w.waiting && !w.held);
  const hour = new Date().getHours();
  const hello = hour < 5 ? say('Good night') : hour < 12 ? say('Good morning') : hour < 18 ? say('Good afternoon') : say('Good evening');
  const go = (e: Event) => {
    e.preventDefault(); const s = jump.trim(); if (!s) return;
    if (start === 'ask') void import('./chat/view').then((m) => m.startWith(s, []));
    else if (start === 'make') void import('./playground').then((m) => m.drawWith(s));
    else { const web = isWeb(s) ? fromWeb(s) : /^[\w.-]+\/[\w.-]+$/.test(s) ? at('repo', 'model', s) : null; if (web) void openWeb(web); else void import('./browse').then((b) => b.openWith('models', { search: s })); }
    jump = '';
  };
  if (!chats.ready) void chats.load().then(redraw);
  const talks = chats.all().filter((c) => !c.archived).slice(0, 4);
  const about = (id: string, h: string, words: string, i: string) => html`<a class="h-pill" href=${h} data-key=${id}>${icon(i)}<span>${words}</span></a>`;
  const [op, v, type] = TRENDING[tab] ?? TRENDING.models;
  const asks: Record<Start, string> = { find: say('Name, owner/name or an address'), ask: say('Ask a model anything'), make: tp('Describe a picture', '講下張相係點') };
  const starts: [Start, string, string][] = [['find', tp('Find', '搵'), 'search'], ['ask', tp('Ask', '問'), 'forum'], ['make', tp('Make', '整'), 'wand_stars']];
  const computer = card(html`<h2>${icon('computer')}${say('On this computer')}</h2>${hub() ? load('cache', () => hub()!.cache(), (c) => html`<p class="h-big" data-n="cache">${bytes(c.size)}</p><p class="muted">${say`${c.repos.length} repositories downloaded`}${state.free !== undefined ? html`, ${say`${bytes(state.free)} free`}` : nothing}</p><p><a class="h-pill" href=${at('local', 'cache')}>${say('Look inside')}</a></p>`) : html`<p class="muted">${WHY_NO_HUB}</p>`}`, 'h-tide');
  return html`<div class="h-first"><section class="h-hero">
      <h1>${hello}${a ? html`, ${a.fullname.split(' ')[0]}` : nothing}</h1><p>${say('Find a model, talk to it, or bring it onto this computer.')}</p>
      <form class="h-search big" @submit=${go}><span class="h-shape type-model" aria-hidden="true">${icon(starts.find(([k]) => k === start)![2])}</span><input id="home-search" aria-label=${asks[start]} placeholder=${asks[start]} .value=${jump} @input=${(e: Event) => { jump = (e.target as HTMLInputElement).value; }}>
        <span class="c-seg" role="group" aria-label=${tp('What to do with it', '攞嚟做咩')}>${starts.map(([k, words, i]) => html`<button type="button" class=${k === start ? 'on' : ''} aria-pressed=${String(k === start)} @click=${() => { start = k; redraw(); document.getElementById('home-search')?.focus(); }}>${icon(i)}<span>${words}</span></button>`)}</span><button class="h-round tone" aria-label=${say('Go')}>${icon('arrow_forward')}</button></form>
      <nav class="row wrap h-quick" aria-label=${tp('Start with', '由呢度開始')}>${a ? html`<a class="h-pill h-me" href="#/account">${avatar(a.name, a.avatar, 28)}<span>${a.name}</span></a>` : nothing}${about('model', at('hub', 'models'), tp('Find a model', '搵模型'), 'search')}${about('chat', '#/chat/new', say('Start a chat'), 'forum')}${about('picture', at('inference', 'text-to-image'), say('Make a picture'), 'image')}${about('data', at('publish', 'dataset'), tp('Make a dataset', '整數據集'), 'database')}${about('train', '#/train', tp('Fine-tune', '微調'), 'model_training')}${about('space', at('hub', 'spaces'), tp('Try a Space', '試 Space'), 'widgets')}${about('publish', '#/publish', say('Publish'), 'upload')}</nav></section>
      ${now.length ? card(html`<div class="row sb"><h2>${tp('Running now', '而家做緊')}</h2><a class="h-round" href="#/activity" aria-label=${say('Everything running')} title=${say('Everything running')}>${icon('arrow_forward')}</a></div><ul class="h-rows">${now.slice(0, 4).map((w) => html`<li data-key=${w.id}>${ring(w.share)}<span class="f1">${w.href ? html`<a href=${w.href}><strong>${w.title}</strong></a>` : html`<strong>${w.title}</strong>`}<small>${w.detail ?? tp('Working', '做緊')}</small></span>${w.pause ? iconBtn('pause', `${say('Pause')}: ${w.title}`, w.pause) : w.stop ? iconBtn('stop', `${say('Stop')}: ${w.title}`, w.stop) : nothing}</li>`)}</ul>`, 'h-warm')
        : !a && hub() ? card(html`<h2>${icon('account_circle')}${say('Your account')}</h2><p>${say('Add your account to chat, upload and see private repositories.')}</p>${btn(say('Add your account'), () => void addAccount(), { kind: 'tonal' })}`, 'h-warm') : computer}</div>
    ${hub() ? html`<section class="h-pop" aria-label=${say('Popular today')}><div class="row wrap"><h2>${say('Popular today')}</h2>
        <div class="h-tabs small" role="tablist" aria-label=${say('Popular today')}>${Object.keys(TRENDING).map((k) => html`<button role="tab" class=${k === tab ? 'on' : ''} aria-selected=${String(k === tab)} @click=${() => { tab = k; redraw(); }}>${TAB_NAMES[k]()}</button>`)}</div><span class="f1"></span><a class="h-pill" href=${at('hub', tab)}>${icon('arrow_forward')}${tp('See all', '睇晒')}</a>${iconBtn('refresh', say('Look again'), () => refresh('home:', true))}</div>
        ${type ? load(`home:${tab}`, () => get<any[]>(op, v), (l) => html`${plain() ? nothing : html`<ul class="h-car">${l.slice(0, 5).map((x, n) => bigCard(type, x, n))}</ul>`}<ul class="h-repos h-rest">${l.slice(plain() ? 0 : 5).map((x) => repoRow(type, x))}</ul>`)
          : load('home:papers', () => get<any[]>(op, v), (l) => html`<ul class="h-car">${l.slice(0, 5).map((p, n) => bigCard('paper', { id: p.title ?? p.paper?.title, at: p.paper?.id, likes: p.paper?.upvotes, about: String(p.paper?.ai_summary ?? p.paper?.summary ?? '').slice(0, 180) }, n))}</ul><ul class="h-repos h-rest">${l.slice(5).map((p) => html`<li class="h-repo"><span class="h-shape">${icon('article')}</span><a class="f1" href=${at('paper', p.paper?.id)}><strong>${p.title ?? p.paper?.title}</strong><span class="row h-stats">${stat('favorite', count(p.paper?.upvotes), say('Likes'))}</span></a></li>`)}</ul>`)}</section>` : empty(WHY_NO_HUB, 'desktop_windows')}
    <div class="h-three">
      ${card(html`<div class="row sb"><h2>${icon('history')}${say('Where you were')}</h2>${last.length ? iconBtn('delete_sweep', say('Clear this list'), () => { recent.clear(); redraw(); }) : nothing}</div>${last.length ? html`<ul class="h-rows small">${last.map((r) => html`<li data-key=${r.href}>${icon(r.icon)}<a class="f1" href=${r.href}>${r.label}</a><small class="muted">${when(r.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('What you open is listed here.')}</p>`}`)}
      ${card(html`<div class="row sb"><h2>${icon('forum')}${say('Chats')}</h2>${liveCount() ? html`<span class="badge state-running">${say`${liveCount()} writing`}</span>` : nothing}</div>${talks.length ? html`<ul class="h-rows small">${talks.map((c) => html`<li>${shapeAvatar(c.model, 32)}<a class="f1" href=${at('chat', c.id)}>${c.title || say('New chat')}</a><small class="muted">${when(c.at)}</small></li>`)}</ul>` : html`<p class="muted">${say('No chats yet.')}</p>`}`)}
      ${now.length || (!a && hub()) || a ? html`<div class="h-stack">${now.length || (!a && hub()) ? computer : nothing}${a ? card(html`<h2>${icon('payments')}${say('Credits')}</h2>${load('credits', () => get('billing.credits'), (c: any) => (c?.balanceUsd !== undefined ? html`<p class="h-big">$${Number(c.balanceUsd).toFixed(2)}</p><p><a class="h-pill" href="#/account">${tp('How they are used', '用咗喺邊')}</a></p>` : html`<p class="muted">${tp('The balance is not told to this token.', '呢個 token 睇唔到結餘。')}</p>`))}`) : nothing}</div>` : nothing}
    ${resetsSmall()}</div>${buildLine()}`;
}

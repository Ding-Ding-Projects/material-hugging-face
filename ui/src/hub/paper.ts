// One paper, one collection and one person or organization.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { btn, icon, iconBtn, toggle } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, empty, when } from '../views/parts';
import { rendered } from '../records/rendered';
import { get } from './api';
import { at, count, fromWeb, repoHref, stat, TYPE_ICON, typeName } from './format';
import { act, fail, openAction } from './form';
import { collectionCard, openWith, repoCard } from './browse';
import { me, webBase } from './state';
import { recent } from './recent';

/** A page of the app for a link in someone's text. Relative links mean something only with a base. */
export const inApp = (base?: string) => (href: string): string | null => { if (!/^(https?:|\/)/i.test(href) && !base) return null; try { return href.startsWith('#') ? null : fromWeb(new URL(href, base ?? 'https://huggingface.co').href); } catch { return null; } };
export const openWeb = (path: string, label = say('Open on the website')): TemplateResult => html`<a class="h-out" href=${`${webBase()}/${path}`} target="_blank" rel="noopener">${label}${icon('open_in_new')}</a>`;

let citing: 'models' | 'datasets' | 'spaces' = 'models', whole = '';
/** Everything about one paper: what it says, who builds on it, and what to do with it here. */
export function paperPane(id: string, head: 'h1' | 'h2' = 'h2'): TemplateResult {
  return load(`paper:${id}`, () => get('paper.info', { id }), (p: any) => {
    recent.add({ href: at('paper', id), label: p.title, icon: 'article', type: 'paper' });
    const text = () => get<string>('paper.read', { id });
    const ask = async () => {
      try { const t = await text(), { startWith } = await import('./chat/view'); startWith(tp('Explain this paper in simple words, then tell me what I can use it for.', '用淺白嘅字解釋呢篇論文，再話我知可以點用。'), [{ name: `${id}.md`, text: t }], p.title); } catch (e) { fail(e); }
    };
    const kinds: [typeof citing, string][] = [['models', say('Models')], ['datasets', say('Datasets')], ['spaces', 'Spaces']];
    return html`<article class="card h-paper"><p class="labels"><span class="label-chip lead">arXiv ${id}</span><span class="label-chip">${tp(`${count(p.upvotes ?? 0)} upvotes`, `${count(p.upvotes ?? 0)} 個讚好`)}</span>${p.publishedAt ? html`<span class="muted">${when(p.publishedAt)}</span>` : nothing}</p>
      ${head === 'h1' ? html`<h1>${p.title}</h1>` : html`<h2>${p.title}</h2>`}<p class="muted">${(p.authors ?? []).map((a: any) => a.name).slice(0, 12).join(', ')}</p>
      ${p.ai_summary ? html`<p>${p.ai_summary}</p>` : nothing}<p class=${p.ai_summary ? 'muted h-abstract' : ''}>${p.summary}</p>
      <div class="row wrap">${btn(whole === id ? tp('Hide the full text', '收埋全文') : tp('Read it here', '喺度睇'), () => { whole = whole === id ? '' : id; redraw(); }, { icon: 'menu_book' })}${btn(tp('Ask the chat about it', '問傾偈'), () => void ask(), { kind: 'tonal', icon: 'forum' })}${me() ? btn(tp('Keep in a collection', '放入收藏'), () => openAction('collection.add', { 'item.id': id, 'item.type': 'paper' }, { hidden: ['item.id', 'item.type'], about: say('The address of a collection looks like owner/title-id.') }), { kind: 'tonal', icon: 'bookmark' }) : nothing}${openWeb(`papers/${id}`, tp('Upvote or comment on the website', '去網站撐佢或者留言'))}<a class="h-out" href=${`https://arxiv.org/pdf/${encodeURIComponent(id)}`} target="_blank" rel="noopener">PDF${icon('open_in_new')}</a></div>
      ${whole === id ? load(`paper-text:${id}`, text, (t) => rendered(t, { label: p.title, link: inApp() })) : html`
        <div class="h-tabs small" role="group" aria-label=${tp('What builds on it', '邊個用緊佢')}>${kinds.map(([k, l]) => html`<button class=${citing === k ? 'on' : ''} aria-pressed=${String(citing === k)} @click=${() => { citing = k; redraw(); }}>${l}</button>`)}</div>
        ${load(`paper-cited:${id}:${citing}`, () => get<any[]>(`${citing}.list`, { filter: [`arxiv:${id}`], limit: 12, sort: 'likes' }), (l) => (l.length ? html`<ul class="h-rows small">${l.map((r) => html`<li><span class="h-shape type-${citing.slice(0, -1)}">${icon(TYPE_ICON[citing.slice(0, -1)])}</span><a class="f1" href=${repoHref(citing.slice(0, -1), r.id)}><strong>${r.id}</strong><small class="muted">${r.pipeline_tag ?? r.sdk ?? ''}</small></a>${stat('favorite', count(r.likes), say('Likes'))}</li>`)}</ul>` : html`<p class="muted">${tp('Nobody has linked one of these to the paper yet.', '未有人將呢類嘢連去呢篇論文。')}</p>`))}`}</article>`;
  });
}
export const paperView = (params: string[]): TemplateResult => html`<p>${btn(tp('All papers', '所有論文'), () => { location.hash = at('hub', 'papers', params[0] ?? ''); }, { kind: 'text', icon: 'arrow_back' })}</p>${paperPane(params[0] ?? '', 'h1')}`;

const THEMES: [string, [string, string]][] = [['orange', ['Orange', '橙']], ['green', ['Green', '綠']], ['blue', ['Blue', '藍']], ['pink', ['Pink', '粉紅']], ['purple', ['Purple', '紫']], ['indigo', ['Indigo', '靛藍']]];
/** One collection: what is in it, and for its owner how it looks and who sees it. */
export function collectionPane(slug: string, head: 'h1' | 'h2' = 'h2'): TemplateResult {
  const again = () => refresh(`collection:${slug}`, true);
  return load(`collection:${slug}`, () => get('collection.get', { slug }), (c: any) => {
    recent.add({ href: at('collection', slug), label: c.title, icon: 'collections_bookmark', type: 'collection' });
    const mine = !!me() && [me()!.name, ...me()!.orgs.map((o) => o.name)].includes(c.owner?.name), items: any[] = c.items ?? [];
    const change = async (v: object) => { if (await act('collection.update', { slug, ...v })) { again(); refresh('collections:'); } };
    const files = items.filter((i) => i.type === 'model' || i.type === 'dataset');
    return html`<div class="h-shelf ${mine ? 'mine' : ''}"><section class="card"><div class="row"><span class="h-shape theme-${c.theme ?? 'orange'}">${icon('collections_bookmark')}</span><div class="f1">${head === 'h1' ? html`<h1>${c.title}</h1>` : html`<h2>${c.title}</h2>`}<p class="muted"><a href=${at('user', c.owner?.name)}>${c.owner?.name}</a>${c.private ? html` ${icon('lock')}` : nothing}</p></div>${openWeb(`collections/${slug}`)}</div>
      ${c.description ? html`<p>${c.description}</p>` : nothing}
      ${items.length ? html`<ul class="h-rows">${items.map((i: any) => html`<li data-key=${i._id}><span class="h-shape type-${i.type}">${icon(TYPE_ICON[i.type] ?? 'article')}</span><a class="f1" href=${i.type === 'paper' ? at('paper', i.id) : i.type === 'collection' ? at('collection', i.id ?? i.slug) : repoHref(i.type, i.id)}><strong>${i.title ?? i.id}</strong><small class="muted">${typeName(i.type)}${i.note?.text ? html`. ${i.note.text}` : nothing}</small></a>${stat('favorite', count(i.likes), say('Likes'))}
        ${mine ? html`${iconBtn('arrow_upward', `${tp('Move up', '移上')}: ${i.title ?? i.id}`, async () => { if (await act('collection.item', { slug, item_id: i._id, position: Math.max(0, items.indexOf(i) - 1) })) again(); }, items.indexOf(i) === 0)}${iconBtn('edit', say('Change the note'), () => openAction('collection.item', { slug, item_id: i._id, note: i.note?.text ?? '', position: i.position }, { done: again, hidden: ['slug', 'item_id'] }))}${iconBtn('delete', say('Take it out'), async () => { if (await act('collection.remove', { slug, item_id: i._id })) again(); })}` : nothing}</li>`)}</ul>` : empty(say('This collection is empty.'))}
      <div class="row wrap">${mine ? btn(say('Add to it'), () => openAction('collection.add', { slug, 'item.type': 'model' }, { done: again, hidden: ['slug'] }), { icon: 'add', kind: 'tonal' }) : nothing}${files.length ? btn(tp(`Download all ${files.length}`, `${files.length} 個全部下載`), async () => { const { chooseMany } = await import('./local'); await chooseMany(files.map((i) => ({ type: i.type, id: i.id }))); }, { kind: 'tonal', icon: 'download' }) : nothing}</div></section>
      ${mine ? html`<section class="card h-form"><h2>${icon('palette')}${tp('Look', '外觀')}</h2><p class="muted">${tp('Colour', '顏色')}</p><div class="row wrap" role="group" aria-label=${tp('Colour', '顏色')}>${THEMES.map(([v, n]) => html`<button class="h-dot theme-${v}" aria-pressed=${String(c.theme === v)} aria-label=${tp(...n)} title=${tp(...n)} @click=${() => void change({ theme: v })}></button>`)}</div>
        ${toggle(say('Private'), !!c.private, (v) => void change({ private: v }))}
        <div class="row wrap">${btn(tp('Name and description', '名同介紹'), () => openAction('collection.update', { slug, title: c.title, description: c.description }, { done: () => { again(); refresh('collections:'); }, hidden: ['slug', 'private', 'theme', 'position'] }), { kind: 'tonal', icon: 'edit' })}${btn(say('Delete'), async () => { if (await act('collection.delete', { slug })) { refresh('collections:'); location.hash = at('hub', 'collections'); } }, { kind: 'text', icon: 'delete' })}</div></section>` : nothing}</div>`;
  });
}
export const collectionView = (params: string[]): TemplateResult => html`<p>${btn(tp('All collections', '所有收藏'), () => { location.hash = at('hub', 'collections'); }, { kind: 'text', icon: 'arrow_back' })}</p>${collectionPane(params[0] ?? '', 'h1')}`;

/** A year of days, darker where more of the person's public repositories were made or last changed. */
export function yearOf(times: string[], now = Date.now()): { day: string; n: number }[] {
  const by = new Map<string, number>(), end = new Date(new Date(now).toISOString().slice(0, 10)).getTime(), start = end - (52 * 7 + new Date(end).getUTCDay()) * 86_400_000;
  for (const x of times) { const d = String(x ?? '').slice(0, 10); if (d) by.set(d, (by.get(d) ?? 0) + 1); }
  return Array.from({ length: Math.round((end - start) / 86_400_000) + 1 }, (_x, i) => { const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10); return { day, n: by.get(day) ?? 0 }; });
}
function year(name: string): TemplateResult {
  return load(`own:${name}:year`, async () => (await Promise.all(['models', 'datasets', 'spaces'].map((k) => get<any[]>(`${k}.list`, { author: name, limit: 500, sort: 'lastModified', full: true }).catch(() => [] as any[])))).flat(), (l) => {
    const days = yearOf(l.flatMap((r) => (r.createdAt?.slice(0, 10) === r.lastModified?.slice(0, 10) ? [r.createdAt] : [r.createdAt, r.lastModified]))), sum = days.reduce((a, d) => a + d.n, 0), top = Math.max(1, ...days.map((d) => d.n));
    return sum ? html`<section class="card"><div class="row sb"><h2>${icon('calendar_month')}${tp('A year of repositories', '一年嘅倉庫')}</h2><small class="muted">${tp(`${sum} made or last changed`, `${sum} 個開咗或者最後改過`)}</small></div>
      <div class="h-year" role="img" aria-label=${tp(`${sum} public repositories made or last changed in a year`, `一年入面有 ${sum} 個公開倉庫開咗或者最後改過`)}>${days.map((d) => html`<i class="n${d.n ? Math.min(4, Math.ceil((d.n / top) * 4)) : 0}" title=${`${d.day}: ${d.n}`}></i>`)}</div></section>` : html``;
  }, () => html``);
}
export function userView(params: string[]): TemplateResult {
  const name = params[0] ?? '';
  const tab = params[1] ?? 'models';
  const who = async () => {
    try { return { org: false, d: await get('user.overview', { username: name }) }; }
    catch (e: any) { if (e.status !== 404) throw e; return { org: true, d: await get('org.overview', { organization: name }) }; }
  };
  return load(`who:${name}`, who, ({ org, d }) => {
    recent.add({ href: at('user', name), label: name, icon: org ? 'corporate_fare' : 'person', type: 'user' });
    const tabs: [string, string, number | undefined][] = [['models', say('Models'), d.numModels], ['datasets', say('Datasets'), d.numDatasets], ['spaces', 'Spaces', d.numSpaces], ['collections', say('Collections'), undefined], ...(org ? [['members', say('Members'), d.numUsers] as [string, string, number]] : [['following', say('Following'), d.numFollowing] as [string, string, number], ['likes', say('Likes'), d.numLikes] as [string, string, number]]), ['followers', say('Followers'), d.numFollowers]];
    const people = (op: string, v: object) => load(`people:${op}:${name}`, () => get<any[]>(op, v as any), (l) => (l.length ? html`<ul class="h-rows">${l.map((u) => html`<li>${avatar(u.user ?? u.name ?? '?', u.avatarUrl, 40)}<a class="f1" href=${at('user', u.user ?? u.name)}><strong>${u.fullname ?? u.user ?? u.name}</strong><small class="muted">${u.user ?? u.name}</small></a></li>`)}</ul>` : empty(say('Nobody here yet.'), 'group')));
    const body = () => {
      if (tab === 'followers') return people(org ? 'org.followers' : 'user.followers', org ? { organization: name } : { username: name });
      if (tab === 'following') return people('user.following', { username: name });
      if (tab === 'members') return people('org.members', { organization: name });
      if (tab === 'likes') return load(`likes:${name}`, () => get<any[]>('user.likes', { username: name }), (l) => html`<ul class="h-rows">${l.map((x) => html`<li>${icon(TYPE_ICON[x.repo?.type] ?? 'favorite')}<a class="f1" href=${repoHref(x.repo?.type ?? 'model', x.repo?.name ?? '')}><strong>${x.repo?.name}</strong><small class="muted">${x.createdAt ? when(x.createdAt) : nothing}</small></a></li>`)}</ul>`);
      if (tab === 'collections') return load(`own:${name}:c`, () => get<any[]>('collections.list', { owner: [name], limit: 60 }), (l) => (l.length ? html`<ul class="h-grid">${l.map(collectionCard)}</ul>` : empty(say('No collections yet.'))));
      const kind = tab as 'models' | 'datasets' | 'spaces';
      return load(`own:${name}:${kind}`, () => get<any[]>(`${kind}.list`, { author: name, limit: 60, sort: 'lastModified', full: true }), (l) => (l.length ? html`<ul class="h-grid">${l.map((x) => repoCard(kind.slice(0, -1), x))}</ul>${l.length === 60 ? btn(say('Search all of them'), () => openWith(kind, { author: name }), { kind: 'tonal' }) : nothing}` : empty(say('Nothing public here yet.'))));
    };
    return html`<header class="h-who">${avatar(name, d.avatarUrl, 88)}<div class="f1"><h1>${d.fullname ?? name}</h1><p class="muted">${name}${d.isPro ? html` <span class="badge">PRO</span>` : nothing}${d.isVerified ? html` <span class="badge">${say('Verified')}</span>` : nothing}</p>${d.details ? html`<p>${d.details}</p>` : nothing}<p class="row wrap">${(d.orgs ?? []).slice(0, 12).map((o: any) => html`<a class="h-pill" href=${at('user', o.name)}>${o.fullname ?? o.name}</a>`)}</p></div>${org && me()?.orgs.some((o) => o.name === name) ? html`<a class="h-pill" href=${at('org', name)}>${icon('settings')}${say('Look after it')}</a>` : nothing}${openWeb(encodeURIComponent(name))}</header>
      <nav class="h-tabs">${tabs.map(([k, label, n]) => html`<a href=${at('user', name, k)} class=${k === tab ? 'on' : ''} aria-current=${k === tab ? 'page' : nothing}><span>${label}</span>${n ? html`<small>${count(n)}</small>` : nothing}</a>`)}</nav>${tab === 'models' && (d.numModels || d.numDatasets || d.numSpaces) ? year(name) : nothing}${body()}`;
  });
}

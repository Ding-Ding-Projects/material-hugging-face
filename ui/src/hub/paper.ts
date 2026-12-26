// One paper, one collection and one person or organization.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { btn, icon, iconBtn } from '../c';
import { load, refresh } from '../load';
import { avatar, card, empty, pageHeader, when } from '../views/parts';
import { rendered } from '../records/rendered';
import { get } from './api';
import { at, count, fromWeb, repoHref, stat, TYPE_ICON, typeName } from './format';
import { act, openAction } from './form';
import { collectionCard, openWith, repoCard } from './browse';
import { me, webBase } from './state';
import { recent } from './recent';

/** A page of the app for a link in someone's text. Relative links mean something only with a base. */
export const inApp = (base?: string) => (href: string): string | null => { if (!/^(https?:|\/)/i.test(href) && !base) return null; try { return href.startsWith('#') ? null : fromWeb(new URL(href, base ?? 'https://huggingface.co').href); } catch { return null; } };
export const openWeb = (path: string, label = say('Open on the website')): TemplateResult => html`<a class="h-out" href=${`${webBase()}/${path}`} target="_blank" rel="noopener">${label}${icon('open_in_new')}</a>`;

export function paperView(params: string[]): TemplateResult {
  const id = params[0] ?? '';
  return load(`paper:${id}`, () => get('paper.info', { id }), (p: any) => {
    recent.add({ href: at('paper', id), label: p.title, icon: 'article', type: 'paper' });
    return html`${pageHeader(p.title, (p.authors ?? []).map((a: any) => a.name).slice(0, 12).join(', '), html`${openWeb(`papers/${id}`)}<a class="h-out" href=${`https://arxiv.org/pdf/${encodeURIComponent(id)}`} target="_blank" rel="noopener">PDF${icon('open_in_new')}</a>`)}
      <p class="row h-stats">${stat('thumb_up', count(p.upvotes), say('Upvotes'))}${p.publishedAt ? when(p.publishedAt) : nothing}</p>
      ${card(html`<h2>${say('Summary')}</h2><p>${p.summary}</p>${p.ai_summary ? html`<p class="muted">${p.ai_summary}</p>` : nothing}`)}
      ${card(html`<h2>${say('Full text')}</h2>${load(`paper-text:${id}`, () => get<string>('paper.read', { id }), (t) => rendered(t, { label: p.title, link: inApp() }))}`)}`;
  });
}

export function collectionView(params: string[]): TemplateResult {
  const slug = params[0] ?? '';
  const again = () => refresh(`collection:${slug}`, true);
  return load(`collection:${slug}`, () => get('collection.get', { slug }), (c: any) => {
    recent.add({ href: at('collection', slug), label: c.title, icon: 'collections_bookmark', type: 'collection' });
    const mine = !!me() && [me()!.name, ...me()!.orgs.map((o) => o.name)].includes(c.owner?.name);
    return html`${pageHeader(c.title, html`<a href=${at('user', c.owner?.name)}>${c.owner?.name}</a>${c.private ? html` ${icon('lock')}` : nothing}`, html`${openWeb(`collections/${slug}`)}${mine ? html`${btn(say('Add to it'), () => openAction('collection.add', { slug, 'item.type': 'model' }, { done: again, hidden: ['slug'] }), { icon: 'add', kind: 'tonal' })}${btn(say('Edit'), () => openAction('collection.update', { slug, title: c.title, description: c.description, private: String(!!c.private), theme: c.theme }, { done: again, hidden: ['slug'] }), { kind: 'text' })}${btn(say('Delete'), async () => { if (await act('collection.delete', { slug })) location.hash = at('hub', 'collections'); }, { kind: 'text' })}` : nothing}`)}
      ${c.description ? html`<p>${c.description}</p>` : nothing}
      ${(c.items ?? []).length ? html`<ul class="h-rows">${c.items.map((i: any) => html`<li data-key=${i._id}><span class="h-shape type-${i.type}">${icon(TYPE_ICON[i.type] ?? 'article')}</span><a class="f1" href=${i.type === 'paper' ? at('paper', i.id) : i.type === 'collection' ? at('collection', i.id ?? i.slug) : repoHref(i.type, i.id)}><strong>${i.title ?? i.id}</strong><small class="muted">${typeName(i.type)}${i.note?.text ? html`. ${i.note.text}` : nothing}</small></a>${stat('favorite', count(i.likes), say('Likes'))}
        ${mine ? html`${iconBtn('edit', say('Change the note'), () => openAction('collection.item', { slug, item_id: i._id, note: i.note?.text ?? '', position: i.position }, { done: again, hidden: ['slug', 'item_id'] }))}${iconBtn('delete', say('Take it out'), async () => { if (await act('collection.remove', { slug, item_id: i._id })) again(); })}` : nothing}</li>`)}</ul>` : empty(say('This collection is empty.'))}`;
  });
}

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

// Discussions and pull requests of a repository.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, iconBtn, textField } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, when } from '../views/parts';
import { rendered } from '../records/rendered';
import { get, RepoType } from './api';
import { at, repoHref, stat } from './format';
import { act, openAction, code } from './form';
import { inApp } from './paper';
import { richField } from '../rich/box';
import { me } from './state';
import { moment } from '../motion/moment';

const replies = new Map<string, string>();
let show = 'open', kind = 'all';

export function communityView(type: RepoType, id: string, params: string[]): TemplateResult {
  if (params[0]) return thread(type, id, Number(params[0]));
  const key = `repo:${type}:${id}:community:${show}:${kind}`;
  return html`<div class="row wrap sb"><span class="row wrap">${[['open', say('Open')], ['closed', say('Closed')]].map(([v, l]) => chip(l, show === v, () => { show = v; redraw(); }))}<span class="h-gap"></span>${[['all', say('All')], ['discussion', say('Discussions')], ['pull_request', say('Pull requests')]].map(([v, l]) => chip(l, kind === v, () => { kind = v; redraw(); }))}</span>
    ${btn(say('New discussion'), () => openAction('discussion.create', { repo_type: type, repo_id: id, pullRequest: 'false' }, { hidden: ['repo_type', 'repo_id', 'pullRequest'], done: () => refresh(`repo:${type}:${id}:community`) }), { icon: 'add_comment', kind: 'tonal', disabled: !me(), why: me() ? undefined : say('Add an account first') })}</div>
    ${load(key, () => get('discussions.list', { repo_type: type, repo_id: id, status: show, type: kind }), (r: any) => (r.discussions?.length ? html`<ul class="h-rows">${r.discussions.map((d: any) => html`<li data-key=${String(d.num)}>${icon(d.isPullRequest ? (d.status === 'merged' ? 'merge' : 'alt_route') : 'forum')}<a class="f1" href=${repoHref(type, id, 'community', d.num)}><strong>${d.title}</strong><small class="muted">#${d.num} ${say`by ${d.author?.name ?? '?'}`} ${when(d.createdAt)}</small></a>${stat('chat', d.numComments ? String(d.numComments) : '', say('Comments'))}<span class="badge state-${d.status}">${say(d.status)}</span></li>`)}</ul>` : empty(say('Nothing here yet.'), 'forum')))}`;
}

function thread(type: RepoType, id: string, n: number): TemplateResult {
  const key = `repo:${type}:${id}:thread:${n}`;
  const again = () => refresh(key, true);
  const base = { repo_type: type, repo_id: id, number: n };
  return load(key, () => get('discussion.get', { ...base, diff: 1 }), (d: any) => {
    const pr = !!d.isPullRequest;
    const text = replies.get(key) ?? '';
    const say1 = async () => { if (await act('discussion.comment', { ...base, comment: text })) { replies.delete(key); again(); } };
    const mark = (status: string) => async () => { if (await act('discussion.status', { ...base, status, comment: text })) { replies.delete(key); again(); } };
    const event = (e: any): TemplateResult => {
      if (e.type === 'comment') {
        const x = e.data?.latest ?? {};
        return html`<li class="h-comment" data-key=${e.id}>${avatar(e.author?.name ?? '?', e.author?.avatarUrl, 38)}<div class="h-bubble"><p class="row sb"><a href=${at('user', e.author?.name ?? '')}><strong>${e.author?.name}</strong></a><span class="row"><small class="muted">${when(e.createdAt)}</small>${e.author?.name === me()?.name ? html`${iconBtn('edit', say('Edit'), () => openAction('discussion.edit', { ...base, comment_id: e.id, content: x.raw ?? '' }, { hidden: ['repo_type', 'repo_id', 'number', 'comment_id'], done: again }))}${iconBtn('visibility_off', say('Hide'), async () => { if (await act('discussion.hide', { ...base, comment_id: e.id })) again(); })}` : nothing}</span></p>${e.data?.hidden ? html`<p class="muted">${say('This comment was hidden.')}</p>` : rendered(x.raw ?? '', { label: say('Comment'), link: inApp() })}</div></li>`;
      }
      const words: Record<string, string> = { 'status-change': say`changed it to ${say(e.data?.status ?? '')}`, commit: say`added ${e.data?.subject ?? say('a commit')}`, 'title-change': say`renamed it to ${e.data?.to ?? ''}`, 'pinning-change': e.data?.pinned ? say('pinned it') : say('unpinned it'), 'locking-change': e.data?.locked ? say('locked it') : say('unlocked it') };
      return html`<li class="h-event" data-key=${e.id}>${icon(e.type === 'commit' ? 'commit' : 'info')}<span><a href=${at('user', e.author?.name ?? '')}>${e.author?.name}</a> ${words[e.type] ?? e.type} ${when(e.createdAt)}</span></li>`;
    };
    return html`<a class="h-back" href=${repoHref(type, id, 'community')}>${icon('arrow_back')}${say('All discussions')}</a>
      <div class="row wrap sb"><h2 data-hero>${d.title} <span class="muted">#${n}</span></h2><span class="row wrap"><span class="badge state-${d.status}">${say(d.status ?? '')}</span>${me() ? html`${btn(say('Rename'), () => openAction('discussion.title', { ...base, title: d.title }, { hidden: ['repo_type', 'repo_id', 'number'], done: again }), { kind: 'text' })}` : nothing}</span></div>
      <ul class="h-thread">${(d.events ?? []).map(event)}</ul>
      ${pr && d.diff ? card(html`<h3>${say('Changes')}</h3>${code(d.diff, 'changes.diff')}`) : nothing}
      ${d.filesWithConflicts?.length ? html`<p class="h-error">${say`These files conflict: ${Array.isArray(d.filesWithConflicts) ? d.filesWithConflicts.join(', ') : ''}`}</p>` : nothing}
      ${me() ? card(html`${richField(say('Write a comment'), text, (v) => { replies.set(key, v); redraw(); }, { rows: 4, id: `reply-${n}` })}<div class="row wrap end">
        ${d.status === 'open' || d.status === 'draft' ? btn(say('Close'), () => void mark('closed')(), { kind: 'tonal' }) : d.status === 'closed' ? btn(say('Open again'), () => void mark('open')(), { kind: 'tonal' }) : nothing}
        ${pr && d.status === 'draft' ? btn(say('Ready for review'), () => void mark('open')(), { kind: 'tonal' }) : nothing}
        ${pr && d.status === 'open' ? btn(say('Merge'), async () => { if (await act('discussion.merge', { ...base, comment: text })) { moment('merged', d.title); refresh(`repo:${type}:${id}`); } }, { kind: 'tonal', icon: 'merge' }) : nothing}
        ${btn(say('Comment'), () => void say1(), { icon: 'send', disabled: !text.trim() })}</div>`) : html`<p class="muted"><a href="#/account">${say('Add an account')}</a> ${say('to join in.')}</p>`}`;
  });
}

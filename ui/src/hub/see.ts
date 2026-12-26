// Who can see a repository, as a switch right where it is listed. It is the same change as on its settings page.
import { html, say } from '../words';
import { tp } from '../i18n';
import { icon } from '../c';
import type { TemplateResult } from 'lit';
import { act } from './form';
import type { RepoType } from './api';
import { namespaces } from './state';

/** A switch for a repository of yours, and only the word for one of somebody else's. */
export function whoSees(type: RepoType, repo: { id: string; private?: boolean | string }, after: () => void): TemplateResult {
  const hidden = !!repo.private, mine = namespaces().includes(repo.id.split('/')[0]), word = hidden ? say('Private') : tp('Everyone sees it', '人人見到');
  if (!mine) return hidden ? html`<span class="badge">${word}</span>` : html``;
  return html`<button class="h-pill" role="switch" aria-checked=${String(hidden)} aria-label=${tp(`Private: ${repo.id}`, `私人：${repo.id}`)} title=${hidden ? tp('Press to show it to everyone', '撳一下公開俾人人睇') : tp('Press to make it private', '撳一下改做私人')} data-info=${tp('Who can see it. Making it public asks you first.', '邊個見到佢。改做公開之前會問你。')}
    @click=${async (e: Event) => { e.preventDefault(); e.stopPropagation(); if (await act('repo.settings', { repo_type: type, repo_id: repo.id, visibility: hidden ? 'public' : 'private' })) after(); }}>${icon(hidden ? 'lock' : 'public')}${word}</button>`;
}

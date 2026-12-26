// Watching repositories: every half hour while the app is open, each one is asked whether it
// changed, and a notification says so.
import { nothing } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn } from '../c';
import { card, when } from '../views/parts';
import { notifications } from '../notifications';
import { get, hub, RepoType } from './api';
import { repoHref, TYPE_ICON } from './format';

export interface Watched { type: RepoType; id: string; seen: string; asked?: number; problem?: string }
const KEY = 'material-hugging-face.watched.v1';
const EVERY = 30 * 60_000;
export const watched = (): Watched[] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter((w) => typeof w?.id === 'string') : []; } catch { return []; } };
const write = (l: Watched[]) => localStorage.setItem(KEY, JSON.stringify(l.slice(0, 200)));
export const isWatched = (type: string, id: string): boolean => watched().some((w) => w.type === type && w.id === id);
export function watch(type: RepoType, id: string, seen: string): void { write([{ type, id, seen, asked: Date.now() }, ...watched().filter((w) => w.id !== id || w.type !== type)]); }
export function unwatch(type: string, id: string): void { write(watched().filter((w) => w.id !== id || w.type !== type)); }

export async function lookAtWatched(force = false): Promise<void> {
  if (!hub()) return;
  for (const w of watched()) {
    if (!force && w.asked && Date.now() - w.asked < EVERY - 5000) continue;
    let next: Partial<Watched>;
    try {
      const i = await get('repo.info', { repo_type: w.type, repo_id: w.id });
      if (w.seen && i.lastModified && i.lastModified !== w.seen) notifications.add({ source: 'watch', tone: 'info', title: `${w.id} changed`, href: repoHref(w.type, w.id, 'commits') });
      next = { seen: i.lastModified ?? w.seen, problem: undefined };
    } catch (e) { next = { problem: (e as Error).message }; }
    write(watched().map((x) => (x.id === w.id && x.type === w.type ? { ...x, ...next, asked: Date.now() } : x)));
  }
}
export function startWatching(): void { setTimeout(() => void lookAtWatched(), 20_000); setInterval(() => void lookAtWatched(), EVERY); }

let busy = false;
export function hubNotices(update: () => void) {
  const l = watched();
  return card(html`<div class="row sb"><h2>${say('Repositories you watch')}</h2>${l.length ? btn(busy ? say('Looking…') : say('Look now'), async () => { busy = true; update(); await lookAtWatched(true); busy = false; update(); }, { kind: 'text', icon: 'refresh', disabled: busy || !hub() }) : nothing}</div>
    ${l.length ? html`<ul class="h-rows small">${l.map((w) => html`<li>${icon(TYPE_ICON[w.type])}<a class="f1" href=${repoHref(w.type, w.id)}>${w.id}</a><small class="muted">${w.problem ? w.problem : w.seen ? html`${say('changed')} ${when(w.seen)}` : nothing}</small>${iconBtn('notifications_off', say('Stop watching'), () => { unwatch(w.type, w.id); update(); })}</li>`)}</ul><p class="muted">${say('Asked every half hour while the app is open.')}</p>` : html`<p class="muted">${say('Open a repository and choose Watch in its menu to hear when it changes.')}</p>`}`);
}

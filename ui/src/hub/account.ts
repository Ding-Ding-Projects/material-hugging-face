// Accounts: which one is in use, what its token may do, credits and organizations.
import { canMend } from '../mend';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, progress, select } from '../c';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, pageHeader, when } from '../views/parts';
import { confirm, toast } from '../ui';
import { moment } from '../motion/moment';
import { Account, get, hub, WHY_NO_HUB } from './api';
import { at, count, repoHref, TYPE_ICON } from './format';
import { me, readAccounts, state } from './state';
import { openWeb } from './paper';
import { whoSees } from './see';
import { ownActions } from './actions';
import { answerChart } from './speed';
import { answer } from './form';

let adding = false;
export async function addAccount(done: () => void = redraw): Promise<void> {
  const h = hub();
  if (!h) { toast(WHY_NO_HUB, { tone: 'error' }); return; }
  adding = true; done();
  const r = await h.addAccount();
  adding = false;
  await readAccounts();
  if (r.ok) { moment('account', r.name ?? ''); toast(r.kept ? say`Welcome, ${r.name ?? ''}` : say`Welcome, ${r.name ?? ''}. This computer has no safe place for tokens, so you will be asked again after a restart.`); }
  else if (r.error) toast(r.error, { tone: 'error', timeout: 9000 });
  done();
}
canMend('token', { label: () => say('Add an account'), run: (again) => addAccount(() => { redraw(); if (me()) again(); }) });
const role: Record<string, string> = { read: 'Can read', write: 'Can read and write', fineGrained: 'Has chosen permissions', admin: 'Can do everything' };

const search = newSearch();
/** Which account does it, with a search bar in the list. Nothing to choose when there is one. */
export const accountPicker = (after: () => void): TemplateResult | typeof nothing => (state.accounts.length > 1 ? select(say('Account'), me()?.id ?? '', state.accounts.map((a): [string, string] => [a.id, `${a.fullname} (${a.name}, …${a.last4})`]), async (id) => { await hub()!.useAccount(id); await readAccounts(); after(); }, 'account-picker') : nothing);
const checking = new Set<string>();
async function look(a: Account): Promise<void> {
  checking.add(a.id); redraw();
  const r = await hub()!.refreshAccount(a.id); checking.delete(a.id); await readAccounts();
  toast(r.ok ? say`${a.name} is up to date` : r.error ?? '', r.ok ? {} : { tone: 'error', timeout: 9000 }); redraw();
}

function tile(a: Account): TemplateResult {
  const forget = async () => { if (await confirm(say`Forget ${a.name}?`, say('The token is removed from this computer. It keeps working elsewhere until you delete it on the website.'), say('Forget'))) { await hub()!.removeAccount(a.id); await readAccounts(); } };
  return html`<li class="card h-account ${a.active ? 'on' : ''}" data-key=${a.id}><div class="row">${avatar(a.name, a.avatar, 56)}<div class="f1"><strong>${a.fullname}</strong><small class="muted">${a.name}${a.pro ? html` <span class="badge">PRO</span>` : nothing}</small><small class="muted">${say(role[a.role] ?? a.role)}${a.tokenName ? html`, ${a.tokenName}` : nothing}, <code>…${a.last4}</code></small></div>
    ${a.active ? html`<span class="badge state-running">${say('In use')}</span>` : btn(say('Use this one'), async () => { await hub()!.useAccount(a.id); await readAccounts(); }, { kind: 'tonal' })}${checking.has(a.id) ? progress() : iconBtn('refresh', say('Ask Hugging Face again about this account'), () => void look(a))}${iconBtn('logout', say('Forget this account'), () => void forget())}</div>
    ${a.broken ? html`<p class="h-error">${say('This token can no longer be read on this computer. Add it again.')}</p>` : !a.kept ? html`<p class="muted">${say('Kept only until the app closes, because this computer offers no safe place for it.')}</p>` : nothing}
    ${a.role === 'read' ? html`<p class="muted">${say('This token can only read. To upload, comment or run jobs, make one that can write.')}</p>` : nothing}
    ${a.scopes ? html`<details><summary>${say('What the token may do')}</summary><ul class="h-rows small">${a.scopes.global.map((g) => html`<li>${icon('public')}<span>${g}</span></li>`)}${a.scopes.scoped.map((s) => html`<li>${icon('key')}<span class="f1"><strong>${s.on}</strong><small>${s.may.join(', ')}</small></span></li>`)}</ul></details>` : nothing}
    ${a.orgs.length ? html`<div class="row wrap">${a.orgs.map((o) => html`<a class="h-pill" href=${at('org', o.name)}>${o.fullname ?? o.name}${o.role ? html` <small>${o.role}</small>` : nothing}</a>`)}</div>` : nothing}</li>`;
}

const WEB: [string, string, string][] = [['person', 'Profile and picture', 'settings/profile'], ['password', 'Two-step sign-in and passkeys', 'settings/authentication'], ['vpn_key', 'SSH and GPG keys', 'settings/keys'], ['key', 'Tokens', 'settings/tokens'], ['apps', 'Apps that sign in with Hugging Face', 'settings/applications/new'], ['notifications', 'E-mails and notices', 'settings/notifications'], ['bolt', 'Order of the providers and own keys', 'settings/inference-providers'], ['credit_card', 'Payment and invoices', 'settings/billing']];

export function accountView(): TemplateResult {
  const a = me();
  return html`${pageHeader(say('Account'), say('Your tokens stay on this computer, encrypted by it. The pages of this app never see them.'), html`${btn(state.accounts.length ? say('Add another') : say('Add your account'), () => void addAccount(), { icon: 'person_add', important: true, disabled: adding || !hub(), why: hub() ? undefined : WHY_NO_HUB })}`)}
    ${adding ? html`${progress()}<p role="status">${say('Finish in the small window that opened.')}</p>` : nothing}
    ${!state.accounts.length ? card(html`<div class="h-hello"><span class="h-shape big">${icon('account_circle')}</span><div class="f1"><h2>${say('Browsing works without an account')}</h2><p>${say('Chat, uploads, jobs and private repositories need one. Make a token on the website, then paste it in the small window.')}</p><div class="row wrap">${openWeb('settings/tokens/new?tokenType=write', say('Make a token on the website'))}</div></div></div>`) : html`${state.accounts.length > 3 ? searchBox({ label: say('Find an account'), state: search, onChange: redraw, id: 'account-search' }) : nothing}<ul class="h-stack">${filterBy(search, state.accounts, (a) => `${a.name} ${a.fullname} ${a.tokenName ?? ''} ${a.last4}`, redraw).items.map(tile)}</ul>`}
    ${a && hub() ? html`<div class="h-grid wide">
      ${card(html`<h2>${say('Credits')}</h2>${load('credits', () => get('billing.credits'), (c: any) => html`${c?.balanceUsd !== undefined ? html`<p class="h-big">$${Number(c.balanceUsd).toFixed(2)}</p>` : answer(c, 'text')}<p>${openWeb('settings/billing', say('Billing on the website'))}</p>`)}`)}
      ${card(html`<h2>${say('How much you may ask')}</h2><p class="muted">${say('Hugging Face counts what an account asks for in five minutes.')}</p>${load('limits', () => hub()!.limits(), (l) => (l.length ? html`<ul class="h-stack">${l.map((x) => html`<li><div class="row sb"><strong>${x.kind === 'api' ? say('Questions to the Hub') : x.kind === 'resolvers' ? say('Files') : x.kind === 'pages' ? say('Pages') : x.kind}</strong><span>${x.total ? say`${count(x.left)} of ${count(x.total)} left` : say`${count(x.left)} left`}</span></div>${x.total ? html`<div class="h-bar" role="progressbar" aria-label=${say('Left')} aria-valuemin="0" aria-valuemax=${x.total} aria-valuenow=${x.left}><i style=${`width:${(x.left / x.total) * 100}%`}></i></div>` : nothing}${x.until ? html`<small class="muted">${say`Starts again in ${Math.max(1, Math.ceil((x.until - Date.now()) / 1000))} seconds`}</small>` : nothing}</li>`)}</ul>` : html`<p class="muted">${say('Hugging Face has not said yet.')}</p>`))}<div class="row">${btn(say('Look again'), () => refresh('limits', true), { kind: 'text', icon: 'refresh' })}</div>`)}
      ${card(html`<h2>${say('How fast Hugging Face answers')}</h2>${answerChart()}`)}
      ${card(html`<h2>${say('Your repositories')}</h2>${load('my-repos', async () => { const [m, d, s] = await Promise.all(['models', 'datasets', 'spaces'].map((k) => get<any[]>(`${k}.list`, { author: a.name, limit: 8, sort: 'lastModified' }))); return [...m.map((x) => ({ ...x, type: 'model' })), ...d.map((x) => ({ ...x, type: 'dataset' })), ...s.map((x) => ({ ...x, type: 'space' }))].sort((x, y) => String(y.lastModified).localeCompare(String(x.lastModified))).slice(0, 10); }, (l) => (l.length ? html`<ul class="h-rows small">${l.map((r) => html`<li>${icon(TYPE_ICON[r.type])}<a class="f1" href=${repoHref(r.type, r.id)}>${r.id}</a>${whoSees(r.type, r, () => refresh('my-repos', true))}<small class="muted">${r.lastModified ? when(r.lastModified) : count(r.likes)}</small></li>`)}</ul>` : empty(say('Nothing yet.'), 'folder', btn(say('Make the first one'), () => { location.hash = '#/publish'; }, { kind: 'tonal' }))))}<p><a href=${at('user', a.name)}>${say('See your profile')}</a></p>`)}
      ${card(html`<h2>${say('Only on the website')}</h2><p class="muted">${say('Hugging Face keeps these on its own pages, because they are about how you get in.')}</p><ul class="h-rows small">${WEB.map(([i, l, where]) => html`<li>${icon(i)}<span class="f1">${say(l)}</span>${openWeb(where, say('Open'))}</li>`)}</ul>`)}
    </div><div class="h-stack">${ownActions(a.name)}</div>` : nothing}`;
}

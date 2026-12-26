// An organization you belong to: its people, resource groups, rules, tokens, log, numbers and money.
// Hugging Face decides what you may see and change; its own answer is shown when it says no.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, iconBtn, progress, select, textField, toggle } from '../c';
import { load, redraw, refresh } from '../load';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { avatar, card, empty, pageHeader, when } from '../views/parts';
import { exportData } from '../exports';
import { openModal } from '../modal';
import { confirm } from '../ui';
import { t , tp } from '../i18n';
import { change, get, hub, WHY_NO_HUB } from './api';
import { act, answer, code, fail, openAction } from './form';
import { at, bytes, count, money, repoHref, TYPE_ICON, typeName } from './format';
import { bars, Line, lines, columns } from './lines';
import { openWeb } from './paper';
import { readTable, shown } from './rows';
import { orgActions } from './actions';
import { me } from './state';

type Any = Record<string, any>;
const ROLE: Record<string, () => string> = { no_access: () => say('No access'), read: () => say('Can read'), contributor: () => say('Can add their own'), write: () => say('Can write'), admin: () => say('Can do everything'), inherit: () => say('Same as in the organization') };
export const roleName = (r?: string): string => (r ? ROLE[r]?.() ?? r : '');
const roles = (names: string[]): [string, string][] => names.map((r) => [r, roleName(r)]);
const IN_GROUP = ['read', 'contributor', 'write', 'admin', 'inherit'];
/** The Hub names a person in more than one way. */
export const whoIs = (u: any): string => String((typeof u?.user === 'object' ? u.user?.user ?? u.user?.name : u?.user) ?? u?.username ?? u?.name ?? '');
const idOf = (x: Any): string => String(x.id ?? x._id ?? '');

// People
/** What goes to the Hub with a new role: the groups the person is in now, because leaving them out takes the person out of all of them. */
export const groupsOf = (groups: Any[], user: string): { id: string; role: string }[] => groups.flatMap((g) => { const u = (g.users ?? []).find((x: any) => whoIs(x) === user); return u ? [{ id: idOf(g), role: u.role ?? 'inherit' }] : []; });

function changeRole(org: string, user: string, before: string | undefined, mine?: string): void {
  let role = before && before !== 'inherit' ? before : 'read', kept: { id: string; role: string }[] | undefined, all: Any[] = [], why = '', busy = false, error = '';
  void get<Any[]>('groups.list', { organization: org }).then((l) => { all = l; kept = groupsOf(l, user); }, (e) => { why = (e as Error).message; }).then(() => m.redraw());
  const m = openModal((modal) => {
    const go = async () => {
      if (!kept && !(await confirm(say('Change it anyway?'), say('The resource groups could not be read, so this takes the person out of any they are in.'), say('Change it')))) return;
      busy = true; error = ''; modal.redraw();
      try { await change('Change a member\'s role', 'org.member.role', { organization: org, username: user, role, resourceGroups: JSON.stringify(kept ?? []) }); modal.close(); refresh(`org:${org}:`, true); }
      catch (e) { error = (e as Error).message; busy = false; modal.redraw(); }
    };
    return html`<div class="sheet-head"><h2>${say`What ${user} may do`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
      ${select(say('In the whole organization'), role, roles(['no_access', 'read', 'contributor', 'write', 'admin']), (v) => { role = v; modal.redraw(); }, 'org-role')}
      ${!kept && !why ? html`${progress()}<p class="muted">${say('Reading the resource groups…')}</p>` : why ? html`<p class="h-error">${say`The resource groups could not be read: ${why}`}</p>` : nothing}
      ${kept && all.length ? html`<h3>${say('In resource groups')}</h3><div class="h-fields">${all.map((g) => { const now = kept!.find((k) => k.id === idOf(g))?.role ?? ''; return select(g.name, now, [['', say('Not in it')], ...roles(IN_GROUP)], (v) => { kept = [...kept!.filter((k) => k.id !== idOf(g)), ...(v ? [{ id: idOf(g), role: v }] : [])]; modal.redraw(); }, `org-role-${idOf(g)}`); })}</div>` : nothing}
      ${kept && mine !== 'admin' ? html`<p class="h-notes">${say('You see only the groups you look after. Saving takes this person out of any other group.')}</p>` : nothing}
      ${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}${busy ? progress() : nothing}
      <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${btn(t('action.save'), () => void go(), { important: true, disabled: busy || (!kept && !why) })}</div>`;
  }, { label: say`What ${user} may do`, className: 'sheet h-action' });
}

const peopleSearch = newSearch();
let email = '';
function people(org: string, mine?: string): TemplateResult {
  const look = async () => { try { const [u] = await get<Any[]>('org.members', { organization: org, email, limit: 1 }); if (u) { peopleSearch.text = whoIs(u); peopleSearch.regex = false; redraw(); } else fail(new Error(say('Nobody in the organization has that address, or its domain is not one the organization has set.'))); } catch (e) { fail(e); } };
  return html`${load(`org:${org}:people`, () => get<Any[]>('org.members', { organization: org }), (all) => {
    const { items } = filterBy(peopleSearch, all, (u) => `${whoIs(u)} ${u.fullname ?? ''} ${u.role ?? ''}`, redraw);
    return card(html`<div class="row sb wrap"><h2>${say`${all.length} people`}</h2><span class="row wrap">${btn(say('Export'), () => exportData('people', all), { kind: 'text', icon: 'download' })}${openWeb(`organizations/${org}/settings`, say('Invite people on the website'))}</span></div>
      ${searchBox({ label: say('Find a person'), state: peopleSearch, onChange: redraw, id: 'org-people' })}
      <ul class="h-rows">${items.slice(0, 500).map((u) => { const n = whoIs(u); return html`<li data-key=${n}>${avatar(n || '?', u.avatarUrl, 40)}<a class="f1" href=${at('user', n)}><strong>${u.fullname || n}</strong><small class="muted">${n}</small></a>${u.role ? html`<span class="badge">${roleName(u.role)}</span>` : nothing}${u.twoFaEnabled === false ? html`<span class="badge state-error">${say('No two-step sign-in')}</span>` : nothing}
        ${btn(say('Change role'), () => changeRole(org, n, u.role, mine), { kind: 'text' })}${iconBtn('person_off', say('Outside collaborator or member'), () => openAction('org.member.kind', { organization: org, username: n, accountType: 'external' }, { hidden: ['organization', 'username'], title: n, about: say('An outside collaborator does not need the organization\'s sign-on. What they may do stays the same.'), done: () => refresh(`org:${org}:people`, true) }))}</li>`; })}</ul>${items.length ? nothing : html`<p class="muted">${say('Nothing matches.')}</p>`}`);
  })}
  ${card(html`<h2>${say('Find someone by email')}</h2><div class="row wrap h-find"><div class="f1">${textField(say('Email'), email, (v) => { email = v; redraw(); }, { type: 'email', id: 'org-email' })}</div>${btn(say('Find'), () => void look(), { kind: 'tonal', icon: 'search', disabled: !email.includes('@') })}</div>`)}`;
}

// Resource groups
const LIMITS = ['total', 'inferenceProviders', 'spaces', 'jobs', 'endpoints'];
const LIMIT_NAME: Record<string, () => string> = { total: () => say('Everything together'), inferenceProviders: () => say('Inference Providers'), spaces: () => 'Spaces', jobs: () => say('Jobs'), endpoints: () => say('Endpoints') };
/** Dollars as typed to the cents the Hub keeps. Empty takes the limit away; only what changed is sent. */
export function limitsToSend(before: Record<string, number>, typed: Record<string, string>): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(typed)) {
    if (!v.trim()) { if (before[k] !== undefined && before[k] !== null) out[k] = null; continue; }
    const cents = Math.round(Number(v) * 100);
    if (!Number.isFinite(cents) || cents < 0) throw new Error(say('A limit is an amount in dollars.'));
    if (cents !== before[k]) out[k] = cents;
  }
  return out;
}
const typedLimits = new Map<string, Record<string, string>>();
const PLACE: Record<string, string> = { model: 'models', dataset: 'datasets', space: 'spaces', bucket: 'buckets', container: 'containers', collection: 'collections', blog: 'blog' };

function group(org: string, id: string): TemplateResult {
  const key = `org:${org}:group:${id}`, v = { organization: org, group_id: id }, again = () => refresh(`org:${org}:group`, true), hidden = ['organization', 'group_id'];
  return html`<a class="h-back" href=${at('org', org, 'groups')}>${icon('arrow_back')}${say('All groups')}</a>${load(key, () => get<Any>('group.get', v), (g) => {
    const before = g.spendLimits ?? {}, typed = typedLimits.get(id) ?? Object.fromEntries(LIMITS.map((l) => [l, before[l] === undefined || before[l] === null ? '' : String(before[l] / 100)])), items: Any[] = g.resources ?? g.repos ?? [], users: Any[] = g.users ?? [];
    const save = async () => { try { const spendLimits = limitsToSend(before, typed); if (Object.keys(spendLimits).length && await act('group.update', { ...v, spendLimits: JSON.stringify(spendLimits) })) { typedLimits.delete(id); again(); } } catch (e) { fail(e); } };
    return html`<div class="row sb wrap"><div><h2>${g.name}</h2>${g.description ? html`<p class="muted">${g.description}</p>` : nothing}</div><span class="row wrap">${btn(say('Edit'), () => openAction('group.update', { ...v, name: g.name, description: g.description ?? '' }, { hidden: [...hidden, 'spendLimits'], done: again }), { kind: 'tonal', icon: 'edit' })}${btn(say('Delete'), async () => { if (await act('group.delete', v)) { refresh(`org:${org}:group`); location.hash = at('org', org, 'groups'); } }, { kind: 'text' })}</span></div>
      <div class="h-two-col"><div class="h-main">
        ${card(html`<div class="row sb wrap"><h3>${say`${users.length} people`}</h3><span class="row wrap">${btn(say('Add members'), () => addPeople(org, id, users.map(whoIs), again), { kind: 'tonal', icon: 'person_add' })}${btn(say('Invite from outside'), () => openAction('group.invite', { ...v, role: 'read' }, { hidden, done: () => refresh(key, true) }), { kind: 'text' })}</span></div>
          ${users.length ? html`<ul class="h-rows small">${users.map((u) => html`<li>${avatar(whoIs(u), u.avatarUrl, 32)}<a class="f1" href=${at('user', whoIs(u))}><strong>${u.fullname || whoIs(u)}</strong></a><span class="badge">${roleName(u.role)}</span>${btn(say('Change role'), () => changeRole(org, whoIs(u), undefined, me()?.orgs.find((o) => o.name === org)?.role), { kind: 'text' })}</li>`)}</ul>` : empty(say('Nobody here yet.'), 'group')}
          ${load(`${key}:invited`, () => get<Any[]>('group.invitations', v).catch(() => []), (l) => (l.length ? html`<h4>${say('Invited, no answer yet')}</h4><ul class="h-rows small">${l.map((i) => html`<li>${icon('mail')}<span class="f1"><strong>${whoIs(i) || i.email || idOf(i)}</strong><small class="muted">${roleName(i.role)}</small></span>${btn(say('Send again'), () => void act('group.invitation.resend', { ...v, invitation_id: idOf(i) }), { kind: 'text' })}${iconBtn('delete', say('Take back'), async () => { if (await act('group.invitation.delete', { ...v, invitation_id: idOf(i) })) refresh(key, true); })}</li>`)}</ul>` : html``))}`)}
        ${card(html`<div class="row sb wrap"><h3>${say`${items.length} things in it`}</h3>${btn(say('Put something in'), () => openAction('group.put', { item_type: 'models', item_id: `${org}/`, resourceGroupId: id }, { hidden: ['resourceGroupId'], done: again }), { kind: 'tonal', icon: 'add' })}</div>
          ${items.length ? html`<ul class="h-rows small">${items.map((i) => { const type = i.type ?? i.repoType ?? 'model', name = i.name ?? i.slug ?? i.id; return html`<li>${icon(TYPE_ICON[type] ?? 'folder')}<a class="f1" href=${type === 'collection' ? at('collection', name) : repoHref(type, name)}><strong>${name}</strong><small class="muted">${typeName(type)}</small></a>${PLACE[type] ? iconBtn('output', say('Take it out'), async () => { if (await act('group.take', { item_type: PLACE[type], item_id: name })) again(); }) : nothing}</li>`; })}</ul>` : empty(say('Nothing here yet.'))}`)}
      </div><div class="h-side">
        ${card(html`<h3>${say('Spending each month, at most')}</h3><div class="h-fields">${LIMITS.map((l) => textField(LIMIT_NAME[l](), typed[l], (x) => { typedLimits.set(id, { ...typed, [l]: x }); redraw(); }, { type: 'number', placeholder: say('No limit'), id: `limit-${l}` }))}</div><p class="muted">${say('In dollars. When a limit is reached, what is running in the group is stopped.')}</p>${btn(t('action.save'), () => void save(), { important: true, disabled: !typedLimits.has(id) })}`)}
        ${card(html`<h3>${say('Members join by themselves')}</h3><p>${g.autoJoin?.enabled ? say`On. Members get: ${roleName(g.autoJoin.role)}` : say('Off')}</p>${btn(g.autoJoin?.enabled ? say('Change it') : say('Turn it on'), () => openAction('group.join', { ...v, 'autoJoin.enabled': 'true', 'autoJoin.role': g.autoJoin?.role ?? 'read', 'autoJoin.scope': g.autoJoin?.scope ?? 'read_plus' }, { hidden, done: again }), { kind: 'tonal' })}`)}
        ${card(html`<h3>SCIM</h3><p class="muted">${say('Lets your company\'s own list of people decide who is in this group.')}</p><div class="row wrap">${btn(say('Tie a SCIM group'), () => openAction('group.scim', v, { hidden, done: again }), { kind: 'tonal' })}${btn(say('Untie one'), () => openAction('group.scim.delete', v, { hidden, done: again }), { kind: 'text' })}</div>`)}
      </div></div>`;
  })}`;
}

function addPeople(org: string, id: string, already: string[], done: () => void): void {
  const chosen = new Set<string>(), search = newSearch();
  let role = 'read', all: Any[] | undefined, error = '', busy = false;
  void get<Any[]>('org.members', { organization: org }).then((l) => { all = l.filter((u) => !already.includes(whoIs(u))); }, (e) => { error = (e as Error).message; }).then(() => m.redraw());
  const m = openModal((modal) => {
    const go = async () => {
      busy = true; modal.redraw();
      const r = await act('group.people.add', { organization: org, group_id: id, users: JSON.stringify([...chosen].map((user) => ({ user, role }))) });
      busy = false; if (r) { modal.close(); done(); } else modal.redraw();
    };
    return html`<div class="sheet-head"><h2>${say('Add members')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
      ${select(say('What they may do in this group'), role, roles(IN_GROUP), (v) => { role = v; modal.redraw(); }, 'add-role')}
      ${searchBox({ label: say('Find a person'), state: search, onChange: () => modal.redraw(), id: 'add-people' })}
      ${error ? html`<p class="h-error" role="alert">${error}</p>` : !all ? progress() : html`<div class="h-pick">${filterBy(search, all, (u) => `${whoIs(u)} ${u.fullname ?? ''}`, () => modal.redraw()).items.slice(0, 300).map((u) => toggle(u.fullname || whoIs(u), chosen.has(whoIs(u)), (on) => { if (on) chosen.add(whoIs(u)); else chosen.delete(whoIs(u)); modal.redraw(); }, whoIs(u)))}</div>${all.length ? nothing : html`<p class="muted">${say('Every member is in it already.')}</p>`}`}
      <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${btn(say`Add ${chosen.size}`, () => void go(), { important: true, disabled: !chosen.size || busy })}</div>`;
  }, { label: say('Add members'), className: 'sheet h-action' });
}

const groups = (org: string): TemplateResult => load(`org:${org}:groups`, () => get<Any[]>('groups.list', { organization: org }), (l) => html`<div class="row sb wrap"><p class="muted">${say('A group decides who reaches which repositories, and keeps their spending apart.')}</p>${btn(say('New group'), () => openAction('group.create', { organization: org }, { hidden: ['organization'], done: () => refresh(`org:${org}:groups`, true) }), { icon: 'add', important: true })}</div>
  ${l.length ? html`<ul class="h-grid">${l.map((g) => html`<li class="h-card" data-key=${idOf(g)}><a href=${at('org', org, 'groups', idOf(g))}><span class="h-shape">${icon('group_work')}</span><span><strong>${g.name}</strong>${g.description ? html`<p>${g.description}</p>` : nothing}</span><span class="row wrap h-stats"><small>${say`${(g.users ?? []).length} people`}</small><small>${say`${(g.resources ?? g.repos ?? []).length} things`}</small>${g.spendLimits?.total ? html`<small>${say`Up to ${money(g.spendLimits.total / 100)} a month`}</small>` : nothing}</span></a></li>`)}</ul>` : empty(say('No resource groups yet.'), 'group_work')}`);

// Rules
/** Every setting the Hub sends back, by its own name: a button for yes and no, text for the rest. */
function network(org: string, data: Any): TemplateResult {
  const flags = Object.entries(data).filter(([, x]) => typeof x === 'boolean'), rest = Object.entries(data).filter(([, x]) => typeof x !== 'boolean');
  const set = async (k: string, v: boolean) => { if (await confirm(k, v ? say('This can shut people out, you too, when it does not fit where they work from.') : say('This opens the organization to more places.'), v ? say('Turn it on') : say('Turn it off'))) { try { await change('Change the network rules', 'org.network.set', { organization: org, settings: JSON.stringify({ [k]: v }) }); } catch (e) { fail(e); } } refresh(`org:${org}:network`, true); };
  return html`<ul class="h-rows small">${flags.map(([k, x]) => html`<li>${icon(x ? 'lock' : 'lock_open')}<code class="f1">${k}</code><strong>${x ? say('On') : say('Off')}</strong>${btn(x ? say('Turn it off') : say('Turn it on'), () => void set(k, !x), { kind: 'text' })}</li>`)}</ul>${rest.length ? code(JSON.stringify(Object.fromEntries(rest), null, 2)) : nothing}`;
}
const rules = (org: string): TemplateResult => html`
  ${card(html`<h2>${say('Resource groups')}</h2>${load(`org:${org}:rules`, () => get<Any>('groups.settings', { organization: org }), (s) => {
    const set = async (v: Any) => { await act('groups.settings.set', { organization: org, ...v }); refresh(`org:${org}:rules`, true); };
    return html`${toggle(say('People who look after a group may invite from outside'), !!s.allowExternalInvites, (v) => void set({ allowExternalInvites: String(v) }), say('Everyone invited counts as a paid seat'))}${select(say('Who may make a group'), s.minRoleToCreate ?? 'admin', [['admin', say('Only those who can do everything')], ['write', say('Everyone who can write')], ['contributor', say('Everyone who can add their own')], ['read', say('Everyone who can read')]], (v) => void set({ minRoleToCreate: v }), 'org-min-role')}`;
  })}`)}
  ${card(html`<div class="row sb wrap"><h2>${say('Network')}</h2>${btn(say('Change more of it'), () => openAction('org.network.set', { organization: org }, { hidden: ['organization'], done: () => refresh(`org:${org}:network`, true) }), { kind: 'tonal' })}</div>${load(`org:${org}:network`, () => get<Any>('org.network', { organization: org }), (d) => network(org, d ?? {}))}`)}
  ${card(html`<h2>${say('Only on the website')}</h2><p class="muted">${say('Hugging Face has no way for an app to change these.')}</p><ul class="h-notes"><li>${say('Single sign-on')}</li><li>${say('Two-step sign-in for everyone')}</li><li>${say('Approving tokens')}</li></ul><p>${openWeb(`organizations/${org}/settings`, say('Settings on the website'))}</p>`)}`;

// Tokens and service accounts
let show = '', account = '', accountShown = '';
function tokens(org: string): TemplateResult {
  const again = () => refresh(`org:${org}:tokens`, true);
  return html`${card(html`<div class="row sb wrap"><h2>${say('Tokens that reach this organization')}</h2><span class="row wrap" role="group" aria-label=${say('Which tokens')}>${chip(say('In use'), show === '', () => { show = ''; redraw(); })}${chip(say('With revoked ones'), show === 'status:all', () => { show = 'status:all'; redraw(); })}${chip(say('Let off the rule'), show === 'status:exempt', () => { show = 'status:exempt'; redraw(); })}</span></div>
    ${load(`org:${org}:tokens:${show}`, () => get<Any[]>('org.tokens', { organization: org, q: show || undefined }), (l) => (l.length ? html`<ul class="h-rows">${l.map((k) => { const state = String(k.status ?? k.state ?? '').toLowerCase(), used = k.lastUsedAt ?? k.lastUsed ?? k.usedAt; return html`<li>${icon('key')}<span class="f1"><strong>${k.displayName ?? k.name ?? k.tokenName ?? say('Token without a name')}</strong><small class="muted">${[whoIs(k.owner ?? k.member ?? k), k.role ?? k.type].filter((x) => typeof x === 'string' && x).join(', ')}${used ? html`, ${say('last used')} ${when(used)}` : nothing}</small></span>${state ? html`<span class="badge ${['revoked', 'denied'].includes(state) ? 'state-error' : ''}">${state}</span>` : nothing}
      ${state === 'revoked' || !idOf(k) ? nothing : btn(say('Shut it out'), async () => { if (await act('org.token.revoke', { organization: org, token_id: idOf(k) })) again(); }, { kind: 'text' })}</li>`; })}</ul>` : empty(say('No tokens here.'), 'key')))}`)}
  ${card(html`<h2>${say('Service accounts')}</h2><p class="muted">${say('A service account belongs to the organization, not to a person. Make one and its tokens on the website, then see here who may stand in for it without a token.')}</p><p>${openWeb(`organizations/${org}/settings`, say('Service accounts on the website'))}</p>
    <div class="row wrap h-find"><div class="f1">${textField(say('Id of a service account'), account, (v) => { account = v; redraw(); }, { id: 'org-service', supporting: say('The last part of its address on the website') })}</div>${btn(say('Show its publishers'), () => { accountShown = account.trim(); redraw(); }, { kind: 'tonal', disabled: !account.trim() })}</div>
    ${accountShown ? load(`org:${org}:publishers:${accountShown}`, () => get<any>('org.publishers', { organization: org, service_account_id: accountShown }), (r) => { const l: Any[] = Array.isArray(r) ? r : r?.publishers ?? r?.trustedPublishers ?? []; return html`<div class="row sb wrap"><strong>${say`${l.length} trusted publishers`}</strong>${btn(say('Add one'), () => openAction('org.publisher.add', { organization: org, service_account_id: accountShown }, { hidden: ['organization', 'service_account_id'], done: () => refresh(`org:${org}:publishers`, true) }), { kind: 'tonal', icon: 'add' })}</div>${l.length ? html`<ul class="h-rows small">${l.map((p) => html`<li>${icon('verified')}<span class="f1"><strong>${p.provider ?? p.issuer}</strong><small class="muted">${Object.entries(p.claims ?? {}).map(([k, x]) => `${k} = ${shown(x)}`).join(', ')}</small></span>${iconBtn('delete', say('Remove'), async () => { if (await act('org.publisher.delete', { organization: org, service_account_id: accountShown, publisher_id: idOf(p) })) refresh(`org:${org}:publishers`, true); })}</li>`)}</ul>` : html`<p class="muted">${say('None yet.')}</p>`}`; }) : nothing}`)}`;
}

// The log
const asked = new Set<string>();
const logSearch = newSearch();
let scope = '';
/** The parts of a log line the page shows, whatever the Hub calls them. */
export const logLine = (e: Any) => ({ at: e.createdAt ?? e.date ?? e.timestamp ?? e.at, type: String(e.type ?? ''), who: whoIs(e.author ?? e.actor ?? e.user ?? {}), text: String(e.message ?? e.description ?? ''), where: [e.location?.city ?? e.originLocation?.city, e.location?.country ?? e.originLocation?.country ?? (typeof e.location === 'string' ? e.location : ''), e.ip ?? e.originIp].filter(Boolean).join(', ') });
function askFirst(key: string, about: string, label: string, view: () => TemplateResult): TemplateResult {
  return asked.has(key) ? view() : card(html`<p>${about}</p>${btn(label, () => { asked.add(key); redraw(); }, { icon: 'download', important: true })}`);
}
const log = (org: string): TemplateResult => askFirst(`log:${org}`, say('Every change someone made in the organization. Reading it is written down in the log too, so it is read only when you ask.'), say('Read the log'), () => load(`org:${org}:log`, () => get<Any[]>('org.audit', { organization: org }), (all) => {
  const scopes = [...new Set(all.map((e) => String(e.type ?? '').split('.')[0]).filter(Boolean))].sort();
  const { items } = filterBy(logSearch, scope ? all.filter((e) => String(e.type).startsWith(`${scope}.`)) : all, (e) => Object.values(logLine(e)).join(' '), redraw);
  return card(html`<div class="row sb wrap"><h2>${say`${items.length} of ${all.length} entries`}</h2><span class="row wrap">${btn(say('Read it again'), () => refresh(`org:${org}:log`), { kind: 'text', icon: 'refresh' })}${btn(say('Export'), () => exportData('audit-log', items), { kind: 'tonal', icon: 'download' })}</span></div>
    ${searchBox({ label: say('Find in the log'), state: logSearch, onChange: redraw, id: 'org-log' })}
    <div class="row wrap h-chips" role="group" aria-label=${say('Kinds')}>${chip(say('All'), !scope, () => { scope = ''; redraw(); })}${scopes.map((s) => chip(s, scope === s, () => { scope = scope === s ? '' : s; redraw(); }))}</div>
    <ul class="h-rows">${items.slice(0, 300).map((e) => { const l = logLine(e); return html`<li>${icon(/delete|remove|revoke|denied/.test(l.type) ? 'delete' : /add|create|join/.test(l.type) ? 'add_circle' : 'edit')}<span class="f1"><strong>${l.text || l.type}</strong><small class="muted">${[l.who, l.type, l.where].filter(Boolean).join(', ')}</small></span><span class="h-when">${l.at ? when(l.at) : nothing}</span></li>`; })}</ul>${items.length > 300 ? html`<p class="muted">${say('The first 300 are shown. Export them to see the rest.')}</p>` : nothing}`);
}));

// Numbers
export interface Numbers { days: string[]; list: { type: string; name: string; total: number; days: Map<string, number> }[] }
/** Turns the Hub's table of downloads into one row of days for each repository. */
export function readNumbers(csv: string): Numbers {
  const x = readTable('numbers.csv', csv), i = (n: string) => x.columns.indexOf(n), by = new Map<string, Numbers['list'][number]>(), days = new Set<string>();
  for (const { cells } of x.rows) {
    const type = String(cells[i('repoType')] ?? ''), name = String(cells[i('repoName')] ?? ''), day = String(cells[i('timestamp')] ?? '').slice(0, 10);
    if (!name || !/^\d{4}-\d\d-\d\d$/.test(day)) continue;
    const key = `${type}/${name}`, one = by.get(key) ?? { type, name, total: Number(cells[i('total')]) || 0, days: new Map() };
    one.days.set(day, (one.days.get(day) ?? 0) + (Number(cells[i('downloads')]) || 0)); by.set(key, one); days.add(day);
  }
  return { days: [...days].sort(), list: [...by.values()] };
}
/** Every day between the first and the last, so a day without a line counts as nothing. */
export function everyDay(days: string[], last: number): string[] {
  if (!days.length) return [];
  const end = Date.parse(`${days[days.length - 1]}T00:00:00Z`), first = Math.max(Date.parse(`${days[0]}T00:00:00Z`), last ? end - (last - 1) * 86_400_000 : 0), out: string[] = [];
  for (let d = first; d <= end; d += 86_400_000) out.push(new Date(d).toISOString().slice(0, 10));
  return out;
}
let kind = '', span = 30;
const numbers = (org: string): TemplateResult => askFirst(`numbers:${org}`, say('Downloads of every repository by day, and readers of your articles. Asking for them is written down in the organization\'s log.'), say('Read the numbers'), () => html`${load(`org:${org}:numbers`, async () => readNumbers(await get<string>('org.numbers', { organization: org })), (n) => {
  const days = everyDay(n.days, span), kinds = [...new Set(n.list.map((l) => l.type))].sort(), sum = (l: Numbers['list'][number]) => days.reduce((a, d) => a + (l.days.get(d) ?? 0), 0);
  const list = n.list.filter((l) => !kind || l.type === kind).map((l) => ({ ...l, sum: sum(l) })).sort((a, b) => b.sum - a.sum);
  if (!days.length) return empty(say('No downloads yet.'), 'bar_chart');
  const drawn: Line[] = list.slice(0, 4).map((l) => ({ name: l.name.replace(`${org}/`, ''), values: days.map((d) => l.days.get(d) ?? 0) }));
  return html`<div class="row wrap h-chips"><span class="row wrap" role="group" aria-label=${say('Days')}>${([[30, say('30 days')], [90, say('90 days')], [365, say('A year')], [0, say('All')]] as [number, string][]).map(([d, l]) => chip(l, span === d, () => { span = d; redraw(); }))}</span><span class="h-gap"></span><span class="row wrap" role="group" aria-label=${say('Kinds')}>${chip(say('Everything'), !kind, () => { kind = ''; redraw(); })}${kinds.map((k) => chip(typeName(k), kind === k, () => { kind = k; redraw(); }))}</span></div>
    <div class="h-numbers">${card(html`<strong>${count(list.reduce((a, l) => a + l.sum, 0))}</strong><span class="muted">${say('Downloads in these days')}</span>`)}${card(html`<strong>${count(list.reduce((a, l) => a + l.total, 0))}</strong><span class="muted">${say('Downloads ever')}</span>`)}${card(html`<strong>${list.length}</strong><span class="muted">${say('Repositories')}</span>`)}</div>
    ${card(html`<h2>${say('Most downloaded, by day')}</h2>${lines(`org-${org}`, say('Most downloaded, by day'), days, drawn)}`)}
    ${card(html`<div class="row sb wrap"><h2>${say('Downloads by repository')}</h2>${btn(say('Export'), () => exportData('downloads', list.map((l) => ({ type: l.type, name: l.name, downloads: l.sum, ever: l.total }))), { kind: 'tonal', icon: 'download' })}</div>${bars(list.slice(0, 25).map((l) => ({ name: l.name, value: l.sum, href: repoHref(l.type, l.name) })))}`)}`;
})}${card(html`<h2>${say('Articles')}</h2>${load(`org:${org}:blog`, async () => { const x = readTable('blog.csv', await get<string>('org.numbers.blog', { organization: org })), c = (n: string) => x.columns.indexOf(n), by = new Map<string, { name: string; value: number; agents: number }>(); for (const { cells } of x.rows) { const name = String(cells[c('blogTitle')] ?? ''); if (!name) continue; const o = by.get(name) ?? { name, value: 0, agents: 0 }; o.value += Number(cells[c('humanViews')]) || 0; o.agents += Number(cells[c('agentViews')]) || 0; by.set(name, o); } return [...by.values()].sort((a, b) => b.value - a.value); }, (l) => (l.length ? html`<p class="muted">${say('Views in the last 90 days, by people. Views by programs are not counted here.')}</p>${bars(l)}` : html`<p class="muted">${say('No articles in the last 90 days.')}</p>`))}`)}`);

// Money and storage
/** Adds up what each day, model and provider cost, from the lines Hugging Face gives. */
export function spending(d: unknown): { days: Map<string, number>; models: Map<string, number>; total: number } {
  const l = (Array.isArray(d) ? d : Array.isArray((d as Any)?.usage) ? (d as Any).usage : []) as Any[], days = new Map<string, number>(), models = new Map<string, number>();
  let total = 0;
  for (const x of l) {
    const cost = Number(x.costUsd ?? x.totalUsd ?? (x.costNanoUsd !== undefined ? x.costNanoUsd / 1e9 : x.costMicroUsd !== undefined ? x.costMicroUsd / 1e6 : NaN)), at = String(x.date ?? x.day ?? x.timestamp ?? '').slice(0, 10), who = String(x.model ?? x.modelId ?? x.provider ?? '');
    if (!Number.isFinite(cost)) continue;
    total += cost; if (/^\d{4}-\d\d-\d\d$/.test(at)) days.set(at, (days.get(at) ?? 0) + cost); if (who) models.set(who, (models.get(who) ?? 0) + cost);
  }
  return { days, models, total };
}
const usd = (n: number): string => `$${n !== 0 && Math.abs(n) < 0.01 ? n.toPrecision(2) : n.toFixed(2)}`;
const cash = (org: string): TemplateResult => {
  const credits = () => get<Any>('org.credits', { organization: org }), repos = () => get<Any[]>('org.repos', { organization: org }), infer = () => get<any>('org.usage.inference', { organization: org }), byGroup = () => get<any>('org.usage.groups', { organization: org });
  const size = (r: Any) => Number(r.storage ?? r.usedStorage ?? r.size ?? 0) || 0, box = (l: string, v: unknown, cls = '') => html`<div class="card ${cls}"><small>${l}</small><strong>${v}</strong></div>`;
  return html`<div class="h-numbers">${load(`org:${org}:credits`, credits, (c) => (c?.balanceUsd !== undefined ? box(say('Credits'), usd(Number(c.balanceUsd)), 'h-live') : card(answer(c, 'text'))))}
      ${load(`org:${org}:usage-inference`, infer, (d) => { const x = spending(d); return html`${box(tp('Inference Providers', '推理提供者'), usd(x.total))}`; })}
      ${load(`org:${org}:repos`, repos, (l) => html`${box(say('Storage'), bytes(l.reduce((a, r) => a + size(r), 0)))}${box(say('Repositories'), l.length)}`)}</div>
    <div class="h-half"><section class="card"><h2>${icon('bar_chart')}${tp('Each day', '每日')}</h2>${load(`org:${org}:usage-inference`, infer, (d) => { const x = spending(d), days = everyDay([...x.days.keys()].sort(), 31); return days.length > 1 ? columns(`money-${org}`, tp('Spent each day', '每日使咗'), days, days.map((k) => x.days.get(k) ?? 0), usd) : days.length ? html`<p>${days[0]}: <strong>${usd(x.days.get(days[0]) ?? 0)}</strong></p>` : html`<p class="muted">${tp('Nothing was spent in these days.', '呢排冇使過錢。')}</p>`; })}</section>
      <section class="card"><h2>${icon('deployed_code')}${tp('What it went on', '使咗喺邊')}</h2>${load(`org:${org}:usage-inference`, infer, (d) => { const x = spending(d); return x.models.size ? bars([...x.models].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, value]) => ({ name, value, text: usd(value), href: /^[\w.-]+\/[\w.-]+$/.test(name) ? repoHref('model', name) : undefined }))) : answer(Array.isArray(d) ? d : d?.usage ?? d, 'table'); })}</section>
      <section class="card"><h2>${icon('group_work')}${say('Spending by resource group')}</h2>${load(`org:${org}:usage-groups`, byGroup, (d) => { const l = (Array.isArray(d) ? d : Array.isArray(d?.resourceGroups) ? d.resourceGroups : []) as Any[], all = l.map((x) => ({ name: String(x.name ?? x.resourceGroup?.name ?? ''), value: Number(x.totalUsd ?? x.costUsd ?? NaN) })).filter((x) => x.name && Number.isFinite(x.value)); return all.length ? bars(all.sort((a, b) => b.value - a.value).map((x) => ({ ...x, text: usd(x.value) }))) : answer(l.length ? l : d, 'table'); })}</section>
      <section class="card"><h2>${icon('database')}${say('Storage')}</h2>${load(`org:${org}:repos`, repos, (l) => { const all = l.map((r) => ({ name: String(r.name ?? r.id ?? r.repoId ?? ''), value: size(r), type: r.type ?? r.repoType ?? 'model' })).sort((a, b) => b.value - a.value); return bars(all.slice(0, 12).map((r) => ({ name: r.name, value: r.value, text: bytes(r.value), href: repoHref(r.type, r.name) }))); })}</section></div>
    <p>${openWeb(`organizations/${org}/settings/billing`, say('Billing on the website'))}</p>`;
};

export function orgView(params: string[]): TemplateResult {
  const org = params[0] ?? '', tab = params[1] ?? 'people', a = me(), mine = a?.orgs.find((o) => o.name === org);
  if (!hub()) return html`${pageHeader(org)}${empty(WHY_NO_HUB, 'desktop_windows')}`;
  const head = pageHeader(mine?.fullname ?? org, html`<a href=${at('user', org)}>${say('See what others see')}</a>${mine?.role ? html` · ${say`Your role: ${roleName(mine.role)}`}` : nothing}`, openWeb(`organizations/${org}/settings`, say('Settings on the website')));
  if (!mine) return html`${head}${empty(a ? say`${a.name} is not in this organization, or the token in use may not see it.` : say('Add an account that belongs to this organization first.'), 'corporate_fare', html`<a class="h-pill" href=${at('account')}>${say('Account')}</a>`)}`;
  const tabs: [string, string, string][] = [['people', say('People'), 'group'], ['groups', say('Resource groups'), 'group_work'], ['rules', say('Rules'), 'shield'], ['tokens', say('Tokens'), 'key'], ['log', say('Log'), 'history'], ['numbers', say('Numbers'), 'bar_chart'], ['money', say('Money'), 'payments'], ['more', say('Everything else'), 'bolt']];
  const body = tab === 'groups' ? (params[2] ? group(org, params[2]) : groups(org)) : tab === 'rules' ? rules(org) : tab === 'tokens' ? tokens(org) : tab === 'log' ? log(org) : tab === 'numbers' ? numbers(org) : tab === 'money' ? cash(org) : tab === 'more' ? orgActions(org) : people(org, mine.role);
  return html`${head}<nav class="h-tabs">${tabs.map(([k, label, i]) => html`<a href=${at('org', org, k)} class=${k === tab ? 'on' : ''} aria-current=${k === tab ? 'page' : nothing}>${icon(i)}<span>${label}</span></a>`)}</nav>${body}`;
}

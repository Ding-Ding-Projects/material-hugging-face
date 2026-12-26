// What the owner of a repository may change: who sees it, who asks first, its space, its name and its end.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { btn, icon, select, textField, toggle } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, when } from '../views/parts';
import { toast } from '../ui';
import { get, RepoType } from './api';
import { at, bytes, repoHref } from './format';
import { act, openAction } from './form';
import { namespaces } from './state';
import { openWeb } from './paper';
import { spaceControls } from './space';

const choice = (label: string, now: string, all: [string, string, string][], pick: (v: string) => void): TemplateResult => html`<div class="h-choice" role="radiogroup" aria-label=${label}>${all.map(([v, i, l]) => html`<button role="radio" aria-checked=${String(v === now)} class=${v === now ? 'on' : ''} @click=${() => { if (v !== now) pick(v); }}>${icon(i)}<span>${l}</span></button>`)}</div>`;
const moves = new Map<string, { owner: string; name: string }>();

export function repoSettings(type: RepoType, id: string, info: any): TemplateResult {
  const base = { repo_type: type, repo_id: id }, hidden = ['repo_type', 'repo_id'];
  const again = () => refresh(`repo:${type}:${id}`);
  const set = async (v: object) => { if (await act('repo.settings', { ...base, ...v })) again(); };
  const [owner, name] = id.split('/');
  if (!moves.has(id)) moves.set(id, { owner, name });
  const to = moves.get(id)!, owners = [...new Set([owner, ...namespaces()])];
  const why = !/^[\w.-]{1,96}$/.test(to.name) ? tp('Use letters, digits, dots and dashes.', '用英文字母、數字、點同橫線。') : `${to.owner}/${to.name}` === id ? tp('Change the owner or the name first.', '先改擁有人或者個名。') : '';
  return html`<div class="h-panels">
    <section class="card h-form"><h2>${icon('visibility')}${say('Visibility')}</h2>${choice(say('Visibility'), info.private ? 'private' : 'public', [['public', 'public', say('Everyone')], ['private', 'lock', say('Private')], ...(type === 'space' ? [['protected', 'shield', tp('Private code', '程式碼私人')] as [string, string, string]] : [])], (v) => void set({ visibility: v }))}
      <p class="muted">${tp('Private hides it from search and shows “not found” to everyone else.', '私人即係搵唔到，其他人去到淨係見到「搵唔到」。')}${type === 'space' ? html` ${tp('With private code, everyone can use the Space and only you read its files.', '程式碼私人嘅話，人人用得，但淨係你睇到檔案。')}` : nothing}</p></section>
    ${type !== 'space' ? html`<section class="card h-form"><h2>${icon('key')}${tp('Access requests', '存取申請')}</h2><p class="muted">${tp('People must ask first', '人哋要先問')}</p>${choice(tp('Access requests', '存取申請'), info.gated ? String(info.gated) : 'false', [['false', 'lock_open', tp('Off', '唔使')], ['auto', 'bolt', tp('Let in by itself', '自動批准')], ['manual', 'how_to_reg', tp('I decide', '我自己批')]], (v) => void set({ gated: v }))}
      ${info.gated ? requests(type, id) : html`<p class="muted">${tp('Turn this on to collect names before anyone downloads.', '開咗就會喺人下載之前記低佢哋個名。')}</p>`}</section>` : nothing}
    <section class="card h-form"><h2>${icon('hard_drive')}${tp('Storage', '儲存空間')}</h2>${load(`repo:${type}:${id}:lfs`, () => Promise.all([get<any[]>('lfs.list', base), type === 'space' || type === 'kernel' ? undefined : get('repo.info', { ...base, expand: ['usedStorage'] }).catch(() => undefined)]), ([l, i]) => { const big = [...l].sort((a, b) => b.size - a.size), sum = big.reduce((n, f) => n + (f.size ?? 0), 0); return html`<p class="h-big">${bytes((i as any)?.usedStorage ?? sum)}</p><p class="muted">${big.length ? tp(`${big.length === 1 ? '1 large file' : `${big.length} large files`}, ${bytes(sum)}, old versions included`, `${big.length} 個大檔案，${bytes(sum)}，連埋舊版本`) : tp('No large files.', '冇大檔案。')}</p>
      ${big.length ? html`<ul class="h-rows small">${big.slice(0, 5).map((f) => html`<li><span class="f1"><code>${f.filename ?? f.fileOid ?? f.oid}</code></span><small>${bytes(f.size)}</small></li>`)}</ul>${big.length > 5 ? html`<details><summary>${tp(`The other ${big.length - 5}`, `其餘 ${big.length - 5} 個`)}</summary><ul class="h-rows small">${big.slice(5, 300).map((f) => html`<li><span class="f1"><code>${f.filename ?? f.fileOid ?? f.oid}</code></span><small>${bytes(f.size)}</small></li>`)}</ul></details>` : nothing}` : nothing}`; })}
      ${btn(say('Delete large files for good'), () => openAction('lfs.delete', base, { hidden, done: again }), { kind: 'tonal', icon: 'folder_delete' })}${btn(say('Squash the history'), () => openAction('repo.squash', { ...base, branch: 'main' }, { hidden, done: again }), { kind: 'tonal', icon: 'compress' })}</section>
    <section class="card h-form"><h2>${icon('drive_file_move')}${say('Move or rename')}</h2><div class="h-two">${select(tp('Owner', '擁有人'), to.owner, owners.map((o): [string, string] => [o, o]), (v) => { to.owner = v; redraw(); }, 'repo-owner')}${textField(say('Name'), to.name, (v) => { to.name = v.trim(); redraw(); }, { id: 'repo-name' })}</div><p class="muted">${tp('Old addresses keep working. Likes and downloads stay.', '舊地址仲用得，心心同下載數都喺度。')}</p>
      ${btn(tp('Move', '搬'), async () => { const next = `${to.owner}/${to.name}`; if (await act('repo.move', { fromRepo: id, toRepo: next, type })) { moves.delete(id); location.hash = repoHref(type, next, 'settings'); } }, { kind: 'tonal', icon: 'drive_file_move', disabled: !!why, why })}${btn(say('Resource group'), () => openAction('repo.group', base, { hidden }), { kind: 'text' })}</section>
    <section class="card h-form"><h2>${icon('forum')}${say('Community')}</h2>${toggle(say('Discussions and pull requests'), !info.disabled && info.discussionsDisabled !== true, (v) => void set({ discussionsDisabled: !v }))}<p class="muted">${tp('Off hides the whole Community part.', '熄咗就收埋成個社群部分。')}</p></section>
    ${type === 'dataset' ? html`<section class="card h-form"><h2>${icon('table_rows')}${say('Rows')}</h2><p class="muted">${tp('The top of the card says which files make each subset and split, and whether the rows are shown.', '卡片最頂寫住邊啲檔案係邊個子集同分割，同埋顯唔顯示啲行。')}</p>${btn(tp('Set subsets and splits', '設定子集同分割'), () => { location.hash = repoHref(type, id); }, { kind: 'tonal', icon: 'edit' })}${btn(tp('See the rows', '睇行'), () => { location.hash = repoHref(type, id, 'viewer'); }, { kind: 'text' })}</section>` : nothing}
    ${type === 'model' || type === 'dataset' ? html`<section class="card h-form"><h2>${icon('format_quote')}${tp('Cite it', '引用')}</h2><p class="muted">${say('A DOI names this version for good. Your full name goes to DataCite, and afterwards it can no longer be deleted or renamed freely, so you agree to that on the website.')}</p>${openWeb(`${type === 'dataset' ? 'datasets/' : ''}${id}/settings`, say('Ask for a DOI on the website'))}</section>` : nothing}
    <section class="card h-form h-danger"><h2>${icon('delete')}${say('Delete this repository')}</h2><p>${tp('Every file, version and discussion goes, for everyone. The next step asks twice.', '所有檔案、版本同討論都會冇，人人都係。下一步會問兩次。')}</p>
      ${btn(tp('Turn both keys', '扭兩條鎖匙'), async () => { if (await act('repo.delete', { name, organization: owner, type })) { toast(say('It is gone.')); location.hash = at('user', owner); } }, { kind: 'tonal', icon: 'delete' })}</section></div>
    ${type === 'space' ? spaceControls(id) : nothing}`;
}
let asked = 'pending';
function requests(type: RepoType, id: string): TemplateResult {
  const base = { repo_type: type, repo_id: id };
  const key = `repo:${type}:${id}:asked:${asked}`;
  const answer = (user: string, status: string) => async () => { if (await act('access.handle', { ...base, user, status })) refresh(`repo:${type}:${id}:asked`); };
  return html`<div class="row wrap">${select(say('Show'), asked, [['pending', say('Waiting')], ['accepted', say('Let in')], ['rejected', say('Turned down')]], (v) => { asked = v; redraw(); }, 'repo-asked')}${btn(say('Let someone in'), () => openAction('access.grant', base, { hidden: ['repo_type', 'repo_id'], done: () => refresh(key) }), { kind: 'tonal', icon: 'person_add' })}</div>
    ${load(key, () => get<any[]>('access.list', { ...base, status: asked }), (l) => (l.length ? html`<ul class="h-rows">${l.map((r) => html`<li>${avatar(r.user?.user ?? '?', r.user?.avatarUrl, 36)}<span class="f1"><a href=${at('user', r.user?.user ?? '')}><strong>${r.user?.fullname ?? r.user?.user}</strong></a><small class="muted">${r.timestamp ? when(r.timestamp) : nothing} ${r.fields ? Object.entries(r.fields).map(([k, v]) => `${k}: ${v}`).join(', ') : ''}</small></span>${asked !== 'accepted' ? btn(say('Let in'), () => void answer(r.user.user, 'accepted')(), { kind: 'tonal' }) : nothing}${asked !== 'rejected' ? btn(say('Turn down'), () => void answer(r.user.user, 'rejected')(), { kind: 'text' }) : nothing}</li>`)}</ul>` : html`<p class="muted">${say('Nobody.')}</p>`))}`;
}


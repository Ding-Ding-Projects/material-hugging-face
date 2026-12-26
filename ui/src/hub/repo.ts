// One model, dataset or Space, with everything the website shows about it and its settings.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, toggle } from '../c';
import { load, redraw, refresh } from '../load';
import { avatar, card, empty, idChip, labels, when } from '../views/parts';
import { rendered } from '../records/rendered';
import { contextMenu, copy, toast } from '../ui';
import { get, RepoType } from './api';
import { at, bytes, count, repoHref, stat, tagText, TYPE_ICON, typeName } from './format';
import { act, code, openAction } from './form';
import { inApp, openWeb } from './paper';
import { commitsView, filesView, readText, webDir } from './files';
import { communityView } from './community';
import { spaceApp, spaceControls } from './space';
import { viewerView } from './viewer';
import { sqlView } from './sql';
import { snippets } from './snippets';
import { OUTLINE } from './cards';
import { editFile, uploadPanel } from './upload';
import { openDownload } from './local';
import { me, namespaces } from './state';
import { recent } from './recent';
import { openWith } from './browse';
import { resultsCard } from './results';
import { isWatched, unwatch, watch } from './notices';

let snippet = '';
const TASKS_CHAT = new Set(['text-generation', 'image-text-to-text']);

function useIt(type: RepoType, id: string, info: any): TemplateResult {
  const list = snippets(type, id, info);
  const now = list.find((s) => s.title === snippet) ?? list[0];
  return card(html`<div class="row wrap sb"><h2>${say('Use it in code')}</h2>${select(say('With'), now.title, list.map((s): [string, string] => [s.title, s.title]), (v) => { snippet = v; redraw(); }, 'repo-snippet')}</div>${code(now.text, now.name)}`);
}

function facts(type: RepoType, id: string, i: any): TemplateResult {
  const rows: [string, TemplateResult | string][] = [];
  const add = (k: string, v: any) => { if (v !== undefined && v !== null && v !== '') rows.push([k, v]); };
  add(say('Parameters'), count(i.safetensors?.total ?? i.gguf?.total));
  add(say('Number formats'), Object.entries(i.safetensors?.parameters ?? {}).map(([k, v]) => `${k} (${count(v as number)})`).join(', '));
  add(say('Context'), i.gguf?.context_length ? count(i.gguf.context_length) : undefined);
  add(say('Architecture'), i.config?.architectures?.join(', ') ?? i.gguf?.architecture);
  add(say('Library'), i.library_name);
  add(say('Kit'), i.sdk ? `${i.sdk}${i.cardData?.sdk_version ? ` ${i.cardData.sdk_version}` : ''}` : undefined);
  add(say('License'), i.cardData?.license_name ?? [i.cardData?.license].flat().filter(Boolean).join(', '));
  add(say('Languages'), [i.cardData?.language].flat().filter(Boolean).slice(0, 12).join(', '));
  add(say('Space used'), bytes(i.usedStorage));
  add(say('All downloads'), count(i.downloadsAllTime));
  add(say('Made'), i.createdAt ? when(i.createdAt) : undefined);
  add(say('Changed'), i.lastModified ? when(i.lastModified) : undefined);
  const bases = [i.cardData?.base_model].flat().filter(Boolean) as string[], sets = [i.cardData?.datasets].flat().filter(Boolean) as string[];
  const providers = Array.isArray(i.inferenceProviderMapping) ? i.inferenceProviderMapping : Object.entries(i.inferenceProviderMapping ?? {}).map(([provider, v]) => ({ provider, ...(v as object) }));
  return html`${card(html`<h2>${say('Facts')}</h2><dl class="h-facts">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>${i.sha ? html`<p>${idChip(i.sha, 'Commit')}</p>` : nothing}`)}
    ${providers.length ? card(html`<h2>${say('Runs at')}</h2><ul class="h-rows small">${providers.map((p: any) => html`<li>${icon('bolt')}<span class="f1">${p.provider}</span><span class="badge state-${p.status}">${p.status}</span></li>`)}</ul>`) : nothing}
    ${bases.length ? card(html`<h2>${say('Built from')}</h2><ul class="h-rows small">${bases.map((b) => html`<li>${icon('deployed_code')}<a href=${repoHref('model', b)}>${b}</a></li>`)}</ul>`) : nothing}
    ${sets.length ? card(html`<h2>${say('Trained on')}</h2><ul class="h-rows small">${sets.map((b) => html`<li>${icon('database')}<a href=${repoHref('dataset', b)}>${b}</a></li>`)}</ul>`) : nothing}
    ${type === 'model' ? html`${resultsCard(id)}${co2(i.cardData)}${card(html`<h2>${say('Made from this model')}</h2><div class="row wrap">${[['finetune', say('Fine-tunes')], ['adapter', say('Adapters')], ['quantized', say('Smaller versions')], ['merge', say('Merges')]].map(([k, l]) => btn(l, () => openWith('models', { filters: [`base_model:${k}:${id}`], sort: 'downloads' }), { kind: 'tonal' }))}</div><div class="row wrap">${btn(say('Make small'), () => { location.hash = at('train', 'shrink', id); }, { kind: 'text', icon: 'compress' })}</div>`)}
      ${(i.spaces ?? []).length ? card(html`<h2>${say('Spaces that use it')}</h2><ul class="h-rows small">${i.spaces.slice(0, 12).map((s: string) => html`<li>${icon('widgets')}<a href=${repoHref('space', s)}>${s}</a></li>`)}</ul>`) : nothing}` : nothing}`;
}

function co2(d: any): TemplateResult | typeof nothing {
  const c = d?.co2_eq_emissions, g = Number(typeof c === 'object' ? c?.emissions : c);
  if (!Number.isFinite(g) || g < 0 || c === null || c === undefined) return nothing;
  return card(html`<h2>${say('Carbon footprint')}</h2><p class="h-big">${g >= 1000 ? `${(g / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} kg` : `${g.toLocaleString(undefined, { maximumFractionDigits: 1 })} g`} <small>CO₂</small></p>${typeof c === 'object' ? html`<p class="muted">${[c.hardware_used, c.geographical_location, c.source].filter((x) => typeof x === 'string' || typeof x === 'number').join(', ')}</p>` : nothing}`);
}

function cardPage(type: RepoType, id: string, info: any): TemplateResult {
  const base = `${webDir(type, id)}/blob/main/README.md`;
  return html`<div class="h-two-col"><div class="h-main">
      ${type === 'space' ? spaceApp(id, info) : nothing}
      ${info.gated ? card(html`<div class="row">${icon('key')}<div class="f1"><h2>${say('This one asks for permission')}</h2><p>${say('Its owner wants to know who uses it. You agree to the terms on the website, then the files open here too.')}</p></div></div><div class="row wrap">${openWeb(`${type === 'model' ? '' : `${type}s/`}${id}`, say('Read the terms on the website'))}${btn(say('Look again whether I may'), async () => { try { await get('repo.access', { repo_type: type, repo_id: id }); toast(say('You may use it.')); } catch (e) { toast((e as Error).message, { tone: 'error' }); } }, { kind: 'text' })}</div>`, 'h-warm') : nothing}
      ${card(load(`repo:${type}:${id}:readme`, () => readText(type, id, 'main', 'README.md').catch((e) => { if (e.status === 404) return { text: '', cut: false, size: 0 }; throw e; }), (f) => (f.text
        ? html`${me() && !f.cut ? html`<div class="h-corner">${btn(namespaces().includes(id.split('/')[0]) ? say('Edit the card') : say('Suggest a change'), () => editFile(type, id, 'README.md', f.text), { kind: 'text', icon: 'edit' })}</div>` : nothing}${rendered(f.text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, ''), { label: say('Card'), base, pictures: base.replace('/blob/', '/resolve/'), link: inApp(base) })}`
        : empty(say('This repository has no card yet.'), 'article', me() ? btn(say('Write one'), () => editFile(type, id, 'README.md', OUTLINE[(type === 'kernel' ? 'model' : type) as 'model'].replace('{}', id.split('/').pop()!).trimStart()), { kind: 'tonal' }) : nothing as any))))}
      ${useIt(type, id, info)}</div>
    <aside class="h-side facts">${facts(type, id, info)}</aside></div>`;
}

function settingsPage(type: RepoType, id: string, info: any): TemplateResult {
  const base = { repo_type: type, repo_id: id };
  const again = () => refresh(`repo:${type}:${id}`);
  const [owner, name] = id.split('/');
  return html`${card(html`<h2>${say('Who can see it')}</h2><div class="row wrap">${select(say('Visibility'), info.private ? 'private' : 'public', [['public', say('Everyone')], ['private', say('Only you or your organization')], ...(type === 'space' ? [['protected', say('Everyone can use it, the code stays private')] as [string, string]] : [])], async (v) => { if (await act('repo.settings', { ...base, visibility: v })) again(); }, 'repo-visibility')}
      ${type !== 'space' ? select(say('Permission'), info.gated ? String(info.gated) : 'false', [['false', say('Not needed')], ['auto', say('Asked for and given by itself')], ['manual', say('Asked for and decided by you')]], async (v) => { if (await act('repo.settings', { ...base, gated: v })) again(); }, 'repo-gated') : nothing}</div>
      ${toggle(say('Discussions and pull requests'), !info.disabled && info.discussionsDisabled !== true, async (v) => { if (await act('repo.settings', { ...base, discussionsDisabled: !v })) again(); })}`)}
    ${info.gated ? card(html`<h2>${say('Who asked for permission')}</h2>${requests(type, id)}`) : nothing}
    ${type === 'space' ? spaceControls(id) : nothing}
    ${card(html`<h2>${say('Large files')}</h2>${load(`repo:${type}:${id}:lfs`, () => get<any[]>('lfs.list', base), (l) => (l.length ? html`<ul class="h-rows small">${l.slice(0, 200).map((f) => html`<li>${icon('draft')}<span class="f1"><code>${f.filename ?? f.fileOid ?? f.oid}</code></span><small>${bytes(f.size)}</small></li>`)}</ul>` : html`<p class="muted">${say('None.')}</p>`))}<div class="row wrap">${btn(say('Delete large files for good'), () => openAction('lfs.delete', base, { hidden: ['repo_type', 'repo_id'], done: again }), { kind: 'text' })}${btn(say('Squash the history'), () => openAction('repo.squash', { ...base, branch: 'main' }, { hidden: ['repo_type', 'repo_id'], done: again }), { kind: 'text' })}</div>`)}
    ${type === 'model' || type === 'dataset' ? card(html`<h2>${say('A lasting number for citing it')}</h2><p>${say('A DOI names this version for good. Your full name goes to DataCite, and afterwards it can no longer be deleted or renamed freely, so you agree to that on the website.')}</p>${openWeb(`${type === 'dataset' ? 'datasets/' : ''}${id}/settings`, say('Ask for a DOI on the website'))}`) : nothing}
    ${card(html`<h2>${say('Name and owner')}</h2><div class="row wrap">${btn(say('Move or rename'), () => openAction('repo.move', { fromRepo: id, toRepo: id, type }, { hidden: ['fromRepo', 'type'], done: () => { location.hash = at('hub', `${type}s`); } }), { kind: 'tonal' })}${btn(say('Resource group'), () => openAction('repo.group', base, { hidden: ['repo_type', 'repo_id'] }), { kind: 'text' })}
      ${btn(say('Delete this repository'), async () => { if (await act('repo.delete', { name, organization: owner, type })) { toast(say('It is gone.')); location.hash = at('user', owner); } }, { kind: 'tonal', icon: 'delete' })}</div>`, 'h-danger')}`;
}
let asked = 'pending';
function requests(type: RepoType, id: string): TemplateResult {
  const base = { repo_type: type, repo_id: id };
  const key = `repo:${type}:${id}:asked:${asked}`;
  const answer = (user: string, status: string) => async () => { if (await act('access.handle', { ...base, user, status })) refresh(`repo:${type}:${id}:asked`); };
  return html`<div class="row wrap">${select(say('Show'), asked, [['pending', say('Waiting')], ['accepted', say('Let in')], ['rejected', say('Turned down')]], (v) => { asked = v; redraw(); }, 'repo-asked')}${btn(say('Let someone in'), () => openAction('access.grant', base, { hidden: ['repo_type', 'repo_id'], done: () => refresh(key) }), { kind: 'tonal', icon: 'person_add' })}</div>
    ${load(key, () => get<any[]>('access.list', { ...base, status: asked }), (l) => (l.length ? html`<ul class="h-rows">${l.map((r) => html`<li>${avatar(r.user?.user ?? '?', r.user?.avatarUrl, 36)}<span class="f1"><a href=${at('user', r.user?.user ?? '')}><strong>${r.user?.fullname ?? r.user?.user}</strong></a><small class="muted">${r.timestamp ? when(r.timestamp) : nothing} ${r.fields ? Object.entries(r.fields).map(([k, v]) => `${k}: ${v}`).join(', ') : ''}</small></span>${asked !== 'accepted' ? btn(say('Let in'), () => void answer(r.user.user, 'accepted')(), { kind: 'tonal' }) : nothing}${asked !== 'rejected' ? btn(say('Turn down'), () => void answer(r.user.user, 'rejected')(), { kind: 'text' }) : nothing}</li>`)}</ul>` : html`<p class="muted">${say('Nobody.')}</p>`))}`;
}

export function repoView(params: string[]): TemplateResult {
  const type = (['model', 'dataset', 'space', 'kernel'].includes(params[0]) ? params[0] : 'model') as RepoType;
  const id = params[1] ?? '';
  const section = params[2] ?? 'card';
  const rest = params.slice(3);
  if (!id) return empty(say('That address names no repository.'), 'search_off');
  const own = `repo:${type}:${id}`;
  return load(own, () => get('repo.info', { repo_type: type, repo_id: id }).then(async (i) => (type === 'model' ? { ...i, ...(await get('repo.info', { repo_type: type, repo_id: id, expand: ['inferenceProviderMapping', 'usedStorage', 'downloadsAllTime', 'gguf', 'spaces', 'safetensors'] }).catch(() => ({}))) } : i)), (i: any) => {
    recent.add({ href: repoHref(type, id), label: id, icon: TYPE_ICON[type], type });
    const [owner, name] = id.includes('/') ? id.split('/') : ['', id];
    const mine = namespaces().includes(owner);
    const base = { repo_type: type, repo_id: id };
    const tabs: [string, string, string][] = [['card', type === 'space' ? say('App') : say('Card'), type === 'space' ? 'widgets' : 'article'], ...(type === 'dataset' ? [['viewer', say('Rows'), 'table_rows'], ['sql', 'SQL', 'database']] as [string, string, string][] : []), ['files', say('Files'), 'folder'], ['community', say('Community'), 'forum'], ['commits', say('History'), 'history'], ...(me() ? [['upload', say('Upload'), 'upload'] as [string, string, string]] : []), ...(mine ? [['settings', say('Settings'), 'settings'] as [string, string, string]] : [])];
    const chat = type === 'model' && TASKS_CHAT.has(i.pipeline_tag);
    const more = (e: Event) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      contextMenu(r.left, r.bottom, [
        { label: say('Copy the name'), run: () => copy(id, 'Name') },
        { label: say('Copy the link'), run: () => copy(webDir(type, id), 'Link') },
        isWatched(type, id) ? { label: say('Stop watching'), run: () => { unwatch(type, id); toast(say('No longer watched')); } } : { label: say('Watch'), run: () => { watch(type, id, i.lastModified ?? ''); toast(say('You will hear when it changes')); } },
        { label: say('Add to a collection'), run: () => openAction('collection.add', { 'item.id': id, 'item.type': type }, { hidden: ['item.id', 'item.type'], about: say('The address of a collection looks like owner/title-id.') }), disabled: me() ? undefined : say('Add an account first') },
        { label: say('Make a copy'), run: () => openAction('repo.duplicate', { ...base, repository: `${me()?.name ?? ''}/${name}` }, { hidden: ['repo_type', 'repo_id'] }), disabled: me() ? undefined : say('Add an account first') },
        { label: say('Take my like back'), run: () => void act('repo.unlike', base), disabled: me() ? undefined : say('Add an account first') },
        { label: say('Who likes it'), run: () => { location.hash = at('actions', 'repo.likers'); } },
        { label: say('Copy how to cite it'), run: () => copy(`@misc{${id.replace(/\W+/g, '_').toLowerCase()},\n  title = {${name}},\n  author = {${owner}},\n  year = {${new Date(i.createdAt).getFullYear()}},\n  url = {${webDir(type, id)}}\n}`, 'Citation') },
      ]);
    };
    const tags = (i.tags ?? []).filter((x: string) => !/^(region:|endpoints_compatible|autotrain_compatible|model-index|dataset:|base_model:|deploy:)/.test(x));
    return html`<header class="h-repo"><span class="h-shape big type-${type}">${type === 'space' && i.cardData?.emoji ? i.cardData.emoji : icon(TYPE_ICON[type])}</span><div class="f1">
        <p class="muted">${typeName(type)}${owner ? html` · <a href=${at('user', owner)}>${owner}</a>` : nothing}</p><h1 data-hero>${name}</h1>
        <p class="row wrap h-stats">${i.private ? html`<span class="badge">${say('Private')}</span>` : nothing}${i.gated ? html`<span class="badge">${say('Asks for permission')}</span>` : nothing}${stat('favorite', count(i.likes), say('Likes'))}${stat('download', count(i.downloads), say('Downloads in the last 30 days'))}${i.pipeline_tag ? html`<button class="h-pill" @click=${() => openWith(`${type}s` as any, { task: i.pipeline_tag })}>${i.pipeline_tag}</button>` : nothing}</p></div>
      <div class="actions row wrap">${chat ? btn(say('Chat with it'), () => { location.hash = at('chat', 'new', id); }, { icon: 'forum', important: true }) : type === 'model' && i.pipeline_tag ? btn(say('Try it'), () => { location.hash = at('inference', i.pipeline_tag, id); }, { icon: 'play_arrow', important: true }) : nothing}
        ${btn(say('Download'), () => openDownload(type, id), { icon: 'download', kind: 'tonal' })}${openWeb(`${type === 'model' ? '' : `${type}s/`}${id}`, say('Like or open on the website'))}<button class="h-round" aria-label=${say('More')} title=${say('More')} aria-haspopup="menu" @click=${more}>${icon('more_vert')}</button></div></header>
      <nav class="h-tabs" aria-label=${say('Parts of the repository')}>${tabs.map(([k, l, ic]) => html`<a href=${k === 'card' ? repoHref(type, id) : repoHref(type, id, k)} class=${k === section ? 'on' : ''} aria-current=${k === section ? 'page' : nothing}>${icon(ic)}<span>${l}</span></a>`)}</nav>
      ${section === 'card' ? html`${tags.length ? html`<div class="h-tagline">${labels(tags.slice(0, 24).map(tagText))}</div>` : nothing}${cardPage(type, id, i)}` : section === 'files' ? filesView(type, id, rest) : section === 'community' ? communityView(type, id, rest) : section === 'commits' ? commitsView(type, id, rest[0] || 'main') : section === 'viewer' ? viewerView(id) : section === 'sql' ? sqlView(id) : section === 'upload' ? uploadPanel(type, id) : section === 'settings' ? settingsPage(type, id, i) : empty(say('That page does not exist.'), 'search_off')}`;
  });
}

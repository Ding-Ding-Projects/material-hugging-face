// What is on this computer: downloads, the shared Hugging Face cache and local model servers.
import { zh } from '../cantonese';
import { addAccount } from './account';
import { speedChart } from './speed';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, progress, select, textField } from '../c';
import { load, redraw, refresh } from '../load';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { card, empty, idChip, pageHeader, when } from '../views/parts';
import { openModal } from '../modal';
import { confirm, superConfirm, toast } from '../ui';
import { t, tp } from '../i18n';
import { CacheRepo, Download, hub, RepoType, WHY_NO_HUB } from './api';
import { clearPull, pausePull, pull, type Pull, pulls } from './arrivals';
import { ring } from './ring';
import { at, bytes, duration, fromWeb, repoHref, TYPE_ICON, typeName } from './format';
import { runLocalPart } from './run-local';
import { state } from './state';
import { fail } from './form';

export async function startDownload(type: RepoType, repo: string, o: { files?: string[]; include?: string[]; exclude?: string[]; revision?: string; dir?: string } = {}): Promise<void> {
  const h = hub();
  if (!h) { toast(WHY_NO_HUB, { tone: 'error' }); return; }
  const r = await h.download({ type, repo, ...o });
  if (r.ok) toast(say`Downloading ${repo}`, { action: say('Show'), onAction: () => { location.hash = at('local', 'downloads'); } });
  else if (!r.cancelled) fail(Object.assign(new Error(r.error), { extra: {} }));
}

const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
/** Choosing what to download: everything, or files that fit a pattern, and where they go. */
export function openDownload(type: RepoType, repo: string): void {
  let include = '', exclude = '', revision = 'main', where = 'cache';
  let plan: { files: { path: string; size: number }[]; total: number; of: number } | undefined, error = '', busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined, turn = 0;
  const m = openModal((modal) => html`<div class="sheet-head"><h2>${say`Download ${repo}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
    <div class="h-fields">${textField(say('Only these files'), include, (v) => { include = v; look(); }, { placeholder: '*.safetensors, *.json', supporting: say('Leave empty for all of them') })}${textField(say('But not these'), exclude, (v) => { exclude = v; look(); }, { placeholder: '*.bin' })}${textField(say('Version'), revision, (v) => { revision = v || 'main'; look(); })}
      ${select(say('Where to'), where, [['cache', say('The shared Hugging Face cache')], ['folder', say('A folder I choose')]], (v) => { where = v; modal.redraw(); })}</div>
    <p class="muted">${where === 'cache' ? say('Other Hugging Face programs on this computer find it there too.') : say('Ordinary files, easy to move or open.')}</p>
    ${busy ? progress() : error ? html`<p class="h-error" role="alert">${error}</p>` : plan ? html`<p role="status"><strong>${bytes(plan.total)}</strong> ${say`in ${plan.files.length} of ${plan.of} files`}${state.free !== undefined ? html`, ${say`${bytes(state.free)} free`}` : nothing}</p><details><summary>${say('Show the files')}</summary><ul class="h-rows small">${plan.files.slice(0, 300).map((f) => html`<li><code class="f1">${f.path}</code><small>${bytes(f.size)}</small></li>`)}</ul></details>${state.free !== undefined && plan.total > state.free ? html`<p class="h-error">${say('There is not enough free space for this.')}</p>` : nothing}` : nothing}
    <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${btn(say('Download'), () => { modal.close(); void startDownload(type, repo, { include: lines(include), exclude: lines(exclude), revision, ...(where === 'folder' ? { dir: 'choose' } : {}) }); }, { important: true, icon: 'download', disabled: !plan?.files.length })}</div>`, { label: say`Download ${repo}`, className: 'sheet' });
  const look = () => { clearTimeout(timer); timer = setTimeout(async () => {
    const mine = ++turn; busy = true; error = ''; m.redraw();
    const r = await hub()?.planDownload({ type, repo, revision, include: lines(include), exclude: lines(exclude) });
    if (mine !== turn) return;
    busy = false; if (r?.ok) plan = r; else { plan = undefined; error = r?.error ?? WHY_NO_HUB; } m.redraw();
  }, plan ? 350 : 0); };
  look();
}

/** Several repositories at once, after saying how much that is. */
export async function chooseMany(list: { type: RepoType; id: string }[]): Promise<void> {
  const h = hub(); if (!h) { toast(WHY_NO_HUB, { tone: 'error' }); return; }
  const plans = await Promise.all(list.map(async (x) => ({ ...x, plan: await h.planDownload({ type: x.type, repo: x.id, revision: 'main', include: [], exclude: [] }) })));
  const good = plans.filter((x) => x.plan.ok), bad = plans.filter((x) => !x.plan.ok);
  if (!good.length) { toast(bad[0].plan.error ?? '', { tone: 'error' }); return; }
  const total = good.reduce((n, x) => n + x.plan.total, 0);
  if (!(await confirm(tp(`Download ${good.length} repositories, ${bytes(total)}?`, `下載 ${good.length} 個倉庫，${bytes(total)}？`), `${tp('They go into the shared Hugging Face cache, one after another.', '會逐個放入共用嘅 Hugging Face 快取。')}${state.free !== undefined ? ` ${say`${bytes(state.free)} free`}.` : ''}${bad.length ? ` ${tp(`Left out, because they cannot be read: ${bad.map((x) => x.id).join(', ')}.`, `讀唔到所以唔包：${bad.map((x) => x.id).join('、')}。`)}` : ''}`, say('Download')))) return;
  for (const x of good) await startDownload(x.type, x.id);
}

const STATES: Record<string, string> = { waiting: 'Waiting', running: 'Downloading', paused: 'Paused', done: 'Done', failed: 'Failed' };
const act = (p?: Promise<{ ok: boolean; error?: string }>) => void p?.then((r) => { if (!r.ok) fail(Object.assign(new Error(r.error), { extra: {} })); });
export function downloadRow(d: Download): TemplateResult {
  const h = hub();
  const left = d.speed > 0 ? ((d.total - d.done) / d.speed) * 1000 : 0;
  return html`<li class="card h-dl" data-key=${d.id}><div class="row"><span class="h-shape type-${d.type}">${icon(TYPE_ICON[d.type])}</span><span class="f1"><a href=${repoHref(d.type, d.repo)}><strong>${d.repo}</strong></a><small class="muted">${say(STATES[d.state])}${d.state === 'running' ? html`, ${bytes(d.speed)}/s${left ? html`, ${say`${duration(left)} left`}` : nothing}` : nothing}</small></span><small data-n="done">${bytes(d.done)} / ${bytes(d.total)}</small>
      ${d.state === 'running' || d.state === 'waiting' ? iconBtn('pause', say('Pause'), () => act(h?.pauseDownload(d.id))) : d.state === 'paused' || d.state === 'failed' ? iconBtn('play_arrow', d.state === 'failed' ? say('Try again') : say('Go on'), () => act(h?.resumeDownload(d.id))) : nothing}
      ${iconBtn('folder_open', say('Open the folder'), () => act(h?.openDownload(d.id)))}${iconBtn('close', d.state === 'done' ? say('Take it off the list') : say('Cancel'), () => act(h?.removeDownload(d.id)))}</div>
    ${d.state === 'done' ? nothing : html`<div class="h-bar ${d.state === 'running' ? 'live' : ''}" role="progressbar" aria-label=${d.repo} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${d.total ? Math.round((d.done / d.total) * 100) : 0}><i style=${`width:${d.total ? (d.done / d.total) * 100 : 0}%`}></i></div>`}
    ${d.error ? html`<p class="h-error">${zh(d.error)}${d.needs === 'terms' ? html` <a href=${repoHref(d.type, d.repo)}>${say('Open its page')}</a>` : d.needs === 'token' ? html` ${btn(say('Add an account'), () => void addAccount(() => act(h?.resumeDownload(d.id))), { kind: 'text' })}` : nothing}</p>` : nothing}
    ${d.files && d.count > 1 ? html`<details><summary>${say`${d.finished} of ${d.count} files`}</summary><ul class="h-rows small">${d.files.map((f) => html`<li>${icon(f.state === 'done' ? 'check' : f.state === 'running' ? 'downloading' : f.state === 'failed' ? 'error' : 'schedule')}<code class="f1">${f.path}</code><small>${f.state === 'done' ? bytes(f.size) : `${bytes(f.got)} / ${bytes(f.size)}`}</small></li>`)}</ul></details>` : nothing}</li>`;
}

/** A model on its way to Ollama, told the same way as a repository. */
function pullRow(d: Pull): TemplateResult {
  const held = d.state === 'stopped' || d.state === 'failed', share = d.total ? (d.done / d.total) * 100 : 0;
  return html`<li class="card h-dl" data-key=${`o:${d.name}`}><div class="row"><span class="h-shape type-model">${icon('deployed_code')}</span><span class="f1"><a href="#/tools/models"><strong>${d.name}</strong></a><small class="muted">Ollama, ${d.state === 'stopped' ? say('Paused') : d.state === 'waiting' ? say('Waiting') : d.state === 'failed' ? say('Failed') : d.state === 'done' ? say('Done') : say('Downloading')}</small></span>${d.total ? html`<small data-n="done">${bytes(d.done)} / ${bytes(d.total)}</small>` : nothing}
      ${held ? iconBtn('play_arrow', `${tp('Go on', '繼續')}: ${d.name}`, () => void pull(d.name)) : d.state === 'done' ? nothing : iconBtn('pause', `${say('Pause')}: ${d.name}`, () => void pausePull(d.name))}${held || d.state === 'done' ? iconBtn('close', say('Take it off the list'), () => void clearPull(d.name)) : nothing}</div>
    ${d.state === 'done' ? nothing : html`<div class="h-bar ${d.state === 'running' ? 'live' : ''}" role="progressbar" aria-label=${d.name} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(share)}><i style=${`width:${share}%`}></i></div>`}
    ${d.error ? html`<p class="h-error">${zh(d.error)}</p>` : nothing}</li>`;
}

const speedCard = () => { const c = speedChart(state.downloads.some((d) => d.state === 'running')); return c === nothing ? nothing : html`<section class="card">${c}</section>`; };

const want = { type: 'model' as RepoType, repo: '' };
/** What comes in now, what waits and what is here, with a new one beside it. */
function downloadsView(): TemplateResult {
  const l = state.downloads, main = l.find((d) => d.state === 'running'), rest = l.filter((d) => d !== main), share = main?.total ? main.done / main.total : undefined;
  const left = main && main.speed > 0 ? ((main.total - main.done) / main.speed) * 1000 : 0;
  const web = fromWeb(want.repo.trim()), hit = web ? /^#\/repo\/(model|dataset|space)\/(.+?)(?:\/|$)/.exec(web) : null;
  const type = (hit?.[1] as RepoType) ?? want.type, repo = hit ? decodeURIComponent(hit[2]) : want.repo.trim(), good = /^[\w.-]+(\/[\w.-]+)?$/.test(repo);
  const go = () => openDownload(type, repo);
  return html`<div class="h-two-col"><div class="h-main">
      ${main ? card(html`<div class="row h-now">${ring(share)}<span class="f1"><h2><a href=${repoHref(main.type, main.repo)}>${main.repo}</a></h2><p>${bytes(main.done)} / ${bytes(main.total)}, ${bytes(main.speed)}/s${left ? html`, ${say`${duration(left)} left`}` : nothing}</p></span>${iconBtn('pause', say('Pause'), () => act(hub()?.pauseDownload(main.id)))}${iconBtn('folder_open', say('Open the folder'), () => act(hub()?.openDownload(main.id)))}${iconBtn('close', say('Cancel'), () => act(hub()?.removeDownload(main.id)))}</div>
        <div class="h-bar live" role="progressbar" aria-label=${main.repo} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round((share ?? 0) * 100)}><i style=${`width:${(share ?? 0) * 100}%`}></i></div>
        ${main.now.length ? html`<p class="muted">${tp('Now', '而家')}: ${main.now.slice(0, 3).map((f) => html`<code>${f}</code> `)}</p>` : nothing}${main.count > 1 ? html`<p class="muted">${say`${main.finished} of ${main.count} files`}</p>` : nothing}`, 'h-warm') : nothing}
      ${speedCard()}
      ${pulls().length ? html`<h2>${tp('Models for Ollama', '俾 Ollama 用嘅模型')}</h2><ul class="h-stack">${pulls().map(pullRow)}</ul>` : nothing}
      ${rest.length ? html`<div class="row sb"><h2>${main ? tp('The others', '其他') : tp('Downloads', '下載')}</h2>${rest.some((d) => d.state === 'done') ? btn(tp('Clear the finished ones', '清走完成咗嘅'), () => { for (const d of rest.filter((x) => x.state === 'done')) act(hub()?.removeDownload(d.id)); }, { kind: 'text' }) : nothing}</div><ul class="h-stack">${rest.map(downloadRow)}</ul>` : main || pulls().length ? nothing : empty(say('Nothing downloaded yet. Find a model and press Download.'), 'download', btn(say('Find a model'), () => { location.hash = at('hub', 'models'); }))}</div>
    <aside class="h-side">${card(html`<h2>${icon('add')}${tp('New download', '新下載')}</h2><form class="h-stack" @submit=${(e: Event) => { e.preventDefault(); if (good) go(); }}>
        ${textField(tp('Repository or its address', '儲存庫或者網址'), want.repo, (v) => { want.repo = v; redraw(); }, { id: 'download-repo', placeholder: 'owner/name' })}
        ${hit ? nothing : select(say('Kind'), want.type, [['model', say('Models')], ['dataset', say('Datasets')], ['space', 'Spaces']], (v) => { want.type = v as RepoType; redraw(); }, 'download-kind')}
        <p class="muted">${tp('The next step shows its files and their size, and where they go.', '下一步會見到有咩檔案、幾大同放喺邊。')}</p>${btn(tp('Look first', '睇吓先'), go, { icon: 'visibility', disabled: !good })}</form>`)}
      ${card(html`<h2>${icon('hard_drive')}${say('Free on this drive')}</h2><p class="h-big">${bytes(state.free)}</p><p class="muted">${tp('Another download can be added while one runs. They wait in line by themselves.', '下載緊都可以再加，會自己排隊。')}</p>`)}</aside></div>`;
}

const find = newSearch();
let order = 'size', only = '';
const checks = new Map<string, string>();
function cacheView(): TemplateResult {
  const again = () => refresh('cache');
  return load('cache', () => hub()!.cache(), (c) => {
    const found = filterBy(find, only ? c.repos.filter((r) => r.type === only) : c.repos, (r) => r.repo, redraw);
    const sorted = [...found.items].sort((a, b) => (order === 'size' ? b.size - a.size : order === 'used' ? b.used - a.used : a.repo.localeCompare(b.repo)));
    const partial = c.repos.reduce((n, r) => n + r.partial, 0);
    const drop = async (r: CacheRepo, commits: string[]) => {
      if (!(await superConfirm(r.repo, r.repo, say('Delete')))) return;
      const x = await hub()!.removeFromCache(r.folder, commits);
      if (x.ok) toast(say`${bytes(x.freed)} freed`); else fail(Object.assign(new Error(x.error), { extra: {} }));
      again();
    };
    const verify = async (r: CacheRepo, commit: string) => { checks.set(commit, '…'); redraw(); const x = await hub()!.verifyCache(r.folder, commit); checks.set(commit, x.ok ? (x.bad.length ? say`${x.bad.length} files are damaged: ${x.bad.map((b) => b.path).join(', ')}` : x.good === 1 ? say('The file is as published') : say`All ${x.good} files are as published`) : x.error ?? ''); redraw(); };
    return html`<div class="h-numbers"><div class="card"><small>${say('In the cache')}</small><strong data-n="cache">${bytes(c.size)}</strong></div><div class="card"><small>${say('Repositories')}</small><strong>${c.repos.length}</strong></div><div class="card"><small>${say('Free on this drive')}</small><strong>${bytes(state.free)}</strong></div></div>
      ${c.repos.length ? cacheMap(c.repos, c.size) : nothing}
      <p class="muted"><code>${c.path}</code> ${iconBtn('folder_open', say('Open the folder'), () => act(hub()!.openCache()))} <a href=${at('config', 'folders')}>${say('Move it')}</a></p>
      <div class="row wrap h-find">${searchBox({ label: say('Find in the cache'), state: find, onChange: redraw, id: 'cache-search' })}${select(say('Kind'), only, [['', say('All')], ['model', say('Models')], ['dataset', say('Datasets')], ['space', 'Spaces']], (v) => { only = v; redraw(); }, 'cache-kind')}${select(say('Sort by'), order, [['size', say('Largest first')], ['used', say('Used last')], ['name', say('Name')]], (v) => { order = v; redraw(); }, 'cache-sort')}
        ${partial ? btn(say`Clear ${bytes(partial)} of unfinished files`, async () => { const r = await hub()!.removePartial(); if (r.ok) toast(say`${bytes(r.freed)} freed`); else toast(r.error ?? '', { tone: 'error' }); again(); }, { kind: 'tonal' }) : nothing}${iconBtn('refresh', say('Look again'), again)}</div>
      ${sorted.length ? html`<ul class="h-stack">${sorted.map((r) => html`<li class="card" data-key=${r.folder}><div class="row"><span class="h-shape type-${r.type}">${icon(TYPE_ICON[r.type])}</span><span class="f1"><a href=${repoHref(r.type, r.repo)}><strong>${r.repo}</strong></a><small class="muted">${typeName(r.type)}, ${say`${r.files} files`}, ${say('used')} ${when(r.used)}</small></span><strong>${bytes(r.size)}</strong>${iconBtn('folder_open', say('Open the folder'), () => act(hub()!.openCache(r.type, r.repo)))}${iconBtn('delete', say('Delete'), () => void drop(r, r.revisions.map((v) => v.commit)))}</div>
        <div class="h-bar thin"><i style=${`width:${c.size ? (r.size / c.size) * 100 : 0}%`}></i></div>
        <details><summary>${say`${r.revisions.length} versions`}</summary><ul class="h-rows small">${r.revisions.map((v) => html`<li>${idChip(v.commit, 'Commit')}<span class="f1">${v.refs.map((x) => html`<span class="label-chip">${x}</span>`)} <small class="muted">${say`${v.files.length} files, ${bytes(v.size)}`}${checks.get(v.commit) ? html`. ${checks.get(v.commit)}` : nothing}</small></span>${iconBtn('verified', say('Check the files'), () => void verify(r, v.commit))}${iconBtn('delete', say('Delete this version'), () => void drop(r, [v.commit]))}</li>`)}</ul></details></li>`)}</ul>` : empty(c.repos.length ? say('Nothing matches.') : say('The cache is empty. What you download appears here.'), 'inventory_2')}
      ${c.problems.length ? html`<p class="h-error">${say`${c.problems.length} folders could not be read: ${c.problems.map((p) => p.folder).join(', ')}`}</p>` : nothing}`;
  });
}

/** The largest ones as a strip: the wider, the more room it takes. */
function cacheMap(all: CacheRepo[], total: number): TemplateResult {
  const big = [...all].sort((a, b) => b.size - a.size), top = big.filter((r, i) => i < 5 && r.size > total * 0.04), rest = big.slice(top.length), left = rest.reduce((n, r) => n + r.size, 0);
  return html`<div class="h-map" role="list" aria-label=${tp('What takes the room', '咩佔咗位')}>${top.map((r, i) => html`<a role="listitem" class="hue-${i + 1}" style=${`flex:${Math.max(r.size, total * 0.09)}`} href=${repoHref(r.type, r.repo)} data-key=${r.folder}><strong>${r.repo.split('/').pop()}</strong><small>${bytes(r.size)}</small><small>${say('used')} ${when(r.used)}</small></a>`)}
    ${rest.length ? html`<span role="listitem" class="rest" style=${`flex:${Math.max(left, total * 0.09)}`}><strong>${tp(rest.length === 1 ? '1 small one' : `${rest.length} small ones`, `${rest.length} 個細嘅`)}</strong><small>${bytes(left)}</small></span>` : nothing}</div>`;
}

function serversView(): TemplateResult {
  return html`<p>${say('Programs on this computer that can run a model. The chat can use any of them, with nothing sent to the internet.')}</p>
    ${runLocalPart()}<h2>${tp('Found on this computer', '喺呢部電腦搵到')}</h2>
    ${load('servers', () => hub()!.servers(), (l) => (l.length ? html`<ul class="h-stack">${l.map((s) => html`<li class="card"><div class="row"><span class="h-shape">${icon('memory')}</span><span class="f1"><strong>${s.name}</strong><small class="muted">${s.url}</small></span><span class="badge state-running">${say('Running')}</span></div><div class="row wrap">${s.models.length ? s.models.map((m) => btn(m, () => { location.hash = at('chat', 'local', s.url, m); }, { kind: 'tonal', icon: 'forum' })) : html`<p class="muted">${say('It has no model loaded.')}</p>`}</div></li>`)}</ul>` : empty(say('No local server answers right now. Start Ollama, llama.cpp, LM Studio, vLLM, TGI or Jan, then look again.'), 'memory')))}
    <div class="row wrap">${btn(say('Look again'), () => refresh('servers'), { kind: 'tonal', icon: 'refresh' })}${btn(say('Models with Ollama'), () => { location.hash = '#/tools/models'; }, { kind: 'text' })}</div>`;
}

export function localView(params: string[]): TemplateResult {
  const tab = params[0] ?? 'downloads';
  const tabs: [string, string, string][] = [['downloads', tp('Downloads', '下載'), 'download'], ['cache', say('Cache'), 'inventory_2'], ['servers', say('Model servers'), 'memory']];
  const live = state.downloads.filter((d) => d.state !== 'done').length + pulls().filter((d) => d.state !== 'done').length;
  return html`${pageHeader(say('On this computer'), undefined, btn(say('Settings of the folders'), () => { location.hash = at('config', 'folders'); }, { kind: 'text', icon: 'tune' }))}
    <nav class="h-tabs">${tabs.map(([k, l, i]) => html`<a href=${at('local', k)} class=${k === tab ? 'on' : ''} aria-current=${k === tab ? 'page' : nothing}>${icon(i)}<span>${l}</span>${k === 'downloads' && live ? html`<small>${live}</small>` : nothing}</a>`)}</nav>
    ${!hub() ? empty(WHY_NO_HUB, 'desktop_windows') : tab === 'cache' ? cacheView() : tab === 'servers' ? serversView() : downloadsView()}`;
}
export { card };

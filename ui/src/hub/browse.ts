// Finding models, datasets, Spaces, papers and collections: search, filters, sorting and pages.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, iconBtn, progress, select, textField, toggle } from '../c';
import { errorView, load, redraw, refresh } from '../load';
import { copy } from '../ui';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { avatar, empty, pageHeader, when } from '../views/parts';
import { exportData } from '../exports';
import { tp } from '../i18n';
import { Answer, ask, get, hub, more, RepoType, WHY_NO_HUB } from './api';
import { at, bytes, count, repoHref, stat, tagText, TYPE_ICON } from './format';
import { me, state } from './state';
import { openAction } from './form';
import { quickButtons } from './download-sheet';
import { peek } from './peek';
import { FIELDS, findModels, repoIn } from './find';
import { collectionPane, paperPane } from './paper';

type Kind = 'models' | 'datasets' | 'spaces' | 'papers' | 'collections';
const KINDS: [Kind, [string, string], string][] = [['models', ['Models', '模型'], 'deployed_code'], ['datasets', ['Datasets', '數據集'], 'database'], ['spaces', ['Spaces', 'Spaces'], 'widgets'], ['papers', ['Papers', '論文'], 'article'], ['collections', ['Collections', '收藏'], 'collections_bookmark']];
const SORTS: Record<string, [string, string, string][]> = {
  models: [['', 'Best match', '最啱'], ['trendingScore', 'Trending', '熱門'], ['downloads', 'Most downloaded', '最多人下載'], ['likes', 'Most liked', '最多心心'], ['lastModified', 'Recently updated', '最近更新'], ['createdAt', 'Newest', '最新']],
  papers: [['publishedAt', 'Newest', '最新'], ['trending', 'Trending', '熱門']],
  collections: [['trending', 'Trending', '熱門'], ['upvotes', 'Most upvoted', '最多人撐'], ['lastModified', 'Recently updated', '最近更新']],
};
SORTS.datasets = SORTS.models.slice(1);
SORTS.spaces = SORTS.datasets.filter(([k]) => k !== 'downloads');

interface Query { search: string; author: string; sort: string; task: string; filters: string[]; gated: string; provider: string; warm: boolean; size: [string, string]; meaning: boolean; date: string }
const fresh = (kind: Kind): Query => ({ search: '', author: '', sort: SORTS[kind][0][0], task: '', filters: [], gated: '', provider: '', warm: false, size: ['', ''], meaning: false, date: '' });
const queries = new Map<Kind, Query>();
const query = (k: Kind): Query => { if (!queries.has(k)) queries.set(k, fresh(k)); return queries.get(k)!; };
interface Found { read?: string[]; key: string; busy: boolean; items: any[]; next?: string; total?: number; error?: Error }
const results = new Map<Kind, Found>();
let timer: ReturnType<typeof setTimeout> | undefined;
let showFilters = true;
const AS = 'mhf.list-as';
const asCards = (kind: Kind): boolean => (localStorage.getItem(`${AS}.${kind}`) ?? (kind === 'models' ? 'rows' : 'cards')) === 'cards';
const tagSearch = newSearch();
let tagKind = '';

function values(kind: Kind, q: Query): [string, Record<string, unknown>] {
  if (kind === 'papers') return q.search ? ['papers.search', { q: q.search, limit: 60 }] : ['papers.daily', { sort: q.sort, date: q.date, limit: 50 }];
  if (kind === 'collections') return ['collections.list', { q: q.search, owner: q.author ? [q.author] : undefined, sort: q.sort, limit: 40 }];
  if (kind === 'spaces' && q.meaning && q.search) return ['spaces.semantic', { q: q.search, filter: q.filters }];
  return [`${kind}.list`, {
    search: q.search, author: q.author, sort: q.sort || 'trendingScore', limit: 36, filter: q.filters.length ? q.filters : undefined, ...(kind === 'models' ? { expand: FIELDS } : { full: true }),
    ...(kind !== 'spaces' && q.gated ? { gated: q.gated === 'yes' } : {}),
    ...(kind === 'models' ? { pipeline_tag: q.task, inference: q.warm ? 'warm' : undefined, inference_provider: q.provider ? [q.provider] : undefined, num_parameters: q.size[0] || q.size[1] ? [q.size[0] && `min:${q.size[0]}`, q.size[1] && `max:${q.size[1]}`].filter(Boolean).join(',') : undefined } : {}),
  }];
}

async function search(kind: Kind): Promise<void> {
  const [op, v] = values(kind, query(kind));
  const key = JSON.stringify([op, v, query(kind).sort]);
  const before = results.get(kind);
  results.set(kind, { key, busy: true, items: before?.items ?? [] });
  redraw();
  let r: Answer | undefined, error: Error | undefined;
  const q = query(kind), best = kind === 'models' && !q.sort && q.search.trim();
  let read: string[] = [];
  try {
    if (best) { const { search: _s, sort: _o, limit: _l, expand: _e, ...values } = v, l = await findModels(q.search, { values, limit: 60 }, get); r = { ok: true, data: l.items, status: 200, ms: 0 } as Answer; read = l.read; }
    else r = await ask(op, { ...v, ...(typeof v.search === 'string' && repoIn(v.search) ? { search: repoIn(v.search) } : {}) });
  } catch (e) { error = e as Error; }
  if (results.get(kind)?.key !== key) return; // a newer search is on its way
  results.set(kind, { key, busy: false, items: r ? list(r.data) : [], next: r?.next, total: r?.total, error, read });
  redraw();
}
const list = (d: any): any[] => (Array.isArray(d) ? d : d?.items ?? d?.collections ?? []);
async function next(kind: Kind): Promise<void> {
  const f = results.get(kind)!;
  f.busy = true; redraw();
  try { const r = await more(f.next!); f.items = [...f.items, ...list(r.data)]; f.next = r.next; } catch (e) { f.error = e as Error; }
  f.busy = false; redraw();
}
function set(kind: Kind, change: Partial<Query>, slow = false): void {
  Object.assign(query(kind), change);
  clearTimeout(timer);
  timer = setTimeout(() => void search(kind), slow ? 350 : 0);
  redraw();
}
/** Opens the finder with something already chosen, from a tag or a profile. */
export function openWith(kind: Kind, change: Partial<Query>): void { queries.set(kind, { ...fresh(kind), ...change }); results.delete(kind); location.hash = at('hub', kind); redraw(); }

/** Whether a model fits this computer, reckoned from its published size: as it is, or squeezed to four bits. */
export function fitOf(m: any, memory = state.memory): { tone: 'ok' | 'warn' | 'bad'; text: string; why: string } | undefined {
  const n = Number(m.safetensors?.total ?? m.gguf?.total); if (!n || !memory) return undefined;
  const whole = m.gguf?.totalFileSize ?? Object.entries(m.safetensors?.parameters ?? { BF16: n }).reduce((s, [k, v]) => s + Number(v) * (/64/.test(k) ? 8 : /32/.test(k) ? 4 : /16/.test(k) ? 2 : /4/.test(k) ? 0.5 : 1), 0);
  const small = n * 0.6, has = tp(`This computer has ${bytes(memory)} of memory.`, `呢部電腦有 ${bytes(memory)} 記憶體。`);
  if (whole * 1.2 < memory * 0.75) return { tone: 'ok', text: tp('Runs well', '行得順'), why: `${tp(`It needs about ${bytes(whole * 1.2)}.`, `大約要 ${bytes(whole * 1.2)}。`)} ${has}` };
  if (small * 1.2 < memory * 0.75) return { tone: 'warn', text: tp('Runs when quantized', '壓縮咗先行到'), why: `${tp(`It needs about ${bytes(whole * 1.2)} as it is, and ${bytes(small * 1.2)} in four bits.`, `原裝大約要 ${bytes(whole * 1.2)}，四位元就 ${bytes(small * 1.2)}。`)} ${has}` };
  return { tone: 'bad', text: tp('Too big, use a provider', '太大，用供應商'), why: `${tp(`Even in four bits it needs about ${bytes(small * 1.2)}.`, `四位元都要大約 ${bytes(small * 1.2)}。`)} ${has}` };
}
/** One repository on one line, with what a person does most beside it. */
export function repoRow(type: RepoType, r: any): TemplateResult {
  const lead = r.pipeline_tag ?? (type === 'space' ? r.sdk : undefined), fit = type === 'model' ? fitOf(r) : undefined;
  return html`<li class="h-repo" data-key=${`${type}/${r.id}`}><span class="h-shape type-${type}">${type === 'space' && r.cardData?.emoji ? r.cardData.emoji : icon(TYPE_ICON[type])}</span>
    <a class="f1" href=${repoHref(type, r.id)}><strong>${r.id}</strong><span class="row h-stats">${lead ? html`<span class="label-chip lead">${lead}</span>` : nothing}${paramText(r) ? html`<small>${say`${paramText(r)} parameters`}</small>` : nothing}${stat('download', count(r.downloads), say('Downloads'))}${stat('favorite', count(r.likes), say('Likes'))}${r.gated ? html`<span class="label-chip warm">${icon('key')}${tp('Asks first', '要先問')}</span>` : nothing}${r.private ? html`<span class="label-chip">${icon('lock')}${say('Private')}</span>` : nothing}${fit ? html`<span class="label-chip fit-${fit.tone}" title=${fit.why}>${fit.text}<span class="sr-only">. ${fit.why}</span></span>` : nothing}</span></a>
    ${type === 'model' && CHATS.test(r.pipeline_tag ?? '') ? iconBtn('forum', `${say('Chat with it')}: ${r.id}`, () => { location.hash = at('chat', 'new', r.id); }) : nothing}${type === 'space' ? nothing : quickButtons(type, r.id)}</li>`;
}

const CHATS = /^(text-generation|image-text-to-text|conversational)$/;
/** How many parameters, as counted in the files. Packed weights and parts for other work are counted wrongly there, so a size in the name goes first when the two are far apart. */
export function paramsOf(m: any): number | undefined {
  const n: number | undefined = m.safetensors?.total ?? m.gguf?.total, w = /(?:^|[-_])(\d+(?:\.\d+)?)([BM])(?![a-z\d])/i.exec(String(m.id ?? '').split('/').pop()!), said = w ? Number(w[1]) * (/b/i.test(w[2]) ? 1e9 : 1e6) : 0;
  return said && n && (n > said * 1.3 || n < said * 0.7) ? said : n;
}
const paramText = (m: any): string => count(paramsOf(m));
/** The colours a Space's own card may name. */
const HUES = ['red', 'yellow', 'green', 'blue', 'indigo', 'purple', 'pink', 'gray'];
export function repoCard(type: string, r: any): TemplateResult {
  const [owner, name] = String(r.id).includes('/') ? r.id.split('/') : ['', r.id];
  const tags: string[] = (r.tags ?? []).filter((x: string) => !/^(region:|endpoints_compatible|autotrain_compatible|model-index|arxiv:|doi:|dataset:|text-generation-inference|has_space|library:|modality:|format:)/.test(x));
  const lead = r.pipeline_tag ?? (type === 'space' ? r.sdk : undefined);
  if (type === 'space') {
    const hue = (c: unknown) => (HUES.includes(String(c)) ? String(c) : 'gray'), d = r.cardData ?? {}, stage = String(r.runtime?.stage ?? '');
    return html`<li class="h-card h-spc" data-key=${`space/${r.id}`}><a href=${repoHref('space', r.id)} class="from-${hue(d.colorFrom)} to-${hue(d.colorTo ?? d.colorFrom)}"><span class="h-emoji" aria-hidden="true">${d.emoji ?? icon('widgets')}</span><span class="h-space-text"><strong>${d.title ?? name}</strong><span>${String(d.short_description ?? r.ai_short_description ?? '').trim().slice(0, 90) || owner}</span></span>
      <span class="row h-stats">${stage ? html`<span class="h-state ${stage === 'RUNNING' ? 'on' : ''}">${stage.replace(/_/g, ' ').toLowerCase()}</span>` : nothing}${r.sdk ? html`<span>${r.sdk}</span>` : nothing}<span class="f1"></span>${r.private ? html`<span title=${say('Private')}>${icon('lock')}</span>` : nothing}${stat('favorite', count(r.likes), say('Likes'))}</span></a></li>`;
  }
  return html`<li class="h-card ${type === 'model' ? 'h-data' : ''}" data-key=${`${type}/${r.id}`}><a href=${repoHref(type, r.id)}>
    <span class="row"><span class="h-shape type-${type}">${type === 'space' && r.cardData?.emoji ? r.cardData.emoji : icon(TYPE_ICON[type])}</span><span class="f1"><small class="muted">${owner}</small><strong>${type === 'space' && r.cardData?.title ? r.cardData.title : name}</strong></span>
      ${r.private ? html`<span title=${say('Private')}>${icon('lock')}</span>` : nothing}${r.gated ? html`<span title=${say('Asks for permission')}>${icon('key')}</span>` : nothing}</span>
    ${r.description || r.cardData?.short_description || r.ai_short_description ? html`<p>${String(r.description ?? r.cardData?.short_description ?? r.ai_short_description).trim().slice(0, 160)}</p>` : nothing}
    <span class="labels">${lead ? html`<span class="label-chip lead">${lead}</span>` : nothing}${paramText(r) ? html`<span class="label-chip">${say`${paramText(r)} parameters`}</span>` : nothing}${tags.filter((x) => x !== lead).slice(0, 3).map((x) => html`<span class="label-chip">${tagText(x)}</span>`)}</span>
    <span class="row h-stats">${stat('favorite', count(r.likes), say('Likes'))}${stat('download', count(r.downloads), say('Downloads'))}${r.runtime?.stage ? html`<span class="badge state-${String(r.runtime.stage).toLowerCase()}">${String(r.runtime.stage).replace(/_/g, ' ').toLowerCase()}</span>` : nothing}<span class="f1"></span><small class="muted">${r.lastModified ? when(r.lastModified) : nothing}</small></span>
  </a>${type === 'model' || type === 'dataset' ? html`<div class="row h-acts">${type === 'model' && CHATS.test(r.pipeline_tag ?? '') ? iconBtn('forum', `${say('Chat with it')}: ${r.id}`, () => { location.hash = at('chat', 'new', r.id); }) : nothing}<span class="f1"></span>${quickButtons(type, r.id)}</div>` : nothing}</li>`;
}
/** The Hub writes a range as 1K<n<10K. */
const sizeText = (s: string): string => s.replace(/^n<(.+)$/, '< $1').replace(/^n>(.+)$/, '> $1').replace(/^(.+)<n<(.+)$/, '$1 – $2');
/** A dataset with its first rows on top, so it is seen before anything is fetched. */
function datasetCard(r: any): TemplateResult {
  const stream = `from datasets import load_dataset\n\nrows = load_dataset(${JSON.stringify(r.id)}, streaming=True)`, size = (r.tags ?? []).find((x: string) => x.startsWith('size_categories:'))?.slice(16), kinds = (r.tags ?? []).filter((x: string) => x.startsWith('modality:')).map((x: string) => x.slice(9));
  return html`<li class="h-card h-data" data-key=${`dataset/${r.id}`}><a href=${repoHref('dataset', r.id)}>${peek(r)}<span class="row"><span class="h-shape type-dataset">${icon(TYPE_ICON.dataset)}</span><span class="f1"><strong>${r.id}</strong><small class="muted">${String(r.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)}</small></span>${r.private ? html`<span title=${say('Private')}>${icon('lock')}</span>` : nothing}${r.gated ? html`<span title=${say('Asks for permission')}>${icon('key')}</span>` : nothing}</span>
    <span class="labels">${size ? html`<span class="label-chip">${tp(`${sizeText(size)} rows`, `${sizeText(size)} 行`)}</span>` : nothing}${kinds.slice(0, 3).map((k: string) => html`<span class="label-chip">${k}</span>`)}<span class="f1"></span><span class="row h-stats">${stat('favorite', count(r.likes), say('Likes'))}${stat('download', count(r.downloads), say('Downloads'))}</span></span></a>
    <div class="row h-acts">${btn(tp('Rows', '睇行'), () => { location.hash = repoHref('dataset', r.id, 'viewer'); }, { kind: 'tonal', icon: 'visibility' })}${iconBtn('play_arrow', `${tp('Copy the code that streams it', '複製串流讀佢嘅程式碼')}: ${r.id}`, () => void copy(stream, 'Code'))}${quickButtons('dataset', r.id)}</div></li>`;
}
/** Papers beside each other: the list, and the one being read. */
function reading(items: any[], id = '', kind: Kind): TemplateResult {
  const key = (x: any): string => (kind === 'papers' ? (x.paper ?? x).id : x.slug), now = id || key(items[0]);
  const own = new Set(me() ? [me()!.name, ...me()!.orgs.map((o) => o.name)] : []);
  const row = (p: any) => { const x = p.paper ?? p, k = key(p); return html`<li data-key=${k}><a class=${k === now ? 'on' : ''} href=${at('hub', kind, k)} aria-current=${k === now ? 'true' : nothing}>${kind === 'papers' ? html`<span class="h-votes">${icon('arrow_upward')}${count(x.upvotes ?? 0)}</span>` : html`<span class="h-shape theme-${x.theme ?? 'orange'}">${icon('collections_bookmark')}</span>`}<span class="f1"><strong>${x.title}</strong><small>${kind === 'papers' ? html`arXiv ${x.id}${x.publishedAt ? html`, ${when(x.publishedAt)}` : nothing}` : html`${x.owner?.name}, ${say`${(x.items ?? []).length} items`}${x.private ? html` ${icon('lock')}` : nothing}`}</small></span></a></li>`; };
  return html`<div class="h-read ${id ? 'open' : ''}"><div class="h-list card">
      ${kind === 'collections' && me() ? html`<h2>${tp('Yours', '你嘅')}</h2>${load(`collections:mine:${me()!.name}`, () => get<any[]>('collections.list', { owner: [...own], limit: 60 }), (l) => (l.length ? html`<ul>${l.map(row)}</ul>` : html`<p class="muted">${say('No collections yet.')}</p>`))}<h2>${tp('From everyone', '大家嘅')}</h2>` : nothing}
      <ul>${items.filter((x) => kind !== 'collections' || !own.has(x.owner?.name)).map(row)}</ul></div>
    <div class="h-pane">${id ? html`<p class="h-back">${btn(tp('Back to the list', '返去清單'), () => { location.hash = at('hub', kind); }, { kind: 'text', icon: 'arrow_back' })}</p>` : nothing}${now ? (kind === 'papers' ? paperPane(now) : collectionPane(now)) : nothing}</div></div>`;
}
export function collectionCard(c: any): TemplateResult {
  return html`<li class="h-card" data-key=${c.slug}><a href=${at('collection', c.slug)}><span class="row"><span class="h-shape type-collection">${icon('collections_bookmark')}</span><span class="f1"><small class="muted">${c.owner?.name}</small><strong>${c.title}</strong></span>${c.private ? icon('lock') : nothing}</span>${c.description ? html`<p>${c.description}</p>` : nothing}<span class="row h-stats">${stat('thumb_up', count(c.upvotes), say('Upvotes'))}<span class="muted">${say`${(c.items ?? []).length} items`}</span><span class="f1"></span><small class="muted">${c.lastUpdated ? when(c.lastUpdated) : nothing}</small></span></a></li>`;
}
const KIND_NAMES: Record<string, [string, string]> = { pipeline_tag: ['Task', '任務'], library: ['Library', '函式庫'], language: ['Language', '語言'], license: ['License', '授權'], dataset: ['Trained on', '用咩訓練'], region: ['Region', '地區'], other: ['Other', '其他'], task_categories: ['Task', '任務'], size_categories: ['Size', '大小'], modality: ['Kind of data', '數據種類'], format: ['Format', '格式'], task_ids: ['Detailed task', '細分任務'], benchmark: ['Benchmark', '評測'] };
const PROVIDERS = ['auto', 'cerebras', 'cohere', 'fal-ai', 'featherless-ai', 'fireworks-ai', 'groq', 'hf-inference', 'hyperbolic', 'nebius', 'novita', 'nscale', 'ovhcloud', 'publicai', 'replicate', 'sambanova', 'scaleway', 'together', 'wavespeed', 'zai-org'].slice(1);

function filters(kind: Kind): TemplateResult {
  const q = query(kind);
  const tags = kind === 'models' || kind === 'datasets' ? load(`tags:${kind}`, () => get(`${kind}.tags`), (all: Record<string, { id: string; label: string }[]>) => {
    const groups = Object.keys(all).filter((g) => all[g]?.length);
    const now = groups.includes(tagKind) ? tagKind : groups.includes('library') ? 'library' : groups[0];
    const found = filterBy(tagSearch, all[now] ?? [], (x) => `${x.label} ${x.id}`, redraw);
    const task = kind === 'models' && now === 'pipeline_tag';
    return html`${select(say('Filter by'), now, groups.map((g): [string, string] => [g, KIND_NAMES[g] ? tp(...KIND_NAMES[g]) : g]), (v) => { tagKind = v; tagSearch.text = ''; redraw(); }, 'hub-tag-kind')}
      ${searchBox({ label: say('Find a filter'), state: tagSearch, onChange: redraw, id: 'hub-tag-search' })}
      <div class="row wrap h-tags">${found.items.slice(0, 60).map((x) => { const on = task ? q.task === x.id : q.filters.includes(x.id); return chip(x.label, on, () => set(kind, task ? { task: on ? '' : x.id } : { filters: on ? q.filters.filter((f) => f !== x.id) : [...q.filters, x.id] })); })}</div>${found.items.length > 60 ? html`<p class="muted">${say`${found.items.length - 60} more, search to find them`}</p>` : nothing}`;
  }) : nothing;
  return html`<aside class="h-side" aria-label=${say('Filters')}>
    ${textField(say('By person or organization'), q.author, (v) => set(kind, { author: v.trim() }, true), { id: 'hub-author' })}
    ${kind === 'models' ? html`${select(say('Runs at provider'), q.provider, [['', say('Any or none')], ...PROVIDERS.map((p): [string, string] => [p, p])], (v) => set(kind, { provider: v }), 'hub-provider')}
      <div class="h-two">${textField(say('Smallest size'), q.size[0], (v) => set(kind, { size: [v.trim(), q.size[1]] }, true), { placeholder: '1B', id: 'hub-min' })}${textField(say('Largest size'), q.size[1], (v) => set(kind, { size: [q.size[0], v.trim()] }, true), { placeholder: '13B', id: 'hub-max' })}</div>
      ${toggle(say('Ready to use now'), q.warm, (v) => set(kind, { warm: v }), say('A provider has it running'), 'hub-warm')}` : nothing}
    ${kind === 'spaces' ? toggle(say('Search by meaning'), q.meaning, (v) => set(kind, { meaning: v }), say('Finds Spaces by what they do'), 'hub-meaning') : nothing}
    ${kind === 'models' || kind === 'datasets' ? select(say('Permission'), q.gated, [['', say('All')], ['no', say('Open to everyone')], ['yes', say('Asks for permission')]], (v) => set(kind, { gated: v }), 'hub-gated') : nothing}
    ${tags}
  </aside>`;
}

export function browseView(params: string[]): TemplateResult {
  const kind = (KINDS.some(([k]) => k === params[0]) ? params[0] : 'models') as Kind;
  const q = query(kind);
  const f = results.get(kind);
  if (!f && hub()) queueMicrotask(() => { if (!results.has(kind)) void search(kind); });
  const type = kind.slice(0, -1), paired = kind === 'papers' || kind === 'collections';
  const active = [...(q.task ? [[q.task, { task: '' }] as const] : []), ...q.filters.map((x) => [tagText(x), { filters: q.filters.filter((y) => y !== x) }] as const), ...(q.author ? [[q.author, { author: '' }] as const] : []), ...(q.provider ? [[q.provider, { provider: '' }] as const] : [])];
  const title = tp(...KINDS.find(([k]) => k === kind)![1]);
  return html`${pageHeader(say('Hub'), undefined, html`${kind === 'collections' ? btn(say('Make a collection'), () => openAction('collection.create', { namespace: me()?.name }, { done: () => { refresh('collections:'); void search(kind); } }), { icon: 'add', kind: 'tonal' }) : kind !== 'papers' ? btn(say('New repository'), () => { location.hash = at('publish', type); }, { icon: 'add', kind: 'tonal' }) : nothing}`)}
    <nav class="h-tabs" aria-label=${say('Kinds')}>${KINDS.map(([k, name, i]) => html`<a href=${at('hub', k)} class=${k === kind ? 'on' : ''} aria-current=${k === kind ? 'page' : nothing}>${icon(i)}<span>${tp(...name)}</span></a>`)}</nav>
    <div class="h-find row wrap"><label class="h-search f1">${icon('search')}<input type="search" id="hub-search" aria-label=${say`Search ${title}`} placeholder=${say`Search ${title}`} .value=${q.search} @input=${(e: Event) => set(kind, { search: (e.target as HTMLInputElement).value }, true)}></label>
      ${select(say('Sort by'), q.sort, SORTS[kind].map(([v, en, yue]): [string, string] => [v, tp(en, yue)]), (v) => set(kind, { sort: v }), 'hub-sort')}
      ${kind === 'models' || kind === 'datasets' || kind === 'spaces' ? iconBtn(asCards(kind) ? 'view_list' : 'grid_view', asCards(kind) ? tp('Show as a list', '用清單睇') : tp('Show as cards', '用卡片睇'), () => { localStorage.setItem(`${AS}.${kind}`, asCards(kind) ? 'rows' : 'cards'); redraw(); }) : nothing}
      ${paired ? (kind === 'papers' ? textField(say('Papers of the day'), q.date, (v) => set(kind, { date: v }, true), { type: 'date', id: 'hub-date' }) : textField(say('By person or organization'), q.author, (v) => set(kind, { author: v.trim() }, true), { id: 'hub-author' })) : iconBtn('tune', showFilters ? say('Hide filters') : say('Show filters'), () => { showFilters = !showFilters; redraw(); })}
      ${iconBtn('download', say('Export this list'), () => exportData(kind, f?.items ?? []), !f?.items.length)}</div>
    ${active.length ? html`<div class="row wrap h-chips">${active.map(([label, change]) => html`<button class="h-pill" @click=${() => set(kind, change as Partial<Query>)}>${label}<span aria-hidden="true">×</span><span class="sr-only">${say('Remove')}</span></button>`)}${btn(say('Clear all'), () => { queries.set(kind, fresh(kind)); void search(kind); }, { kind: 'text' })}</div>` : nothing}
    <div class="h-split ${showFilters && !paired ? '' : 'wide'}">${showFilters && !paired ? filters(kind) : nothing}<div class="h-main" aria-busy=${String(!!f?.busy)}>
      ${!hub() ? empty(WHY_NO_HUB, 'desktop_windows') : f?.error ? errorView(f.error, () => void search(kind)) : nothing}
      ${f?.busy ? progress() : nothing}
      <p class="muted" role="status">${f && !f.busy && !f.error ? (f.total ? say`${count(f.total)} found` : say`${f.items.length}${f.next ? '+' : ''} shown`) : ''}${f?.read?.length && !f.busy ? html` <span>${tp(`Read as: ${f.read.join(', ')}.`, `當你搵：${f.read.join('、')}。`)}</span>` : nothing}</p>
      ${f?.items.length && kind !== 'papers' && kind !== 'collections' && !asCards(kind) ? html`<ul class="h-repos">${f.items.map((x) => repoRow(type as RepoType, x))}</ul>` : f?.items.length && (kind === 'papers' || kind === 'collections') ? reading(f.items, params[1], kind) : f?.items.length ? html`<ul class="h-grid">${f.items.map((x) => (kind === 'datasets' ? datasetCard(x) : repoCard(type, x)))}</ul>` : f && !f.busy && !f.error ? empty(say('Nothing matches. Try fewer filters or another word.'), 'search_off') : nothing}
      ${f?.next && !f.busy ? html`<div class="row center">${btn(say('Load more'), () => void next(kind), { kind: 'tonal', icon: 'keyboard_arrow_down' })}</div>` : nothing}
    </div></div>`;
}
export { avatar, bytes };

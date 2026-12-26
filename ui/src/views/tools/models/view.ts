// Local models with Ollama: what is there, getting more, and a chat that is not saved.
import { nothing, TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { html, say } from '../../../words';
import { t, tf, tp } from '../../../i18n';
import { btn, iconBtn, select, textField, icon } from '../../../c';
import { pageHeader, empty } from '../../parts';
import { searchBox, newSearch, filterBy } from '../../../regex/search-box';
import { confirm, toast, record } from '../../../ui';
import { askBridge } from '../../../bridge';
import { go } from '../../../router';
import { hasHost } from '../api/send';
import { provide } from '../../../workbar';
import { redraw } from '../../../load';
import { get as askHub } from '../../../hub/api';
import { size } from '../api/view';
import { coders, level, levels, library, log, makeOwn, server } from './more';

const SECTIONS = [['runtime', 'memory'], ['get', 'download'], ['chat', 'chat'], ['code', 'terminal']] as const;
interface Model { name: string; size: number; params: string }
interface Status { here?: boolean; own?: boolean; ownVersion?: string; mine?: boolean; job?: { state: string; step: string; done: number; total: number; error?: string }; running: boolean; installed: boolean; url: string; version?: string; error?: string; computer: { memory: number; free: number; threads: number; disk?: number }; models: Model[]; loaded: { name: string; size: number; graphics?: number; until?: string }[] }
interface Download { name: string; state: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'; step: string; done: number; total: number; error: string }
interface Turn { role: 'user' | 'assistant'; content: string; tokens?: number; ms?: number; error?: string }

let status: Status | null = null;
let failed = '';
let asked = false;
let downloads: Download[] = [];
let timer = 0;
let draw: () => void = () => {};
const search = newSearch();

async function ask<T>(op: { op: `ollama-${string}`; [k: string]: unknown }): Promise<T | undefined> {
  try {
    const r = await askBridge(op);
    if (!r.ok) { toast(r.error ?? '', { tone: 'error' }); return undefined; }
    return JSON.parse(r.output) as T;
  } catch (e) { toast(e instanceof Error ? e.message : String(e), { tone: 'error' }); return undefined; }
}
async function refresh(): Promise<void> {
  asked = true;
  try {
    const r = await askBridge({ op: 'ollama-status' });
    if (r.ok) { status = JSON.parse(r.output); failed = ''; } else failed = r.error ?? '';
  } catch (e) { failed = String(e); }
  draw();
}
/** Asks about downloads while one is running, less often when another page is open. */
provide('ollama', () => downloads.filter((d) => d.state === 'running' || d.state === 'waiting').map((d) => ({ id: `o:${d.name}`, icon: 'download', title: d.name, waiting: d.state === 'waiting', detail: d.total ? `${size(d.done)} / ${size(d.total)}` : undefined, share: d.total ? d.done / d.total : undefined, href: '#/tools/models/get', stop: () => { void ask({ op: 'ollama-cancel', name: d.name }).then(watchDownloads); } })));
async function watchDownloads(): Promise<void> {
  clearTimeout(timer);
  const next = await ask<Download[]>({ op: 'ollama-downloads' });
  if (!next) return;
  const finished = downloads.some((d) => d.state === 'running' && next.find((n) => n.name === d.name)?.state === 'done');
  downloads = next;
  if (location.hash.startsWith('#/tools/models')) draw(); else redraw();
  if (finished) void refresh();
  if (next.some((d) => d.state === 'running' || d.state === 'waiting')) timer = window.setTimeout(() => void watchDownloads(), location.hash.startsWith('#/tools/models') ? 1000 : 2500);
}

const fit = (m: Model) => {
  const share = m.size / (status?.computer.memory || 1);
  const [cls, key] = share < 0.5 ? ['ok', 'well'] : share < 0.9 ? ['warn', 'tight'] : ['bad', 'no'];
  return html`<span class="status-pill ${cls}">${t(`models.fit.${key}`)}</span>`;
};

async function remove(name: string): Promise<void> {
  if (!(await confirm(tf('models.remove.title', { name }), t('models.remove.body'), t('api.delete')))) return;
  if (await ask({ op: 'ollama-delete', name })) { record('models', `removed ${name}`); await refresh(); }
}

let looking = 0;
async function fetchIt(): Promise<void> {
  const p = await ask<{ version: string; size: number }>({ op: 'ollama-get-plan' });
  if (!p || !(await confirm(tp(`Fetch Ollama ${p.version}?`, `下載 Ollama ${p.version}？`), tp(`It is ${size(p.size)}, from the Ollama project on GitHub. It is checked and kept in this app’s own folder, and runs only while this app is open.`, `有 ${size(p.size)}，喺 GitHub 嘅 Ollama 項目攞。會核對過先放入呢個程式自己嘅資料夾，淨係程式開住先行。`)))) return;
  if (await ask({ op: 'ollama-get' })) await refresh();
}
/** How far the fetching is. Asked again every second while this page is open. */
function own(s: Status): TemplateResult | typeof nothing {
  const j = s.job; clearTimeout(looking);
  if (!j || j.state === 'done' || j.state === 'stopped') return nothing;
  if (j.state === 'failed') return html`<p role="alert">${j.error}</p>`;
  if (location.hash.startsWith('#/tools/models')) looking = window.setTimeout(() => void refresh(), 1000);
  const words: Record<string, string> = { Starting: tp('Starting', '開始緊'), Downloading: tp('Downloading', '下載緊'), Unpacking: tp('Unpacking', '解壓緊'), 'Starting it': tp('Starting it', '開緊') };
  return html`<p role="status">${words[j.step] ?? j.step}${j.total ? ` ${size(j.done)} / ${size(j.total)}` : ''}</p><progress max=${j.total || 1} value=${j.total ? j.done : nothing} aria-label="Ollama"></progress>
    ${btn(t('models.stop'), () => void ask({ op: 'ollama-get-stop' }).then(refresh), { kind: 'text', icon: 'stop' })}`;
}

/** The state of Ollama itself. While it runs this is one line under the title. */
function state(s: Status): TemplateResult {
  const kind = s.running ? 'running' : s.installed ? 'stopped' : 'missing';
  return html`<section class="card model-state"><h2>${icon(s.running ? 'check_circle' : 'error')} ${t(`models.${kind}`)}</h2>
      <p class="muted">${s.running ? tf('models.version', { version: s.version ?? '', url: s.url }) : t(`models.${kind}.how`)}</p>
      ${own(s)}<div class="row wrap">${!s.running && !s.installed && s.here && s.job?.state !== 'running' ? btn(tp('Fetch Ollama', '下載 Ollama'), () => void fetchIt(), { icon: 'download' }) : nothing}
      ${!s.running && s.installed && s.here ? btn(tp('Start Ollama', '開 Ollama'), () => void ask({ op: 'ollama-start' }).then(refresh), { icon: 'play_arrow' }) : nothing}
      ${s.mine ? html`${btn(tp('Restart', '重開'), () => void ask({ op: 'ollama-restart' }).then(refresh), { kind: 'tonal', icon: 'refresh' })}${btn(tp('Stop Ollama', '停 Ollama'), () => void ask({ op: 'ollama-stop' }).then(refresh), { kind: 'tonal', icon: 'stop' })}` : nothing}
      ${s.own ? btn(tp('Remove this copy', '移除呢份'), () => void confirm(tp('Remove Ollama from this app?', '喺呢個程式移除 Ollama？'), tp('The program goes. The models you downloaded stay where Ollama keeps them.', '程式會冇咗，下載咗嘅模型仲喺 Ollama 放嗰度。')).then((y) => { if (y) void ask({ op: 'ollama-remove' }).then(refresh); }), { kind: 'text', icon: 'delete' }) : nothing}
      ${btn(t('models.again'), () => void refresh(), { kind: 'text', icon: 'refresh' })}</div></section>`;
}
const until = (x: Status['loaded'][number]) => { const m = x.until ? Math.round((new Date(x.until).getTime() - Date.now()) / 60_000) : NaN; return !Number.isFinite(m) ? '' : m > 100_000 ? tp('stays awake', '一直留喺度') : tp(`sleeps in ${Math.max(1, m)} minutes`, `${Math.max(1, m)} 分鐘後瞓`); };
/** Asks for the newest of every model that is here. What is the same already is not fetched again. */
async function updateAll(s: Status): Promise<void> {
  for (const m of s.models) await ask({ op: 'ollama-pull', name: m.name });
  await watchDownloads(); go('tools', 'models', 'get');
}
function runtime(s: Status): TemplateResult {
  const awake = new Set(s.loaded.map((x) => x.name));
  return html`<div class="o-board"><div class="t-col">${state(s)}
    ${s.running ? html`<section class="card"><h2>${icon('deployed_code')}${t('models.here')}</h2>
      ${s.models.length ? html`${s.models.length > 6 ? searchBox({ label: t('models.pick'), state: search, onChange: draw, id: 'ollama-search' }) : nothing}<ul class="model-list">${filterBy(search, s.models, (x) => x.name, draw).items.map((x) => html`<li>
          <span class="model-name" data-user-text><strong>${x.name}</strong> <small>${x.params}</small></span><span>${size(x.size)}</span>${awake.has(x.name) ? html`<span class="status-pill ok">${tp('Loaded', '載入咗')}</span>` : fit(x)}
          <span class="row">${iconBtn('chat', tf('models.chat', { name: x.name }), () => { chatModel = x.name; turns = []; go('tools', 'models', 'chat'); })}${iconBtn('delete', tf('models.remove', { name: x.name }), () => void remove(x.name))}</span></li>`)}</ul>`
        : empty(t('models.none'), 'download', btn(t('models.tab.get'), () => go('tools', 'models', 'get'), { kind: 'tonal' }))}
      <div class="row wrap">${s.models.length ? btn(tp('Update all', '全部更新'), () => void updateAll(s), { kind: 'tonal', icon: 'refresh' }) : nothing}${btn(t('models.tab.get'), () => go('tools', 'models', 'get'), { kind: 'tonal', icon: 'download' })}</div></section>
    <section class="card"><h2>${icon('memory')}${t('models.loaded')}</h2>${s.loaded.length ? html`<ul class="plain-list">${s.loaded.map((x) => html`<li><span data-user-text>${x.name}</span><span>${size(x.size)}<small class="muted">${x.graphics ? tp(`, ${Math.round((x.graphics / x.size) * 100)}% on the graphics card`, `，${Math.round((x.graphics / x.size) * 100)}% 喺顯示卡`) : ''}${until(x) ? `, ${until(x)}` : ''}</small></span>${btn(t('models.free'), () => void ask({ op: 'ollama-unload', name: x.name }).then(refresh), { kind: 'text' })}</li>`)}</ul>` : html`<p class="muted">${t('models.loaded.none')}</p>`}
      <p class="muted">${tf('models.memory', { free: size(s.computer.free), total: size(s.computer.memory), threads: s.computer.threads })}</p></section>` : html`<section class="card"><h2>${icon('memory')}${t('models.computer')}</h2><p>${tf('models.memory', { free: size(s.computer.free), total: size(s.computer.memory), threads: s.computer.threads })}</p></section>`}</div>
    ${s.running ? html`<div class="t-col">${makeOwn(s.models, () => void refresh())}</div>` : nothing}
    <div class="t-col">${level() === 'new' && !s.running ? nothing : server(s, () => void refresh())}${log(!!s.mine)}</div></div>`;
}

let wanted = '';
/** What is picked to download together. The size is asked from where the model is published. */
interface Pick { name: string; size?: number; error?: string }
let picks: Pick[] = [];
async function addPick(name: string, known?: number): Promise<void> {
  if (!name || picks.some((p) => p.name === name)) return;
  const p: Pick = { name, size: known }; picks = [...picks, p]; draw();
  if (known) return;
  const r = await askBridge({ op: 'ollama-size', name }).catch((e) => ({ ok: false, output: '', error: String(e) }));
  if (r.ok) p.size = JSON.parse(r.output).size; else p.error = r.error;
  draw();
}

/** The sizes a repository offers, from its GGUF files. Files in parts count as one. */
export function sizesOf(files: { path: string; size: number }[]): { tag: string; size: number }[] {
  const out = new Map<string, number>();
  for (const f of files) {
    if (!/\.gguf$/i.test(f.path) || /mmproj|imatrix/i.test(f.path)) continue;
    const file = f.path.split('/').pop()!.replace(/-\d{5}-of-\d{5}(?=\.gguf$)/i, '');
    const quant = /(?:^|[-._])((?:UD-)?I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)(?=\.gguf$)/i.exec(file)?.[1]?.replace(/^UD-/i, '');
    const tag = quant ?? file;
    out.set(tag, (out.get(tag) ?? 0) + f.size);
  }
  return [...out].map(([tag, size]) => ({ tag, size })).sort((a, b) => a.size - b.size);
}

const hubSearch = { text: '', busy: false, error: '', found: undefined as { id: string; downloads?: number; gated?: unknown }[] | undefined, open: '', sizes: {} as Record<string, { tag: string; size: number }[] | string> };
async function lookOnHub(): Promise<void> {
  hubSearch.busy = true; hubSearch.error = ''; draw();
  try { hubSearch.found = await askHub('models.list', { search: hubSearch.text.trim(), filter: ['gguf'], sort: 'downloads', limit: 30 }); } catch (e) { hubSearch.error = e instanceof Error ? e.message : String(e); }
  hubSearch.busy = false; draw();
}
async function openSizes(id: string): Promise<void> {
  hubSearch.open = hubSearch.open === id ? '' : id; draw();
  if (hubSearch.sizes[id] && typeof hubSearch.sizes[id] !== 'string') return;
  try { hubSearch.sizes[id] = sizesOf(await askHub('repo.tree', { repo_type: 'model', repo_id: id, recursive: true })); } catch (e) { hubSearch.sizes[id] = e instanceof Error ? e.message : String(e); }
  draw();
}
function fromHub(): TemplateResult {
  const h = hubSearch;
  return html`<section class="card"><h2>${tp('From Hugging Face', '喺 Hugging Face 攞')}</h2><p class="muted">${tp('Every model there with GGUF files runs in Ollama.', '嗰度凡係有 GGUF 檔嘅模型，Ollama 都行到。')}</p>
    <form class="api-add" @submit=${(e: Event) => { e.preventDefault(); void lookOnHub(); }}>${textField(tp('Search', '搵'), h.text, (v) => { h.text = v; }, { id: 'ollama-hub' })}${btn(tp('Search', '搵'), () => void lookOnHub(), { kind: 'tonal', icon: 'search', disabled: h.busy })}</form>
    ${h.error ? html`<p role="alert">${h.error}</p>` : nothing}
    ${h.found ? (h.found.length ? html`<ul class="model-list">${h.found.map((m) => { const s = h.sizes[m.id]; return html`<li>
        <span class="model-name" data-user-text><a href="#/repo/model/${encodeURIComponent(m.id)}"><strong>${m.id}</strong></a></span><span></span>${m.gated ? html`<span class="status-pill warn">${tp('Terms first', '要先接受條款')}</span>` : html`<span></span>`}
        ${btn(h.open === m.id ? tp('Hide sizes', '收埋大細') : tp('Sizes', '大細'), () => void openSizes(m.id), { kind: 'text' })}
        ${h.open === m.id ? (typeof s === 'string' ? html`<small role="alert">${s}</small>` : !s ? html`<small role="status">${tp('Asking', '問緊')}</small>` : s.length ? html`<ul class="size-list">${s.map((x) => { const name = `hf.co/${m.id}:${x.tag}`, on = picks.some((p) => p.name === name); return html`<li><span>${x.tag}</span><span>${size(x.size)}</span>${fit({ size: x.size } as Model)}${on ? iconBtn('check', tp(`${x.tag} is picked`, `揀咗 ${x.tag}`), () => { picks = picks.filter((p) => p.name !== name); draw(); }) : iconBtn('add', tp(`Pick ${x.tag}`, `揀 ${x.tag}`), () => void addPick(name, x.size))}</li>`; })}</ul>` : html`<small>${tp('It has no GGUF files Ollama can use.', '冇 Ollama 用到嘅 GGUF 檔。')}</small>`) : nothing}</li>`; })}</ul>`
      : html`<p>${tp('Nothing found.', '搵唔到。')}</p>`) : nothing}</section>`;
}

function get(s: Status): TemplateResult {
  const total = picks.reduce((n, p) => n + (p.size ?? 0), 0), disk = s.computer.disk, unknown = picks.some((p) => !p.size);
  const start = async () => {
    for (const p of picks) if (await ask({ op: 'ollama-pull', name: p.name })) record('models', `download ${p.name}`);
    picks = []; await watchDownloads();
  };
  const add = () => { const names = wanted.split(/[\s,]+/).filter(Boolean); wanted = ''; draw(); names.forEach((n) => void addPick(n)); };
  return html`${library(s.models, (n) => void addPick(n))}
    <section class="card"><h2>${icon('edit')}${tp('By name', '打名攞')}</h2>
      <form class="api-add" @submit=${(e: Event) => { e.preventDefault(); add(); }}>
        ${textField(t('models.get.name'), wanted, (v) => { wanted = v; }, { supporting: tp('Such as name:tag. Several with spaces between them.', '例如 name:tag，幾個就用空格隔開。') })}
        ${btn(tp('Pick', '揀'), add, { icon: 'add', kind: 'tonal' })}</form>
      <p><a href="https://ollama.com/library" target="_blank" rel="noreferrer">${t('models.get.library')}</a></p></section>
    ${fromHub()}
    ${picks.length ? html`<section class="card"><h2>${tp('To download', '準備下載')}</h2><ul class="model-list">${picks.map((p) => html`<li><span class="model-name" data-user-text><strong>${p.name}</strong></span><span>${p.size ? size(p.size) : p.error ? html`<small role="alert">${p.error}</small>` : tp('Asking', '問緊')}</span>${p.size ? fit({ size: p.size } as Model) : html`<span class="status-pill">${tp('Unknown', '未知')}</span>`}<span class="row">${iconBtn('close', tp(`Leave out ${p.name}`, `唔要 ${p.name}`), () => { picks = picks.filter((x) => x !== p); draw(); })}</span></li>`)}</ul>
      <p class=${disk !== undefined && total > disk ? 'bad' : 'muted'} role=${disk !== undefined && total > disk ? 'alert' : nothing}>${tp(`${size(total)} in all${unknown ? ', and some of unknown size' : ''}.${disk === undefined ? '' : ` ${size(disk)} is free on the disk.`}`, `一共 ${size(total)}${unknown ? '，有啲未知大細' : ''}。${disk === undefined ? '' : `磁碟仲有 ${size(disk)}。`}`)}</p>
      ${btn(tp('Download all', '全部下載'), () => void start(), { icon: 'download', disabled: !s.running || (disk !== undefined && total > disk), why: !s.running ? t(s.installed ? 'models.stopped' : 'models.missing') : tp('There is not enough room on the disk.', '磁碟唔夠位。') })}</section>` : nothing}
    <section class="card"><h2>${t('models.downloads')}</h2>
      ${downloads.length ? html`<ul class="download-list">${downloads.map((d) => html`<li>
          <span data-user-text><strong>${d.name}</strong></span><span class="status-pill ${d.state === 'done' ? 'ok' : d.state === 'failed' ? 'bad' : ''}">${t(`models.state.${d.state}`)}</span>
          ${d.state === 'running' || d.state === 'waiting' ? btn(t('models.stop'), () => void ask({ op: 'ollama-cancel', name: d.name }).then(watchDownloads), { kind: 'text', icon: 'stop' }) : iconBtn('close', t('models.dismiss'), () => void ask({ op: 'ollama-clear', name: d.name }).then(watchDownloads))}
          ${d.state === 'running' ? html`<progress max=${d.total || 1} value=${d.total ? d.done : nothing} aria-label=${d.name}></progress><small>${d.total ? `${size(d.done)} / ${size(d.total)}` : d.step}</small>` : d.error ? html`<small role="alert">${d.error}</small>` : nothing}</li>`)}</ul>`
        : html`<p class="muted">${t('models.downloads.none')}</p>`}</section>`;
}

let chatModel = '';
let turns: Turn[] = [];
let message = '';
let writing: number | null = null;
let conversation = 0;

/** The newest turns that still fit the largest request a host reads (128 KB). */
export function recent<T>(all: T[], limit = 100_000): T[] {
  let from = all.length - 1;
  for (let size = 0; from >= 0; from--) {
    size += new TextEncoder().encode(JSON.stringify(all[from])).length;
    if (size > limit) break;
  }
  return all.slice(Math.min(from + 1, all.length - 1));
}

async function say_(): Promise<void> {
  const text = message.trim();
  if (!text || writing !== null) return;
  const mine = conversation;
  turns.push({ role: 'user', content: text });
  message = '';
  const reply: Turn = { role: 'assistant', content: '' };
  const history = recent(turns.map((x) => ({ role: x.role, content: x.content })));
  turns.push(reply);
  writing = 0; draw();
  const started = await ask<{ id: number }>({ op: 'ollama-chat', model: chatModel, messages: history });
  if (started && mine === conversation) {
    writing = started.id;
    for (;;) {
      const c = await ask<{ text: string; done: boolean; error: string; tokens: number; ms: number }>({ op: 'ollama-chat-poll', id: started.id });
      if (!c || mine !== conversation) break;
      Object.assign(reply, { content: c.text, error: c.error, tokens: c.tokens, ms: c.ms });
      draw();
      if (c.done) break;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  // A new chat that began while this answer was starting leaves nothing running on the host.
  else if (started) void ask({ op: 'ollama-chat-stop', id: started.id });
  if (mine === conversation) { writing = null; draw(); }
}
function stopChat(): void {
  if (writing) void ask({ op: 'ollama-chat-stop', id: writing });
}

function chat(s: Status): TemplateResult {
  if (!s.running || !s.models.length) return html`<section class="card">${empty(t(s.running ? 'models.none' : s.installed ? 'models.stopped' : 'models.missing'), 'chat', btn(t('models.tab.runtime'), () => go('tools', 'models'), { kind: 'tonal' }))}</section>`;
  if (!s.models.some((m) => m.name === chatModel)) chatModel = s.models[0].name;
  return html`<section class="card chat">
    <div class="api-add">${select(t('models.pick'), chatModel, s.models.map((m) => [m.name, m.name]), (v) => { chatModel = v; draw(); })}
      ${btn(t('models.newChat'), () => { stopChat(); conversation++; writing = null; turns = []; draw(); }, { kind: 'text', icon: 'add_comment' })}</div>
    <ol class="chat-log" aria-live="polite">${turns.map((x) => html`<li class=${x.role}><strong data-user-text>${x.role === 'user' ? t('models.you') : chatModel}</strong><p data-user-text>${x.content || (writing !== null ? t('models.writing') : '')}</p>${x.error ? html`<small role="alert">${x.error}</small>` : x.tokens && x.ms ? html`<small>${tf('models.speed', { tokens: x.tokens, seconds: (x.ms / 1000).toFixed(1) })}</small>` : nothing}</li>`)}</ol>
    ${turns.length ? nothing : html`<p class="muted">${t('models.chat.none')}</p>`}
    <form class="api-add" @submit=${(e: Event) => { e.preventDefault(); void say_(); }}>
      <input class="api-address" aria-label=${t('models.message')} placeholder=${t('models.message')} .value=${live(message)} @input=${(e: Event) => { message = (e.target as HTMLInputElement).value; }}>
      ${writing !== null ? btn(t('models.stop'), stopChat, { kind: 'outlined', icon: 'stop' }) : btn(t('models.ask'), () => void say_(), { icon: 'send' })}</form></section>`;
}

export function view(params: string[], redraw: () => void): TemplateResult {
  draw = redraw;
  const section = SECTIONS.find((s) => s[0] === params[0])?.[0] ?? 'runtime';
  const head = html`${pageHeader(t('models.title'), t('models.subtitle'), section === 'runtime' ? levels() : undefined)}
    <nav class="sub-tabs" aria-label=${t('models.sections')}>${SECTIONS.map(([id, ic]) => html`<a href="#/tools/models/${id}" class=${section === id ? 'active' : ''} aria-current=${section === id ? 'page' : 'false'}>${icon(ic)}${t(`models.tab.${id}`)}</a>`)}</nav>`;
  if (!hasHost() && !status) {
    // Demo data still draws the page; a browser with no host says what is needed.
    if (!asked) void refresh().then(() => void watchDownloads());
    return html`${head}<section class="card">${empty(failed ? say(failed) : t('api.needHost'), 'lan')}</section>`;
  }
  if (!asked) void refresh().then(() => void watchDownloads());
  if (!status) return html`${head}<section class="card">${failed ? html`<p role="alert">${failed}</p>${btn(t('models.again'), () => void refresh(), { kind: 'tonal' })}` : html`<p aria-busy="true">${t('loading')}…</p>`}</section>`;
  return html`${head}${section === 'runtime' ? runtime(status) : section === 'get' ? get(status) : section === 'code' ? coders(status) : chat(status)}`;
}

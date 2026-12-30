// A model file run on this computer with llama.cpp: choose the file, set how it runs, and chat.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { btn, icon, iconBtn, progress, select, slider, textField, toggle } from '../c';
import { askBridge, canAct, runBridge } from '../bridge';
import { load, redraw, refresh } from '../load';
import { confirm, copy, toast } from '../ui';
import { pathField } from '../pathfield';
import { provide } from '../workbar';
import { hub } from './api';
import { at, bytes, repoHref } from './format';
import { state } from './state';
import { ring } from './ring';

interface Runner { id: string; name: string; path: string; port: number; url: string; state: 'starting' | 'running' | 'failed' | 'stopped'; error?: string; log: string; open: boolean; key?: string; kind?: string; card?: { layers: number; of: number }; speed?: { answer: number; reading: number } }
interface Status { can: boolean; kinds: string[]; kind?: string; better?: boolean; threads: number; own: boolean; version?: string; job?: { state: string; step: string; done: number; total: number; error?: string }; list: Runner[] }
interface File { path: string; file: string; size: number; repo?: string; near?: string }
interface Setup { path: string; other: boolean; adapter: string; near: boolean; layers: number; context: number; together: number; cache: string; flash: string; keep: boolean; threads: string; batch: string; port: string; open: boolean; kind: string }
const KEY = 'material-hugging-face.run-local.v1';
const usual: Setup = { path: '', other: false, adapter: '', near: true, layers: 999, context: 8192, together: 1, cache: 'f16', flash: 'auto', keep: false, threads: '', batch: '', port: '8080', open: false, kind: '' };
let setup: Setup = (() => { try { return { ...usual, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return usual; } })();
const set = (x: Partial<Setup>) => { setup = { ...setup, ...x }; localStorage.setItem(KEY, JSON.stringify(setup)); redraw(); };
let status: Status | undefined, failed = '', timer: ReturnType<typeof setTimeout> | undefined, logOf = '', measuring = '';

const op = async <T>(name: string, more: object = {}, loud = true): Promise<T | undefined> => {
  const r = await (loud ? runBridge : askBridge)({ op: `llama-${name}`, ...more });
  if (!r.ok) { if (loud) toast(r.error ?? '', { tone: 'error' }); else failed = r.error ?? ''; return undefined; }
  return JSON.parse(r.output) as T;
};
/** Looks often while something is starting or being fetched, and rests otherwise. */
async function look(): Promise<void> {
  clearTimeout(timer);
  const before = status?.list.filter((r) => r.state === 'running').length ?? 0, s = await op<Status>('state', {}, false);
  if (s) { status = s; failed = ''; if (s.list.filter((r) => r.state === 'running').length !== before) refresh('servers', true); }
  redraw();
  if (status?.job?.state === 'running' || status?.list.some((r) => r.state === 'starting' || r.state === 'running')) timer = setTimeout(() => void look(), location.hash.startsWith('#/local/servers') ? 900 : 4000);
}
provide('llama', () => [...(status?.job?.state === 'running' ? [{ id: 'llama:get', icon: 'download', title: 'llama.cpp', detail: status.job.total ? `${bytes(status.job.done)} / ${bytes(status.job.total)}` : undefined, share: status.job.total ? status.job.done / status.job.total : undefined, href: '#/local/servers', stop: () => void op('cancel').then(look) }] : []),
  ...(status?.list ?? []).filter((r) => r.state === 'starting').map((r) => ({ id: `llama:${r.id}`, icon: 'memory', title: r.name, detail: tp('Starting', '開緊'), href: '#/local/servers', stop: () => void op('stop', { id: r.id }).then(look) }))]);

const folders = async (): Promise<string[]> => { const c = await hub()!.cache(); return [c.path, ...new Set(state.downloads.filter((d) => d.state === 'done').map((d) => (d as any).path).filter((p): p is string => typeof p === 'string'))]; };
const files = () => load('gguf-files', async () => (await op<File[]>('models', { folders: await folders() }, false)) ?? [], (l) => filePick(l));

function filePick(l: File[]): TemplateResult {
  const hit = l.find((f) => f.path === setup.path);
  return html`${l.length && !setup.other ? select(say('Model'), hit?.path ?? '', [['', say('Choose')], ...l.map((f): [string, string] => [f.path, `${f.file}, ${bytes(f.size)}`])], (v) => set({ path: v, adapter: '' }), 'llama-model') : nothing}
    ${!l.length && !setup.other ? html`<p class="muted">${tp('No GGUF file was found among your downloads.', '下載咗嘅嘢入面冇 GGUF 檔。')} <a href=${at('hub', 'models')}>${say('Find a model')}</a></p>` : nothing}
    ${setup.other ? pathField({ id: 'llama-file', label: tp('GGUF file', 'GGUF 檔'), value: setup.path, kind: 'file', extensions: ['.gguf'], onChange: (v) => set({ path: v }), update: redraw }) : nothing}
    <div class="row wrap">${btn(setup.other ? tp('Choose from my downloads', '喺下載度揀') : tp('Use another file', '用第個檔'), () => set({ other: !setup.other, path: '' }), { kind: 'text', icon: setup.other ? 'list' : 'folder_open' })}${iconBtn('refresh', say('Look again'), () => refresh('gguf-files', true))}</div>
    ${hit ? html`<dl class="h-facts">${hit.repo ? html`<div><dt>${say('Repository')}</dt><dd><a href=${repoHref('model', hit.repo)}>${hit.repo}</a></dd></div>` : nothing}<div><dt>${tp('Size', '大細')}</dt><dd>${bytes(hit.size)}</dd></div>${state.memory ? html`<div><dt>${tp('Memory here', '呢度嘅記憶體')}</dt><dd>${bytes(state.memory)}</dd></div>` : nothing}</dl>
      ${state.memory && hit.size > state.memory * 0.9 ? html`<p class="h-error">${tp('This file is larger than the memory here can take. Choose a smaller version of the model.', '個檔大過呢度嘅記憶體。揀細啲嘅版本。')}</p>` : nothing}
      ${hit.near ? toggle(tp('Let it see pictures', '俾佢睇到圖'), setup.near, (v) => set({ near: v }), tp('The part for pictures lies beside this file', '睇圖嗰部分就喺隔離')) : nothing}` : nothing}`;
}
function start(): void {
  void (async () => {
    const l = await op<File[]>('models', { folders: await folders() }, false), near = setup.near ? l?.find((f) => f.path === setup.path)?.near : undefined;
    const { layers, context, together, cache, flash, keep, threads, batch, port, open } = setup;
    if (await op('start', { path: setup.path, near, adapter: setup.adapter || undefined, settings: { layers, context, together, cache, flash, keep, threads, batch, port, open } })) logOf = '';
    void look();
  })();
}
function runner(r: Runner): TemplateResult {
  const lit = r.state === 'running', stop = async () => { await op('stop', { id: r.id }); setTimeout(() => void look(), 400); };
  return html`<li class="card ${lit ? 'h-live' : ''}" data-key=${r.id}><div class="row"><span class="h-shape">${icon('memory')}</span><span class="f1"><strong>${r.name}</strong><small>${r.url}</small></span><span class="badge state-${r.state}">${({ starting: say('Starting'), running: say('Running'), failed: say('Failed'), stopped: say('Stopped') })[r.state]}</span></div>
    ${r.state === 'starting' ? progress() : nothing}${r.error ? html`<p class="h-error" role="alert">${zh(r.error)}</p>` : nothing}
    ${lit && r.kind === 'processor' ? html`<p class="muted">${tp('Runs on the processor', '喺處理器度行')}</p>` : lit && r.card ? html`<p class="muted">${tp(`${r.card.layers} of ${r.card.of} layers are on the graphics card`, `${r.card.of} 層入面有 ${r.card.layers} 層喺顯示卡`)}</p>` : nothing}
    ${r.speed ? html`<p><strong class="h-big">${r.speed.answer.toFixed(1)}</strong> ${tp('tokens a second, measured just now', '個 token 一秒，啱啱量嘅')}</p>` : nothing}
    ${r.open && r.key ? html`<p>${tp('Other devices need this key', '其他裝置要用呢條匙')}: ${btn(tp('Copy the key', '抄條匙'), () => void copy(r.key!, 'Key'), { kind: 'text', icon: 'key' })}</p>` : nothing}
    <div class="row wrap">${lit ? html`${btn(say('Chat with it'), () => { location.hash = at('chat', 'local', r.url, r.name); }, { kind: 'tonal', icon: 'forum' })}${btn(measuring === r.id ? tp('Measuring', '量緊') : tp('Measure it', '量吓幾快'), async () => { measuring = r.id; redraw(); await op('measure', { id: r.id }); measuring = ''; void look(); }, { kind: 'text', icon: 'speed', disabled: !!measuring })}${btn(tp('Copy the address', '抄個地址'), () => void copy(`${r.url}/v1`, 'Address'), { kind: 'text' })}` : nothing}
      ${btn(lit || r.state === 'starting' ? say('Stop') : say('Clear'), () => void stop(), { kind: 'text', icon: lit ? 'stop' : undefined })}${btn(logOf === r.id ? tp('Hide the log', '收埋紀錄') : tp('Show the log', '睇紀錄'), () => { logOf = logOf === r.id ? '' : r.id; redraw(); }, { kind: 'text' })}</div>
    ${logOf === r.id ? html`<pre class="h-log short" tabindex="0" role="log" aria-label=${tp('Log', '紀錄')}>${r.log || '…'}</pre>` : nothing}</li>`;
}

export function runLocalPart(): TemplateResult {
  if (!canAct()) return html``;
  if (!status && !failed) { void look(); return progress(); }
  const s = status;
  if (!s) return html`<p class="h-error" role="alert">${failed}</p>`;
  if (!s.can) return html``;
  const j = s.job, kind = setup.kind || s.kinds[0], num = (k: 'threads' | 'batch' | 'port', l: string, hint: string) => textField(l, setup[k], (v) => set({ [k]: v }), { type: 'number', id: `llama-${k}`, placeholder: hint });
  const names: Record<string, string> = { nvidia: tp('NVIDIA graphics card, the fastest for it', 'NVIDIA 顯示卡，行得最快'), card: tp('Graphics card, or the processor when there is none', '顯示卡，冇就用處理器'), processor: tp('Processor only', '淨係用處理器') };
  if (!s.own || j?.state === 'running') return html`<section class="card h-warm"><h2>${icon('memory')}${tp('Run a model file here', '喺度行模型檔')}</h2><p>${tp('This uses llama.cpp, a free program. The app fetches it from its publisher, checks it, and keeps it in its own folder.', '會用 llama.cpp，免費程式。個 app 會同發佈者攞、核對，然後放喺自己個資料夾。')}</p>
    ${j?.state === 'running' ? html`<div class="row">${ring(j.total ? j.done / j.total : undefined)}<span class="f1"><strong>${j.step === 'Downloading' ? tp('Downloading', '下載緊') : j.step === 'Unpacking' ? tp('Unpacking', '解壓緊') : say('Starting')}</strong><small>${j.total ? `${bytes(j.done)} / ${bytes(j.total)}` : ''}</small></span>${btn(say('Stop'), () => void op('cancel').then(look), { kind: 'text' })}</div>`
      : html`${s.kinds.length > 1 ? select(tp('Made for', '用邊樣行'), kind, s.kinds.map((k): [string, string] => [k, names[k]]), (v) => set({ kind: v }), 'llama-kind') : nothing}${j?.error ? html`<p class="h-error" role="alert">${zh(j.error)}</p>` : nothing}<div class="row">${btn(tp('Fetch llama.cpp', '攞 llama.cpp'), async () => { await op('get', { kind }); void look(); }, { icon: 'download', important: true })}</div>`}</section>`;
  return html`${s.list.length ? html`<ul class="h-stack">${s.list.map(runner)}</ul>` : nothing}
    <div class="h-look"><section class="card"><h2>${icon('deployed_code')}${say('Model')}</h2>${files()}
        ${pathField({ id: 'llama-adapter', label: tp('Adapter, if you have one', '配件檔，有先要'), value: setup.adapter, kind: 'file', extensions: ['.gguf'], onChange: (v) => set({ adapter: v }), update: redraw })}
        <div class="row">${btn(say('Start'), start, { icon: 'play_arrow', important: true, disabled: !setup.path.trim(), why: tp('Choose a model first', '先揀模型') })}</div></section>
      <section class="card"><h2>${icon('tune')}${say('Memory')}</h2>
        <div class="h-slide">${slider(tp('Layers on the graphics card', '放喺顯示卡嘅層數'), Math.min(100, setup.layers), 0, 100, 1, (v) => set({ layers: v >= 100 ? 999 : v }), 'llama-layers')}<output>${setup.layers >= 100 ? say('All') : setup.layers}</output></div>
        <div class="h-slide">${slider(tp('Context, in tokens', '記得幾多 token'), setup.context, 1024, 131072, 1024, (v) => set({ context: v }), 'llama-context')}<output>${setup.context}</output></div>
        <div class="h-slide">${slider(tp('Chats at once', '同時幾多個傾偈'), setup.together, 1, 16, 1, (v) => set({ together: v }), 'llama-together')}<output>${setup.together}</output></div>
        ${select(tp('Precision of what it remembers', '記憶嘅精度'), setup.cache, [['f16', tp('Full', '足本')], ['q8_0', tp('Half the memory', '一半記憶體')], ['q4_0', tp('A quarter, less exact', '四分一，冇咁準')]], (v) => set({ cache: v }), 'llama-cache')}
        ${toggle(tp('Keep it in memory', '留喺記憶體'), setup.keep, (v) => set({ keep: v }), tp('The system may not move it to the disk', '系統唔可以搬去硬碟'))}</section>
      <section class="card"><h2>${icon('speed')}${tp('Speed and address', '速度同地址')}</h2>
        ${select(tp('Flash attention', 'Flash attention'), setup.flash, [['auto', tp('Decided by the program', '由程式決定')], ['on', say('On')], ['off', say('Off')]], (v) => set({ flash: v }), 'llama-flash')}
        <div class="h-two">${num('threads', tp('Processor threads', '處理器執行緒'), String(s.threads))}${num('batch', tp('Tokens read at once', '一次讀幾多'), '2048')}${num('port', tp('Port', '連接埠'), '8080')}</div>
        ${toggle(tp('Let other devices on my network in', '俾網絡入面其他裝置用'), setup.open, (v) => set({ open: v }), tp('They need a key that is made for each start', '每次開都會整條匙，佢哋要用'))}
        <p class="muted">${tp(`llama.cpp ${s.version ?? ''} in the app's own folder.`, `llama.cpp ${s.version ?? ''}，喺個 app 自己嘅資料夾。`)} ${s.kind ? names[s.kind] : ''}</p>${s.better ? html`<p>${tp('Your NVIDIA card can have a faster build. It is fetched before the next model starts in a chat, or now.', '你張 NVIDIA 卡有個快啲嘅版本。下次喺傾偈度開模型之前會自己攞，或者而家就攞。')} ${btn(tp('Fetch it now', '而家攞'), async () => { await op('get', { kind: 'nvidia' }); void look(); }, { kind: 'text', icon: 'bolt', disabled: s.list.some((r) => r.state === 'running' || r.state === 'starting'), why: tp('Stop the models first', '先停咗啲模型') })}</p>` : nothing}<div class="row wrap">${btn(tp('Fetch the newest', '攞最新'), async () => { await op('get', { kind }); void look(); }, { kind: 'text', icon: 'refresh', disabled: s.list.some((r) => r.state === 'running' || r.state === 'starting'), why: tp('Stop the models first', '先停晒啲模型') })}${btn(say('Remove'), async () => { if (await confirm(tp('Remove llama.cpp?', '移除 llama.cpp？'), tp('Models that run with it stop. Your model files stay.', '行緊嘅模型會停，模型檔會留低。'), say('Remove'))) { await op('remove'); void look(); } }, { kind: 'text', icon: 'delete' })}</div></section></div>`;
}

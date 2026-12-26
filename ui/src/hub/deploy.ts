// A machine of one's own that keeps a model running: a tested recipe from the catalog, or every part chosen by hand.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { btn, icon, select, slider, textField } from '../c';
import { load, redraw, refresh } from '../load';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { get } from './api';
import { at, money, repoHref } from './format';
import { act, code } from './form';
import { me } from './state';

export interface Plan {
  repo: string; name: string; named: boolean; revision: string; task: string; engine: string; url: string; port: string; health: string; tensor: number; data: number; command: string; args: string; user: string; password: string;
  accelerator: string; hardware: string; region: string; min: number; max: number; sleep: string; measure: string; threshold: string; vars: string; secrets: string; who: string; account: string; accountRegion: string;
}
export const fresh = (repo = ''): Plan => ({ repo, name: nameFor(repo), named: false, revision: '', task: 'text-generation', engine: 'managed', url: '', port: '', health: '', tensor: 1, data: 1, command: '', args: '', user: '', password: '', accelerator: 'gpu', hardware: '', region: '', min: 0, max: 1, sleep: '15', measure: '', threshold: '', vars: '', secrets: '', who: 'authenticated', account: '', accountRegion: 'us-east-1' });
/** The engines Hugging Face can look after, with the usual image, port and health address of each. */
const ENGINES: Record<string, { label: string; key?: string; flag?: string; url?: string; port?: string; health?: string; about: [string, string] }> = {
  managed: { label: 'Hugging Face', about: ['Hugging Face picks the program that fits the model.', 'Hugging Face 會揀啱個模型嘅程式。'] },
  vllm: { label: 'vLLM', key: 'vLLM', flag: 'vllm', url: 'vllm/vllm-openai:latest', port: '8000', health: '/health', about: ['Fast for language models on a GPU.', '喺 GPU 行語言模型好快。'] },
  sglang: { label: 'SGLang', key: 'sGLang', flag: 'sglang', url: 'lmsysorg/sglang:latest', port: '30000', health: '/health', about: ['Fast for long, structured answers.', '長同有格式嘅答案好快。'] },
  llamacpp: { label: 'llama.cpp', key: 'llamacpp', flag: 'llamacpp', url: 'ghcr.io/ggml-org/llama.cpp:server-cuda', port: '8080', health: '/health', about: ['For GGUF files.', '用嚟行 GGUF 檔。'] },
  tei: { label: 'TEI', key: 'tei', flag: 'tei', url: 'ghcr.io/huggingface/text-embeddings-inference:latest', port: '80', health: '/health', about: ['For embeddings and ranking.', '用嚟做嵌入同排序。'] },
  custom: { label: 'Custom', key: 'custom', port: '', health: '/health', about: ['Any container that answers over HTTP.', '任何用 HTTP 答嘢嘅容器。'] },
};
/** An endpoint's name: small letters, digits and dashes, at most 32. */
export function nameFor(repo: string): string { return (repo.split('/').pop() ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, ''); }
const split = (s: string): string[] => (s.match(/"(?:\\.|[^"])*"|'[^']*'|\S+/g) ?? []).map((x) => x.replace(/^(["'])([\s\S]*)\1$/, '$2'));

export interface Machine { accelerator: string; instanceType: string; instanceSize: string; architecture?: string; gpuMemoryGb?: number; memoryGb?: number; numCpus?: number; pricePerHour: number; deprecated?: boolean; geoRegions?: { geoRegionName: string; computeStatus: string }[]; quota?: { maxAccelerators: number; usedAccelerators: number } }
/** What the Hub is asked, exactly as its own library writes it. */
export function request(p: Plan, m: Machine, namespace: string): Record<string, unknown> {
  const e = ENGINES[p.engine];
  const image = !e.key ? { huggingface: {} } : { [e.key]: { url: p.url.trim(), ...(p.port ? { port: Number(p.port) } : {}), ...(p.health ? { healthRoute: p.health } : {}), ...(p.tensor > 1 && /vllm|sglang/.test(p.engine) ? { tensorParallelSize: p.tensor } : {}), ...(p.data > 1 && p.engine === 'vllm' ? { dataParallelSize: p.data } : {}), ...(p.engine === 'custom' && p.user ? { credentials: { username: p.user, ...(p.password ? { password: p.password } : {}) } } : {}) } };
  return {
    namespace, name: p.name, type: p.who, 'model.repository': p.repo.trim(), 'model.framework': e.key ? 'custom' : 'pytorch', 'model.image': JSON.stringify(image), ...(p.revision ? { 'model.revision': p.revision } : {}), ...(p.task ? { 'model.task': p.task } : {}),
    'compute.accelerator': m.accelerator, 'compute.instanceType': m.instanceType, 'compute.instanceSize': m.instanceSize, ...(p.region ? { 'compute.geoRegion': p.region } : {}), 'compute.scaling.minReplica': String(p.min), 'compute.scaling.maxReplica': String(Math.max(p.min, p.max, 1)), ...(p.sleep ? { 'compute.scaling.scaleToZeroTimeout': p.sleep } : {}), ...(p.measure && p.threshold ? { [`compute.scaling.measure.${p.measure}`]: p.threshold } : {}),
    ...(p.command.trim() ? { 'model.command': split(p.command).join('\n') } : {}), ...(p.args.trim() ? { 'model.args': split(p.args).join('\n') } : {}), ...(p.vars.trim() ? { 'model.env': p.vars } : {}), ...(p.secrets.trim() ? { 'model.secrets': p.secrets } : {}), ...(p.who === 'private' ? { 'privateService.accountId': p.account.trim(), 'privateService.region': p.accountRegion } : {}),
  };
}
const word = (s: string) => (/^[\w./:=@-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
/** The same thing for a terminal. A secret is named and never written out. */
export function asCommand(p: Plan, m: Machine | undefined, namespace: string): string {
  const e = ENGINES[p.engine], names = (t: string) => t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const l: (string | false | undefined)[] = [`hf endpoints deploy ${p.name || 'NAME'}`, `--repo ${p.repo || 'OWNER/MODEL'}`, `--framework ${e.key ? 'custom' : 'pytorch'}`, m && `--accelerator ${m.accelerator}`, m && `--instance-type ${m.instanceType}`, m && `--instance-size ${m.instanceSize}`, p.region && `--region ${p.region}`, namespace !== me()?.name && `--namespace ${namespace}`, p.task && `--task ${p.task}`, p.revision && `--revision ${word(p.revision)}`,
    `--min-replica ${p.min} --max-replica ${Math.max(p.min, p.max, 1)}`, p.sleep && `--scale-to-zero-timeout ${p.sleep}`, p.measure && p.threshold && `--scaling-metric ${p.measure} --scaling-threshold ${p.threshold}`, e.key && `--custom-image ${word(p.url)}`, e.flag && `--engine ${e.flag}`, e.key && p.port && `--port ${p.port}`, e.key && p.health && `--health-route ${word(p.health)}`, p.tensor > 1 && /vllm|sglang/.test(p.engine) && `--tensor-parallel-size ${p.tensor}`, p.data > 1 && p.engine === 'vllm' && `--data-parallel-size ${p.data}`,
    p.command.trim() && `--container-command ${word(p.command.trim())}`, p.args.trim() && `--container-args ${word(p.args.trim())}`, ...names(p.vars).map((v) => `--env ${word(v)}`), ...names(p.secrets).map((v) => `--secrets ${word(v.split('=')[0])}`), p.who !== 'authenticated' && `--type ${p.who}`];
  return l.filter(Boolean).join(' \\\n  ');
}

let plan = fresh(), way: 'catalog' | 'hand' = 'hand', from = '';
const findReady = newSearch();
const set = (x: Partial<Plan>) => { Object.assign(plan, x); redraw(); };
const pickOne = (label: string, now: string, all: [string, string][], pick: (v: string) => void): TemplateResult => html`<div class="h-choice" role="radiogroup" aria-label=${label}>${all.map(([v, l]) => html`<button role="radio" aria-checked=${String(v === now)} class=${v === now ? 'on' : ''} @click=${() => pick(v)}>${l}</button>`)}</div>`;
const where = (m: Machine, r: string) => m.geoRegions?.find((g) => g.geoRegionName === r)?.computeStatus;
const free = (m: Machine): boolean => !m.geoRegions || (plan.region ? where(m, plan.region) !== 'not_available' && !!where(m, plan.region) : m.geoRegions.some((g) => g.computeStatus !== 'not_available'));
/** Reads a .env file into the box, and leaves what is there. */
function envFile(to: 'vars' | 'secrets'): void {
  const i = document.createElement('input'); i.type = 'file';
  i.onchange = async () => { const f = i.files?.[0]; if (!f || f.size > 200_000) return; const lines = (await f.text()).split(/\r?\n/).map((l) => l.trim().replace(/^export\s+/, '')).filter((l) => /^[A-Za-z_]\w*=/.test(l)).map((l) => l.replace(/=(["'])([\s\S]*)\1$/, '=$2')); set({ [to]: [plan[to].trim(), ...lines].filter(Boolean).join('\n') }); };
  i.click();
}

export function deployView(namespace: string, whose: TemplateResult | typeof nothing, repo = ''): TemplateResult {
  if (repo && repo !== from) { from = repo; plan = fresh(repo); }
  return html`<a class="h-back" href=${at('compute', 'endpoints')}>${icon('arrow_back')}${tp('All endpoints', '全部端點')}</a>
    <div class="row wrap sb"><h2>${tp('Deploy a model', '部署模型')}</h2><span class="row wrap">${pickOne(tp('How to start', '點樣開始'), way, [['catalog', tp('From the catalog', '由目錄揀')], ['hand', tp('By hand', '自己砌')]], (v) => { way = v as typeof way; redraw(); })}</span></div>${whose}
    ${way === 'catalog' ? catalog(namespace) : load(`endpoint-prices:${namespace}`, () => get('endpoints.compute', { namespace }), (r: any) => form(namespace, machines(r)))}`;
}
/** Every machine in the answer, wherever it keeps them. */
export function machines(x: any, into: Machine[] = []): Machine[] {
  if (Array.isArray(x)) for (const y of x) machines(y, into);
  else if (x && typeof x === 'object') { if (x.instanceType && x.instanceSize && typeof x.pricePerHour === 'number') { if (!into.some((m) => m.instanceType === x.instanceType && m.instanceSize === x.instanceSize)) into.push({ accelerator: /^(nvidia|gpu)/i.test(x.instanceType) ? 'gpu' : /inf|neuron/i.test(x.instanceType) ? 'neuron' : 'cpu', ...x }); } else for (const y of Object.values(x)) machines(y, into); }
  return into;
}
function catalog(namespace: string): TemplateResult {
  return load('endpoint-catalog', () => get<any>('endpoints.catalog'), (r) => {
    const all: any[] = r.items ?? r ?? [], found = filterBy(findReady, all, (x) => `${x.repoId} ${x.task} ${x.license} ${(x.recipes ?? []).map((y: any) => y.engineType).join(' ')}`, redraw).items;
    return html`<p class="muted">${tp('Hugging Face tested each of these: the machine and the program are already chosen.', '呢啲 Hugging Face 都試過，用咩機同程式已經揀好。')}</p>${searchBox({ label: tp('Search the catalog', '搵目錄'), state: findReady, onChange: redraw, id: 'catalog-search' })}
      <ul class="h-grid wide">${found.slice(0, 60).map((x) => html`<li class="card h-form" data-key=${x.repoId}><div class="row"><span class="h-shape type-model">${icon('deployed_code')}</span><span class="f1"><strong><a href=${repoHref('model', x.repoId)}>${x.repoId}</a></strong><small class="muted">${[x.task, x.license].filter(Boolean).join(', ')}</small></span></div>
        ${(x.recipes ?? []).map((y: any) => html`<div class="row wrap sb"><span class="labels"><span class="label-chip lead">${y.engineType}</span><span class="label-chip">${y.defaultInstance ?? y.accelerator}</span>${y.customLabel ? html`<span class="label-chip">${y.customLabel}</span>` : nothing}${y.ggufFile ? html`<span class="label-chip">${y.ggufFile}</span>` : nothing}</span>${btn(tp('Start it', '開佢'), async () => { const a = await act('endpoint.ready', { recipe_id: y.publicId, namespace, 'config.name': nameFor(x.repoId) }); if (a) { refresh(`endpoints:${namespace}`, true); location.hash = at('compute', 'endpoints'); } }, { kind: 'tonal', icon: 'play_arrow' })}</div>`)}</li>`)}</ul>${found.length > 60 ? html`<p class="muted">${say`${found.length - 60} more, search to find them`}</p>` : !found.length ? html`<p class="muted">${tp('Nothing in the catalog matches.', '目錄冇啱嘅嘢。')}</p>` : nothing}`;
  });
}

const TASKS = ['text-generation', 'image-text-to-text', 'text-to-image', 'feature-extraction', 'sentence-similarity', 'text-ranking', 'automatic-speech-recognition', 'text-to-speech', 'text-classification', 'token-classification', 'zero-shot-classification', 'question-answering', 'summarization', 'translation', 'fill-mask', 'image-classification', 'object-detection', 'image-segmentation', 'custom'];
function form(namespace: string, all: Machine[]): TemplateResult {
  const p = plan, e = ENGINES[p.engine], kinds = [...new Set(all.map((m) => m.accelerator))], list = all.filter((m) => m.accelerator === p.accelerator && !m.deprecated).sort((a, b) => a.pricePerHour - b.pricePerHour);
  const id = (m: Machine) => `${m.instanceType} ${m.instanceSize}`, m = list.find((x) => id(x) === p.hardware && free(x)), most = Math.max(p.min, p.max, 1);
  const why = !/^[\w.-]+\/[\w.-]+$/.test(p.repo.trim()) ? tp('Say which model, as owner/name.', '寫明邊個模型，格式係擁有人/名。') : !/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])$/.test(p.name) ? tp('The name takes small letters, digits and dashes, up to 32.', '個名只可以用細楷字母、數字同橫線，最多 32 個。') : !m ? tp('Choose the hardware.', '揀硬件。') : e.key && !p.url.trim() ? tp('Give the address of the container.', '寫低容器地址。') : p.password && !p.user ? tp('A registry password needs its user name.', '登記處密碼要有用戶名。') : p.measure && !(Number(p.threshold) > 0) ? tp('Say at how many it adds a copy.', '寫明去到幾多先加多份。') : p.who === 'private' && !/^\d{12}$/.test(p.account.trim()) ? tp('Private needs the 12 digits of your AWS account.', '私人要填 AWS 帳戶嘅 12 個數字。') : '';
  const go = async () => { const r = await act('endpoint.create', request(p, m!, namespace)); if (r) { const name = p.name; plan = fresh(); from = ''; refresh(`endpoints:${namespace}`, true); location.hash = at('compute', 'endpoints', name); } };
  return html`<div class="h-panels wide">
    <section class="card h-form"><h2>${icon('deployed_code')}${say('Model')}</h2>${textField(say('Repository'), p.repo, (v) => set({ repo: v, ...(p.named ? {} : { name: nameFor(v) }) }), { id: 'ep-repo', placeholder: 'owner/model' })}${textField(tp('Endpoint name', '端點個名'), p.name, (v) => set({ name: v.trim(), named: true }), { id: 'ep-name' })}
      <div class="h-two">${textField(say('Version'), p.revision, (v) => set({ revision: v.trim() }), { id: 'ep-revision', placeholder: 'main' })}${select(tp('Task', '任務'), p.task, TASKS.map((t): [string, string] => [t, t]), (v) => set({ task: v }), 'ep-task')}</div></section>
    <section class="card h-form"><h2>${icon('settings')}${tp('Engine', '引擎')}</h2>${pickOne(tp('Engine', '引擎'), p.engine, Object.entries(ENGINES).map(([k, x]) => [k, k === 'custom' ? tp('Custom', '自訂') : x.label]), (v) => set({ engine: v, url: ENGINES[v].url ?? '', port: ENGINES[v].port ?? '', health: ENGINES[v].health ?? '' }))}<p class="muted">${tp(...e.about)}</p>
      ${/vllm|sglang/.test(p.engine) ? slider(`${tp('Split the model across GPUs', '將模型分去幾多個 GPU')}: ${p.tensor}`, p.tensor, 1, 8, 1, (v) => set({ tensor: v }), 'ep-tensor') : nothing}${p.engine === 'vllm' ? slider(`${tp('Copies per machine', '每部機幾多份')}: ${p.data}`, p.data, 1, 8, 1, (v) => set({ data: v }), 'ep-data') : nothing}
      ${e.key ? html`${textField(tp('Container address', '容器地址'), p.url, (v) => set({ url: v }), { id: 'ep-url', supporting: p.engine === 'custom' ? '' : tp('A fixed version starts the same way every time.', '用固定版本，每次都一樣咁開。') })}<div class="h-two">${textField(tp('Health route', '健康檢查路徑'), p.health, (v) => set({ health: v.trim() }), { id: 'ep-health' })}${textField(tp('Port', '埠'), p.port, (v) => set({ port: v.replace(/\D/g, '') }), { id: 'ep-port' })}</div>` : nothing}
      ${textField(tp('Command', '指令'), p.command, (v) => set({ command: v }), { id: 'ep-command', placeholder: tp('Leave empty for the usual one', '留空就用平時嗰個') })}${textField(tp('Arguments', '參數'), p.args, (v) => set({ args: v }), { id: 'ep-args', placeholder: '--max-model-len 32768' })}
      ${p.engine === 'custom' ? html`<div class="h-two">${textField(tp('Registry user', '登記處用戶'), p.user, (v) => set({ user: v }), { id: 'ep-user' })}${textField(tp('Registry password', '登記處密碼'), p.password, (v) => set({ password: v }), { id: 'ep-password', type: 'password' })}</div>` : nothing}</section>
    <section class="card h-form"><h2>${icon('memory')}${say('Hardware')}</h2><div class="h-two">${select(tp('Region', '地區'), p.region, [['', tp('Any', '邊度都得')], ['us', tp('United States', '美國')], ['eu', tp('Europe', '歐洲')]], (v) => set({ region: v }), 'ep-region')}</div>${pickOne(say('Hardware'), p.accelerator, kinds.map((k) => [k, k.toUpperCase()]), (v) => set({ accelerator: v, hardware: '' }))}
      ${list.length ? html`<ul class="h-pick" role="radiogroup" aria-label=${say('Hardware')}>${list.map((x) => { const ok = free(x), few = (p.region ? where(x, p.region) : undefined) === 'low_availability'; return html`<li><button role="radio" aria-checked=${String(x === m)} class=${x === m ? 'on' : ''} ?disabled=${!ok} @click=${() => set({ hardware: id(x) })}><span class="f1"><strong>${x.architecture ?? x.instanceType} ${x.instanceSize}</strong><small>${[x.gpuMemoryGb ? `${x.gpuMemoryGb} GB` : x.accelerator === 'cpu' && x.numCpus ? tp(`${x.numCpus} processors, ${x.memoryGb} GB`, `${x.numCpus} 個處理器，${x.memoryGb} GB`) : '', !ok ? tp('none free there now', '嗰度而家冇') : few ? tp('few left', '剩好少') : ''].filter(Boolean).join(', ')}</small></span><span>${money(x.pricePerHour)}</span></button></li>`; })}</ul><p class="muted">${tp('For one copy, an hour. Hugging Face’s own price just now.', '一份一個鐘計，係 Hugging Face 而家嘅價錢。')}</p>` : html`<p class="muted">${tp('Hugging Face lists none of these.', 'Hugging Face 冇列出呢類。')}</p>`}</section>
    <section class="card h-form"><h2>${icon('stacks')}${tp('Scaling', '擴縮')}</h2>${slider(`${tp('Fewest copies', '最少幾多份')}: ${p.min}`, p.min, 0, 8, 1, (v) => set({ min: v, max: Math.max(v, p.max), sleep: v ? '' : p.sleep || '15' }), 'ep-min')}${slider(`${tp('Most copies', '最多幾多份')}: ${most}`, most, 1, 8, 1, (v) => set({ max: v, min: Math.min(v, p.min) }), 'ep-max')}
      ${select(tp('Sleep when idle for', '冇人用幾耐就瞓'), p.sleep, [['', tp('Never', '唔瞓')], ...[15, 30, 60, 120, 300].map((n): [string, string] => [String(n), n < 60 ? tp(`${n} minutes`, `${n} 分鐘`) : tp(`${n / 60} hours`, `${n / 60} 個鐘`)])], (v) => set({ sleep: v, ...(v ? { min: 0 } : { min: Math.max(1, p.min) }) }), 'ep-sleep')}
      ${select(tp('Add a copy when', '幾時加多份'), p.measure, [['', tp('Hugging Face decides', 'Hugging Face 決定')], ['pendingRequests', tp('Requests are waiting', '有請求等緊')], ['hardwareUsage', tp('The machine is busy', '部機好忙')]], (v) => set({ measure: v, threshold: v === 'pendingRequests' ? '1.5' : v ? '80' : '' }), 'ep-measure')}${p.measure ? textField(p.measure === 'pendingRequests' ? tp('Waiting for each copy', '每份等緊幾多個') : tp('Percent in use', '用緊百分之幾'), p.threshold, (v) => set({ threshold: v }), { type: 'number', id: 'ep-threshold' }) : nothing}</section>
    <section class="card h-form"><h2>${icon('key')}${tp('Secrets and variables', '秘密同變數')}</h2>${textField(tp('Variables, one NAME=value on each line', '變數，每行一個 NAME=value'), p.vars, (v) => set({ vars: v }), { multiline: true, rows: 2, id: 'ep-vars' })}${textField(tp('Secrets, one NAME=value on each line', '秘密，每行一個 NAME=value'), p.secrets, (v) => set({ secrets: v }), { multiline: true, rows: 2, id: 'ep-secrets' })}<p class="muted">${tp('Secrets are sent once and are not kept in this app.', '秘密只會送一次，呢個 app 唔會留。')}</p><div class="row wrap">${btn(tp('Variables from a .env file', '由 .env 檔讀變數'), () => envFile('vars'), { kind: 'text' })}${btn(tp('Secrets from a .env file', '由 .env 檔讀秘密'), () => envFile('secrets'), { kind: 'text' })}</div></section>
    <section class="card h-form"><h2>${icon('lock')}${tp('Who can call it', '邊個叫得佢')}</h2><ul class="h-pick" role="radiogroup" aria-label=${tp('Who can call it', '邊個叫得佢')}>${([['authenticated', tp('Authenticated', '要登入'), tp('Anyone with a Hugging Face token that may use it', '有權用嘅 Hugging Face token')], ['public', say('Public'), tp('Anyone with the address, and you pay', '有地址就用得，你畀錢')], ['private', say('Private'), tp('Only through AWS PrivateLink', '淨係行 AWS PrivateLink')]] as const).map(([v, l, x]) => html`<li><button role="radio" aria-checked=${String(p.who === v)} class=${p.who === v ? 'on' : ''} @click=${() => set({ who: v })}><span class="f1"><strong>${l}</strong><small>${x}</small></span></button></li>`)}</ul>${p.who === 'private' ? html`<div class="h-two">${textField(tp('AWS account', 'AWS 帳戶'), p.account, (v) => set({ account: v }), { id: 'ep-account' })}${select(tp('Its region', '佢嘅地區'), p.accountRegion, [['us-east-1', 'us-east-1'], ['eu-west-1', 'eu-west-1']], (v) => set({ accountRegion: v }), 'ep-account-region')}</div>` : nothing}</section>
    <section class="card h-form h-cost"><h2>${icon('payments')}${tp('What it costs', '要幾多錢')}</h2>${m ? html`<p class="h-big">${money(m.pricePerHour)}</p><p>${tp('an hour for each copy that is awake', '每份醒住嘅每個鐘')}</p><dl class="h-facts">${([[tp('Asleep', '瞓緊'), money(0)], ...(most > 1 ? [[tp(`${most} copies`, `${most} 份`), tp(`${money(m.pricePerHour * most)} an hour`, `每個鐘 ${money(m.pricePerHour * most)}`)]] : []), [tp('All month, one copy', '成個月，一份'), `$${Math.round(m.pricePerHour * 730).toLocaleString('en')}`]] as [string, string][]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : html`<p>${tp('Choose the hardware to see it.', '揀咗硬件就睇到。')}</p>`}
      ${btn(tp('Create endpoint', '開端點'), () => void go(), { icon: 'rocket_launch', important: true, disabled: !!why, why })}<p class="muted">${tp('Billing starts when the first copy is up.', '第一份開咗先開始計錢。')}</p></section>
    <section class="card h-form"><h2>${icon('terminal')}${tp('As a command', '寫做指令')}</h2>${code(asCommand(p, m, namespace), 'deploy.sh')}<p class="muted">${tp('Secrets are named only. The program reads them from your environment.', '秘密淨係寫個名，程式會喺你嘅環境度讀。')}</p></section></div>`;
}

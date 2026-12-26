// Work that runs on Hugging Face's machines: jobs, schedules, endpoints, buckets and webhooks.
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, select, textField } from '../c';
import { t, tp } from '../i18n';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { openWeb } from './paper';
import { runList, startProgram } from './programs';
import { load, redraw, refresh } from '../load';
import { card, empty, idChip, pageHeader, when } from '../views/parts';
import { copy, toast } from '../ui';
import { get, hub, WHY_NO_HUB } from './api';
import { at, bytes, duration, money, repoHref } from './format';
import { act, code, openAction } from './form';
import { me, namespaces } from './state';
import { follow, logView } from './space';

let space = '';
const ns = (): string => (namespaces().includes(space) ? space : me()?.name ?? '');
const whose = () => (namespaces().length > 1 ? select(say('Whose'), ns(), namespaces().map((n): [string, string] => [n, n]), (v) => { space = v; redraw(); }, 'compute-namespace') : nothing);
const stage = (s: string) => html`<span class="badge state-${String(s).toLowerCase()}">${String(s).replace(/_/g, ' ').toLowerCase()}</span>`;

/** Ready-made starts for the job form. */
const STARTS: { title: string; about: string; icon: string; values: Record<string, unknown> }[] = [
  { title: 'Run a Python script', about: 'A few lines in a clean machine', icon: 'code', values: { dockerImage: 'python:3.12', command: 'python\n-c\nprint("Hello from Hugging Face")', flavor: 'cpu-basic' } },
  { title: 'Fine-tune a language model', about: 'TRL supervised training, saved to your account', icon: 'model_training', values: { dockerImage: 'ghcr.io/astral-sh/uv:python3.12-bookworm', command: 'uv\nrun\nhttps://raw.githubusercontent.com/huggingface/trl/main/trl/scripts/sft.py\n--model_name_or_path\nQwen/Qwen2-0.5B\n--dataset_name\ntrl-lib/Capybara\n--output_dir\nmy-model\n--push_to_hub', flavor: 't4-small', timeoutSeconds: '7200', secrets: 'HF_TOKEN=' } },
  { title: 'Measure a model', about: 'Runs a benchmark with lighteval', icon: 'speed', values: { dockerImage: 'ghcr.io/astral-sh/uv:python3.12-bookworm', command: 'uvx\n--from\nlighteval[extended_tasks]==0.13.0\n--with\nhuggingface_hub<2\nlighteval\naccelerate\nmodel_name=Qwen/Qwen2-0.5B\ntruthfulqa:mc|0', flavor: 't4-small', timeoutSeconds: '3600' } },
  { title: 'Run a container', about: 'Any image, any command', icon: 'deployed_code', values: { flavor: 'cpu-basic' } },
];

const ON = ['RUNNING', 'SCHEDULING', 'UPDATING'];
const lasted = (j: any): number | undefined => { const from = Date.parse(j.startedAt ?? j.createdAt), to = ON.includes(j.status?.stage) ? Date.now() : Date.parse(j.finishedAt ?? j.updatedAt ?? ''); return to > from ? to - from : undefined; };
const findJob = newSearch();
let onlyJobs = '';
/** The jobs with their numbers on top, a search and what can be done with each. */
function jobTable(l: any[], key: string): TemplateResult {
  const of = (...s: string[]) => l.filter((j) => s.includes(String(j.status?.stage))).length, good = of('COMPLETED'), ended = l.filter((j) => !ON.includes(j.status?.stage)).length, time = l.reduce((n, j) => n + (lasted(j) ?? 0), 0);
  const found = filterBy(findJob, onlyJobs ? l.filter((j) => j.status?.stage === onlyJobs) : l, (j) => `${j.dockerImage ?? ''} ${j.spaceId ?? ''} ${(j.command ?? []).join(' ')} ${j.flavor} ${Object.entries(j.labels ?? {}).flat().join(' ')}`, redraw);
  const again = () => refresh(key, true);
  return html`<div class="h-numbers"><div class="card ${of(...ON) ? 'h-live' : ''}"><small>${tp('Running now', '而家行緊')}</small><strong>${of(...ON)}</strong></div><div class="card"><small>${tp('Finished well', '順利完成')}</small><strong>${tp(`${good} of ${ended}`, `${ended} 個入面 ${good} 個`)}</strong></div>${time ? html`<div class="card"><small>${tp('Time used by these', '呢啲用咗')}</small><strong>${duration(time)}</strong></div>` : nothing}</div>
    ${card(html`<div class="row wrap h-find">${searchBox({ label: tp('Search by image, command or label', '用映像、指令或者標籤搵'), state: findJob, onChange: redraw, id: 'job-search' })}${select(tp('State', '狀態'), onlyJobs, [['', say('All')], ...[...new Set(l.map((j) => String(j.status?.stage)))].map((s): [string, string] => [s, s.replace(/_/g, ' ').toLowerCase()])], (v) => { onlyJobs = v; redraw(); }, 'job-state')}</div>
      ${found.items.length ? html`<div class="h-table"><table><thead><tr>${[tp('Job', '工作'), tp('State', '狀態'), say('Hardware'), tp('Time', '時間'), say('Labels')].map((x) => html`<th scope="col">${x}</th>`)}<th></th></tr></thead><tbody>${found.items.map((j) => html`<tr data-key=${j.id}><td><a href=${at('compute', 'jobs', ns(), j.id)}><strong>${j.dockerImage ?? j.spaceId ?? j.id}</strong></a><br><small class="muted">${(j.command ?? []).join(' ').slice(0, 90)}</small></td><td>${stage(j.status?.stage)}</td><td>${j.flavor}</td><td>${lasted(j) ? duration(lasted(j)!) : nothing} <small class="muted">${when(j.createdAt)}</small></td><td>${Object.entries(j.labels ?? {}).map(([a, b]) => html`<span class="label-chip">${a}${b ? `=${b}` : ''}</span>`)}</td>
        <td class="h-acts">${ON.includes(j.status?.stage) ? iconBtn('stop', `${say('Stop it')}: ${j.id}`, async () => { if (await act('job.cancel', { namespace: ns(), job_id: j.id })) again(); }) : iconBtn('replay', `${say('Run it again')}: ${j.id}`, async () => { if (await act('job.rerun', { namespace: ns(), job_id: j.id })) again(); })}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">${say('Nothing matches.')}</p>`}`)}`;
}
function jobs(params: string[]): TemplateResult {
  if (params[0]) return job(params[0], params[1] ?? '');
  const key = `jobs:${ns()}`;
  return html`<div class="row wrap">${whose()}${btn(say('Run a job'), () => openAction('job.run', { namespace: ns(), flavor: 'cpu-basic' }, { done: () => refresh(key) }), { icon: 'play_arrow', important: true })}${iconBtn('refresh', say('Look again'), () => refresh(key, true))}</div>
    <h2>${say('Start from')}</h2><ul class="h-grid small">${STARTS.map((s) => html`<li class="h-card"><button @click=${() => openAction('job.run', { namespace: ns(), ...s.values }, { title: say(s.title), done: () => refresh(key) })}><span class="row"><span class="h-shape">${icon(s.icon)}</span><strong>${say(s.title)}</strong></span><p>${say(s.about)}</p></button></li>`)}</ul>
    <h2>${say('Your jobs')}</h2>${load(key, () => get<any[]>('jobs.list', { namespace: ns() }), (l) => (l.length ? jobTable(l, key) : empty(say('No jobs yet.'), 'terminal')))}`;
}
function job(namespace: string, id: string): TemplateResult {
  const base = { namespace, job_id: id };
  const key = `job:${id}`;
  return html`<a class="h-back" href=${at('compute', 'jobs')}>${icon('arrow_back')}${say('All jobs')}</a>
    ${load(key, () => get('job.get', base), (j: any) => {
      const on = ['RUNNING', 'SCHEDULING', 'UPDATING'].includes(j.status?.stage);
      return html`${card(html`<div class="row wrap sb"><h2 data-hero>${j.dockerImage ?? j.spaceId}</h2>${stage(j.status?.stage)}</div>${j.status?.message ? html`<p>${j.status.message}</p>` : nothing}<pre class="h-log short">${(j.command ?? []).join(' ')}</pre>
        <dl class="h-facts"><div><dt>${say('Hardware')}</dt><dd>${j.flavor}</dd></div><div><dt>${say('Started')}</dt><dd>${when(j.createdAt)}</dd></div>${j.timeoutSeconds ?? j.timeout ? html`<div><dt>${say('Stops after')}</dt><dd>${duration((j.timeoutSeconds ?? j.timeout) * 1000)}</dd></div>` : nothing}</dl>${idChip(id, 'Id')}
        <div class="row wrap">${/^[\w.-]+\/[\w.-]+$/.test(j.environment?.TRACKIO_SPACE_ID ?? '') ? btn(say('See its curves'), () => { location.hash = at('train', 'runs', j.environment.TRACKIO_SPACE_ID); }, { kind: 'tonal', icon: 'show_chart' }) : nothing}${on ? btn(say('Stop it'), async () => { if (await act('job.cancel', base)) refresh(key); }, { kind: 'tonal', icon: 'stop' }) : nothing}${btn(say('Run it again'), async () => { if (await act('job.rerun', base)) { refresh('jobs:'); location.hash = at('compute', 'jobs'); } }, { kind: 'tonal', icon: 'replay' })}${btn(say('Labels'), () => openAction('job.labels', { ...base, labels: Object.entries(j.labels ?? {}).map(([k, v]) => `${k}=${v}`).join('\n') }, { hidden: ['namespace', 'job_id'], done: () => refresh(key) }), { kind: 'text' })}${iconBtn('refresh', say('Look again'), () => refresh(key, true))}</div>`)}
        ${card(html`<div class="row wrap sb"><h2>${say('Output')}</h2><span class="row wrap">${btn(say('Follow'), () => follow(key, { kind: 'job-logs', namespace, id }), { kind: 'tonal', icon: 'terminal' })}${btn(say('Processor and memory'), () => follow(key, { kind: 'job-metrics', namespace, id }), { kind: 'text' })}</span></div>${logView(key)}`)}`;
    })}`;
}
function schedules(): TemplateResult {
  const key = `schedules:${ns()}`, again = () => refresh(key);
  return html`<div class="row wrap">${whose()}${btn(say('New schedule'), () => openAction('schedule.create', { namespace: ns(), schedule: '@daily', 'jobSpec.dockerImage': 'python:3.12', 'jobSpec.command': 'python\n-c\nprint("Good morning")', 'jobSpec.flavor': 'cpu-basic' }, { done: again, about: say('Use @hourly, @daily, @weekly, @monthly or five fields like 0 9 * * 1.') }), { icon: 'add', important: true })}</div>
    ${load(key, () => get<any[]>('schedules.list', { namespace: ns() }), (l) => (l.length ? html`<ul class="h-rows">${l.map((s) => { const base = { namespace: ns(), schedule_id: s.id }; return html`<li data-key=${s.id}>${icon('schedule')}<span class="f1"><strong>${s.schedule}</strong><small class="muted">${s.jobSpec?.dockerImage ?? s.jobSpec?.spaceId} ${s.status?.nextJobRunAt ? html`${say('next')} ${when(s.status.nextJobRunAt)}` : nothing}</small></span>${s.suspend ? html`<span class="badge">${say('Paused')}</span>` : nothing}
      ${iconBtn('play_arrow', say('Run it now'), async () => { if (await act('schedule.run', base)) again(); })}${s.suspend ? iconBtn('resume', say('Go on'), async () => { if (await act('schedule.resume', base)) again(); }) : iconBtn('pause', say('Pause'), async () => { if (await act('schedule.suspend', base)) again(); })}${iconBtn('edit', say('Change the time'), () => openAction('schedule.change', { ...base, schedule: s.schedule }, { hidden: ['namespace', 'schedule_id'], done: again }))}${iconBtn('delete', say('Delete'), async () => { if (await act('schedule.delete', base)) again(); })}</li>`; })}</ul>` : empty(say('Nothing is planned.'), 'schedule')))}`;
}
function endpoints(): TemplateResult {
  const key = `endpoints:${ns()}`, again = () => refresh(key, true);
  return html`<div class="row wrap">${whose()}${btn(say('New endpoint'), () => openAction('endpoint.create', { namespace: ns(), type: 'protected', 'provider.vendor': 'aws', 'provider.region': 'us-east-1', 'compute.accelerator': 'gpu', 'compute.instanceType': 'nvidia-a10g', 'compute.instanceSize': 'x1', 'compute.scaling.minReplica': '0', 'compute.scaling.maxReplica': '1', 'compute.scaling.scaleToZeroTimeout': '15', 'model.framework': 'pytorch', 'model.repository': '', 'model.task': 'text-generation', 'model.image': '{ "huggingface": {} }' }, { done: again }), { icon: 'add', important: true })}${iconBtn('refresh', say('Look again'), again)}</div>
    ${load(key, () => get('endpoints.list', { namespace: ns() }), (r: any) => ((r.items ?? []).length ? html`<ul class="h-stack">${r.items.map((e: any) => { const base = { namespace: ns(), name: e.name }; const s = e.status?.state; return html`<li class="card" data-key=${e.name}><div class="row"><span class="h-shape">${icon('dns')}</span><span class="f1"><strong>${e.name}</strong><small class="muted">${e.model?.repository ? html`<a href=${repoHref('model', e.model.repository)}>${e.model.repository}</a>, ` : nothing}${e.compute?.instanceType} ${e.compute?.instanceSize}, ${e.provider?.vendor} ${e.provider?.region}</small></span>${stage(s)}</div>${e.status?.message ? html`<p class="muted">${e.status.message}</p>` : nothing}
      ${e.status?.url ? html`<p><button class="id-chip" @click=${() => copy(e.status.url, 'Address')}>${icon('content_copy')}<code>${e.status.url}</code></button></p>` : nothing}
      <div class="row wrap">${e.status?.url && /text|conversational|image-text/.test(e.model?.task ?? '') ? btn(say('Chat with it'), () => { location.hash = at('chat', 'local', e.status.url, e.model.repository); }, { icon: 'forum', kind: 'tonal' }) : nothing}${s === 'paused' ? btn(say('Go on'), async () => { if (await act('endpoint.resume', base)) again(); }, { kind: 'tonal', icon: 'play_arrow' }) : btn(say('Pause'), async () => { if (await act('endpoint.pause', base)) again(); }, { kind: 'tonal', icon: 'pause' })}${s !== 'paused' ? btn(say('Scale to zero'), async () => { if (await act('endpoint.zero', base)) again(); }, { kind: 'text' }) : nothing}
      ${btn(say('Change'), () => openAction('endpoint.update', { ...base, 'compute.accelerator': e.compute?.accelerator, 'compute.instanceType': e.compute?.instanceType, 'compute.instanceSize': e.compute?.instanceSize, 'compute.scaling.minReplica': String(e.compute?.scaling?.minReplica ?? 0), 'compute.scaling.maxReplica': String(e.compute?.scaling?.maxReplica ?? 1) }, { hidden: ['namespace', 'name'], done: again }), { kind: 'text' })}${btn(say('Delete'), async () => { if (await act('endpoint.delete', base)) again(); }, { kind: 'text', icon: 'delete' })}</div></li>`; })}</ul>` : empty(say('No endpoints yet. An endpoint is a machine of your own that keeps one model running.'), 'dns')))}`;
}

function buckets(params: string[]): TemplateResult {
  if (params[0]) {
    const id = params[0], prefix = params[1] ?? '';
    const again = () => refresh(`bucket:${id}`);
    return html`<a class="h-back" href=${at('compute', 'buckets')}>${icon('arrow_back')}${say('All buckets')}</a>${load(`bucket:${id}`, () => get('bucket.get', { bucket_id: id }), (b: any) => card(html`<div class="row wrap sb"><h2 data-hero>${id}</h2><span class="badge">${b.private ? say('Private') : say('Public')}</span></div>${b.description ? html`<p>${b.description}</p>` : nothing}<p class="muted">${say`${b.totalFiles ?? 0} files, ${bytes(b.size)}`}</p><div class="row wrap">${btn(say('Settings'), () => openAction('bucket.settings', { bucket_id: id, private: String(!!b.private), description: b.description }, { hidden: ['bucket_id'], done: again }), { kind: 'tonal' })}${btn(say('Delete'), async () => { if (await act('bucket.delete', { bucket_id: id })) location.hash = at('compute', 'buckets'); }, { kind: 'text', icon: 'delete' })}</div>`))}
      ${load(`bucket:${id}:tree:${prefix}`, () => get<any[]>('bucket.tree', { bucket_id: id, prefix }), (l) => (l.length ? html`<ul class="h-rows">${prefix ? html`<li>${icon('arrow_upward')}<a href=${at('compute', 'buckets', id, prefix.split('/').slice(0, -1).join('/'))}>${say('Up')}</a></li>` : nothing}${l.map((f) => html`<li>${icon(f.type === 'directory' ? 'folder' : 'draft')}<span class="f1">${f.type === 'directory' ? html`<a href=${at('compute', 'buckets', id, f.path)}>${f.path}</a>` : f.path}</span><small>${bytes(f.size)}</small></li>`)}</ul>` : empty(say('This folder is empty.'), 'folder_open')))}`;
  }
  const key = `buckets:${ns()}`;
  return html`<div class="row wrap">${whose()}${btn(say('New bucket'), () => openAction('bucket.create', { bucket_id: `${ns()}/`, visibility: 'private' }, { done: () => refresh(key) }), { icon: 'add', important: true })}</div>
    ${load(key, () => get<any[]>('buckets.list', { namespace: ns() }), (l) => (l.length ? html`<ul class="h-rows">${l.map((b) => html`<li data-key=${b.id}>${icon('inventory_2')}<a class="f1" href=${at('compute', 'buckets', b.id)}><strong>${b.id}</strong><small class="muted">${say`${b.totalFiles ?? 0} files`}</small></a><small>${bytes(b.size)}</small>${b.private ? icon('lock') : nothing}</li>`)}</ul>` : empty(say('No buckets yet. A bucket stores files that change often.'), 'inventory_2')))}`;
}
// Containers: Hugging Face's own registry, used with the hf command or with Docker
const box = { name: '', tag: 'v1', from: '' };
const REGISTRY = 'cr.hf.co';
export const containerLines = (id: string, tag: string, from: string): [string, string][] => {
  const image = `${REGISTRY}/${id}:${tag || 'latest'}`;
  return [[say('Sign in once'), `docker login ${REGISTRY} -u ${me()?.name ?? 'name'}`], [say('Build and send'), `hf containers build -t ${image} .`], [say('Send one you have'), `docker tag ${id.split('/').pop()} ${image}\ndocker push ${image}`], [say('Fetch and start'), `docker run --rm ${image}`], ...(from.trim() ? [[say('Copy from another place'), `hf containers copy ${from.trim()} ${REGISTRY}/${id}`] as [string, string]] : [])];
};
function containers(): TemplateResult {
  const id = box.name.includes('/') ? box.name.trim() : `${ns()}/${box.name.trim()}`, good = /^[\w.-]+\/[a-z0-9][a-z0-9._-]*$/.test(id);
  const field = (k: keyof typeof box, l: string, o: object) => textField(l, box[k], (v) => { box[k] = v; redraw(); }, { id: `box-${k}`, ...o });
  return html`<div class="h-two-col"><div class="h-main">${card(html`<h2>${say('Containers')}</h2><p>${say('Docker images beside your models, sent and fetched from Hugging Face. Only changed parts travel.')}</p><div class="row wrap">${whose()}</div>
      <div class="h-two">${field('name', say('Name'), { placeholder: 'my-app', supporting: `${REGISTRY}/${id}` })}${field('tag', say('Version'), { placeholder: 'v1' })}</div>${field('from', say('Copy from another place'), { placeholder: 'vllm/vllm-openai:v0.11.0' })}
      <div class="row wrap">${btn(say('Make the repository'), () => openAction('container.create', { container_id: id, private: true }, { done: () => toast(say('It is ready for your first image.')) }), { icon: 'add', important: true, disabled: !good, why: say('Use small letters, numbers, dots and dashes') })}${btn(say('Resource group'), () => openAction('container.group', { container_id: id }, {}), { kind: 'text', disabled: !good })}${openWeb(good ? `containers/${id}` : 'containers', say('See the images on the website'))}</div>
      <p class="muted">${say('Turn on container repositories in your settings on the website first.')} ${openWeb('settings/account#container-repos', say('Open that setting'))}</p>`)}
    ${good ? card(html`<h2>${say('Commands')}</h2>${containerLines(id, box.tag.trim(), box.from).map(([l, x]) => html`<h3>${l}</h3>${code(x, 'a.sh')}<div class="row">${btn(t('action.copy'), () => void copy(x, 'Command'), { kind: 'tonal', icon: 'content_copy' })}</div>`)}`) : nothing}</div>
    <div class="h-side">${card(html`<h2>${say('The hf command for containers')}</h2><p class="muted">${say('It sends less than Docker does. It needs Docker, on Linux or macOS.')}</p>${btn(say('Add it to hf'), () => void startProgram({ kind: 'hf', args: ['extensions', 'install', 'hf-containers'], title: say('Add hf containers'), place: 'containers' }), { kind: 'tonal', icon: 'extension' })}${runList('containers')}`)}</div></div>`;
}

function webhooks(): TemplateResult {
  const again = () => refresh('webhooks');
  return html`<div class="row wrap">${btn(say('New webhook'), () => openAction('webhook.create', { url: 'https://', watched: JSON.stringify([{ type: 'user', name: me()?.name }]), domains: 'repo' }, { done: again, about: say('Hugging Face calls this address whenever something you watch changes.') }), { icon: 'add', important: true })}</div>
    ${load('webhooks', () => get<any[]>('webhooks.list'), (l) => (l.length ? html`<ul class="h-rows">${l.map((w) => html`<li data-key=${w.id}>${icon('webhook')}<span class="f1"><strong>${w.url ?? w.job?.dockerImage}</strong><small class="muted">${(w.watched ?? []).map((x: any) => `${x.type} ${x.name}`).join(', ')}</small></span>${w.disabled ? html`<span class="badge">${say('Off')}</span>` : nothing}${iconBtn(w.disabled ? 'toggle_off' : 'toggle_on', w.disabled ? say('Turn on') : say('Turn off'), async () => { if (await act(w.disabled ? 'webhook.enable' : 'webhook.disable', { webhook_id: w.id })) again(); })}${iconBtn('edit', say('Change'), () => openAction('webhook.update', { webhook_id: w.id, url: w.url, watched: JSON.stringify(w.watched), domains: (w.domains ?? []).join('\n') }, { hidden: ['webhook_id'], done: again }))}${iconBtn('delete', say('Delete'), async () => { if (await act('webhook.delete', { webhook_id: w.id })) again(); })}</li>`)}</ul>` : empty(say('No webhooks yet.'), 'webhook')))}`;
}
function hardware(): TemplateResult {
  return load('job-hardware', () => get<any[]>('jobs.hardware'), (l) => html`<div class="h-table"><table><thead><tr>${[say('Name'), say('Processor'), say('Memory'), say('Graphics card'), say('An hour')].map((x) => html`<th scope="col">${x}</th>`)}<th></th></tr></thead><tbody>${l.map((h) => html`<tr><td><strong>${h.prettyName}</strong><br><code>${h.name}</code></td><td>${h.cpu}</td><td>${h.ram}</td><td>${h.accelerator ? `${h.accelerator.quantity} × ${h.accelerator.model}, ${h.accelerator.vram}` : say('None')}</td><td>${money(h.unitCostUSD * (h.unitLabel === 'minute' ? 60 : 1))}</td><td>${me() ? btn(say('Use'), () => openAction('job.run', { namespace: ns(), flavor: h.name }), { kind: 'text' }) : nothing}</td></tr>`)}</tbody></table></div>`);
}

export function computeView(params: string[]): TemplateResult {
  const tab = params[0] ?? 'jobs';
  const tabs: [string, string, string][] = [['jobs', say('Jobs'), 'terminal'], ['schedules', say('Schedules'), 'schedule'], ['endpoints', say('Endpoints'), 'dns'], ['buckets', say('Buckets'), 'inventory_2'], ['containers', say('Containers'), 'deployed_code'], ['webhooks', say('Webhooks'), 'webhook'], ['hardware', say('Hardware and prices'), 'memory']];
  const open = tab === 'hardware' || !!me();
  return html`${pageHeader(say('Compute'), say('Machines at Hugging Face that work for you'))}
    <nav class="h-tabs">${tabs.map(([k, l, i]) => html`<a href=${at('compute', k)} class=${k === tab ? 'on' : ''} aria-current=${k === tab ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>
    ${!hub() ? empty(WHY_NO_HUB, 'desktop_windows') : !open ? empty(say('This part works with your account.'), 'account_circle', btn(say('Add an account'), () => void addAccount())) : tab === 'schedules' ? schedules() : tab === 'endpoints' ? endpoints() : tab === 'buckets' ? buckets(params.slice(1)) : tab === 'containers' ? containers() : tab === 'webhooks' ? webhooks() : tab === 'hardware' ? hardware() : jobs(params.slice(1))}`;
}


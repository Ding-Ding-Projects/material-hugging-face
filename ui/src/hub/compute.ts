// Work that runs on Hugging Face's machines: jobs, schedules, endpoints, buckets and webhooks.
import { addAccount } from './account';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, iconBtn, select, textField, toggle } from '../c';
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
import { deployView } from './deploy';
import { me, namespaces } from './state';
import { follow, linesOf, logView, Reading } from './space';
import { liveChart } from '../live-chart';
import { scale } from './lines';
import { behind, Every, fromPlain, nextRuns } from './cron';
import { pathField } from '../pathfield';
import { formatTime } from '../ui';
import { settings } from '../settings';

let space = '';
const ns = (): string => (namespaces().includes(space) ? space : me()?.name ?? '');
const whose = () => (namespaces().length > 1 ? select(say('Whose'), ns(), namespaces().map((n): [string, string] => [n, n]), (v) => { space = v; redraw(); }, 'compute-namespace') : nothing);
const STATES: Record<string, string> = { running: '行緊', scheduling: '排緊隊', updating: '更新緊', completed: '做完', error: '出錯', canceled: '取消咗', cancelled: '取消咗', deleted: '刪咗', paused: '暫停咗', 'scaled to zero': '縮咗做零', initializing: '開緊', pending: '等緊', failed: '失敗', 'update failed': '更新失敗' };
/** The state of a job or an endpoint, as words. One this app does not know keeps its own name. */
const stateWord = (s: unknown): string => { const w = String(s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase(); return STATES[w] ? tp(w, STATES[w]) : w; };
const stage = (s: string) => html`<span class="badge state-${String(s).toLowerCase()}">${stateWord(s)}</span>`;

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
    ${card(html`<div class="row wrap h-find">${searchBox({ label: tp('Search by image, command or label', '用映像、指令或者標籤搵'), state: findJob, onChange: redraw, id: 'job-search' })}${select(tp('State', '狀態'), onlyJobs, [['', say('All')], ...[...new Set(l.map((j) => String(j.status?.stage)))].map((s): [string, string] => [s, stateWord(s)])], (v) => { onlyJobs = v; redraw(); }, 'job-state')}</div>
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
/** What the machine of a job is doing, read every second while the page is open. Nothing is filled in between. */
function machine(key: string): TemplateResult | typeof nothing {
  const got = linesOf(key), l = (got?.lines ?? []) as unknown as Reading[];
  if (!got) return nothing;
  if (l.length < 2) return got.ended ? nothing : html`<p class="muted" role="status">${tp('Waiting for the first readings of the machine.', '等緊部機第一次讀數。')}</p>`;
  const marks = l.slice(-300), last = marks.at(-1)!, gpus = Object.keys(last.gpus ?? {}).sort(), sum = (r: Reading, k: 'memory_used_bytes' | 'memory_total_bytes') => Object.values(r.gpus ?? {}).reduce((n, g) => n + (g[k] ?? 0), 0);
  const one = (name: string, now: string, series: { name: string; values: (number | undefined)[] }[], value: (v: number) => string, top?: number) => html`<section class="card"><h3>${name}</h3><p><strong class="h-big">${now}</strong></p>${liveChart({ marks: marks.map((r) => String(r.at)), series, label: name, value, scale: (v) => (top ? [0, top] : scale(v, true)), place: (m) => formatTime(Number(m), { date: false, seconds: true, zone: false }), placeName: say('Time'), height: 110, newest: last.at, oldAfter: got.ended ? undefined : 8000 })}</section>`;
  const pct = (v: number) => `${Math.round(v)}%`;
  return html`<div class="h-half three">${gpus.length ? html`${one(say('Graphics card'), pct(gpus.reduce((n, g) => n + (last.gpus![g].utilization ?? 0), 0) / gpus.length), gpus.slice(0, 4).map((g, i) => ({ name: gpus.length > 1 ? `${i + 1}` : say('Graphics card'), values: marks.map((r) => r.gpus?.[g]?.utilization) })), pct, 100)}
      ${one(tp('Memory of the graphics card', '顯示卡記憶體'), `${bytes(sum(last, 'memory_used_bytes'))} / ${bytes(sum(last, 'memory_total_bytes'))}`, [{ name: say('Memory'), values: marks.map((r) => sum(r, 'memory_used_bytes')) }], (v) => bytes(v) || '0 B', sum(last, 'memory_total_bytes') || undefined)}` : nothing}
    ${one(say('Processor'), pct(last.cpu_usage_pct ?? 0), [{ name: say('Processor'), values: marks.map((r) => r.cpu_usage_pct) }], pct, 100)}
    ${one(say('Memory'), `${bytes(last.memory_used_bytes)} / ${bytes(last.memory_total_bytes)}`, [{ name: say('Memory'), values: marks.map((r) => r.memory_used_bytes) }], (v) => bytes(v) || '0 B', last.memory_total_bytes)}</div>`;
}
function job(namespace: string, id: string): TemplateResult {
  const base = { namespace, job_id: id };
  const key = `job:${id}`;
  return html`<a class="h-back" href=${at('compute', 'jobs')}>${icon('arrow_back')}${say('All jobs')}</a>
    ${load(key, () => get('job.get', base), (j: any) => {
      const on = ['RUNNING', 'SCHEDULING', 'UPDATING'].includes(j.status?.stage), use = `${key}:machine`;
      if (j.status?.stage === 'RUNNING') queueMicrotask(() => { if (!linesOf(key)) follow(key, { kind: 'job-logs', namespace, id }); if (!linesOf(use)) follow(use, { kind: 'job-metrics', namespace, id }); });
      return html`${card(html`<div class="row wrap sb"><h2 data-hero>${j.dockerImage ?? j.spaceId}</h2>${stage(j.status?.stage)}</div>${j.status?.message ? html`<p>${j.status.message}</p>` : nothing}<pre class="h-log short">${(j.command ?? []).join(' ')}</pre>
        <dl class="h-facts"><div><dt>${say('Hardware')}</dt><dd>${j.flavor}</dd></div><div><dt>${say('Started')}</dt><dd>${when(j.createdAt)}</dd></div>${j.timeoutSeconds ?? j.timeout ? html`<div><dt>${say('Stops after')}</dt><dd>${duration((j.timeoutSeconds ?? j.timeout) * 1000)}</dd></div>` : nothing}</dl>${idChip(id, 'Id')}
        <div class="row wrap">${/^[\w.-]+\/[\w.-]+$/.test(j.environment?.TRACKIO_SPACE_ID ?? '') ? btn(say('See its curves'), () => { location.hash = at('train', 'runs', j.environment.TRACKIO_SPACE_ID); }, { kind: 'tonal', icon: 'show_chart' }) : nothing}${on ? btn(say('Stop it'), async () => { if (await act('job.cancel', base)) refresh(key); }, { kind: 'tonal', icon: 'stop' }) : nothing}${btn(say('Run it again'), async () => { if (await act('job.rerun', base)) { refresh('jobs:'); location.hash = at('compute', 'jobs'); } }, { kind: 'tonal', icon: 'replay' })}${btn(say('Labels'), () => openAction('job.labels', { ...base, labels: Object.entries(j.labels ?? {}).map(([k, v]) => `${k}=${v}`).join('\n') }, { hidden: ['namespace', 'job_id'], done: () => refresh(key) }), { kind: 'text' })}${iconBtn('refresh', say('Look again'), () => refresh(key, true))}</div>`)}
        ${machine(use)}
        ${card(html`<div class="row wrap sb"><h2>${say('Output')}</h2><span class="row wrap">${btn(say('Follow'), () => follow(key, { kind: 'job-logs', namespace, id }), { kind: 'tonal', icon: 'terminal' })}${btn(say('Processor and memory'), () => follow(use, { kind: 'job-metrics', namespace, id }), { kind: 'text' })}</span></div>${logView(key)}`)}`;
    })}`;
}
const plan = { every: 'day' as Every, time: '09:00', day: 1, cron: '', mode: 'plain' as 'plain' | 'cron' };
const DAYS: [string, string][] = [['Sunday', '星期日'], ['Monday', '星期一'], ['Tuesday', '星期二'], ['Wednesday', '星期三'], ['Thursday', '星期四'], ['Friday', '星期五'], ['Saturday', '星期六']];
const planned = (): string => (plan.mode === 'cron' ? plan.cron.trim() : fromPlain(plan.every, plan.time, plan.day, behind(settings.get().timeZone)));
const stamp = (at: number) => formatTime(at, { seconds: false });
function schedules(): TemplateResult {
  const key = `schedules:${ns()}`, again = () => refresh(key), text = planned(), next = nextRuns(text);
  const make = () => openAction('schedule.create', { namespace: ns(), schedule: text, 'jobSpec.dockerImage': 'python:3.12', 'jobSpec.command': 'python\n-c\nprint("Good morning")', 'jobSpec.flavor': 'cpu-basic' }, { done: again, about: say('Use @hourly, @daily, @weekly, @monthly or five fields like 0 9 * * 1.') });
  return html`${namespaces().length > 1 ? html`<div class="row wrap">${whose()}</div>` : nothing}<div class="h-half"><section class="card"><div class="row sb"><h2>${icon('schedule')}${tp('Scheduled jobs', '排咗期嘅工作')}</h2></div>
    ${load(key, () => get<any[]>('schedules.list', { namespace: ns() }), (l) => (l.length ? html`<ul class="h-rows">${l.map((s) => { const base = { namespace: ns(), schedule_id: s.id }, soon = s.suspend ? undefined : s.status?.nextJobRunAt ?? nextRuns(String(s.schedule), 1)?.[0]; return html`<li data-key=${s.id}><span class="h-shape ${s.suspend ? '' : 'tone'}">${icon('schedule')}</span><span class="f1"><strong>${s.jobSpec?.dockerImage ?? s.jobSpec?.spaceId}</strong><small class="muted"><code>${s.schedule}</code>${soon ? html`, ${say('next')} ${stamp(typeof soon === 'number' ? soon : Date.parse(soon))}` : nothing}</small></span>${s.suspend ? html`<span class="badge">${say('Paused')}</span>` : nothing}
      ${iconBtn('play_arrow', say('Run it now'), async () => { if (await act('schedule.run', base)) again(); })}${s.suspend ? iconBtn('resume', say('Go on'), async () => { if (await act('schedule.resume', base)) again(); }) : iconBtn('pause', say('Pause'), async () => { if (await act('schedule.suspend', base)) again(); })}${iconBtn('edit', say('Change the time'), () => openAction('schedule.change', { ...base, schedule: s.schedule }, { hidden: ['namespace', 'schedule_id'], done: again }))}${iconBtn('delete', say('Delete'), async () => { if (await act('schedule.delete', base)) again(); })}</li>`; })}</ul>` : empty(say('Nothing is planned.'), 'schedule')))}</section>
    <section class="card"><h2>${icon('edit_calendar')}${tp('When should it run?', '幾時行？')}</h2>
      <div class="h-kinds slim" role="group" aria-label=${tp('How to say when', '點樣講時間')}>${([['plain', tp('Plain words', '用字揀')], ['cron', tp('Five fields', '五個欄位')]] as const).map(([m, l]) => html`<button class=${plan.mode === m ? 'on' : ''} aria-pressed=${String(plan.mode === m)} @click=${() => { if (m === 'cron' && !plan.cron) plan.cron = text; plan.mode = m; redraw(); }}>${l}</button>`)}</div>
      ${plan.mode === 'plain' ? html`<div class="h-two">${select(tp('Every', '每'), plan.every, [['hour', tp('Hour', '個鐘')], ['day', tp('Day', '日')], ['week', tp('Week', '個禮拜')], ['month', tp('Month', '個月')]], (v) => { plan.every = v as Every; redraw(); }, 'plan-every')}
        ${plan.every === 'week' ? select(tp('On', '喺'), String(plan.day % 7), DAYS.map((d, n): [string, string] => [String(n), tp(d[0], d[1])]), (v) => { plan.day = Number(v); redraw(); }, 'plan-day') : plan.every === 'month' ? select(tp('On day', '喺幾號'), String(Math.max(1, plan.day)), Array.from({ length: 28 }, (_x, n): [string, string] => [String(n + 1), String(n + 1)]), (v) => { plan.day = Number(v); redraw(); }, 'plan-day') : nothing}
        ${textField(tp('At, in the time the app shows', '時間，同個 app 顯示嘅一樣'), plan.time, (v) => { plan.time = v; redraw(); }, { type: 'time', id: 'plan-time' })}</div><p><code>${text}</code> <small class="muted">${tp('This is what Hugging Face gets, in UTC.', '呢個係交俾 Hugging Face 嘅，用 UTC。')}</small></p>`
      : textField(tp('Five fields, in UTC', '五個欄位，用 UTC'), plan.cron, (v) => { plan.cron = v; redraw(); }, { id: 'plan-cron', placeholder: '0 9 * * 1', supporting: tp('Minute, hour, day, month, day of the week', '分、時、日、月、星期幾') })}
      ${next?.length ? html`<dl class="h-facts">${next.map((n, x) => html`<div><dt>${x ? tp('Then', '之後') : tp('Next', '下次')}</dt><dd>${stamp(n)}</dd></div>`)}</dl>` : html`<p class="h-error" role="alert">${next ? tp('No day in the next five years fits this.', '之後五年都冇一日啱。') : tp('That is not a time Hugging Face can read.', 'Hugging Face 睇唔明呢個時間。')}</p>`}
      <div class="row">${btn(say('New schedule'), make, { icon: 'add', important: true, disabled: !next?.length })}</div></section></div>`;
}
/** What an hour of each machine costs, wherever the answer keeps it. */
export function prices(x: unknown, into = new Map<string, number>()): Map<string, number> {
  if (Array.isArray(x)) for (const y of x) prices(y, into);
  else if (x && typeof x === 'object') { const o = x as any; if (o.instanceType && o.instanceSize && typeof o.pricePerHour === 'number') into.set(`${o.instanceType} ${o.instanceSize}`, o.pricePerHour); else for (const y of Object.values(o)) prices(y, into); }
  return into;
}
const findEnd = newSearch();
let onlyEnds = '';
const AWAKE = ['running', 'initializing', 'updating', 'pending'];
const chats = (e: any): boolean => /text|conversational|image-text/.test(e.model?.task ?? '');
function endActs(e: any, again: () => void): TemplateResult {
  const base = { namespace: ns(), name: e.name }, s = e.status?.state;
  return html`${e.status?.url && chats(e) ? btn(say('Chat with it'), () => { location.hash = at('chat', 'local', e.status.url, e.model.repository); }, { icon: 'forum', kind: 'tonal' }) : nothing}${s === 'paused' ? btn(say('Go on'), async () => { if (await act('endpoint.resume', base)) again(); }, { kind: 'tonal', icon: 'play_arrow' }) : btn(say('Pause'), async () => { if (await act('endpoint.pause', base)) again(); }, { kind: 'tonal', icon: 'pause' })}${s !== 'paused' && s !== 'scaledToZero' ? btn(say('Scale to zero'), async () => { if (await act('endpoint.zero', base)) again(); }, { kind: 'text' }) : nothing}
    ${btn(say('Change'), () => openAction('endpoint.update', { ...base, 'compute.accelerator': e.compute?.accelerator, 'compute.instanceType': e.compute?.instanceType, 'compute.instanceSize': e.compute?.instanceSize, 'compute.scaling.minReplica': String(e.compute?.scaling?.minReplica ?? 0), 'compute.scaling.maxReplica': String(e.compute?.scaling?.maxReplica ?? 1) }, { hidden: ['namespace', 'name'], done: again }), { kind: 'text' })}${btn(say('Delete'), async () => { if (await act('endpoint.delete', base)) { again(); location.hash = at('compute', 'endpoints'); } }, { kind: 'text', icon: 'delete' })}`;
}
/** How many copies there may be, changed right here. It goes the way of the Change form and asks first, since copies cost money. */
function copyCount(e: any, which: 'minReplica' | 'maxReplica', again: () => void): TemplateResult {
  const c = e.compute, s = { minReplica: Number(c?.scaling?.minReplica ?? 0), maxReplica: Number(c?.scaling?.maxReplica ?? 1) }, now = s[which], name = which === 'minReplica' ? tp('At least', '最少') : tp('At most', '最多');
  const to = (n: number) => { const x = { ...s, [which]: n }; return n < (which === 'minReplica' ? 0 : 1) || n > 100 || x.minReplica > x.maxReplica ? undefined : x; };
  const step = (n: number, i: string, label: string) => iconBtn(i, label, async () => { const x = to(n)!; if (await act('endpoint.update', { namespace: ns(), name: e.name, 'compute.accelerator': c?.accelerator, 'compute.instanceType': c?.instanceType, 'compute.instanceSize': c?.instanceSize, 'compute.scaling.minReplica': String(x.minReplica), 'compute.scaling.maxReplica': String(x.maxReplica) })) again(); }, !to(n));
  return html`<span class="row" role="group" aria-label=${name}>${step(now - 1, 'remove', tp(`${name}: one fewer`, `${name}：少一份`))}<output aria-live="polite">${now}</output>${step(now + 1, 'add', tp(`${name}: one more`, `${name}：多一份`))}</span>`;
}
/** The facts of one endpoint, with what it costs where Hugging Face says so. */
function endFacts(e: any, again: () => void): TemplateResult {
  const line = (l: string, v: unknown) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`, copies = e.compute?.scaling, now = e.status?.readyReplica ?? 0;
  return html`<dl class="h-facts">${line(say('Hardware'), `${e.compute?.instanceType} ${e.compute?.instanceSize}`)}${line(tp('Where', '喺邊'), `${e.provider?.vendor} ${e.provider?.region}`)}${copies ? html`${line(tp('Copies on now', '而家開緊幾多份'), now)}${line(tp('At least', '最少'), copyCount(e, 'minReplica', again))}${line(tp('At most', '最多'), copyCount(e, 'maxReplica', again))}` : nothing}
    ${load(`endpoint-prices:${ns()}`, () => get('endpoints.compute', { namespace: ns() }), (r) => { const p = prices(r).get(`${e.compute?.instanceType} ${e.compute?.instanceSize}`); return p === undefined ? html`` : line(tp('While it is on', '開住嗰陣'), tp(`${money(p)} an hour each`, `每份每個鐘 ${money(p)}`)); }, () => html``)}</dl>`;
}
const callText = (e: any): string => (chats(e) ? `curl ${e.status?.url ?? 'https://…'}/v1/chat/completions \\\n  -H "Authorization: Bearer $HF_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model": "${e.model?.repository}", "messages": [{"role": "user", "content": "Hello"}]}'` : `curl ${e.status?.url ?? 'https://…'} \\\n  -H "Authorization: Bearer $HF_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"inputs": "Hello"}'`);
function endpoint(name: string): TemplateResult {
  const key = `endpoint:${ns()}:${name}`, again = () => { refresh(key, true); refresh(`endpoints:${ns()}`, true); };
  return html`<a class="h-back" href=${at('compute', 'endpoints')}>${icon('arrow_back')}${tp('All endpoints', '全部端點')}</a>${load(key, () => get('endpoint.get', { namespace: ns(), name }), (e: any) => html`
    <section class="card"><div class="row"><span class="h-shape tone">${icon('dns')}</span><span class="f1"><h2 data-hero>${e.name}</h2><small class="muted">${e.model?.repository ? html`<a href=${repoHref('model', e.model.repository)}>${e.model.repository}</a>` : nothing}</small></span>${stage(e.status?.state)}${iconBtn('refresh', say('Look again'), again)}</div>${e.status?.message ? html`<p>${e.status.message}</p>` : nothing}<div class="row wrap">${endActs(e, again)}</div></section>
    <div class="h-half"><section class="card"><h2>${icon('info')}${tp('How it is set', '點設定')}</h2>${endFacts(e, again)}<dl class="h-facts"><div><dt>${say('Task')}</dt><dd>${e.model?.task ?? ''}</dd></div><div><dt>${tp('Who may call it', '邊個叫得')}</dt><dd>${e.type}</dd></div>${e.createdAt ?? e.status?.createdAt ? html`<div><dt>${say('Started')}</dt><dd>${when(e.createdAt ?? e.status.createdAt)}</dd></div>` : nothing}</dl>
      <p class="muted">${tp('Its log and its numbers over time are only on the website.', '佢嘅紀錄同走勢淨係網站先有。')} <a class="h-out" href=${`https://endpoints.huggingface.co/${ns()}/endpoints/${encodeURIComponent(e.name)}`} target="_blank" rel="noopener">${tp('Open them there', '去嗰邊睇')}${icon('open_in_new')}</a></p></section>
      <section class="card"><h2>${icon('code')}${tp('Call it', '叫佢')}</h2>${e.status?.url ? nothing : html`<p class="muted">${tp('It gets its address once it is on.', '開咗先有地址。')}</p>`}${code(callText(e), 'a.sh')}<div class="row wrap">${btn(t('action.copy'), () => void copy(callText(e), 'Command'), { kind: 'tonal', icon: 'content_copy' })}${e.status?.url ? btn(tp('Copy the address', '抄個地址'), () => void copy(e.status.url, 'Address'), { kind: 'text' }) : nothing}</div></section></div>`)}`;
}
function endpoints(params: string[]): TemplateResult {
  if (params[0]) return endpoint(params[0]);
  const key = `endpoints:${ns()}`, again = () => refresh(key, true);
  return html`<div class="row wrap">${whose()}${btn(say('New endpoint'), () => { location.hash = at('compute', 'deploy'); }, { icon: 'add', important: true })}${iconBtn('refresh', say('Look again'), again)}</div>
    ${load(key, () => get('endpoints.list', { namespace: ns() }), (r: any) => { const l = (r.items ?? []) as any[]; if (!l.length) return empty(say('No endpoints yet. An endpoint is a machine of your own that keeps one model running.'), 'dns');
      const on = l.filter((e) => AWAKE.includes(e.status?.state)), states = [...new Set(l.map((e) => String(e.status?.state)))], found = filterBy(findEnd, onlyEnds ? l.filter((e) => e.status?.state === onlyEnds) : l, (e) => `${e.name} ${e.model?.repository} ${e.compute?.instanceType}`, redraw);
      return html`<div class="h-numbers"><div class="card ${on.length ? 'h-live' : ''}"><small>${tp('On now', '開緊')}</small><strong>${on.length}</strong></div><div class="card"><small>${tp('Asleep or paused', '瞓緊或者暫停')}</small><strong>${l.length - on.length}</strong></div>
        ${load(`endpoint-prices:${ns()}`, () => get('endpoints.compute', { namespace: ns() }), (c) => { const p = prices(c), each = on.map((e) => [p.get(`${e.compute?.instanceType} ${e.compute?.instanceSize}`), e.status?.readyReplica ?? 1] as const); return p.size && each.every(([x]) => x !== undefined) ? html`<div class="card"><small>${tp('Costs now, an hour', '而家每個鐘')}</small><strong>$${each.reduce((n, [x, k]) => n + x! * k, 0).toFixed(2)}</strong></div>` : html``; }, () => html``)}</div>
        <div class="row wrap h-find">${searchBox({ label: tp('Search endpoints', '搵端點'), state: findEnd, onChange: redraw, id: 'endpoint-search' })}${states.length > 1 ? html`<span class="row wrap h-chips" role="group" aria-label=${tp('State', '狀態')}>${chip(say('All'), !onlyEnds, () => { onlyEnds = ''; redraw(); })}${states.map((s) => chip(stateWord(s), onlyEnds === s, () => { onlyEnds = onlyEnds === s ? '' : s; redraw(); }))}</span>` : nothing}</div>
        ${found.items.length ? html`<ul class="h-grid wide">${found.items.map((e: any) => html`<li class="card" data-key=${e.name}><div class="row"><span class="h-shape ${AWAKE.includes(e.status?.state) ? 'tone' : ''}">${icon('dns')}</span><span class="f1"><strong><a href=${at('compute', 'endpoints', e.name)}>${e.name}</a></strong><small class="muted">${e.model?.repository ? html`<a href=${repoHref('model', e.model.repository)}>${e.model.repository}</a>` : nothing}</small></span>${stage(e.status?.state)}</div>${e.status?.message ? html`<p class="muted">${e.status.message}</p>` : nothing}
          ${endFacts(e, again)}<div class="row wrap">${endActs(e, again)}</div></li>`)}</ul>` : html`<p class="muted">${say('Nothing matches.')}</p>`}`; })}`;
}

const sync = { folder: '', up: true, remove: false, only: false, never: false, leave: '' };
/** Sends a folder to a bucket or fetches it, with the plan first. The real hf command does it. */
function syncCard(id: string, prefix: string): TemplateResult {
  const there = `hf://buckets/${id}${prefix ? `/${prefix}` : ''}`, place = `bucket:${id}`, ends = sync.up ? [sync.folder, there] : [there, sync.folder];
  const args = ['buckets', 'sync', ...ends, ...(sync.remove ? ['--delete'] : []), ...(sync.only ? ['--existing'] : []), ...(sync.never ? ['--ignore-existing'] : []), ...sync.leave.split('\n').map((x) => x.trim()).filter(Boolean).flatMap((x) => ['--exclude', x])];
  const go = (dry: boolean) => void startProgram({ kind: 'hf', args: [...args, ...(dry ? ['--dry-run'] : [])], command: 'buckets sync', title: dry ? tp('What would be done', '會做啲乜') : sync.up ? tp('Send the folder', '送個資料夾上去') : tp('Fetch the bucket', '攞個桶落嚟'), place });
  const why = !sync.folder ? tp('Choose a folder first', '先揀個資料夾') : undefined, set = (k: 'remove' | 'only' | 'never') => (v: boolean) => { sync[k] = v; if (v && k === 'only') sync.never = false; if (v && k === 'never') sync.only = false; redraw(); };
  return html`<section class="card"><h2>${icon('sync')}${tp('Keep a folder the same', '同個資料夾保持一樣')}</h2><div class="h-ways">${pathField({ id: 'sync-folder', label: tp('Folder on this computer', '呢部電腦嘅資料夾'), value: sync.folder, kind: 'folder', onChange: (v) => { sync.folder = v.trim(); redraw(); }, update: redraw })}
      <button class="h-turn" aria-label=${sync.up ? tp('To the bucket. Press to turn it around.', '送去桶度。撳一下掉轉。') : tp('To this computer. Press to turn it around.', '攞落電腦。撳一下掉轉。')} @click=${() => { sync.up = !sync.up; redraw(); }}>${icon(sync.up ? 'arrow_forward' : 'arrow_back')}<small>${sync.up ? tp('To the bucket', '送去桶') : tp('To this computer', '落電腦')}</small></button><p><code>${there}</code></p></div>
    <div class="h-two">${toggle(tp('Delete what the source no longer has', '來源冇咗嘅就刪埋'), sync.remove, set('remove'))}${toggle(tp('Only update files that are there', '淨係更新已經有嘅'), sync.only, set('only'))}${toggle(tp('Never replace files that are there', '已經有嘅一定唔換'), sync.never, set('never'))}</div>
    ${textField(tp('Leave out', '唔要'), sync.leave, (v) => { sync.leave = v; redraw(); }, { multiline: true, rows: 2, id: 'sync-leave', placeholder: '*.tmp' })}
    <div class="row wrap">${btn(tp('Show the plan', '睇吓會點做'), () => go(true), { kind: 'tonal', icon: 'checklist', disabled: !!why, why })}${btn(sync.up ? tp('Send it', '送出') : tp('Fetch it', '攞落嚟'), () => go(false), { icon: 'sync', important: true, disabled: !!why, why })}${btn(tp('Copy the command', '抄個指令'), () => void copy(`hf ${args.map((a) => (/^[\w./:@=-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ')}`, 'Command'), { kind: 'text', icon: 'content_copy', disabled: !!why })}</div></section>${runList(place)}`;
}
function buckets(params: string[]): TemplateResult {
  if (params[0]) {
    const id = params[0], prefix = params[1] ?? '';
    const again = () => refresh(`bucket:${id}`);
    return html`<a class="h-back" href=${at('compute', 'buckets')}>${icon('arrow_back')}${say('All buckets')}</a>${load(`bucket:${id}`, () => get('bucket.get', { bucket_id: id }), (b: any) => card(html`<div class="row wrap sb"><h2 data-hero>${id}</h2><span class="badge">${b.private ? say('Private') : say('Public')}</span></div>${b.description ? html`<p>${b.description}</p>` : nothing}<p class="muted">${say`${b.totalFiles ?? 0} files, ${bytes(b.size)}`}</p><div class="row wrap">${btn(say('Settings'), () => openAction('bucket.settings', { bucket_id: id, private: String(!!b.private), description: b.description }, { hidden: ['bucket_id'], done: again }), { kind: 'tonal' })}${btn(say('Delete'), async () => { if (await act('bucket.delete', { bucket_id: id })) location.hash = at('compute', 'buckets'); }, { kind: 'text', icon: 'delete' })}</div>`))}${syncCard(id, prefix)}
      ${load(`bucket:${id}:tree:${prefix}`, () => get<any[]>('bucket.tree', { bucket_id: id, prefix }), (l) => (l.length ? html`<ul class="h-rows">${prefix ? html`<li>${icon('arrow_upward')}<a href=${at('compute', 'buckets', id, prefix.split('/').slice(0, -1).join('/'))}>${say('Up')}</a></li>` : nothing}${l.map((f) => html`<li>${icon(f.type === 'directory' ? 'folder' : 'draft')}<span class="f1">${f.type === 'directory' ? html`<a href=${at('compute', 'buckets', id, f.path)}>${f.path}</a>` : f.path}</span><small>${bytes(f.size)}</small></li>`)}</ul>` : empty(say('This folder is empty.'), 'folder_open')))}`;
  }
  const key = `buckets:${ns()}`;
  return html`<div class="row wrap">${whose()}${btn(say('New bucket'), () => openAction('bucket.create', { bucket_id: `${ns()}/`, visibility: 'private' }, { done: () => refresh(key) }), { icon: 'add', important: true })}</div>
    ${load(key, () => get<any[]>('buckets.list', { namespace: ns() }), (l) => (l.length ? html`<div class="h-numbers"><div class="card"><small>${say('Buckets')}</small><strong>${l.length}</strong></div><div class="card"><small>${tp('Stored in them', '存咗')}</small><strong>${bytes(l.reduce((n, b) => n + (b.size ?? 0), 0))}</strong></div><div class="card"><small>${say('Files')}</small><strong>${l.reduce((n, b) => n + (b.totalFiles ?? 0), 0)}</strong></div></div>
      <ul class="h-grid">${l.map((b) => html`<li class="h-card" data-key=${b.id}><a href=${at('compute', 'buckets', b.id)}><span class="row"><span class="h-shape tone">${icon('inventory_2')}</span><span class="f1"><strong>${b.id.split('/').pop()}</strong><small class="muted">${b.id.split('/')[0]}</small></span>${b.private ? html`<span title=${say('Private')}>${icon('lock')}</span>` : nothing}</span><span class="row sb"><small>${say`${b.totalFiles ?? 0} files`}</small><strong>${bytes(b.size)}</strong></span></a></li>`)}</ul>` : empty(say('No buckets yet. A bucket stores files that change often.'), 'inventory_2')))}`;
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
    <nav class="h-tabs">${tabs.map(([k, l, i]) => html`<a href=${at('compute', k)} class=${k === tab || (k === 'endpoints' && tab === 'deploy') ? 'on' : ''} aria-current=${k === tab ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>
    ${!hub() ? empty(WHY_NO_HUB, 'desktop_windows') : !open ? empty(say('This part works with your account.'), 'account_circle', btn(say('Add an account'), () => void addAccount())) : tab === 'schedules' ? schedules() : tab === 'endpoints' ? endpoints(params.slice(1)) : tab === 'deploy' ? deployView(ns(), whose(), params[1]) : tab === 'buckets' ? buckets(params.slice(1)) : tab === 'containers' ? containers() : tab === 'webhooks' ? webhooks() : tab === 'hardware' ? hardware() : jobs(params.slice(1))}`;
}


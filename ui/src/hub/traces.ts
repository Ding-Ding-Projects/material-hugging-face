// Reading what a coding agent did, step by step. Understands the session files of Claude Code, Codex,
// Pi, Factory Droid, the simple format of Hugging Face, and plain lists of messages.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { tp } from '../i18n';
import { askBridge, canAct } from '../bridge';
import { clean, Cleaned } from './clean-trace';
import { get } from './api';
import { ApiError } from '../api';
import { me, namespaces } from './state';
import { send } from './upload';
import { btn, chip, icon, progress, select, textField, toggle } from '../c';
import { redraw } from '../load';
import { card, empty, when } from '../views/parts';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { rendered } from '../records/rendered';
import { confirm, toast } from '../ui';
import { at, bytes, duration } from './format';
import { act, code, fail } from './form';

export type StepKind = 'user' | 'answer' | 'thought' | 'tool' | 'system';
export interface Step { kind: StepKind; text: string; name?: string; result?: string; failed?: boolean; at?: number; id?: string; side?: boolean }
export interface Trace { from: string; title: string; model: string; steps: Step[]; skipped: number }

const time = (x: unknown): number | undefined => { const n = typeof x === 'number' ? (x < 1e12 ? x * 1000 : x) : typeof x === 'string' ? Date.parse(x) : NaN; return Number.isFinite(n) ? n : undefined; };
const flat = (x: any): string => (typeof x === 'string' ? x : Array.isArray(x) ? x.map((y) => (typeof y === 'string' ? y : typeof y?.text === 'string' ? y.text : y?.type === 'image' || y?.type === 'input_image' ? '[picture]' : JSON.stringify(y))).join('\n') : x === undefined || x === null ? '' : JSON.stringify(x, null, 2));
const args = (x: any): string => { if (typeof x !== 'string') return JSON.stringify(x ?? {}, null, 2); try { return JSON.stringify(JSON.parse(x), null, 2); } catch { return x; } };

/** Reads a session, or answers undefined when the text is something else. */
export function readTrace(text: string): Trace | undefined {
  const rows: any[] = []; let skipped = 0;
  try { const whole = JSON.parse(text); rows.push(...(Array.isArray(whole) ? whole : Array.isArray(whole?.messages) ? whole.messages : [whole])); }
  catch { for (const line of text.split('\n')) { if (!line.trim()) continue; try { rows.push(JSON.parse(line)); } catch { skipped++; } } }
  if (rows.length === 1 && Array.isArray(rows[0]?.messages)) rows.splice(0, 1, ...rows[0].messages);
  const out: Trace = { from: '', title: '', model: '', steps: [], skipped }, calls = new Map<string, Step>();
  const add = (s: Step) => { if (s.text.trim() || s.kind === 'tool') out.steps.push(s); };
  const call = (id: string | undefined, name: string, text: string, o: Partial<Step>) => { const s: Step = { kind: 'tool', name, text, id, ...o }; if (id) calls.set(id, s); out.steps.push(s); };
  const back = (id: string | undefined, text: string, failed: boolean, o: Partial<Step>, name = '') => { const s = id ? calls.get(id) : undefined; if (s && s.result === undefined) { s.result = text; s.failed = failed; } else out.steps.push({ kind: 'tool', name: name || 'tool', text: '', result: text, failed, id, ...o }); };
  const message = (m: any, o: Partial<Step>) => {
    const role = m.role === 'developer' ? 'system' : m.role;
    if (typeof m.model === 'string' && !m.model.startsWith('<')) out.model ||= m.model;
    if (m.reasoningContent ?? m.reasoning_content ?? m.reasoning) add({ kind: 'thought', text: flat(m.reasoningContent ?? m.reasoning_content ?? m.reasoning), ...o });
    if (role === 'tool' || role === 'toolResult') { back(m.toolCallId ?? m.tool_call_id, flat(m.content), m.isError === true, o, m.toolName ?? m.name); return; }
    const kind: StepKind = role === 'assistant' ? 'answer' : role === 'system' ? 'system' : 'user', parts = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content ?? [];
    let said: string[] = []; const say1 = () => { if (said.length) add({ kind, text: said.join('\n\n'), ...o }); said = []; };
    for (const p of parts) {
      if (['text', 'input_text', 'output_text'].includes(p?.type)) said.push(p.text ?? '');
      else if (p?.type === 'thinking' || p?.type === 'reasoning') { say1(); add({ kind: 'thought', text: p.thinking ?? p.text ?? '', ...o }); }
      else if (p?.type === 'tool_use' || p?.type === 'toolCall') { say1(); call(p.id, p.name, args(p.input ?? p.arguments), o); }
      else if (p?.type === 'tool_result') { say1(); back(p.tool_use_id, flat(p.content), p.is_error === true, o); }
      else if (/image/.test(p?.type ?? '')) said.push(`[${say('picture')}]`);
    }
    say1();
    for (const c of m.toolCalls ?? m.tool_calls ?? []) call(c.id, c.function?.name ?? c.name ?? 'tool', args(c.function?.arguments ?? c.arguments), o);
  };
  for (const r of rows) {
    const o: Partial<Step> = { at: time(r?.timestamp ?? r?.message?.timestamp), ...(r?.isSidechain ? { side: true } : {}) };
    if (r?.type === 'session_meta') { out.from = 'Codex'; out.model ||= r.payload?.model ?? ''; }
    else if (r?.type === 'turn_context') out.model ||= r.payload?.model ?? '';
    else if (r?.type === 'response_item') {
      const p = r.payload ?? {}; out.from ||= 'Codex';
      if (p.type === 'message') message(p, o);
      else if (p.type === 'reasoning') add({ kind: 'thought', text: flat(p.summary?.length ? p.summary : p.content ?? ''), ...o });
      else if (['function_call', 'custom_tool_call', 'local_shell_call'].includes(p.type)) call(p.call_id, p.name ?? 'shell', args(p.arguments ?? p.input ?? p.action), o);
      else if (/_output$/.test(p.type ?? '')) { let x = p.output; try { const y = JSON.parse(x); if (typeof y?.output === 'string') { back(p.call_id, y.output, !!y.metadata?.exit_code, o); continue; } } catch { /* plain words */ } if (x?.content) x = x.content; back(p.call_id, flat(x), p.output?.success === false, o); }
    } else if (r?.type === 'session') { out.from = r.harness ?? 'Pi'; out.title ||= r.name ?? ''; }
    else if (r?.type === 'session_start') { out.from = 'Factory Droid'; out.title ||= r.title ?? ''; }
    else if (r?.type === 'summary') out.title ||= r.summary ?? '';
    else if (r?.type === 'model_change') out.model ||= r.modelId ?? '';
    else if (['user', 'assistant', 'message'].includes(r?.type) && r.message) { if (r.type !== 'message') out.from ||= 'Claude Code'; if (!r.isMeta) message(r.message, o); }
    else if (['user', 'assistant', 'system', 'tool', 'developer'].includes(r?.role)) message(r, { at: time(r.timestamp) });
    else if (!r?.type) return undefined;
  }
  if (!out.steps.length || !(out.from || out.steps.some((s) => s.kind === 'user' || s.kind === 'answer'))) return undefined;
  out.title ||= out.steps.find((s) => s.kind === 'user' && !/^\s*</.test(s.text))?.text.trim().split('\n')[0].slice(0, 120) ?? '';
  return out;
}

const LOOK: Record<StepKind, [string, () => string]> = { user: ['person', () => say('You')], answer: ['smart_toy', () => say('Agent')], thought: ['psychology', () => say('Thinking')], tool: ['build', () => say('Tools')], system: ['tune', () => say('Rules')] };
const hidden = new Set<StepKind>(['system']), search = newSearch();
let far = 200;
const cut = (s: string) => (s.length > 20_000 ? `${s.slice(0, 20_000)}\n…` : s);

export function traceView(x: Trace, label: string): TemplateResult {
  const times = x.steps.map((s) => s.at).filter((n): n is number => !!n), tools = new Map<string, number>();
  for (const s of x.steps) if (s.kind === 'tool') tools.set(s.name!, (tools.get(s.name!) ?? 0) + 1);
  const seen = x.steps.filter((s) => !hidden.has(s.kind)), found = filterBy(search, seen, (s) => `${s.name ?? ''} ${s.text} ${s.result ?? ''}`, redraw).items, bad = x.steps.filter((s) => s.failed).length;
  return html`${card(html`<h2>${x.title || label}</h2><p class="row wrap h-stats">${x.from ? html`<span class="badge">${x.from}</span>` : nothing}${x.model ? html`<span class="badge">${x.model}</span>` : nothing}<span>${say`${x.steps.length} steps`}</span>${times.length > 1 ? html`<span>${duration(Math.max(...times) - Math.min(...times))}</span><span class="muted">${when(new Date(Math.min(...times)).toISOString())}</span>` : nothing}${bad ? html`<span class="badge state-failed">${say`${bad} tool calls failed`}</span>` : nothing}</p>
      ${tools.size ? html`<div class="row wrap">${[...tools].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, c]) => html`<span class="label-chip"><code>${n}</code> × ${c}</span>`)}</div>` : nothing}
      <div class="row wrap h-chips">${(Object.keys(LOOK) as StepKind[]).filter((k) => x.steps.some((s) => s.kind === k)).map((k) => chip(LOOK[k][1](), !hidden.has(k), () => { if (hidden.has(k)) hidden.delete(k); else hidden.add(k); redraw(); }))}</div>${searchBox({ label: say('Find in the steps'), state: search, onChange: redraw, id: 'trace-search' })}${x.skipped ? html`<p class="muted">${say`${x.skipped} lines could not be read.`}</p>` : nothing}`)}
    <ol class="h-trace">${found.slice(0, far).map((s) => html`<li class=${`${s.kind}${s.side ? ' side' : ''}`}><span class="h-step">${icon(LOOK[s.kind][0])}</span><div class="f1">${s.kind === 'tool' ? html`<details><summary><strong>${s.name}</strong> <span class="muted">${s.text.replace(/\s+/g, ' ').slice(0, 110)}</span>${s.failed ? html` <span class="badge state-failed">${say('Failed')}</span>` : nothing}</summary>${s.text ? code(cut(s.text), 'a.json') : nothing}${s.result !== undefined ? html`<h3>${say('What came back')}</h3>${code(cut(s.result), 'a.txt')}` : html`<p class="muted">${say('Nothing came back.')}</p>`}</details>`
      : s.kind === 'thought' ? html`<details><summary>${say('Thinking')} <span class="muted">${s.text.replace(/\s+/g, ' ').slice(0, 110)}</span></summary><p class="h-said-by">${cut(s.text)}</p></details>` : html`<small class="muted">${LOOK[s.kind][1]()}${s.at ? html`, ${new Date(s.at).toLocaleTimeString()}` : nothing}</small>${rendered(cut(s.text), { label: LOOK[s.kind][1]() })}`}</div></li>`)}</ol>
    ${found.length > far ? html`<div class="row center">${btn(say`Show ${Math.min(200, found.length - far)} more`, () => { far += 200; redraw(); }, { kind: 'tonal' })}</div>` : !found.length ? empty(say('No step fits.'), 'search_off') : nothing}`;
}

interface Found { key: string; from: string; name: string; title: string; size: number; at: number }
interface Session { key: string; name: string; size: number; at?: number; text: string; trace: Trace }
const open: Session[] = [];
let now = '', looked: { list: Found[]; folders: { from: string; count: number }[]; more: number; names: string[] } | undefined, looking = '', only = '', n = 0;
const pick = newSearch();
const plan = { secrets: true, names: true, hidden: true, also: '', to: 'agent-sessions', owner: '' };

const show = (x: Session) => { if (!open.includes(x)) open.unshift(x); now = x.key; far = 200; };
async function take(files: FileList | File[] | null | undefined): Promise<void> {
  const list = [...(files ?? [])].filter((f) => /\.jsonl?$/i.test(f.name));
  let wrong = 0;
  for (const f of list.slice(0, 200)) {
    if (f.size > 200 * 1024 * 1024) { toast(say`${f.name} is larger than 200 MB.`, { tone: 'error' }); continue; }
    const text = await f.text(), t = readTrace(text);
    if (!t) { if (list.length === 1) toast(say`${f.name} is not a session of an agent.`, { tone: 'error' }); else wrong++; continue; }
    show({ key: `f${++n}`, name: f.name, size: f.size, at: f.lastModified, text, trace: t });
  }
  if (wrong) toast(tp(`${wrong} files are not sessions of an agent and were left out.`, `有 ${wrong} 個檔案唔係工作階段，冇放入嚟。`));
  redraw();
}
/** Looks in the folders of the known agents, only after a press. */
async function look(): Promise<void> {
  looking = 'all'; redraw();
  const r = await askBridge({ op: 'trace-find' });
  looking = '';
  if (r.ok) looked = JSON.parse(r.output); else toast(tp(r.error!, r.errorZh ?? r.error!), { tone: 'error' });
  redraw();
}
async function read(f: Found): Promise<void> {
  const had = open.find((x) => x.key === f.key);
  if (had) { show(had); redraw(); return; }
  looking = f.key; now = f.key; redraw();
  const r = await askBridge({ op: 'trace-read', key: f.key }), t = r.ok ? readTrace(r.output) : undefined;
  if (looking === f.key) looking = '';
  if (t) { if (now === f.key) show({ ...f, text: r.output, trace: t }); else open.push({ ...f, text: r.output, trace: t }); }
  else { if (now === f.key) now = ''; toast(r.ok ? say`${f.name} is not a session of an agent.` : tp(r.error!, r.errorZh ?? r.error!), { tone: 'error' }); }
  redraw();
}

const INITIALS: Record<string, string> = { 'Claude Code': 'CC', Codex: 'CX', 'Factory Droid': 'FD', Pi: 'Pi', Hermes: 'He' };
const PLACES: [string, string][] = [['Claude Code', '~/.claude/projects'], ['Codex', '~/.codex/sessions'], ['Factory Droid', '~/.factory/sessions'], ['Pi', '~/.pi/agent/sessions'], ['Hermes', '~/.hermes/sessions']];
const cleaned = new Map<string, Cleaned>();
const also = () => [...(looked?.names ?? []), ...(plan.names ? plan.also.split(',') : [])];
const tidy = (x: Session): Cleaned => { const k = `${x.key}:${plan.secrets}:${plan.names}:${plan.also}:${looked?.names.length ?? 0}`; let c = cleaned.get(k); if (!c) { cleaned.clear(); cleaned.set(k, c = clean(x.text, { secrets: plan.secrets, names: plan.names, also: also() })); } return c; };

async function publish(x: Session): Promise<void> {
  const owner = plan.owner || me()!.name, repo = `${owner}/${plan.to.trim()}`, c = tidy(x), file = `${(x.trace.from || 'agent').toLowerCase().replace(/[^a-z0-9]+/g, '-')}/${x.name.replace(/[^\w.-]+/g, '-')}`;
  const there = await get('repo.info', { repo_type: 'dataset', repo_id: repo }).then((r: any) => (r.private ? 'private' : 'public'), (e: ApiError) => { if (e.status === 404 || e.status === 401) return ''; throw e; }).catch((e: Error) => { fail(e); return undefined; });
  if (there === undefined) return;
  const seen = there === 'public' || (!there && !plan.hidden);
  if (!(await confirm(tp(`Send this session to ${repo}?`, `將呢個工作階段傳去 ${repo}？`), [there ? tp('It is added to the dataset that is there.', '會加入已經有嘅數據集。') : tp('A new dataset is made for it.', '會開一個新數據集。'), seen ? tp('Everyone on the internet can read it.', '成個互聯網都睇到。') : tp('Only you, or the members of the organization, can read it.', '淨係你或者機構成員睇到。'), tp(`${c.secrets} secrets and ${c.names} names were taken out. What has no known shape can still be in it, so look through it first.`, `拎走咗 ${c.secrets} 個秘密同 ${c.names} 個名。認唔出樣嘅仲可能喺度，所以睇清楚先。`)].join(' '), tp('Send it', '傳')))) return;
  if (!there) { const made = await act('repo.create', { name: plan.to.trim(), organization: owner === me()!.name ? undefined : owner, type: 'dataset', visibility: plan.hidden ? 'private' : 'public' }).catch(() => undefined); if (!made) return; }
  await send('dataset', repo, { title: `Add a session of ${x.trace.from || 'an agent'}`, ops: [{ add: file, text: c.text }] });
}

function usedCard(x: Trace): TemplateResult | typeof nothing {
  const tools = new Map<string, number>();
  for (const s of x.steps) if (s.kind === 'tool') tools.set(s.name!, (tools.get(s.name!) ?? 0) + 1);
  const l = [...tools].sort((a, b) => b[1] - a[1]).slice(0, 8), top = l[0]?.[1] ?? 1;
  return l.length ? html`<section class="card"><h2>${icon('build')}${tp('What it used', '佢用過咩')}</h2><ul class="h-used">${l.map(([k, c]) => html`<li><span><code>${k}</code></span><i style=${`--share:${c / top}`}></i><b>${c}</b></li>`)}</ul></section>` : nothing;
}
function shareCard(x: Session | undefined): TemplateResult {
  const c = x ? tidy(x) : undefined, good = /^[\w.-]{1,96}$/.test(plan.to.trim());
  return html`<section class="card h-form"><h2>${icon('upload')}${tp('Share it', '分享')}</h2><p class="muted">${tp('Hugging Face shows a session in a dataset the same way as here.', 'Hugging Face 會好似呢度咁顯示數據集入面嘅工作階段。')}</p>
    ${toggle(tp('Take secrets out', '拎走秘密'), plan.secrets, (v) => { plan.secrets = v; redraw(); }, c && plan.secrets ? tp(`${c.secrets} found in this one`, `呢個搵到 ${c.secrets} 個`) : undefined)}
    ${toggle(tp('Take my name and folders out', '拎走我個名同資料夾'), plan.names, (v) => { plan.names = v; redraw(); }, c && plan.names ? tp(`${c.names} found in this one`, `呢個搵到 ${c.names} 個`) : undefined)}
    ${plan.names ? textField(tp('Other names to take out', '仲要拎走嘅名'), plan.also, (v) => { plan.also = v; redraw(); }, { id: 'trace-also', supporting: tp('With commas between them', '用逗號隔開') }) : nothing}
    ${toggle(tp('Private dataset', '私人數據集'), plan.hidden, (v) => { plan.hidden = v; redraw(); })}
    ${me()?.orgs.length ? select(say('Owner'), plan.owner || me()!.name, namespaces().map((o): [string, string] => [o, o]), (v) => { plan.owner = v; redraw(); }, 'trace-owner') : nothing}
    ${textField(tp('Name of the dataset', '數據集個名'), plan.to, (v) => { plan.to = v; redraw(); }, { id: 'trace-to', supporting: `${plan.owner || (me()?.name ?? say('you'))}/${plan.to || '…'}` })}
    ${x && c ? html`<details><summary>${tp('See what would be sent', '睇下會傳咩')}</summary>${code(c.text.length > 40_000 ? `${c.text.slice(0, 40_000)}\n…` : c.text)}</details>` : nothing}
    ${btn(tp('Send it to Hugging Face', '傳去 Hugging Face'), () => void publish(x!), { icon: 'upload', disabled: !x || !me() || !good, why: !x ? tp('Open a session first.', '打開一個工作階段先。') : !me() ? say('Add your account first') : tp('Give the dataset a name.', '改返個名先。') })}</section>`;
}

export function tracesPart(): TemplateResult {
  const x = open.find((o) => o.key === now), mine: (Found | Session)[] = [...open.filter((o) => o.key.startsWith('f')), ...(looked?.list ?? [])];
  const from = (o: Found | Session) => ('trace' in o ? o.trace.from : o.from) || tp('Other', '其他'), title = (o: Found | Session) => ('trace' in o ? o.trace.title : o.title) || o.name;
  const kinds = [...new Set(mine.map(from))], list = filterBy(pick, only ? mine.filter((o) => from(o) === only) : mine, (o) => `${title(o)} ${o.name}`, redraw).items;
  const choose = (folder: boolean) => html`<label class="h-pill">${icon(folder ? 'folder_open' : 'draft')}${folder ? tp('Choose a folder', '揀資料夾') : say('Choose files')}<input type="file" accept=${folder ? nothing : '.jsonl,.json'} ?webkitdirectory=${folder} multiple hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void take(i.files).then(() => { i.value = ''; }); }}></label>`;
  return html`<div class="h-traces" @dragover=${(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over'); } }} @dragleave=${(e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) (e.currentTarget as HTMLElement).classList.remove('over'); }} @drop=${(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).classList.remove('over'); void take(e.dataTransfer?.files); }}>
    <div class="h-read ${x || looking ? 'open' : ''}"><div class="card h-list"><h2>${tp('Sessions', '工作階段')}</h2>
        <div class="row wrap h-chips">${canAct() ? btn(looked ? tp('Look again', '再搵') : tp('Look on this computer', '喺呢部電腦搵'), () => void look(), { icon: 'search', kind: 'tonal', disabled: !!looking }) : nothing}${choose(false)}${choose(true)}</div>
        ${mine.length ? html`${searchBox({ label: tp('Find a session', '搵工作階段'), state: pick, onChange: redraw, id: 'trace-pick' })}${kinds.length > 1 ? html`<div class="row wrap h-chips">${kinds.map((k) => chip(k, only === k, () => { only = only === k ? '' : k; redraw(); }))}</div>` : nothing}
          ${list.length ? html`<ul>${list.slice(0, 200).map((o) => html`<li data-key=${o.key}><a href=${at('agents', 'sessions')} class=${o.key === now ? 'on' : ''} aria-current=${o.key === now ? 'true' : nothing} @click=${(e: Event) => { e.preventDefault(); if ('trace' in o) { show(o); redraw(); } else void read(o); }}><span class="h-mark">${INITIALS[from(o)] ?? from(o).slice(0, 2)}</span><span class="f1"><strong data-user-text>${title(o)}</strong><small>${o.at ? html`${when(o.at)}, ` : nothing}${bytes(o.size)}${'trace' in o ? html`, ${say`${o.trace.steps.length} steps`}` : nothing}</small></span></a></li>`)}</ul>${list.length > 200 ? html`<p class="muted">${tp(`The newest 200 of ${list.length}. Search to find the others.`, `${list.length} 個入面最新 200 個，搵其他就用搜尋。`)}</p>` : nothing}` : html`<p class="muted">${tp('No session fits.', '冇符合嘅。')}</p>`}`
        : looking ? progress() : html`<p class="muted">${looked ? tp('No sessions were found in the usual folders. Choose files or a folder.', '平時放嘅資料夾搵唔到，揀檔案或者資料夾啦。') : tp('Drop session files anywhere here. Nothing is read before you ask.', '將檔案放喺呢度邊度都得。你未開口，一啲都唔會讀。')}</p>`}
        ${looked?.folders.length ? html`<h2>${tp('Folders read', '讀過嘅資料夾')}</h2><dl class="h-facts">${looked.folders.map((f) => html`<div><dt>${f.from}</dt><dd>${f.count}</dd></div>`)}</dl>` : nothing}
        <details class="h-more"><summary>${say('Where agents keep them')}</summary><ul class="h-rows small">${PLACES.map(([k, p]) => html`<li>${icon('folder')}<strong>${k}</strong><code>${p}</code></li>`)}</ul></details></div>
      <div class="h-pane">${x || looking ? html`<p class="h-back">${btn(tp('Back to the list', '返去清單'), () => { now = ''; looking = ''; redraw(); }, { kind: 'text', icon: 'arrow_back' })}</p>` : nothing}
        ${x ? html`${traceView(x.trace, x.name)}` : looking && looking !== 'all' ? progress() : card(empty(tp('Open a session to see what the agent did, step by step.', '打開一個工作階段，睇個代理逐步做咗咩。'), 'timeline'))}
        <div class="h-half">${x ? usedCard(x.trace) : nothing}${shareCard(x)}</div></div></div></div>`;
}

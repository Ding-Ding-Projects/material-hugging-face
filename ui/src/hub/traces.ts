// Reading what a coding agent did, step by step. Understands the session files of Claude Code, Codex,
// Pi, Factory Droid, the simple format of Hugging Face, and plain lists of messages.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon } from '../c';
import { redraw } from '../load';
import { card, empty, when } from '../views/parts';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { rendered } from '../records/rendered';
import { toast } from '../ui';
import { at, bytes, duration } from './format';
import { code } from './form';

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
      ${tools.size ? html`<div class="row wrap">${[...tools].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, c]) => html`<span class="label-chip"><code>${n}</code>&nbsp;× ${c}</span>`)}</div>` : nothing}
      <div class="row wrap h-chips">${(Object.keys(LOOK) as StepKind[]).filter((k) => x.steps.some((s) => s.kind === k)).map((k) => chip(LOOK[k][1](), !hidden.has(k), () => { if (hidden.has(k)) hidden.delete(k); else hidden.add(k); redraw(); }))}</div>${searchBox({ label: say('Find in the steps'), state: search, onChange: redraw, id: 'trace-search' })}${x.skipped ? html`<p class="muted">${say`${x.skipped} lines could not be read.`}</p>` : nothing}`)}
    <ol class="h-trace">${found.slice(0, far).map((s) => html`<li class=${`${s.kind}${s.side ? ' side' : ''}`}><span class="h-step">${icon(LOOK[s.kind][0])}</span><div class="f1">${s.kind === 'tool' ? html`<details><summary><strong>${s.name}</strong> <span class="muted">${s.text.replace(/\s+/g, ' ').slice(0, 110)}</span>${s.failed ? html` <span class="badge state-failed">${say('Failed')}</span>` : nothing}</summary>${s.text ? code(cut(s.text), 'a.json') : nothing}${s.result !== undefined ? html`<h3>${say('What came back')}</h3>${code(cut(s.result), 'a.txt')}` : html`<p class="muted">${say('Nothing came back.')}</p>`}</details>`
      : s.kind === 'thought' ? html`<details><summary>${say('Thinking')} <span class="muted">${s.text.replace(/\s+/g, ' ').slice(0, 110)}</span></summary><p class="h-said-by">${cut(s.text)}</p></details>` : html`<small class="muted">${LOOK[s.kind][1]()}${s.at ? html`, ${new Date(s.at).toLocaleTimeString()}` : nothing}</small>${rendered(cut(s.text), { label: LOOK[s.kind][1]() })}`}</div></li>`)}</ol>
    ${found.length > far ? html`<div class="row center">${btn(say`Show ${Math.min(200, found.length - far)} more`, () => { far += 200; redraw(); }, { kind: 'tonal' })}</div>` : !found.length ? empty(say('No step fits.'), 'search_off') : nothing}`;
}

const open: { name: string; size: number; trace: Trace }[] = [];
let now = 0;
async function take(files: FileList | File[] | null | undefined): Promise<void> {
  for (const f of [...(files ?? [])].slice(0, 50)) {
    if (f.size > 200 * 1024 * 1024) { toast(say`${f.name} is larger than 200 MB.`, { tone: 'error' }); continue; }
    const t = readTrace(await f.text());
    if (!t) { toast(say`${f.name} is not a session of an agent.`, { tone: 'error' }); continue; }
    open.unshift({ name: f.name, size: f.size, trace: t }); now = 0; far = 200;
  }
  redraw();
}
const PLACES: [string, string][] = [['Claude Code', '~/.claude/projects'], ['Codex', '~/.codex/sessions'], ['Factory Droid', '~/.factory/sessions'], ['Pi', '~/.pi/agent/sessions']];
export function tracesPart(): TemplateResult {
  const x = open[now];
  return html`<section class="card h-upload" @dragover=${(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over'); } }} @dragleave=${(e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('over')} @drop=${(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).classList.remove('over'); void take(e.dataTransfer?.files); }}>
      <div class="h-drop">${icon('timeline')}<p>${say('Drop the session files of a coding agent here, or choose them.')}</p><label class="h-pill">${icon('draft')}${say('Choose files')}<input type="file" accept=".jsonl,.json" multiple hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void take(i.files).then(() => { i.value = ''; }); }}></label></div>
      <details class="h-more"><summary>${say('Where agents keep them')}</summary><ul class="h-rows small">${PLACES.map(([n, p]) => html`<li>${icon('folder')}<strong>${n}</strong><code>${p}</code></li>`)}</ul></details></section>
    ${open.length ? html`${open.length > 1 ? html`<div class="row wrap h-chips">${open.map((o, i) => chip(`${o.trace.title.slice(0, 40) || o.name} (${bytes(o.size)})`, i === now, () => { now = i; far = 200; redraw(); }))}</div>` : nothing}<div class="row end">${btn(say('Close it'), () => { open.splice(now, 1); now = 0; redraw(); }, { kind: 'text', icon: 'close' })}</div>${traceView(x.trace, x.name)}` : nothing}
    ${card(html`<h2>${say('Share them')}</h2><p>${say('Put the files in a dataset and Hugging Face shows them the same way. Look through them first: they hold everything the agent saw, also passwords and private files.')}</p><div class="row"><a class="h-pill" href=${at('publish')}>${icon('upload')}${say('Publish')}</a></div>`)}`;
}

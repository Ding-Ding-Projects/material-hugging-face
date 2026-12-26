// Turns an entry of the action list into a form, asks before anything that shares, costs or
// deletes, runs it and shows the answer. Every page uses this, so every action asks the same way.
import { mender } from '../mend';
import { nothing, TemplateResult } from 'lit';
import { OPS, byId, Op, OpParam } from '../../../desktop/src/hf/ops.mjs';
import { html, say } from '../words';
import { btn, icon, select, textField, toggle, chip, progress, plain } from '../c';
import { copy, dialog, superConfirm, toast } from '../ui';
import { openModal } from '../modal';
import { presetBar } from '../presets';
import { richField } from '../rich/box';
import { t, tp } from '../i18n';
import { ask, change, hub, Answer, WHY_NO_HUB } from './api';
import { me, namespaces, webBase } from './state';
import { ApiError } from '../api';
import { textLines, highlightLines } from '../highlight';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { until } from 'lit/directives/until.js';

export type Values = Record<string, any>;
export const opTitle = (op: Op): string => tp(op.title, op.titleYue);
const RISK: Record<string, [string, string, string]> = {
  read: ['Reads', '淨係睇', 'visibility'], change: ['Changes your things', '會改你啲嘢', 'edit'], share: ['Other people will see it', '其他人會見到', 'groups'], cost: ['Can cost money', '可能要錢', 'payments'], delete: ['Deletes', '會刪除', 'delete'],
};
export const riskChip = (op: Op): TemplateResult => { const [en, yue, i] = RISK[op.risk]; return html`<span class="h-risk risk-${op.risk}">${icon(i)}${tp(en, yue)}</span>`; };

const nice = (name: string) => { const s = name.split('.').pop()!.replace(/\[\]$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const HELP: Record<string, [string, string]> = {
  list: ['One on each line', '每行一個'], json: ['Written as JSON', '用 JSON 寫'], map: ['One NAME=value on each line', '每行一個 NAME=value'], repo: ['owner/name', 'owner/name'], date: ['YYYY-MM-DD', 'YYYY-MM-DD'], secret: ['Sent once and never shown again', '送出一次，之後唔會再顯示'],
};

/** Texts that the Hub shows with their formatting. */
const FORMATTED = new Set(['description', 'comment', 'content']);
function field(p: OpParam, values: Values, set: (name: string, v: any) => void): TemplateResult {
  const label = `${nice(p.name)}${p.required ? ' *' : ''}`;
  const v = values[p.name] ?? '';
  const help = p.help ?? (HELP[p.type] ? tp(...HELP[p.type]) : undefined);
  const id = `op-${p.name.replace(/[^\w-]/g, '-')}`;
  if (p.type === 'choice') return select(label, String(v), [...(p.required ? [] : [['', say('Not set')] as [string, string]]), ...(p.options ?? []).map((o): [string, string] => [o, o])], (x) => set(p.name, x), id);
  if (p.type === 'bool') return select(label, String(v), [['', say('Not set')], ['true', say('Yes')], ['false', say('No')]], (x) => set(p.name, x), id);
  if ((p.name === 'namespace' || p.name === 'organization') && namespaces().length) return select(label, String(v), [...new Set([...(p.required ? [] : ['']), ...namespaces(), ...(v ? [String(v)] : [])])].map((n): [string, string] => [n, n || say('Not set')]), (x) => set(p.name, x), id);
  if (p.type === 'long' && FORMATTED.has(p.name)) return richField(label, String(v), (x) => set(p.name, x), { rows: 6, supporting: help, id });
  if (['list', 'json', 'map', 'long'].includes(p.type)) return textField(label, typeof v === 'string' ? v : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join('\n') : JSON.stringify(v, null, 2), (x) => set(p.name, x), { multiline: true, rows: p.type === 'long' ? 6 : 3, supporting: help, id });
  return textField(label, String(v), (x) => set(p.name, x), { type: p.type === 'secret' ? 'password' : p.type === 'int' || p.type === 'number' ? 'number' : p.type === 'date' ? 'date' : 'text', supporting: help, id });
}

/** The fields, needed ones first; the rest wait behind one line until they are wanted. */
export function fields(op: Op, values: Values, set: (name: string, v: any) => void, hidden: string[] = []): TemplateResult {
  const shown = op.params.filter((p) => !hidden.includes(p.name));
  const first = shown.filter((p) => p.required || values[p.name] !== undefined);
  const rest = shown.filter((p) => !first.includes(p));
  const few = first.length + rest.length <= 4;
  return html`<div class="h-fields">${(few ? [...first, ...rest] : first).map((p) => field(p, values, set))}</div>
    ${!few && rest.length ? html`<details class="h-more"><summary>${say`${rest.length} more choices`}</summary><div class="h-fields">${rest.map((p) => field(p, values, set))}</div></details>` : nothing}`;
}
export const missing = (op: Op, values: Values): string[] => op.params.filter((p) => p.required && (values[p.name] === undefined || values[p.name] === '')).map((p) => nice(p.name));
const start = (op: Op, preset: Values): Values => {
  const v: Values = {};
  for (const p of op.params) { if (preset[p.name] !== undefined) v[p.name] = preset[p.name]; else if (p.value !== undefined && p.required) v[p.name] = p.value; else if ((p.name === 'namespace' || p.name === 'organization') && p.required && me()) v[p.name] = (p.name === 'organization' && me()!.orgs[0]?.name) || me()!.name; }
  return v;
};

/** Asks in the way that fits what the action does. True means go on. */
export async function allowed(op: Op, values: Values): Promise<boolean> {
  if (op.risk === 'delete') {
    const name = String(values.repo_id ?? values.name ?? values.slug ?? values.bucket_id ?? values.tag ?? values.branch ?? values.key ?? values.webhook_id ?? values.schedule_id ?? values.item_id ?? values.group_id ?? values.id ?? 'delete');
    return superConfirm(name === 'delete' ? opTitle(op) : name, name, say('Delete'));
  }
  if (op.risk === 'cost') return (await dialog(opTitle(op), html`<p>${say('This can cost money. Hugging Face charges the account or organization you chose, for as long as the hardware runs.')}</p><p><a href=${`${webBase()}/pricing`} target="_blank" rel="noopener">${say('See the prices')}</a></p>`, [{ label: t('action.cancel'), value: 'no' }, { label: say('Start it'), value: 'yes', primary: true }], 'confirm')) === 'yes';
  if (op.risk === 'share') return (await dialog(opTitle(op), html`<p>${say('Other people can see the result of this, and some of them may get a message about it.')}</p>`, [{ label: t('action.cancel'), value: 'no' }, { label: t('action.continue'), value: 'yes', primary: true }], 'confirm')) === 'yes';
  return true;
}

/** Runs an action after asking, and says how it went. Answers undefined when nothing was done. */
export async function act(id: string, values: Values, title?: string): Promise<Answer | undefined> {
  const op = byId(id)!;
  if (!(await allowed(op, values))) return undefined;
  try {
    const r = await change(title ?? op.title, id, values);
    toast(say('Done'));
    return r;
  } catch (e) { fail(e); return undefined; }
}
export function fail(e: unknown): void {
  const x = e as ApiError, fix = mender(x instanceof ApiError ? x.extra.needs : undefined);
  toast(x.message, { tone: 'error', timeout: 9000, ...(fix ? { action: fix.label(), onAction: () => void fix.run(() => {}) } : {}) });
}

/** One action in a dialog, with some values already given. */
export function openAction(id: string, preset: Values = {}, o: { title?: string; about?: string; button?: string; hidden?: string[]; done?: (r: Answer) => void } = {}): void {
  const op = byId(id)!;
  const values = start(op, preset);
  let busy = false, error = '';
  const title = o.title ?? opTitle(op);
  const m = openModal((modal) => {
    const need = missing(op, values);
    const go = async () => {
      if (!(await allowed(op, values))) return;
      busy = true; error = ''; modal.redraw();
      try { const r = await change(op.title, id, values); modal.close(); toast(say('Done')); o.done?.(r); }
      catch (e) { error = (e as Error).message; busy = false; modal.redraw(); }
    };
    return html`<div class="sheet-head"><h2>${title}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
      ${riskChip(op)}${o.about ? html`<p>${o.about}</p>` : nothing}${op.note ? html`<p class="muted">${say(op.note)}</p>` : nothing}
      ${id === 'discussion.create' ? presetBar('discussion', () => ({ title: values.title ?? '', description: values.description ?? '' }), (v) => { Object.assign(values, v); modal.redraw(); }) : nothing}
      ${fields(op, values, (k, v) => { values[k] = v; modal.redraw(); }, o.hidden)}
      ${busy ? html`<p class="muted">${say('You can close this and carry on. It keeps going.')}</p>` : nothing}${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}${busy ? progress() : nothing}
      <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${btn(o.button ?? title, () => void go(), { important: true, disabled: busy || !!need.length || !hub(), why: !hub() ? WHY_NO_HUB : need.length ? say`Still needed: ${need.join(', ')}` : undefined })}</div>`;
  }, { label: title, className: 'sheet h-action' });
  void m;
}

const coloured = new Map<string, Promise<unknown>>();
/** Code or JSON with colours, line numbers and a copy button. */
export function code(text: string, name = 'answer.json', o: { numbers?: boolean } = {}): TemplateResult {
  const short = text.length > 200_000 ? `${text.slice(0, 200_000)}\n…` : text;
  const key = `${name}\n${short}`;
  if (!coloured.has(key)) { if (coloured.size > 40) coloured.delete(coloured.keys().next().value!); coloured.set(key, highlightLines(short, name).then((l) => html`${l.map((x) => html`<span class="h-line">${unsafeHTML(x || ' ')}</span>`)}`)); }
  return html`<div class="h-code ${o.numbers ? 'numbered' : ''}"><button class="h-copy" aria-label=${t('action.copy')} title=${t('action.copy')} @click=${() => copy(text, 'Text')}>${plain() ? t('action.copy') : icon('content_copy')}</button><pre tabindex="0"><code>${until(coloured.get(key), html`${textLines(short).map((x) => html`<span class="h-line">${x || ' '}</span>`)}`)}</code></pre></div>`;
}

const flat = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/** An answer as a table when it is a list of things, otherwise as text. */
export function answer(data: unknown, as: 'table' | 'text'): TemplateResult {
  if (typeof data === 'string') return code(data, 'answer.md');
  const rows = Array.isArray(data) ? data : undefined;
  if (as === 'table' && rows?.length && rows.every((r) => r && typeof r === 'object')) {
    const cols = [...new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r as object)))].filter((c) => !/^_id$/.test(c)).slice(0, 10);
    return html`<div class="h-table"><table><thead><tr>${cols.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead><tbody>${rows.slice(0, 200).map((r) => html`<tr>${cols.map((c) => html`<td title=${flat((r as any)[c]).slice(0, 400)}>${flat((r as any)[c]).slice(0, 80)}</td>`)}</tr>`)}</tbody></table></div>`;
  }
  return code(JSON.stringify(data, null, 2) ?? 'null');
}
export { OPS, byId, ask, toggle, chip };
export type { Op };

// Every action Hugging Face offers, as a form: the ones the official library documents, and the
// live list the Hub publishes about itself. Nothing here is hidden behind another page.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { GROUPS } from '../../../desktop/src/hf/ops.mjs';
import { html, say } from '../words';
import { btn, chip, icon, progress } from '../c';
import { redraw } from '../load';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { pageHeader, empty, when } from '../views/parts';
import { copy, toast } from '../ui';
import { exportData } from '../exports';
import { tp } from '../i18n';
import { hub, more, ask, Answer, WHY_NO_HUB } from './api';
import { OPS, Op, Values, allowed, answer, byId, fail, fields, missing, opTitle, riskChip } from './form';
import { at, duration } from './format';
import { me } from './state';
import { jobs } from '../jobs';

const search = newSearch();
let group = '';
let live: { ops: Op[]; at: number; stale?: string } | undefined;
let liveError = '', liveBusy = false;
interface Run { values: Values; busy?: boolean; result?: Answer; error?: string; as: 'table' | 'text' }
const runs = new Map<string, Run>();

const find = (id: string): Op | undefined => byId(id) ?? live?.ops.find((o) => o.id === id);
async function readLive(again: boolean): Promise<void> {
  if (!hub() || liveBusy) return;
  liveBusy = true; liveError = ''; redraw();
  const r = await hub()!.live(again);
  if (r.ok) live = r; else liveError = r.error ?? '';
  liveBusy = false; redraw();
}

async function run(op: Op, r: Run): Promise<void> {
  if (!(await allowed(op, r.values))) return;
  r.busy = true; r.error = undefined; redraw();
  const job = op.risk === 'read' ? undefined : jobs.start('Action', op.title, ['Asked Hugging Face'], { icon: 'cloud_sync' });
  try { r.result = await ask(op.id, r.values); if (job) jobs.finish(job); }
  catch (e) { r.error = (e as Error).message; r.result = undefined; if (job) jobs.fail(job, r.error); }
  r.busy = false; redraw();
}

function form(op: Op): TemplateResult {
  let r = runs.get(op.id);
  if (!r) { r = { values: {}, as: 'table' }; for (const p of op.params) if (p.required) { if (p.value !== undefined) r.values[p.name] = p.value; else if (['namespace', 'organization'].includes(p.name) && me()) r.values[p.name] = (p.name === 'organization' && me()!.orgs[0]?.name) || me()!.name; } runs.set(op.id, r); }
  const run0 = r;
  const need = missing(op, r.values);
  const nextPage = async () => { try { const n = await more(run0.result!.next!); run0.result = { ...n, data: Array.isArray(run0.result!.data) && Array.isArray(n.data) ? [...run0.result!.data, ...n.data] : n.data }; redraw(); } catch (e) { fail(e); } };
  return html`<section class="card h-op" aria-label=${opTitle(op)}>
    <div class="row sb"><h2>${opTitle(op)}</h2>${riskChip(op)}</div>
    <p class="h-path"><span class="h-method">${op.method}</span><code>${op.path}</code></p>
    ${op.note ? html`<p class="muted">${say(op.note)}</p>` : nothing}
    ${fields(op, r.values, (k, v) => { run0.values[k] = v; redraw(); })}
    <div class="row wrap">${btn(say('Run'), () => void run(op, run0), { icon: 'play_arrow', important: true, disabled: r.busy || !!need.length || !hub(), why: !hub() ? WHY_NO_HUB : need.length ? say`Still needed: ${need.join(', ')}` : undefined })}
      ${op.id.startsWith('live:') ? nothing : btn(say('Copy as a command'), async () => { const c = await hub()?.curl(op.id, run0.values); if (c?.ok) void copy(c.text, 'Command'); else toast(c?.error ?? WHY_NO_HUB, { tone: 'error' }); }, { kind: 'tonal', icon: 'terminal' })}</div>
    ${r.busy ? progress() : nothing}
    ${r.error ? html`<p class="h-error" role="alert">${zh(r.error)}</p>` : nothing}
    ${r.result ? html`<div class="h-result"><div class="row wrap sb"><span class="muted">${say`Answered ${r.result.status} in ${duration(r.result.ms)}`}</span><span class="row">${chip(tp('Table', '表格'), r.as === 'table', () => { run0.as = 'table'; redraw(); })}${chip(tp('Text', '文字'), r.as === 'text', () => { run0.as = 'text'; redraw(); })}${btn(say('Export'), () => exportData(op.id, Array.isArray(run0.result!.data) ? run0.result!.data : [run0.result!.data]), { kind: 'text', icon: 'download' })}</span></div>
      ${r.result.data === null || r.result.data === '' ? html`<p>${say('It is done. Hugging Face sent nothing else back.')}</p>` : answer(r.result.data, r.as)}
      ${r.result.next ? btn(say('Load more'), () => void nextPage(), { kind: 'tonal' }) : nothing}</div>` : nothing}
  </section>`;
}

/** What the Hub lists for organizations, ready for this one. */
/** What the Hub lists about itself in one corner, and which actions this app already has a page for. */
function moreActions(id: string, title: string, corner: RegExp, own: Op[], fill: (o: Op) => Values, ownTitle: string): TemplateResult {
  if (!live && !liveBusy && !liveError) queueMicrotask(() => void readLive(false));
  const plain = (o: Op) => `${o.method} ${o.path.replace(/\{[^}]+\}/g, '{}')}`, known = new Set(OPS.map(plain));
  const more = (live?.ops ?? []).filter((o) => corner.test(o.path) && !known.has(plain(o)));
  const open = (o: Op) => { const values: Values = fill(o); for (const p of o.params) if (!(p.name in values) && p.required && p.value !== undefined) values[p.name] = p.value; runs.set(o.id, { values, as: 'table' }); location.hash = at('actions', o.id); };
  const list = (l: Op[]) => html`<ul class="h-rows small h-long-list">${l.map((o) => html`<li><button class="h-link f1" @click=${() => open(o)}><strong>${opTitle(o)}</strong><small class="muted">${o.method} ${o.path}</small></button>${riskChip(o)}</li>`)}</ul>`;
  const found = filterBy(search, more, (o) => `${o.title} ${o.path}`, redraw).items;
  return html`<section class="card"><h2>${title}</h2>${searchBox({ label: say('Find an action'), state: search, onChange: redraw, id })}${liveBusy ? progress() : nothing}${liveError ? html`<p class="h-error" role="alert">${liveError}</p>${btn(say('Try again'), () => void readLive(true), { kind: 'tonal' })}` : nothing}${live ? html`<p class="muted" role="status">${say`${found.length} found`}</p>${list(found)}` : nothing}</section>${own.length ? html`<section class="card"><h2>${ownTitle}</h2>${list(own)}</section>` : nothing}`;
}
export const orgActions = (org: string): TemplateResult => moreActions('org-actions', say('More that Hugging Face takes for an organization'), /^\/api\/organizations\/\{/, OPS.filter((o) => o.path.includes('/{organization}')), (o) => Object.fromEntries(o.params.filter((p) => p.in === 'path' && (p.name === 'organization' || o.path.startsWith(`/api/organizations/{${p.name}}`))).map((p) => [p.name, org])), say('What the other pages here use'));
export const ownActions = (name: string): TemplateResult => moreActions('own-actions', say('More that Hugging Face takes for your account'), /^\/api\/(settings|users|notifications|user|posts|blog|collections|sql-console|recent-activity)\b/, [], (o) => Object.fromEntries(o.params.filter((p) => p.in === 'path' && ['username', 'user', 'namespace'].includes(p.name)).map((p) => [p.name, name])), '');

export function actionsView(params: string[]): TemplateResult {
  const all: Op[] = [...OPS, ...(live?.ops ?? [])];
  const found = filterBy(search, group ? all.filter((o) => o.group === group) : all, (o) => `${o.title} ${o.titleYue} ${o.path} ${o.id} ${GROUPS[o.group]?.join(' ') ?? ''}`, redraw);
  const op = params[0] ? find(params[0]) : undefined;
  if (params[0]?.startsWith('live:') && !live && !liveBusy && !liveError) queueMicrotask(() => void readLive(false));
  return html`${pageHeader(say('Every action'), say`${OPS.length} documented actions${live ? say`, and ${live.ops.length} the Hub lists about itself` : ''}`, btn(live ? say('Read the live list again') : say('Read the live list'), () => void readLive(!!live), { kind: 'tonal', icon: 'sync', disabled: liveBusy || !hub(), why: hub() ? undefined : WHY_NO_HUB }))}
    ${liveBusy ? progress() : nothing}${liveError ? html`<p class="h-error" role="alert">${liveError}</p>` : nothing}
    ${live ? html`<p class="muted">${say('Live list read')} ${when(live.at)}${live.stale ? html`. ${live.stale}` : nothing}</p>` : nothing}
    <div class="h-split"><div class="h-side">
      ${searchBox({ label: say('Find an action'), state: search, onChange: redraw, id: 'actions-search' })}
      <div class="row wrap h-chips" role="group" aria-label=${say('Groups')}>${chip(tp('All', '全部'), !group, () => { group = ''; redraw(); })}${Object.entries(GROUPS).filter(([g]) => g !== 'live' || live).map(([g, [en, yue]]) => chip(tp(en, yue), group === g, () => { group = group === g ? '' : g; redraw(); }))}</div>
      <p class="muted" role="status">${say`${found.items.length} found`}</p>
      <ul class="h-list">${found.items.slice(0, 400).map((o) => html`<li><a class=${op?.id === o.id ? 'on' : ''} aria-current=${op?.id === o.id ? 'true' : nothing} href=${at('actions', o.id)}><span class="f1"><strong>${opTitle(o)}</strong><small>${tp(...(GROUPS[o.group] ?? [o.group, o.group]))}</small></span><span class="h-risk-dot risk-${o.risk}" title=${o.risk}></span></a></li>`)}</ul></div>
      <div class="h-main">${op ? form(op) : params[0] ? empty(say('That action is not in the list.'), 'search_off') : empty(say('Choose an action to see its form.'), 'bolt')}</div></div>${icon('') && nothing}`;
}

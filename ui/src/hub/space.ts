// A running Space: the app itself, its hardware, variables, secrets, logs and the switches.
import { zh } from '../cantonese';
import { shareSpace } from './share-space';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, select, progress } from '../c';
import { load, redraw, refresh } from '../load';
import { card, when } from '../views/parts';
import { get, hub } from './api';
import { act, openAction } from './form';
import { me, onStream } from './state';
import { money } from './format';
import { openWeb } from './paper';
import { filterBy, newSearch, searchBox, SearchState } from '../regex/search-box';
import { download } from '../exports';
import { tp } from '../i18n';

const RESTS = (): [string, string][] => [['-1', say('Never')], ['300', '5 min'], ['900', '15 min'], ['1800', '30 min'], ['3600', '1 h'], ['36000', '10 h'], ['86400', '24 h'], ['172800', '48 h'], ['604800', '7 days']];
export interface Reading { at: number; cpu_usage_pct?: number; memory_used_bytes?: number; memory_total_bytes?: number; rx_bps?: number; tx_bps?: number; gpus?: Record<string, { utilization?: number; memory_used_bytes?: number; memory_total_bytes?: number }> }
interface Log { id?: number; lines: { data?: string; timestamp?: string; at?: number }[]; error?: string; ended?: boolean }
const logs = new Map<string, Log>();
let listening = false;

/** Follows the output of a Space or a job, newest at the end. */
export function follow(key: string, request: object): void {
  if (!listening) {
    listening = true;
    onStream((e) => {
      const l = [...logs.values()].find((x) => x.id === e.id);
      if (!l) return;
      if (e.type === 'lines') { const at = Date.now(); l.lines = [...l.lines, ...e.lines.map((x: object) => ({ at, ...x }))].slice(-5000); }
      if (e.type === 'end') { l.ended = true; l.error = e.stopped ? undefined : e.error; }
      redraw();
      queueMicrotask(() => document.querySelectorAll('.h-log.follow').forEach((x) => { x.scrollTop = x.scrollHeight; }));
    });
  }
  const l: Log = { lines: [] };
  logs.set(key, l);
  void hub()!.follow(request).then((r) => { if (r.ok) l.id = r.id; else { l.error = r.error; l.ended = true; redraw(); } });
  redraw();
}
/** What was read so far, and whether anything was asked for this. */
export const linesOf = (key: string): { lines: Log['lines']; ended: boolean; error?: string } | undefined => { const l = logs.get(key); return l && { lines: l.lines, ended: !!l.ended, error: l.error }; };
const finds = new Map<string, SearchState>();
export function logView(key: string): TemplateResult | typeof nothing {
  const l = logs.get(key);
  if (!l) return nothing;
  if (!finds.has(key)) finds.set(key, newSearch());
  const find = finds.get(key)!, text = (x: Log['lines'][number]) => x.data ?? JSON.stringify(x), found = filterBy(find, l.lines, text, redraw);
  return html`<div class="row sb"><span class="muted" role="status">${l.ended ? say('The output has ended') : say('Following the output')}</span>${l.ended ? nothing : btn(say('Stop following'), () => { if (l.id) void hub()!.stopStream(l.id); }, { kind: 'text' })}</div>
    ${l.lines.length > 5 ? html`<div class="row wrap h-find">${searchBox({ label: tp('Search the output', '喺輸出度搵'), state: find, onChange: redraw, id: 'log-search' })}${btn(say('Save'), () => download(`${key.replace(/[^\w.-]+/g, '-')}.txt`, l.lines.map(text).join('\n'), 'text/plain'), { kind: 'tonal', icon: 'download' })}</div>` : nothing}
    ${l.error ? html`<p class="h-error">${zh(l.error)}</p>` : nothing}<pre class="h-log ${find.text ? '' : 'follow'}" tabindex="0" aria-label=${say('Output')}>${l.lines.length ? (found.items.length ? found.items.map((x) => `${text(x)}\n`) : say('Nothing matches.')) : l.ended ? say('Nothing was written.') : '…'}</pre>`;
}

const HOST = (id: string) => `https://${id.toLowerCase().replace(/[/._]/g, '-').replace(/-+/g, '-')}.hf.space`;
let shown = '';
export function spaceApp(id: string, info: any): TemplateResult {
  const stage = info.runtime?.stage;
  const url = typeof info.host === 'string' && /^https:\/\/[\w-]+\.hf\.space$/.test(info.host) ? info.host : HOST(id);
  if (info.private) return html`<p>${say('A private Space opens on the website, where you are signed in.')}</p>${openWeb(`spaces/${id}`)}`;
  return shown === id
    ? html`<div class="row end">${iconBtn('refresh', say('Load it again'), () => { shown = ''; redraw(); setTimeout(() => { shown = id; redraw(); }, 50); })}${iconBtn('close', say('Close the Space'), () => { shown = ''; redraw(); })}</div><iframe class="h-space" title=${id} src=${`${url}/?__theme=${document.documentElement.dataset.dark === 'true' ? 'dark' : 'light'}`} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals" allow="microphone; clipboard-write; fullscreen" referrerpolicy="no-referrer"></iframe>`
    : card(html`<div class="h-hello"><span class="h-shape big type-space">${info.cardData?.emoji ?? icon('widgets')}</span><div class="f1"><h2>${info.cardData?.title ?? id}</h2><p>${info.cardData?.short_description ?? say('This app was made by its author, not by us. It runs on Hugging Face.')}</p>
      <div class="row wrap">${btn(say('Open the Space here'), () => { shown = id; redraw(); }, { icon: 'play_arrow', important: true })}${openWeb(`spaces/${id}`)}${btn(say('Put it on another page'), () => shareSpace(url, info.sdk, info.cardData?.sdk_version), { kind: 'text', icon: 'code' })}</div>${stage && stage !== 'RUNNING' ? html`<p class="muted">${say`Right now it is ${String(stage).toLowerCase().replace(/_/g, ' ')}. Opening it may wake it up, which can take a while.`}</p>` : nothing}</div></div>`);
}

export function spaceControls(id: string): TemplateResult {
  const base = { repo_id: id };
  const key = `repo:space:${id}:run`;
  const again = () => refresh(key, true);
  const pairs = (kind: 'variables' | 'secrets', title: string, one: string) => load(`${key}:${kind}`, () => get<Record<string, any>>(`space.${kind}`, base), (all) => card(html`<div class="row sb"><h3>${title}</h3>${btn(say('Add'), () => openAction(`space.${one}.set`, base, { hidden: ['repo_id'], done: () => refresh(`${key}:${kind}`) }), { kind: 'tonal', icon: 'add' })}</div>
    ${Object.keys(all ?? {}).length ? html`<ul class="h-rows small">${Object.entries(all).map(([k, v]) => html`<li data-key=${k}><code class="f1">${k}${kind === 'variables' ? html` = ${v?.value}` : nothing}</code>${v?.updatedAt ? html`<small class="muted">${when(v.updatedAt)}</small>` : nothing}${iconBtn('edit', say('Change'), () => openAction(`space.${one}.set`, { ...base, key: k, value: v?.value ?? '', description: v?.description ?? '' }, { hidden: ['repo_id'], done: () => refresh(`${key}:${kind}`) }))}${iconBtn('delete', say('Delete'), async () => { if (await act(`space.${one}.delete`, { ...base, key: k })) refresh(`${key}:${kind}`); })}</li>`)}</ul>` : html`<p class="muted">${say('None yet.')}</p>`}`));
  return html`${load(key, () => get('space.runtime', base), (r: any) => card(html`<div class="row wrap sb"><h3>${say('Running')}</h3><span class="badge state-${String(r.stage).toLowerCase()}">${String(r.stage).replace(/_/g, ' ').toLowerCase()}</span></div>
      ${r.errorMessage ? html`<p class="h-error">${r.errorMessage}</p>` : nothing}
      <dl class="h-facts"><div><dt>${say('Hardware')}</dt><dd>${r.hardware?.current ?? say('None')}${r.hardware?.requested && r.hardware.requested !== r.hardware.current ? html` → ${r.hardware.requested}` : nothing}</dd></div><div><dt>${say('Copies')}</dt><dd>${r.replicas?.current ?? 0} / ${r.replicas?.requested ?? 0}</dd></div></dl>
      <div class="row wrap">${btn(say('Restart'), async () => { if (await act('space.restart', base)) again(); }, { kind: 'tonal', icon: 'restart_alt' })}${btn(say('Rebuild from nothing'), async () => { if (await act('space.restart', { ...base, factory: true })) again(); }, { kind: 'text' })}${btn(say('Pause'), async () => { if (await act('space.pause', base)) again(); }, { kind: 'tonal', icon: 'pause' })}${iconBtn('refresh', say('Look again'), again)}</div>
      ${select(say('Sleeps when unused for'), String(r.gcTimeout ?? r.sleepTimeSeconds ?? '172800'), RESTS().some(([v]) => v === String(r.gcTimeout)) || !r.gcTimeout ? RESTS() : [[String(r.gcTimeout), `${r.gcTimeout} s`], ...RESTS()], async (v) => { if (await act('space.sleep', { ...base, seconds: v })) again(); }, 'space-sleep')}
      <h3>${say('Hardware')}</h3>${load('space-hardware', () => get<any[]>('space.hardwareList'), (l) => html`<ul class="h-rows small">${l.map((h) => html`<li><span class="f1"><strong>${h.prettyName}</strong><small class="muted">${[h.cpu, h.ram, h.accelerator && `${h.accelerator.quantity} × ${h.accelerator.model}, ${h.accelerator.vram}`].filter(Boolean).join(', ')}</small></span><span>${h.unitCostUSD ? say`${money(h.unitCostUSD * (h.unitLabel === 'minute' ? 60 : 1))} an hour` : say('Free')}</span>${r.hardware?.current === h.name ? html`<span class="badge">${say('In use')}</span>` : btn(say('Use'), async () => { if (await act('space.hardware', { ...base, flavor: h.name })) again(); }, { kind: 'text' })}</li>`)}</ul>`)}`))}
    ${me() ? html`${pairs('variables', say('Variables'), 'variable')}${pairs('secrets', say('Secrets'), 'secret')}` : nothing}
    ${card(html`<div class="row wrap sb"><h3>${say('Output')}</h3><span class="row wrap">${btn(say('Follow the app'), () => follow(`space:${id}`, { kind: 'space-run', repo: id }), { kind: 'tonal', icon: 'terminal' })}${btn(say('Follow the build'), () => follow(`space:${id}`, { kind: 'space-build', repo: id }), { kind: 'tonal', icon: 'construction' })}</span></div>${logView(`space:${id}`)}`)}
    ${card(html`<h3>${say('More')}</h3><div class="row wrap">${btn(say('Development mode'), () => openAction('space.devmode', base, { hidden: ['repo_id'], done: again }), { kind: 'text' })}${btn(say('Storage volumes'), () => openAction('space.volumes', base, { hidden: ['repo_id'], done: again }), { kind: 'text' })}</div>`)}`;
}
export { progress };

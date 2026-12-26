// The curves of your training runs, read from Trackio and drawn here, new values as they come.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, chip, icon, select, slider, textField, toggle } from '../c';
import { load, redraw, refresh } from '../load';
import { ApiError } from '../api';
import { newSearch, searchBox, filterBy } from '../regex/search-box';
import { exportData } from '../exports';
import { card, empty, when } from '../views/parts';
import { get, hub } from './api';
import { code } from './form';
import { repoHref } from './format';
import { Line, scale, short } from './lines';
import { liveChart } from '../live-chart';
import { me } from './state';

export interface TrackedRun { id?: string; name: string; created_at?: string }
export type Row = Record<string, unknown>;
const KEY = 'material-hugging-face.runs.v1';
interface View { at: string; project: string; smooth: number; live: boolean }
let view: View = (() => { try { return { at: '', project: '', smooth: 0, live: true, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { at: '', project: '', smooth: 0, live: true }; } })();
const set = (x: Partial<View>) => { view = { ...view, ...x }; localStorage.setItem(KEY, JSON.stringify(view)); redraw(); };
// Each run keeps the colour it was first given, also when another one is hidden.
const slots = new Map<string, number>();
const search = newSearch();
let typed = '', shut = new Set<string>();
const idOf = (r: TrackedRun) => r.id ?? r.name;

async function read<T>(at: string, name: string, body: object = {}): Promise<T> { const r = await hub()!.tracker({ at, name, body }); if (!r.ok) throw new ApiError(r.error ?? '', 0); return r.data as T; }

/** One curve for each thing that was measured, over every step any of the runs has. */
export function curves(runs: { key: string; name: string; slot: number; rows: Row[] }[], smooth: number): { metric: string; steps: string[]; list: Line[] }[] {
  const names = [...new Set(runs.flatMap((r) => r.rows.flatMap((x) => Object.keys(x).filter((k) => typeof x[k] === 'number' && !['step', 'timestamp'].includes(k)))))].sort();
  return names.map((metric) => {
    const steps = [...new Set(runs.flatMap((r) => r.rows.filter((x) => typeof x[metric] === 'number').map((x) => Number(x.step))))].sort((a, b) => a - b), at = new Map(steps.map((s, i) => [s, i]));
    return { metric, steps: steps.map(String), list: runs.map((r) => {
      const values: (number | undefined)[] = new Array(steps.length).fill(undefined); let kept: number | undefined;
      for (const x of [...r.rows].sort((a, b) => Number(a.step) - Number(b.step))) { const v = x[metric]; if (typeof v !== 'number' || !Number.isFinite(v)) continue; kept = kept === undefined ? v : kept * smooth + v * (1 - smooth); values[at.get(Number(x.step))!] = kept; }
      return { name: r.name, values, slot: r.slot };
    }).filter((l) => l.values.some((v) => v !== undefined)) };
  });
}

let timer: ReturnType<typeof setTimeout> | undefined;
function again(key: string): void {
  clearTimeout(timer);
  timer = setTimeout(() => { if (view.live && location.hash.startsWith('#/train/runs') && document.visibilityState !== 'hidden') refresh(key, true); }, 10_000);
}

function project(at: string, name: string): TemplateResult {
  const base = `runs:${at}:${name}`;
  return load(`${base}:list`, () => read<TrackedRun[]>(at, 'get_runs_for_project', { project: name }), (runs) => {
    if (!runs.length) return empty(say('No runs in this project yet.'), 'show_chart');
    const newest = [...runs].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
    const on = newest.filter((r) => !shut.has(idOf(r))).slice(0, 4);
    const taken = new Set(on.map((r) => slots.get(`${base}:${idOf(r)}`)).filter((x) => x !== undefined));
    for (const r of on) { const k = `${base}:${idOf(r)}`; if (!slots.has(k)) { const free = [0, 1, 2, 3].find((s) => !taken.has(s)) ?? 0; slots.set(k, free); taken.add(free); } }
    const chosen = on.map((r) => ({ key: idOf(r), name: r.name, slot: slots.get(`${base}:${idOf(r)}`)!, run: r })), clash = new Set<number>();
    for (const c of chosen) { if (clash.has(c.slot)) c.slot = [0, 1, 2, 3].find((s) => !clash.has(s) && !chosen.some((x) => x.slot === s)) ?? c.slot; clash.add(c.slot); slots.set(`${base}:${c.key}`, c.slot); }
    const found = filterBy(search, newest, (r) => r.name, redraw).items, key = `${base}:logs:${chosen.map((c) => c.key).join()}`;
    return html`<div class="h-two-col"><div class="h-main">${chosen.length ? load(key, () => read<{ logs: Row[] }[]>(at, 'get_logs_batch', { project: name, runs: chosen.map((c) => ({ run: c.run.name, ...(c.run.id ? { run_id: c.run.id } : {}) })), max_points: 2000, scalar_only: true }), (logs) => {
      again(key);
      const all = curves(chosen.map((c, i) => ({ ...c, rows: logs[i]?.logs ?? [] })), view.smooth);
      return all.length ? html`<div class="h-metrics">${all.map((c) => card(html`<h3>${c.metric}</h3>${liveChart({ marks: c.steps, series: c.list, label: c.metric, value: short, scale: (v) => scale(v, false), place: (m) => say`Step ${m}`, placeName: say('Step') })}`))}</div>` : empty(say('Nothing has been measured yet.'), 'show_chart');
    }) : empty(say('Choose a run to see its curves.'), 'show_chart')}</div>
    <div class="h-side">${card(html`<h2>${say`${runs.length} runs`}</h2>${runs.length > 8 ? searchBox({ label: say('Find a run'), state: search, onChange: redraw, id: 'runs-search' }) : nothing}<ul class="h-rows small h-long-list">${found.map((r) => { const c = chosen.find((x) => x.key === idOf(r)); return html`<li><button class="h-link f1 h-run" aria-pressed=${String(!!c)} @click=${() => { if (c) shut.add(idOf(r)); else { shut.delete(idOf(r)); if (chosen.length >= 4) shut.add(chosen.at(-1)!.key); for (const x of newest) if (x !== r && !chosen.some((y) => y.run === x)) shut.add(idOf(x)); } redraw(); }}><i class="h-swatch ${c ? `k${c.slot + 1}` : ''}"></i><span class="f1"><strong>${r.name}</strong>${r.created_at ? html`<small class="muted">${when(r.created_at)}</small>` : nothing}</span></button></li>`; })}</ul><p class="muted">${say('Up to four at once')}</p>`)}
      ${card(html`${slider(say('Smooth the lines'), view.smooth, 0, 0.98, 0.02, (v) => set({ smooth: v }), 'runs-smooth')}${toggle(say('Follow new values'), view.live, (v) => set({ live: v }), say('Looks again every 10 seconds while this page is open'))}`)}
      ${load(`${base}:configs`, () => read<Record<string, Row>>(at, 'get_run_configs', { project: name }), (all) => {
        const got = chosen.map((c) => ({ ...c, config: all[c.key] ?? all[c.name] ?? {} })), keys = [...new Set(got.flatMap((c) => Object.keys(c.config).filter((k) => !k.startsWith('_'))))].sort((a, b) => Number(new Set(got.map((c) => JSON.stringify(c.config[b]))).size > 1) - Number(new Set(got.map((c) => JSON.stringify(c.config[a]))).size > 1) || a.localeCompare(b));
        return keys.length ? card(html`<div class="row sb"><h2>${say('How they were set')}</h2>${btn(say('Export'), () => exportData('run-settings', got.map((c) => ({ run: c.name, ...c.config }))), { kind: 'text' })}</div><div class="h-table"><table><thead><tr><th></th>${got.map((c) => html`<th scope="col"><i class="h-swatch k${c.slot + 1}"></i> ${c.name}</th>`)}</tr></thead><tbody>${keys.map((k) => html`<tr class=${new Set(got.map((c) => JSON.stringify(c.config[k]))).size > 1 ? 'h-differs' : ''}><th scope="row">${k}</th>${got.map((c) => html`<td>${c.config[k] === undefined || c.config[k] === null ? '' : typeof c.config[k] === 'object' ? JSON.stringify(c.config[k]) : String(c.config[k])}</td>`)}</tr>`)}</tbody></table></div>`) : html``;
      })}</div></div>`;
  });
}

export function runsPart(params: string[]): TemplateResult {
  if (params[0] && params[0] !== view.at) queueMicrotask(() => set({ at: params[0], project: '' }));
  const at = params[0] ?? view.at;
  return html`${card(html`<div class="h-two">${textField(say('Trackio Space, or an address on this computer'), typed || at, (v) => { typed = v; redraw(); }, { placeholder: 'owner/trackio', id: 'runs-at' })}<div class="row wrap">${btn(say('Open it'), () => { const x = (typed || at).trim(); typed = ''; location.hash = `#/train/runs`; set({ at: x, project: '' }); refresh(`runs:${x}`); }, { kind: 'tonal', icon: 'show_chart', disabled: !(typed || at).trim() })}${/^[\w.-]+\/[\w.-]+$/.test(at) ? html`<a class="h-pill" href=${repoHref('space', at)}>${icon('widgets')}${say('The Space')}</a>` : nothing}</div></div>
      ${me() ? load(`runs-spaces:${me()!.name}`, () => get<any[]>('spaces.list', { author: me()!.name, filter: 'trackio', limit: 20 }), (l) => (l.length ? html`<div class="row wrap h-chips">${l.map((s) => chip(s.id, s.id === at, () => { typed = ''; location.hash = '#/train/runs'; set({ at: s.id, project: '' }); }))}</div>` : html``), () => html``) : nothing}`)}
    ${at ? load(`runs:${at}:projects`, () => read<string[]>(at, 'get_all_projects'), (l) => { const p = l.includes(view.project) ? view.project : l[0]; return l.length ? html`${l.length > 1 ? select(say('Project'), p, l.map((x): [string, string] => [x, x]), (v) => set({ project: v }), 'runs-project') : html`<h2>${p}</h2>`}${project(at, p)}` : empty(say('Nothing has been tracked here yet.'), 'show_chart'); }) : html`${empty(say('Runs that write to Trackio show their curves here. Turn on "Draw curves while it learns" when you train, or add this to a script of your own.'), 'show_chart')}${code('import trackio\n\ntrackio.init(project="my-project")\ntrackio.log({"loss": 0.5})\ntrackio.finish()\ntrackio.show()  # says the address to open above', 'a.py')}`}`;
}
